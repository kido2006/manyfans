import { z } from 'zod';
import { getDb } from '../db/connection.js';
import { getActivePolicy } from '../services/policyService.js';
import { sendEmail } from '../services/emailService.js';
import { AppError, parseJson } from '../utils/errors.js';

export function loadModelsWithVariants(db, { includeInactive = false } = {}) {
  const modelRows = db
    .prepare(
      includeInactive
        ? 'SELECT * FROM fan_model ORDER BY model_id ASC'
        : 'SELECT * FROM fan_model WHERE active = 1 ORDER BY model_id ASC'
    )
    .all();

  const variantRows = db
    .prepare(
      `SELECT v.*, COALESCE(sb.on_hand, 0) AS on_hand, COALESCE(sb.reserved, 0) AS reserved
       FROM fan_variant v
       LEFT JOIN stock_balance sb ON sb.sku = v.sku
       ${includeInactive ? '' : 'WHERE v.active = 1'}
       ORDER BY v.model_id ASC, v.sku ASC`
    )
    .all();

  const byModel = new Map();
  for (const v of variantRows) {
    const mid = Number(v.model_id);
    if (!byModel.has(mid)) byModel.set(mid, []);
    const onHand = Number(v.on_hand);
    const reserved = Number(v.reserved);
    byModel.get(mid).push({
      sku: v.sku,
      model_id: mid,
      options: parseJson(v.options, {}),
      price: Number(v.price),
      active: Boolean(v.active),
      on_hand: onHand,
      reserved,
      available: Math.max(0, onHand - reserved),
    });
  }

  return modelRows
    .map((m) => {
      const mid = Number(m.model_id);
      const variants = byModel.get(mid) || [];
      const activeVariants = variants.filter((v) => v.active);
      const prices = (activeVariants.length ? activeVariants : variants).map((v) => v.price);
      const minPrice = prices.length ? Math.min(...prices) : 0;
      const maxPrice = prices.length ? Math.max(...prices) : 0;
      const totalAvailable = activeVariants.reduce((sum, v) => sum + v.available, 0);
      return {
        model_id: mid,
        name: m.name,
        brand: m.brand,
        category: m.category,
        power_w: Number(m.power_w),
        blade_cm: m.blade_cm == null ? null : Number(m.blade_cm),
        speed_count: Number(m.speed_count),
        features: parseJson(m.features, {}),
        warranty_months: Number(m.warranty_months),
        image_refs: parseJson(m.image_refs, []),
        active: Boolean(m.active),
        min_price: minPrice,
        max_price: maxPrice,
        total_available: totalAvailable,
        variants,
      };
    })
    .filter((m) => includeInactive || m.variants.length > 0);
}

/**
 * C1 Search and view fans (C_CatalogueBrowseControl.searchCatalogue)
 */
