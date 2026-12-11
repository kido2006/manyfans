import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { formatVnd } from '../lib/format';

export interface TechnicalFilterValues {
  categories: string[];
  maxNoise: number | null; // 20 = Under 20 dB, 30 = 20-30 dB, null = any
  minPrice: number;
  maxPrice: number;
}

const ALL_CATEGORIES = [
  { value: 'Pedestal', label: 'Pedestal Fan' },
  { value: 'Desk', label: 'Desk Fan' },
  { value: 'Rechargeable', label: 'Rechargeable (Cordless)' },
  { value: 'Wall-mounted', label: 'Wall-mounted Fan' },
  { value: 'Ceiling', label: 'Ceiling Fan' },
];

/**
 * 4.4.1.3 Technical Filters panel — matches Figma screenshot (5_5.png)
 */
export function FilterDrawer({
  open,
  value,
  matchCount,
  onApply,
  onReset,
  onClose,
}: {
  open: boolean;
  value: TechnicalFilterValues;
  matchCount: number;
  onApply: (next: TechnicalFilterValues) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<TechnicalFilterValues>(value);

  useEffect(() => {
    if (open) setDraft(value);
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const toggleCat = (cat: string) => {
    setDraft((prev) => ({
      ...prev,
      categories: prev.categories.includes(cat)
        ? prev.categories.filter((c) => c !== cat)
        : [...prev.categories, cat],
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center sm:justify-end bg-black/30 backdrop-blur-[2px] p-4 sm:p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Technical Filters"
    >
      <div
        className="w-full max-w-[360px] rounded-3xl border border-neutral-200 bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold tracking-tight text-neutral-950">Technical Filters</h3>
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                onReset();
                onClose();
              }}
              className="text-[13px] font-semibold text-[#0066FF] hover:underline"
            >
              Reset
            </button>
            <button
              onClick={onClose}
              className="rounded-full p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Category */}
        <div className="mt-5">
          <p className="text-[12.5px] font-semibold text-neutral-900">Fan category</p>
          <div className="mt-2.5 space-y-2">
            {ALL_CATEGORIES.map((c) => (
              <label key={c.value} className="flex items-center gap-2.5 text-[13.5px] text-neutral-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.categories.includes(c.value)}
                  onChange={() => toggleCat(c.value)}
                  className="h-4 w-4 rounded border-neutral-300 text-neutral-950 accent-neutral-950"
                />
                {c.label}
              </label>
            ))}
          </div>
        </div>

        {/* Noise Level */}
        <div className="mt-5 border-t border-neutral-100 pt-5">
          <p className="text-[12.5px] font-semibold text-neutral-900">Maximum minimum-noise level</p>
          <div className="mt-2.5 space-y-2 text-[13.5px] text-neutral-700">
            {[
              { val: null, label: 'Any noise level' },
              { val: 15, label: 'Under 15 dB (Studio Silent)' },
              { val: 18, label: 'Under 18 dB (Ultra Quiet)' },
              { val: 20, label: 'Under 20 dB (Quiet Living)' },
            ].map((opt) => (
              <label key={String(opt.val)} className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="radio"
                  name="maxNoise"
                  checked={draft.maxNoise === opt.val}
                  onChange={() => setDraft((p) => ({ ...p, maxNoise: opt.val }))}
                  className="h-4 w-4 accent-neutral-950"
                />
                {opt.label}
              </label>
            ))}
          </div>
        </div>

        {/* Price range */}
        <div className="mt-5 border-t border-neutral-100 pt-5">
          <div className="flex items-center justify-between">
            <p className="text-[12.5px] font-semibold text-neutral-900">Price range (VND)</p>
          </div>
          <p className="mt-1.5 font-mono text-[12px] font-medium text-neutral-600 tabular-nums">
            {formatVnd(draft.minPrice)} – {formatVnd(draft.maxPrice)}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">Min (VND)</label>
              <input
                type="number"
                step={500000}
                min={0}
                max={25000000}
                value={draft.minPrice}
                onChange={(e) => setDraft((p) => ({ ...p, minPrice: Math.max(0, Number(e.target.value) || 0) }))}
                className="w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 font-mono text-xs focus:border-[#0066FF] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">Max (VND)</label>
              <input
                type="number"
                step={500000}
                min={0}
                max={50000000}
                value={draft.maxPrice}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, maxPrice: Math.max(p.minPrice, Number(e.target.value) || 0) }))
                }
                className="w-full rounded-lg border border-neutral-200 px-2.5 py-1.5 font-mono text-xs focus:border-[#0066FF] focus:outline-none"
              />
            </div>
          </div>
        </div>

        <button
          onClick={() => {
            onApply(draft);
            onClose();
          }}
          className="mt-6 w-full rounded-xl bg-neutral-950 py-3 text-[13.5px] font-semibold text-white hover:bg-neutral-800 transition"
        >
          Apply filters ({matchCount} active now)
        </button>
      </div>
    </div>
  );
}
