import { z } from 'zod';
import { getDb, withTransaction } from '../db/connection.js';
import { loadModelsWithVariants } from './catalogueController.js';
import { logAudit } from '../services/auditService.js';
import { AppError, parseJson, toCsv } from '../utils/errors.js';

const variantInputSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(3, 'SKU code must be at least 3 characters.')
    .max(40)
    .regex(/^[A-Za-z0-9_-]+$/, 'SKU may contain only letters, digits, hyphens, and underscores.'),
  finish: z.string().trim().min(1, 'Variant finish/option is required.').max(80),
  colorHex: z
    .string()
    .trim()
    .regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a valid hex code.')
    .default('#CBD5E1'),
  price: z.number().int().min(0, 'Price must be 0 VND or higher.'),
  active: z.boolean().default(true),
  initial_stock: z.number().int().min(0).optional(),
});

const modelSchema = z.object({
  name: z.string().trim().min(2, 'Model name is required.').max(120),
  brand: z.string().trim().min(1, 'Brand is required.').max(80),
  category: z.enum(['Pedestal', 'Desk', 'Wall-mounted', 'Ceiling', 'Rechargeable']),
  power_w: z.number().positive('Rated power must be positive.'),
  blade_cm: z.number().positive('Blade diameter must be positive.').nullable().optional(),
  speed_count: z.number().int().min(1, 'Speed count must be at least 1.').max(32),
  warranty_months: z.number().int().min(0, 'Warranty cannot be negative.').max(120),
  image_url: z.string().trim().min(1).default('/images/fan-p1.webp'),
  active: z.boolean().default(true),
  note: z.string().trim().max(255).optional(),
  features: z
    .object({
      tagline: z.string().trim().max(250).optional(),
      badge: z.string().trim().max(40).optional(),
      motor: z.string().trim().max(120).optional(),
      noiseMinDb: z.number().min(0).max(120).optional(),
      noiseMaxDb: z.number().min(0).max(120).optional(),
      airflowM3Min: z.number().min(0).max(500).optional(),
      standardPowerW: z.number().min(0).max(500).optional(),
      batteryHours: z.number().min(0).max(500).nullable().optional(),
      bladeMaterial: z.string().trim().max(120).optional(),
      remoteControl: z.boolean().optional(),
      timer: z.string().trim().max(40).optional(),
      builtInBattery: z.boolean().optional(),
      replacementDays: z.number().int().min(0).max(365).optional(),
    })
    .default({}),
  variants: z.array(variantInputSchema).min(1, 'At least one SKU variant is required.'),
});

/**
 * A1 List all fan models, variants (incl. deactivated), and Price & Status Audit Log
 */
export async function listAdminCatalogue(req, res) {
  const db = getDb();
  const models = loadModelsWithVariants(db, { includeInactive: true });

  const auditRows = db
    .prepare(
      `SELECT ae.*, a.display_name AS actor_name
       FROM audit_entry ae
       LEFT JOIN account a ON a.account_id = ae.actor_id
       WHERE ae.action IN ('PriceChanged', 'StatusChanged', 'ModelCreated', 'ModelUpdated', 'SkuCreated')
       ORDER BY ae.event_at DESC, ae.audit_id DESC
       LIMIT 40`
    )
    .all()
    .map((r) => ({
      audit_id: Number(r.audit_id),
      actor_name: r.actor_name || 'System',
      event_at: r.event_at,
      action: r.action,
      source_ref: r.source_ref,
      old_value: parseJson(r.old_value, null),
      new_value: parseJson(r.new_value, null),
    }));

  res.json({ models, auditLog: auditRows });
}

/**
 * A1 Create new fan model + variants
 */