export async function listFans(req, res) {
  const db = getDb();
  let models = loadModelsWithVariants(db, { includeInactive: false });

  const q = String(req.query.q || '').trim().toLowerCase();
  const categories = String(req.query.category || '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s && s !== 'All');
  const brand = String(req.query.brand || '').trim().toLowerCase();
  const maxNoise = req.query.maxNoise ? Number(req.query.maxNoise) : null;
  const minPrice = req.query.minPrice ? Number(req.query.minPrice) : null;
  const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : null;
  const sort = String(req.query.sort || 'featured');

  const allBrands = [...new Set(models.map((m) => m.brand))].sort();
  const allCategories = ['Pedestal', 'Desk', 'Wall-mounted', 'Ceiling', 'Rechargeable'];

  if (q) {
    models = models.filter((m) => {
      const hay = [
        m.name,
        m.brand,
        m.category,
        `${m.power_w}w`,
        m.blade_cm ? `${m.blade_cm}cm` : '',
        m.features?.tagline || '',
        m.features?.badge || '',
        ...m.variants.map((v) => `${v.sku} ${v.options?.finish || ''}`),
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }

  if (categories.length > 0) {
    const catSet = new Set(categories.map((c) => c.toLowerCase()));
    models = models.filter((m) => catSet.has(m.category.toLowerCase()));
  }

  if (brand) {
    models = models.filter((m) => m.brand.toLowerCase() === brand);
  }

  if (maxNoise !== null && Number.isFinite(maxNoise)) {
    models = models.filter((m) => {
      const noise = Number(m.features?.noiseMinDb ?? 999);
      return noise <= maxNoise;
    });
  }

  if (minPrice !== null && Number.isFinite(minPrice)) {
    models = models.filter((m) => m.max_price >= minPrice);
  }
  if (maxPrice !== null && Number.isFinite(maxPrice)) {
    models = models.filter((m) => m.min_price <= maxPrice);
  }

  switch (sort) {
    case 'price_asc':
      models.sort((a, b) => a.min_price - b.min_price);
      break;
    case 'price_desc':
      models.sort((a, b) => b.min_price - a.min_price);
      break;
    case 'quietest':
      models.sort((a, b) => (a.features?.noiseMinDb ?? 99) - (b.features?.noiseMinDb ?? 99));
      break;
    case 'airflow_desc':
      models.sort((a, b) => (b.features?.airflowM3Min ?? 0) - (a.features?.airflowM3Min ?? 0));
      break;
    default:
      models.sort((a, b) => a.model_id - b.model_id);
  }

  res.json({
    models,
    total: models.length,
    facets: { brands: allBrands, categories: allCategories },
  });
}

/**
 * C1 View product details (C_CatalogueBrowseControl.viewFanDetails)
 */
export async function getFanDetails(req, res) {
  const modelId = Number(req.params.modelId);
  if (!Number.isInteger(modelId) || modelId <= 0) {
    throw new AppError(400, 'Invalid fan model identifier.');
  }
  const db = getDb();
  const models = loadModelsWithVariants(db, { includeInactive: false });
  const model = models.find((m) => m.model_id === modelId);
  if (!model) {
    throw new AppError(404, 'Fan model not found or currently unavailable.', 'NOT_FOUND');
  }
  res.json({ model });
}

/**
 * C2 Compare 2 or 3 distinct active fan models (C_ComparisonControl.compareFans)
 */
export async function compareFans(req, res) {
  const raw = String(req.query.ids || '')
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);

  const uniqueIds = [...new Set(raw)];
  if (uniqueIds.length !== raw.length) {
    throw new AppError(400, 'Please select two or three distinct fan models to compare.', 'DUPLICATE_MODELS');
  }
  if (uniqueIds.length < 2 || uniqueIds.length > 3) {
    throw new AppError(400, 'Comparison requires two or three distinct, available fan models.', 'INVALID_COUNT');
  }

  const db = getDb();
  const activeModels = loadModelsWithVariants(db, { includeInactive: false });
  const selected = uniqueIds.map((id) => activeModels.find((m) => m.model_id === id)).filter(Boolean);
  if (selected.length !== uniqueIds.length) {
    throw new AppError(
      400,
      'One or more selected fan models are unavailable. Choose active models only.',
      'MODEL_UNAVAILABLE'
    );
  }

  // Highlight best-in-class metrics matching Figma Comparison table (4.4.1.5)
  const best = {
    min_price: Math.min(...selected.map((m) => m.min_price)),
    noiseMinDb: Math.min(...selected.map((m) => Number(m.features?.noiseMinDb ?? 999))),
    airflowM3Min: Math.max(...selected.map((m) => Number(m.features?.airflowM3Min ?? 0))),
    standardPowerW: Math.min(...selected.map((m) => Number(m.features?.standardPowerW ?? m.power_w))),
    batteryHours: Math.max(...selected.map((m) => Number(m.features?.batteryHours ?? 0))),
    warranty_months: Math.max(...selected.map((m) => m.warranty_months)),
  };

  res.json({ models: selected, best });
}

export async function getPublicPolicy(_req, res) {
  const policy = getActivePolicy();
  if (!policy) {
    throw new AppError(404, 'Store policy is not configured yet.');
  }
  res.json({ policy });
}

const dossierSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.'),
  name: z.string().trim().min(2, 'Please enter your name.').max(100),
});

export async function requestDossier(req, res) {
  const parsed = dossierSchema.safeParse(req.body);
  if (!parsed.success) {
    throw new AppError(400, parsed.error.issues[0].message, 'VALIDATION_ERROR');
  }
  await sendEmail({
    to: parsed.data.email.toLowerCase(),
    subject: 'ManyFans Series 04 — Architectural CAD/BIM Dossier',
    purpose: 'CatalogueDossier',
    actionUrl: '/',
    text: `Hello ${parsed.data.name},\n\nThank you for requesting the ManyFans Series 04 specification & CAD/BIM catalogue. Contact support@manyfans.vn or visit 42 Thao Dien, Thu Duc City for showroom acoustic demonstrations.\n`,
  });
  res.json({
    sent: true,
    message: `Catalogue dossier sent to ${parsed.data.email}. Check the Dev Email Inbox to inspect it.`,
  });
}
