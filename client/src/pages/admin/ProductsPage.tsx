import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Download, Search, X } from 'lucide-react';
import { apiFetch, ApiError, downloadAuthorizedCsv } from '../../lib/api';
import { AuditEntry, FanCategory, FanModel } from '../../types';
import { formatDateTime, formatVnd } from '../../lib/format';
import { useStore } from '../../context/StoreContext';
import { StatusBadge } from '../../components/StatusBadge';

const CATEGORIES: FanCategory[] = ['Pedestal', 'Desk', 'Wall-mounted', 'Ceiling', 'Rechargeable'];
const PRESET_IMAGES = [
  { label: 'P1 Pedestal', url: '/images/fan-p1.webp' },
  { label: 'D2 Studio Desk', url: '/images/fan-d2.webp' },
  { label: 'B3 Cordless', url: '/images/fan-b3.webp' },
  { label: 'W4 Wall Mount', url: '/images/fan-w4.webp' },
  { label: 'C5 Aero Ceiling', url: '/images/fan-c5.webp' },
  { label: 'P2 Compact', url: '/images/fan-p2.webp' },
];

interface VariantDraft {
  sku: string;
  finish: string;
  colorHex: string;
  price: number;
  active: boolean;
  initial_stock: number;
  isExisting: boolean;
}

/**
 * 4.4.1.20 Products & SKUs + 4.4.1.21 Fan Model and SKU Editor (UC-A1)
 */
