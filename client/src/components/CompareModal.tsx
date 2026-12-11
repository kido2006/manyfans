import { useEffect, useState } from 'react';
import { X, Trash2, Plus } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import { CompareResponse } from '../types';
import { formatVnd } from '../lib/format';
import { useStore } from '../context/StoreContext';

/**
 * 4.4.1.5 Fan Comparison modal (C2) — enforces 2 or 3 distinct active fan models
 * and highlights best-in-class metrics matching Figma screenshot (5_54.png).
 */
export function CompareModal() {
  const { compareOpen, setCompareOpen, compareIds, removeCompare, clearCompare, addToCart } = useStore();
  const [data, setData] = useState<CompareResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!compareOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCompareOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compareOpen, setCompareOpen]);

  useEffect(() => {
    if (!compareOpen) return;
    if (compareIds.length < 2) {
      setData(null);
      setError('Select at least two (and up to three) distinct, available fan models to compare.');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiFetch<CompareResponse>(`/fans/compare?ids=${compareIds.join(',')}`)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) {
          setData(null);
          setError(err instanceof ApiError ? err.message : 'Unable to load comparison.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [compareOpen, compareIds]);

  if (!compareOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-[2px] p-4"
      onClick={() => setCompareOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label="Technical Specification Comparison"
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] overflow-auto rounded-3xl border border-neutral-200 bg-white p-6 sm:p-7 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold tracking-tight text-neutral-950">
              Technical Specification Comparison
            </h2>
            <p className="text-xs text-neutral-500 mt-0.5">
              Compare 2 or 3 distinct active fan models side by side (UC-C2)
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-[11px] font-semibold text-[#0066FF]">
              Highlighted = Best in class
            </span>
            {compareIds.length > 0 && (
              <button
                onClick={clearCompare}
                className="text-xs font-medium text-neutral-500 hover:text-rose-600 px-2 py-1"
              >
                Clear
              </button>
            )}
            <button
              onClick={() => setCompareOpen(false)}
              className="rounded-full p-1.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-800"
              aria-label="Close"
            >
              <X className="h-4.5 w-4.5" />
            </button>
          </div>
        </div>

        {loading && (
          <div className="py-16 text-center text-sm text-neutral-400">Loading specification matrix...</div>
        )}

        {!loading && error && (
          <div className="mt-6 rounded-2xl border border-dashed border-neutral-200 bg-neutral-50 p-10 text-center">
            <p className="text-sm font-medium text-neutral-700">{error}</p>
            <p className="mt-1 text-xs text-neutral-500">
              Currently selected: {compareIds.length} / 3 models. Use the <span className="font-mono">+ Compare</span> button on any fan card.
            </p>
            <button
              onClick={() => setCompareOpen(false)}
              className="mt-4 rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white"
            >
              Back to catalogue
            </button>
          </div>
        )}

        {!loading && data && (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-neutral-200">
                  <th className="py-3 pr-4 font-semibold text-neutral-500 w-40">Specs</th>
                  {data.models.map((m) => (
                    <th key={m.model_id} className="py-3 px-3 align-top min-w-[180px]">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-bold text-neutral-950">{m.name}</p>
                          <p className="text-[11px] font-normal text-neutral-400">{m.category}</p>
                        </div>
                        <button
                          onClick={() => removeCompare(m.model_id)}
                          className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-rose-600"
                          title="Remove from comparison"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 font-mono text-[12.5px] tabular-nums">
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Price</td>
                  {data.models.map((m) => {
                    const isBest = m.min_price === data.best.min_price;
                    return (
                      <td key={m.model_id} className={`py-3 px-3 ${isBest ? 'bg-blue-50/80 text-[#0066FF] font-bold rounded-lg' : 'text-neutral-900'}`}>
                        {formatVnd(m.min_price)}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Min noise</td>
                  {data.models.map((m) => {
                    const val = m.features?.noiseMinDb;
                    const isBest = val !== undefined && val === data.best.noiseMinDb;
                    return (
                      <td key={m.model_id} className={`py-3 px-3 ${isBest ? 'bg-blue-50/80 text-[#0066FF] font-bold' : 'text-neutral-900'}`}>
                        {val !== undefined ? `${val} dB` : '—'}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Airflow rate</td>
                  {data.models.map((m) => {
                    const val = m.features?.airflowM3Min;
                    const isBest = val !== undefined && val === data.best.airflowM3Min;
                    return (
                      <td key={m.model_id} className={`py-3 px-3 ${isBest ? 'bg-blue-50/80 text-[#0066FF] font-bold' : 'text-neutral-900'}`}>
                        {val !== undefined ? `${val} m³/min` : '—'}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Standard power</td>
                  {data.models.map((m) => {
                    const val = m.features?.standardPowerW ?? m.power_w;
                    const isBest = val === data.best.standardPowerW;
                    return (
                      <td key={m.model_id} className={`py-3 px-3 ${isBest ? 'bg-blue-50/80 text-[#0066FF] font-bold' : 'text-neutral-900'}`}>
                        {val} W <span className="text-[10.5px] text-neutral-400 font-normal">(max {m.power_w} W)</span>
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Blade / Speeds</td>
                  {data.models.map((m) => (
                    <td key={m.model_id} className="py-3 px-3 text-neutral-900">
                      {m.blade_cm ? `${m.blade_cm} cm` : '—'} · {m.speed_count} speeds
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Built-in battery</td>
                  {data.models.map((m) => {
                    const val = m.features?.batteryHours || 0;
                    const isBest = data.best.batteryHours > 0 && val === data.best.batteryHours;
                    return (
                      <td key={m.model_id} className={`py-3 px-3 ${isBest ? 'bg-blue-50/80 text-[#0066FF] font-bold' : 'text-neutral-600'}`}>
                        {val > 0 ? `${val} Hours` : 'None'}
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Warranty</td>
                  {data.models.map((m) => {
                    const isBest = m.warranty_months === data.best.warranty_months;
                    return (
                      <td key={m.model_id} className={`py-3 px-3 ${isBest ? 'bg-blue-50/80 text-[#0066FF] font-bold' : 'text-neutral-900'}`}>
                        {m.warranty_months} months
                      </td>
                    );
                  })}
                </tr>
                <tr>
                  <td className="py-3 pr-4 font-sans text-neutral-500">Availability</td>
                  {data.models.map((m) => (
                    <td key={m.model_id} className="py-3 px-3 font-sans">
                      {m.total_available > 0 ? (
                        <span className="text-emerald-600 font-medium">{m.total_available} available</span>
                      ) : (
                        <span className="text-rose-600 font-medium">Out of stock</span>
                      )}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="pt-4 pr-4" />
                  {data.models.map((m) => {
                    const firstAvail = m.variants.find((v) => v.active && v.available > 0);
                    return (
                      <td key={m.model_id} className="pt-4 px-3 font-sans">
                        <button
                          disabled={!firstAvail}
                          onClick={async () => {
                            if (!firstAvail) return;
                            const ok = await addToCart(firstAvail.sku, 1);
                            if (ok) setCompareOpen(false);
                          }}
                          className="w-full inline-flex items-center justify-center gap-1 rounded-xl bg-neutral-950 px-3 py-2 text-xs font-semibold text-white hover:bg-neutral-800 disabled:bg-neutral-300 transition"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          {firstAvail ? 'Add to cart' : 'Unavailable'}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