export async function createFanModel(req, res) {
  const parsed = modelSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR', parsed.error.issues);
  }
  const data = parsed.data;
  const normalizedSkus = data.variants.map((v) => v.sku.toUpperCase());
  if (new Set(normalizedSkus).size !== normalizedSkus.length) {
    throw new AppError(400, 'Duplicate SKU codes found within the submitted variants.', 'DUPLICATE_SKU');
  }

  const created = withTransaction((db) => {
    for (const sku of normalizedSkus) {
      const exists = db.prepare('SELECT sku FROM fan_variant WHERE sku = ?').get(sku);
      if (exists) {
        throw new AppError(409, `SKU "${sku}" already exists in the catalogue.`, 'DUPLICATE_SKU');
      }
    }

    const modelId = Number(
      db
        .prepare(
          `INSERT INTO fan_model (name, brand, category, power_w, blade_cm, speed_count, features, warranty_months, image_refs, active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          data.name,
          data.brand,
          data.category,
          data.power_w,
          data.blade_cm ?? null,
          data.speed_count,
          JSON.stringify(data.features),
          data.warranty_months,
          JSON.stringify([data.image_url]),
          data.active ? 1 : 0
        ).lastInsertRowid
    );

    for (const v of data.variants) {
      const sku = v.sku.toUpperCase();
      db.prepare(
        'INSERT INTO fan_variant (sku, model_id, options, price, active) VALUES (?, ?, ?, ?, ?)'
      ).run(sku, modelId, JSON.stringify({ finish: v.finish, colorHex: v.colorHex }), v.price, v.active ? 1 : 0);

      const initQty = Number(v.initial_stock || 0);
      db.prepare('INSERT INTO stock_balance (sku, on_hand, reserved) VALUES (?, ?, 0)').run(sku, initQty);
      if (initQty > 0) {
        db.prepare(
          `INSERT INTO stock_movement (sku, kind, delta, event_ref, reason)
           VALUES (?, 'Receipt', ?, ?, ?)`
        ).run(sku, initQty, `INIT-${sku}-${Date.now()}`, 'Initial stock recorded on SKU creation');
      }
      logAudit(db, {
        actorId: req.user.account_id,
        action: 'SkuCreated',
        sourceRef: `SKU:${sku}`,
        newValue: { model_id: modelId, price: v.price, active: v.active, finish: v.finish },
      });
    }

    logAudit(db, {
      actorId: req.user.account_id,
      action: 'ModelCreated',
      sourceRef: `MODEL:${modelId}`,
      newValue: { name: data.name, brand: data.brand, category: data.category, skus: normalizedSkus },
    });

    return loadModelsWithVariants(db, { includeInactive: true }).find((m) => m.model_id === modelId);
  });

  res.status(201).json({ model: created, message: `Fan model "${created.name}" created.` });
}

/**
 * A1 Update existing fan model & SKU variants (preserves history; logs PriceChanged & StatusChanged!)
 */
export async function updateFanModel(req, res) {
  const modelId = Number(req.params.modelId);
  if (!Number.isInteger(modelId) || modelId <= 0) {
    throw new AppError(400, 'Invalid model ID.');
  }
  const parsed = modelSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR', parsed.error.issues);
  }
  const data = parsed.data;
  const normalizedSkus = data.variants.map((v) => v.sku.toUpperCase());
  if (new Set(normalizedSkus).size !== normalizedSkus.length) {
    throw new AppError(400, 'Duplicate SKU codes found within the submitted variants.', 'DUPLICATE_SKU');
  }

  const updated = withTransaction((db) => {
    const existingModel = db.prepare('SELECT * FROM fan_model WHERE model_id = ?').get(modelId);
    if (!existingModel) {
      throw new AppError(404, 'Fan model not found.');
    }

    const oldModelActive = Boolean(existingModel.active);
    db.prepare(
      `UPDATE fan_model
       SET name = ?, brand = ?, category = ?, power_w = ?, blade_cm = ?,
           speed_count = ?, features = ?, warranty_months = ?, image_refs = ?, active = ?
       WHERE model_id = ?`
    ).run(
      data.name,
      data.brand,
      data.category,
      data.power_w,
      data.blade_cm ?? null,
      data.speed_count,
      JSON.stringify(data.features),
      data.warranty_months,
      JSON.stringify([data.image_url]),
      data.active ? 1 : 0,
      modelId
    );

    if (oldModelActive !== data.active) {
      logAudit(db, {
        actorId: req.user.account_id,
        action: 'StatusChanged',
        sourceRef: `MODEL:${modelId}`,
        oldValue: { active: oldModelActive },
        newValue: { active: data.active, note: data.note || `Model ${data.active ? 'reactivated' : 'deactivated'}` },
      });
    }

    for (const v of data.variants) {
      const sku = v.sku.toUpperCase();
      const existingVar = db.prepare('SELECT * FROM fan_variant WHERE sku = ?').get(sku);
      if (existingVar && Number(existingVar.model_id) !== modelId) {
        throw new AppError(
          409,
          `SKU "${sku}" is already assigned to another fan model.`,
          'DUPLICATE_SKU'
        );
      }

      if (!existingVar) {
        db.prepare(
          'INSERT INTO fan_variant (sku, model_id, options, price, active) VALUES (?, ?, ?, ?, ?)'
        ).run(sku, modelId, JSON.stringify({ finish: v.finish, colorHex: v.colorHex }), v.price, v.active ? 1 : 0);
        const initQty = Number(v.initial_stock || 0);
        db.prepare('INSERT INTO stock_balance (sku, on_hand, reserved) VALUES (?, ?, 0)').run(sku, initQty);
        if (initQty > 0) {
          db.prepare(
            `INSERT INTO stock_movement (sku, kind, delta, event_ref, reason)
             VALUES (?, 'Receipt', ?, ?, ?)`
          ).run(sku, initQty, `INIT-${sku}-${Date.now()}`, 'Initial stock recorded on SKU creation');
        }
        logAudit(db, {
          actorId: req.user.account_id,
          action: 'SkuCreated',
          sourceRef: `SKU:${sku}`,
          newValue: { model_id: modelId, price: v.price, active: v.active, finish: v.finish },
        });
      } else {
        const oldPrice = Number(existingVar.price);
        const oldActive = Boolean(existingVar.active);
        db.prepare(
          'UPDATE fan_variant SET options = ?, price = ?, active = ? WHERE sku = ?'
        ).run(JSON.stringify({ finish: v.finish, colorHex: v.colorHex }), v.price, v.active ? 1 : 0, sku);

        if (oldPrice !== v.price) {
          logAudit(db, {
            actorId: req.user.account_id,
            action: 'PriceChanged',
            sourceRef: `SKU:${sku}`,
            oldValue: { price: oldPrice },
            newValue: { price: v.price, note: data.note || 'Retail price updated in SKU Editor' },
          });
        }
        if (oldActive !== v.active) {
          logAudit(db, {
            actorId: req.user.account_id,
            action: 'StatusChanged',
            sourceRef: `SKU:${sku}`,
            oldValue: { active: oldActive },
            newValue: {
              active: v.active,
              note: data.note || (v.active ? 'Reactivated for sale' : 'Soft-deactivated; past order references preserved'),
            },
          });
        }
      }
    }

    return loadModelsWithVariants(db, { includeInactive: true }).find((m) => m.model_id === modelId);
  });

  res.json({ model: updated, message: `Saved changes to "${updated.name}".` });
}

/**
 * A1 Quick soft-deactivate / reactivate a single SKU (never deletes history!)
 */
export async function toggleVariantStatus(req, res) {
  const sku = String(req.params.sku || '').trim().toUpperCase();
  const active = Boolean(req.body?.active);
  const note = String(req.body?.note || '').trim();

  const updated = withTransaction((db) => {
    const row = db.prepare('SELECT * FROM fan_variant WHERE sku = ?').get(sku);
    if (!row) {
      throw new AppError(404, `SKU "${sku}" not found.`);
    }
    const oldActive = Boolean(row.active);
    if (oldActive === active) {
      return { sku, active };
    }
    db.prepare('UPDATE fan_variant SET active = ? WHERE sku = ?').run(active ? 1 : 0, sku);
    logAudit(db, {
      actorId: req.user.account_id,
      action: 'StatusChanged',
      sourceRef: `SKU:${sku}`,
      oldValue: { active: oldActive },
      newValue: {
        active,
        note: note || (active ? 'SKU reactivated for sale' : 'Soft-deactivated; past order references preserved'),
      },
    });
    return { sku, active };
  });

  res.json({
    ...updated,
    message: `SKU ${sku} is now ${active ? 'Active' : 'Deactivated'} (order history preserved).`,
  });
}

/**
 * A1 Export catalogue CSV
 */
export async function exportCatalogueCsv(_req, res) {
  const db = getDb();
  const models = loadModelsWithVariants(db, { includeInactive: true });
  const headers = ['SKU', 'Model', 'Brand', 'Category', 'Finish', 'Power (W)', 'Blade (cm)', 'Speeds', 'Warranty (mo)', 'Price (VND)', 'On-hand', 'Reserved', 'Available', 'Status'];
  const rows = [];
  for (const m of models) {
    for (const v of m.variants) {
      rows.push([
        v.sku,
        m.name,
        m.brand,
        m.category,
        v.options?.finish || '',
        m.power_w,
        m.blade_cm ?? '',
        m.speed_count,
        m.warranty_months,
        v.price,
        v.on_hand,
        v.reserved,
        v.available,
        v.active && m.active ? 'Active' : 'Deactivated',
      ]);
    }
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="manyfans-catalogue.csv"');
  res.send(toCsv(headers, rows));
}