export function ProductsPage() {
  const { pushToast } = useStore();
  const [models, setModels] = useState<FanModel[]>([]);
  const [auditLog, setAuditLog] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');

  // Editor modal state
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [name, setName] = useState('');
  const [brand, setBrand] = useState('ManyFans');
  const [category, setCategory] = useState<FanCategory>('Pedestal');
  const [warranty, setWarranty] = useState(24);
  const [powerW, setPowerW] = useState(45);
  const [bladeCm, setBladeCm] = useState<string>('40');
  const [speedCount, setSpeedCount] = useState(8);
  const [noiseMin, setNoiseMin] = useState(14);
  const [noiseMax, setNoiseMax] = useState(42);
  const [airflow, setAirflow] = useState(52);
  const [stdPower, setStdPower] = useState(4.2);
  const [batteryHrs, setBatteryHrs] = useState<string>('');
  const [tagline, setTagline] = useState('');
  const [badge, setBadge] = useState('');
  const [motor, setMotor] = useState('Brushless DC');
  const [bladeMat, setBladeMat] = useState('Anodized 6061 Aluminum');
  const [remote, setRemote] = useState(true);
  const [timer, setTimer] = useState('12h Timer');
  const [imageUrl, setImageUrl] = useState('/images/fan-p1.webp');
  const [modelActive, setModelActive] = useState(true);
  const [changeNote, setChangeNote] = useState('');
  const [variants, setVariants] = useState<VariantDraft[]>([]);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ models: FanModel[]; auditLog: AuditEntry[] }>('/admin/catalogue');
      setModels(res.models);
      setAuditLog(res.auditLog);
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to load catalogue.', 'error');
    } finally {
      setLoading(false);
    }
  }, [pushToast]);

  useEffect(() => {
    load();
  }, [load]);

  const flatRows = useMemo(() => {
    const rows: Array<{ model: FanModel; variant: FanModel['variants'][number] }> = [];
    for (const m of models) {
      for (const v of m.variants) {
        rows.push({ model: m, variant: v });
      }
    }
    return rows;
  }, [models]);

  const deactivatedCount = useMemo(
    () => flatRows.filter((r) => !r.variant.active || !r.model.active).length,
    [flatRows]
  );

  const visibleRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return flatRows.filter(({ model, variant }) => {
      const isActive = model.active && variant.active;
      if (filter === 'Deactivated' && isActive) return false;
      if (filter !== 'All' && filter !== 'Deactivated' && model.category !== filter) return false;
      if (!q) return true;
      return `${variant.sku} ${model.name} ${model.category} ${variant.options?.finish || ''}`
        .toLowerCase()
        .includes(q);
    });
  }, [flatRows, search, filter]);

  const openCreate = () => {
    setEditingId(null);
    setName('');
    setBrand('ManyFans');
    setCategory('Pedestal');
    setWarranty(24);
    setPowerW(36);
    setBladeCm('35');
    setSpeedCount(6);
    setNoiseMin(16);
    setNoiseMax(38);
    setAirflow(40);
    setStdPower(3.8);
    setBatteryHrs('');
    setTagline('');
    setBadge('New');
    setMotor('Brushless DC · 3.8 W – 36 W');
    setBladeMat('Anodized Aluminum');
    setRemote(true);
    setTimer('12h Timer');
    setImageUrl('/images/fan-p1.webp');
    setModelActive(true);
    setChangeNote('');
    setVariants([
      {
        sku: 'MF-NEW-SLV',
        finish: 'Anodized Silver',
        colorHex: '#CBD5E1',
        price: 5900000,
        active: true,
        initial_stock: 10,
        isExisting: false,
      },
    ]);
    setEditorOpen(true);
  };

  const openEdit = (m: FanModel) => {
    setEditingId(m.model_id);
    setName(m.name);
    setBrand(m.brand);
    setCategory(m.category);
    setWarranty(m.warranty_months);
    setPowerW(m.power_w);
    setBladeCm(m.blade_cm == null ? '' : String(m.blade_cm));
    setSpeedCount(m.speed_count);
    setNoiseMin(Number(m.features?.noiseMinDb ?? 15));
    setNoiseMax(Number(m.features?.noiseMaxDb ?? 38));
    setAirflow(Number(m.features?.airflowM3Min ?? 35));
    setStdPower(Number(m.features?.standardPowerW ?? 4));
    setBatteryHrs(m.features?.batteryHours ? String(m.features.batteryHours) : '');
    setTagline(m.features?.tagline || '');
    setBadge(m.features?.badge || '');
    setMotor(m.features?.motor || '');
    setBladeMat(m.features?.bladeMaterial || '');
    setRemote(Boolean(m.features?.remoteControl));
    setTimer(m.features?.timer || '');
    setImageUrl(m.image_refs?.[0] || '/images/fan-p1.webp');
    setModelActive(m.active);
    setChangeNote('');
    setVariants(
      m.variants.map((v) => ({
        sku: v.sku,
        finish: v.options?.finish || 'Standard',
        colorHex: v.options?.colorHex || '#CBD5E1',
        price: v.price,
        active: v.active,
        initial_stock: 0,
        isExisting: true,
      }))
    );
    setEditorOpen(true);
  };

  const handleSaveModel = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name,
        brand,
        category,
        power_w: Number(powerW),
        blade_cm: bladeCm.trim() === '' ? null : Number(bladeCm),
        speed_count: Number(speedCount),
        warranty_months: Number(warranty),
        image_url: imageUrl,
        active: modelActive,
        note: changeNote.trim() || undefined,
        features: {
          tagline,
          badge,
          motor,
          noiseMinDb: Number(noiseMin),
          noiseMaxDb: Number(noiseMax),
          airflowM3Min: Number(airflow),
          standardPowerW: Number(stdPower),
          batteryHours: batteryHrs.trim() === '' ? null : Number(batteryHrs),
          bladeMaterial: bladeMat,
          remoteControl: remote,
          timer,
          builtInBattery: batteryHrs.trim() !== '' && Number(batteryHrs) > 0,
          replacementDays: 30,
        },
        variants: variants.map((v) => ({
          sku: v.sku.trim().toUpperCase(),
          finish: v.finish.trim(),
          colorHex: v.colorHex,
          price: Math.round(Number(v.price)),
          active: v.active,
          ...(v.isExisting ? {} : { initial_stock: Math.max(0, Math.round(Number(v.initial_stock || 0))) }),
        })),
      };

      const res = editingId
        ? await apiFetch<{ message: string }>(`/admin/models/${editingId}`, {
            method: 'PUT',
            body: JSON.stringify(payload),
          })
        : await apiFetch<{ message: string }>('/admin/models', {
            method: 'POST',
            body: JSON.stringify(payload),
          });

      pushToast(res.message, 'success');
      setEditorOpen(false);
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to save fan model.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSku = async (sku: string, nextActive: boolean) => {
    try {
      const res = await apiFetch<{ message: string }>(
        `/admin/variants/${encodeURIComponent(sku)}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ active: nextActive }),
        }
      );
      pushToast(res.message, 'success');
      await load();
    } catch (err) {
      pushToast(err instanceof ApiError ? err.message : 'Unable to update SKU status.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header matching Figma 3_6.png */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#0066FF]">
            A1 · PRODUCT CATALOGUE
          </p>
          <h1 className="mt-1 text-2xl sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
            Products &amp; SKUs
          </h1>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => downloadAuthorizedCsv('/admin/catalogue/export', 'manyfans-catalogue.csv')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-[13px] font-semibold text-neutral-800 hover:bg-neutral-50 transition"
          >
            <Download className="h-3.5 w-3.5" />
            Export catalogue
          </button>
          <button
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-neutral-800 transition"
          >
            <Plus className="h-4 w-4" />
            Add fan model
          </button>
        </div>
      </div>

      {/* Filter & Search bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by SKU, fan model, category..."
            className="w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3 py-2 text-[13px] focus:border-[#0066FF] focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 md:pb-0">
          {[
            { key: 'All', label: `All SKUs (${flatRows.length})` },
            ...CATEGORIES.map((c) => ({ key: c, label: c })),
            { key: 'Deactivated', label: `Deactivated (${deactivatedCount})` },
          ].map((pill) => {
            const active = filter === pill.key;
            const isDeact = pill.key === 'Deactivated';
            return (
              <button
                key={pill.key}
                onClick={() => setFilter(pill.key)}
                className={`whitespace-nowrap rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? isDeact
                      ? 'bg-rose-600 text-white'
                      : 'bg-neutral-950 text-white'
                    : isDeact
                    ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                    : 'bg-white border border-neutral-200 text-neutral-600 hover:bg-neutral-50'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* SKU Table */}
      <div className="overflow-x-auto rounded-2xl border border-neutral-200 bg-white shadow-2xs">
        <table className="w-full text-left text-[13px]">
          <thead>
            <tr className="border-b border-neutral-100 bg-neutral-50/70 text-[11.5px] font-semibold text-neutral-500">
              <th className="px-5 py-3.5">SKU</th>
              <th className="px-4 py-3.5">Fan Model &amp; Finish</th>
              <th className="px-4 py-3.5">Category</th>
              <th className="px-4 py-3.5">Power</th>
              <th className="px-4 py-3.5 text-right">Price</th>
              <th className="px-4 py-3.5">Status</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {loading ? (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-neutral-400">
                  Loading catalogue...
                </td>
              </tr>
            ) : visibleRows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-12 text-center text-neutral-400">
                  No matching SKUs found.
                </td>
              </tr>
            ) : (
              visibleRows.map(({ model, variant }) => {
                const isActive = model.active && variant.active;
                return (
                  <tr key={variant.sku} className="hover:bg-neutral-50/70 transition">
                    <td className="px-5 py-3.5 font-mono text-[12.5px] font-bold text-[#0066FF] whitespace-nowrap">
                      {variant.sku}
                    </td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-neutral-950">{model.name}</p>
                      <p className="text-[11.5px] text-neutral-400 flex items-center gap-1.5">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-black/15"
                          style={{ backgroundColor: variant.options?.colorHex || '#cbd5e1' }}
                        />
                        {variant.options?.finish || 'Standard'}
                      </p>
                    </td>
                    <td className="px-4 py-3.5 text-neutral-500">{model.category}</td>
                    <td className="px-4 py-3.5 font-mono text-xs text-neutral-700">{model.power_w}W</td>
                    <td className="px-4 py-3.5 text-right font-mono font-bold text-neutral-950 tabular-nums whitespace-nowrap">
                      {formatVnd(variant.price)}
                    </td>
                    <td className="px-4 py-3.5">
                      <StatusBadge label={isActive ? 'Active' : 'Deactivated'} />
                    </td>
                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          onClick={() => openEdit(model)}
                          className="rounded-lg border border-neutral-200 bg-white px-2.5 py-1 text-xs font-semibold text-neutral-800 hover:bg-neutral-50"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleToggleSku(variant.sku, !variant.active)}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            variant.active
                              ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                              : 'border-neutral-200 text-neutral-700 hover:bg-neutral-50'
                          }`}
                        >
                          {variant.active ? 'Deactivate' : 'Reactivate'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Price & Status Audit Log */}
      <div className="rounded-2xl border border-neutral-200 bg-white p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h2 className="text-[15px] font-bold text-neutral-950">Price &amp; Status Audit Log</h2>
          <span className="rounded-full bg-blue-50 px-3 py-0.5 text-[11px] font-semibold text-[#0066FF]">
            History preserved · Soft-deactivate only
          </span>
        </div>
        <div className="space-y-2">
          {auditLog.slice(0, 10).map((a) => {
            const skuLabel = a.source_ref.replace(/^(SKU:|MODEL:)/, '');
            const oldPrice = a.old_value?.price as number | undefined;
            const newPrice = a.new_value?.price as number | undefined;
            const oldAct = a.old_value?.active as boolean | undefined;
            const newAct = a.new_value?.active as boolean | undefined;
            const note = String(a.new_value?.note || '');
            return (
              <div
                key={a.audit_id}
                className="grid grid-cols-1 md:grid-cols-[140px_115px_220px_160px_1fr] items-center gap-2 rounded-xl bg-neutral-50 px-3.5 py-2.5 text-xs"
              >
                <span className="font-mono text-[11px] text-neutral-400">
                  {formatDateTime(a.event_at)}
                </span>
                <span className="font-mono font-bold text-[#0066FF]">{skuLabel}</span>
                <span className="font-mono font-semibold text-neutral-900">
                  {a.action === 'PriceChanged' && oldPrice !== undefined && newPrice !== undefined
                    ? `${formatVnd(oldPrice)} → ${formatVnd(newPrice)}`
                    : a.action === 'StatusChanged' && oldAct !== undefined && newAct !== undefined
                    ? `${oldAct ? 'Active' : 'Deactivated'} → ${newAct ? 'Active' : 'Deactivated'}`
                    : a.action}
                </span>
                <span className="text-neutral-500 truncate">Admin · {a.actor_name}</span>
                <span className="text-neutral-500 truncate">{note || '—'}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* 4.4.1.21 FAN MODEL & SKU EDITOR MODAL */}
      {editorOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[2px] p-4"
          onClick={() => setEditorOpen(false)}
        >
          <form
            onSubmit={handleSaveModel}
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-5xl max-h-[92vh] overflow-y-auto rounded-3xl border border-neutral-200 bg-white p-6 sm:p-7 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100"
            >
              <X className="h-4.5 w-4.5" />
            </button>

            <div className="flex flex-wrap items-center gap-2.5 pr-10">
              <span className="rounded-md bg-blue-50 px-2 py-0.5 font-mono text-[10px] font-bold text-[#0066FF]">
                A1 · ADD / EDIT FAN MODEL
              </span>
              <h2 className="text-lg sm:text-xl font-bold text-neutral-950">
                {editingId ? `Edit Fan Model & SKU Variants — ${name}` : 'Add New Fan Model & SKUs'}
              </h2>
              <StatusBadge label={modelActive ? 'Active' : 'Deactivated'} />
            </div>

            <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Model Specs */}
              <div className="lg:col-span-5 space-y-3.5 text-xs">
                <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-neutral-400">
                  1. Model Details &amp; Technical Specifications
                </p>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-neutral-600 mb-1">Model Name *</label>
                    <input
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 px-2.5 py-2 focus:border-[#0066FF] focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Brand *</label>
                    <input
                      required
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 px-2.5 py-2 focus:border-[#0066FF] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-neutral-600 mb-1">Category *</label>
                    <select
                      value={category}
                      onChange={(e) => setCategory(e.target.value as FanCategory)}
                      className="w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-2 focus:border-[#0066FF] focus:outline-none"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c} value={c}>{c}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Warranty (months) *</label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={warranty}
                      onChange={(e) => setWarranty(Number(e.target.value))}
                      className="w-full rounded-lg border border-neutral-200 px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block text-neutral-600 mb-1">Power (W)</label>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      required
                      value={powerW}
                      onChange={(e) => setPowerW(Number(e.target.value))}
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Blade (cm)</label>
                    <input
                      type="number"
                      min={1}
                      step="0.5"
                      value={bladeCm}
                      onChange={(e) => setBladeCm(e.target.value)}
                      placeholder="—"
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Speeds</label>
                    <input
                      type="number"
                      min={1}
                      required
                      value={speedCount}
                      onChange={(e) => setSpeedCount(Number(e.target.value))}
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Airflow</label>
                    <input
                      type="number"
                      min={1}
                      value={airflow}
                      onChange={(e) => setAirflow(Number(e.target.value))}
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2">
                  <div>
                    <label className="block text-neutral-600 mb-1">Min dB</label>
                    <input
                      type="number"
                      value={noiseMin}
                      onChange={(e) => setNoiseMin(Number(e.target.value))}
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Max dB</label>
                    <input
                      type="number"
                      value={noiseMax}
                      onChange={(e) => setNoiseMax(Number(e.target.value))}
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Std W</label>
                    <input
                      type="number"
                      step="0.1"
                      value={stdPower}
                      onChange={(e) => setStdPower(Number(e.target.value))}
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Batt (hrs)</label>
                    <input
                      type="number"
                      min={0}
                      value={batteryHrs}
                      onChange={(e) => setBatteryHrs(e.target.value)}
                      placeholder="None"
                      className="w-full rounded-lg border border-neutral-200 px-2 py-1.5 font-mono"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-neutral-600 mb-1">Photo</label>
                    <select
                      value={imageUrl}
                      onChange={(e) => setImageUrl(e.target.value)}
                      className="w-full rounded-lg border border-neutral-200 bg-white px-2.5 py-2"
                    >
                      {PRESET_IMAGES.map((img) => (
                        <option key={img.url} value={img.url}>{img.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-neutral-600 mb-1">Badge</label>
                    <input
                      value={badge}
                      onChange={(e) => setBadge(e.target.value)}
                      placeholder="Flagship / Ultra Quiet"
                      className="w-full rounded-lg border border-neutral-200 px-2.5 py-2"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-neutral-600 mb-1">Short tagline</label>
                  <input
                    value={tagline}
                    onChange={(e) => setTagline(e.target.value)}
                    placeholder="Concise architectural summary..."
                    className="w-full rounded-lg border border-neutral-200 px-2.5 py-2"
                  />
                </div>

                <div className="flex items-center gap-4 pt-1">
                  <label className="inline-flex items-center gap-1.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={remote}
                      onChange={(e) => setRemote(e.target.checked)}
                      className="accent-neutral-950"
                    />
                    Remote control
                  </label>
                  <input
                    value={timer}
                    onChange={(e) => setTimer(e.target.value)}
                    placeholder="Timer (e.g. 12h Timer)"
                    className="flex-1 rounded-lg border border-neutral-200 px-2.5 py-1"
                  />
                </div>
              </div>

              {/* Right: SKU Variants Table */}
              <div className="lg:col-span-7 flex flex-col justify-between text-xs">
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-neutral-400">
                      2. Saleable SKU Variants (Unique SKU Codes)
                    </p>
                    <button
                      type="button"
                      onClick={() =>
                        setVariants((prev) => [
                          ...prev,
                          {
                            sku: `MF-VAR-${prev.length + 1}`,
                            finish: 'New Finish',
                            colorHex: '#64748B',
                            price: prev[0]?.price || 5000000,
                            active: true,
                            initial_stock: 0,
                            isExisting: false,
                          },
                        ])
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 font-semibold text-[#0066FF] hover:bg-blue-100"
                    >
                      <Plus className="h-3 w-3" /> Add SKU variant
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {variants.map((v, idx) => (
                      <div
                        key={idx}
                        className="grid grid-cols-12 gap-2 items-center rounded-xl border border-neutral-200 p-2.5 bg-neutral-50/50"
                      >
                        <div className="col-span-3">
                          <label className="text-[10px] text-neutral-400 block">SKU Code</label>
                          <input
                            required
                            disabled={v.isExisting}
                            value={v.sku}
                            onChange={(e) =>
                              setVariants((p) =>
                                p.map((x, i) => (i === idx ? { ...x, sku: e.target.value.toUpperCase() } : x))
                              )
                            }
                            className="w-full rounded-md border border-neutral-200 bg-white px-2 py-1 font-mono text-[11px] font-bold disabled:bg-neutral-100"
                          />
                        </div>
                        <div className="col-span-3">
                          <label className="text-[10px] text-neutral-400 block">Finish</label>
                          <div className="flex items-center gap-1">
                            <input
                              type="color"
                              value={v.colorHex}
                              onChange={(e) =>
                                setVariants((p) =>
                                  p.map((x, i) => (i === idx ? { ...x, colorHex: e.target.value } : x))
                                )
                              }
                              className="h-6 w-6 rounded border-0 p-0 cursor-pointer shrink-0"
                            />
                            <input
                              required
                              value={v.finish}
                              onChange={(e) =>
                                setVariants((p) =>
                                  p.map((x, i) => (i === idx ? { ...x, finish: e.target.value } : x))
                                )
                              }
                              className="w-full rounded-md border border-neutral-200 bg-white px-2 py-1 text-[11px]"
                            />
                          </div>
                        </div>
                        <div className="col-span-3">
                          <label className="text-[10px] text-neutral-400 block">Price (VND)</label>
                          <input
                            type="number"
                            min={0}
                            step={10000}
                            required
                            value={v.price}
                            onChange={(e) =>
                              setVariants((p) =>
                                p.map((x, i) => (i === idx ? { ...x, price: Number(e.target.value) } : x))
                              )
                            }
                            className="w-full rounded-md border border-neutral-200 bg-white px-2 py-1 font-mono text-[11px]"
                          />
                        </div>
                        <div className="col-span-1">
                          {!v.isExisting ? (
                            <>
                              <label className="text-[10px] text-neutral-400 block">Init</label>
                              <input
                                type="number"
                                min={0}
                                value={v.initial_stock}
                                onChange={(e) =>
                                  setVariants((p) =>
                                    p.map((x, i) =>
                                      i === idx ? { ...x, initial_stock: Number(e.target.value) } : x
                                    )
                                  )
                                }
                                className="w-full rounded-md border border-neutral-200 bg-white px-1 py-1 font-mono text-[11px]"
                              />
                            </>
                          ) : (
                            <span className="block pt-3 text-center">
                              <span
                                className={`inline-block h-2 w-2 rounded-full ${
                                  v.active ? 'bg-emerald-500' : 'bg-rose-400'
                                }`}
                              />
                            </span>
                          )}
                        </div>
                        <div className="col-span-2 flex justify-end pt-3">
                          {v.isExisting ? (
                            <button
                              type="button"
                              onClick={() =>
                                setVariants((p) =>
                                  p.map((x, i) => (i === idx ? { ...x, active: !x.active } : x))
                                )
                              }
                              className={`text-[11px] font-semibold ${
                                v.active ? 'text-rose-600 hover:underline' : 'text-[#0066FF] hover:underline'
                              }`}
                            >
                              {v.active ? 'Deactivate' : 'Reactivate'}
                            </button>
                          ) : (
                            variants.length > 1 && (
                              <button
                                type="button"
                                onClick={() => setVariants((p) => p.filter((_, i) => i !== idx))}
                                className="text-[11px] font-semibold text-neutral-400 hover:text-rose-600"
                              >
                                Remove
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-3">
                    <label className="block text-neutral-600 mb-1">Audit note (logged on price/status change)</label>
                    <input
                      value={changeNote}
                      onChange={(e) => setChangeNote(e.target.value)}
                      placeholder="e.g. Seasonal retail price revision"
                      className="w-full rounded-lg border border-neutral-200 px-3 py-1.5 text-xs focus:border-[#0066FF] focus:outline-none"
                    />
                  </div>

                  <div className="mt-3 rounded-xl border border-blue-100 bg-blue-50/70 px-3.5 py-2.5 text-[11.5px] text-[#0066FF]">
                    <strong>Audit Rule (A1):</strong> Price and status edits are automatically logged in the Price &amp; Status Audit Log. Existing SKUs are soft-deactivated to preserve past order history.
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4">
              {editingId ? (
                <button
                  type="button"
                  onClick={() => setModelActive((v) => !v)}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${
                    modelActive
                      ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                      : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                  }`}
                >
                  {modelActive ? 'Deactivate model' : 'Reactivate model'}
                </button>
              ) : (
                <div />
              )}

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setEditorOpen(false)}
                  className="rounded-xl border border-neutral-200 px-4 py-2 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-neutral-950 px-5 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save model & SKUs'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
