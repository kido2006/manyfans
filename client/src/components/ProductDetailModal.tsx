import { useEffect, useState } from 'react';
import { X, Plus, Check } from 'lucide-react';
import { FanModel } from '../types';
import { formatVnd } from '../lib/format';
import { useStore } from '../context/StoreContext';

/**
 * 4.4.1.2 Product Details modal — matches Figma screenshot (5_25.png)
 */
export function ProductDetailModal({
  model,
  initialSku,
  onClose,
}: {
  model: FanModel | null;
  initialSku?: string;
  onClose: () => void;
}) {
  const { addToCart, compareIds, toggleCompare } = useStore();
  const [selectedSku, setSelectedSku] = useState<string>('');
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!model) return;
    const found = model.variants.find((v) => v.sku === initialSku && v.active);
    setSelectedSku(found?.sku || model.variants[0]?.sku || '');
  }, [model, initialSku]);

  useEffect(() => {
    if (!model) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [model, onClose]);

  if (!model) return null;

  const variant = model.variants.find((v) => v.sku === selectedSku) || model.variants[0];
  const isCompared = compareIds.includes(model.model_id);
  const f = model.features || {};
  const image = model.image_refs?.[0] || '/images/fan-p1.webp';
  const available = variant?.available ?? 0;

  const handleAdd = async () => {
    if (!variant || available <= 0) return;
    setAdding(true);
    const ok = await addToCart(variant.sku, 1);
    setAdding(false);
    if (ok) onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={model.name}
    >
      <div
        className="relative w-full max-w-4xl rounded-3xl border border-neutral-200 bg-white p-5 sm:p-7 shadow-2xl grid grid-cols-1 md:grid-cols-[290px_1fr] gap-6 sm:gap-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-2 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800 transition"
          aria-label="Close"
        >
          <X className="h-4.5 w-4.5" />
        </button>

        {/* Left Product Photo */}
        <div className="flex flex-col gap-3">
          <div className="overflow-hidden rounded-2xl bg-neutral-100 aspect-[4/3] md:aspect-[4/4.3]">
            <img
              src={image}
              alt={model.name}
              className="h-full w-full object-cover"
            />
          </div>
          {model.variants.length > 1 && (
            <div className="flex flex-wrap items-center gap-2 pt-1">
              {model.variants.map((v) => {
                const active = v.sku === variant?.sku;
                return (
                  <button
                    key={v.sku}
                    onClick={() => setSelectedSku(v.sku)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11.5px] font-medium transition ${
                      active
                        ? 'border-neutral-950 bg-neutral-950 text-white'
                        : 'border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400'
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full ring-1 ring-black/15"
                      style={{ backgroundColor: v.options?.colorHex || '#cbd5e1' }}
                    />
                    {v.options?.finish || v.sku}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Specs */}
        <div className="flex flex-col justify-between pr-2">
          <div>
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wide">
              <span className="text-neutral-500">SKU: {variant?.sku}</span>
              <span className="mx-1.5 text-neutral-300">·</span>
              {available > 0 ? (
                <span className="text-emerald-600">IN STOCK ({available})</span>
              ) : (
                <span className="text-rose-600">OUT OF STOCK</span>
              )}
            </p>

            <h2 className="mt-1.5 text-2xl sm:text-[26px] font-bold tracking-tight text-neutral-950">
              {model.name}
              {f.badge ? ` — ${f.badge}` : ''}
            </h2>

            <p className="mt-2 font-mono text-2xl font-bold text-[#0066FF] tabular-nums">
              {formatVnd(variant?.price ?? model.min_price)}
            </p>

            {f.tagline && (
              <p className="mt-2 text-[13px] text-neutral-500 leading-relaxed">{f.tagline}</p>
            )}

            <dl className="mt-5 divide-y divide-neutral-100 border-t border-b border-neutral-100 text-[13px]">
              <div className="flex items-center justify-between py-2.5 gap-4">
                <dt className="text-neutral-500">Motor & Power</dt>
                <dd className="font-mono font-semibold text-neutral-900 text-right">
                  {f.motor || `Brushless DC · ${model.power_w} W`}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-4">
                <dt className="text-neutral-500">Noise / Airflow</dt>
                <dd className="font-mono font-semibold text-neutral-900 text-right">
                  {f.noiseMinDb ?? '—'} dB – {f.noiseMaxDb ?? '—'} dB · {f.airflowM3Min ?? '—'} m³/min
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-4">
                <dt className="text-neutral-500">Blade diameter</dt>
                <dd className="font-mono font-semibold text-neutral-900 text-right">
                  {model.blade_cm ? `${model.blade_cm} cm` : 'Bladeless'}
                  {f.bladeMaterial ? ` · ${f.bladeMaterial}` : ''}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-4">
                <dt className="text-neutral-500">Speeds & Features</dt>
                <dd className="font-mono font-semibold text-neutral-900 text-right">
                  {model.speed_count} speeds
                  {f.remoteControl ? ' · Remote' : ''}
                  {f.timer ? ` · ${f.timer}` : ''}
                  {f.batteryHours ? ` · ${f.batteryHours}h battery` : ''}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5 gap-4">
                <dt className="text-neutral-500">Warranty</dt>
                <dd className="font-mono font-semibold text-neutral-900 text-right">
                  {model.warranty_months} Months official · {f.replacementDays ?? 30}-day replacement
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-6 flex items-center gap-3">
            <button
              onClick={handleAdd}
              disabled={available <= 0 || adding}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-neutral-950 px-5 py-3 text-[13.5px] font-semibold text-white hover:bg-neutral-800 disabled:bg-neutral-300 transition"
            >
              <Plus className="h-4 w-4" />
              {available <= 0 ? 'Out of stock' : adding ? 'Adding...' : 'Add to cart'}
            </button>
            <button
              onClick={() => toggleCompare(model.model_id, model.name)}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-4 py-3 text-[13.5px] font-semibold transition ${
                isCompared
                  ? 'border-[#0066FF] bg-blue-50 text-[#0066FF]'
                  : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50'
              }`}
            >
              {isCompared ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {isCompared ? 'Compared' : 'Compare'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
