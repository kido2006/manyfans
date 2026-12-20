import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plus, Check, SlidersHorizontal, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { FanModel } from '../types';
import { formatVnd } from '../lib/format';
import { useStore } from '../context/StoreContext';
import { useAuth } from '../context/AuthContext';
import { useLang } from '../context/LangContext';
import { ProductDetailModal } from '../components/ProductDetailModal';
import { FilterDrawer, TechnicalFilterValues } from '../components/FilterDrawer';
import { DossierModal } from '../components/DossierModal';

const CATEGORY_TABS = ['All', 'Pedestal', 'Desk', 'Wall-mounted', 'Ceiling', 'Rechargeable'];

const DEFAULT_FILTERS: TechnicalFilterValues = {
  categories: [],
  maxNoise: null,
  minPrice: 0,
  maxPrice: 20000000,
};

const REVIEWS = [
  {
    metric: 'MEASURED: 14.4 dB · 24 m² BEDROOM',
    quote:
      '“Virtually inaudible motor on levels 1–3. The anodized aluminum finish blends seamlessly into minimalist interiors.”',
    author: 'Arch. Minh Quan · Thao Dien, HCMC',
  },
  {
    metric: 'POWER DRAW: 4.1 W · 10 HRS CONTINUOUS',
    quote:
      '“Paired with 27°C AC, ManyFans P1 cools the room evenly in minutes while visibly cutting monthly electricity bills.”',
    author: 'Hoang Anh · MEP Engineer, Hanoi',
  },
  {
    metric: 'MEASURED BATTERY: 22.5 HRS · SPEED 2',
    quote:
      '“The B3 Cordless is effortless to carry out to the balcony for reading or as summer outage backup.”',
    author: 'Thu Ha · Creative Director, Da Nang',
  },
];

/**
 * 4.4.1.1 Homepage and Fan Catalogue + 4.4.1.4 Mobile Storefront (sticky bottom bar)
 */
export function HomePage() {
  const { user } = useAuth();
  const { policy, compareIds, toggleCompare, addToCart, openAuth } = useStore();
  const { t } = useLang();

  const [models, setModels] = useState<FanModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [slowWake, setSlowWake] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [activeTab, setActiveTab] = useState('All');
  const [sort, setSort] = useState('featured');
  const [filters, setFilters] = useState<TechnicalFilterValues>(DEFAULT_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [dossierOpen, setDossierOpen] = useState(false);

  // Per-card selected finish SKU
  const [cardSkus, setCardSkus] = useState<Record<number, string>>({});
  const [detailModel, setDetailModel] = useState<FanModel | null>(null);
  const [detailSku, setDetailSku] = useState<string | undefined>(undefined);

  const loadFans = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const wakeTimer = setTimeout(() => setSlowWake(true), 3500);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('q', search.trim());
      const cats =
        filters.categories.length > 0
          ? filters.categories
          : activeTab !== 'All'
          ? [activeTab]
          : [];
      if (cats.length > 0) params.set('category', cats.join(','));
      if (filters.maxNoise !== null) params.set('maxNoise', String(filters.maxNoise));
      if (filters.minPrice > 0) params.set('minPrice', String(filters.minPrice));
      if (filters.maxPrice < 20000000) params.set('maxPrice', String(filters.maxPrice));
      if (sort !== 'featured') params.set('sort', sort);

      const res = await apiFetch<{ models: FanModel[] }>(`/fans?${params.toString()}`);
      setModels(res.models);
      setCardSkus((prev) => {
        const next = { ...prev };
        for (const m of res.models) {
          if (!next[m.model_id] || !m.variants.some((v) => v.sku === next[m.model_id])) {
            next[m.model_id] = m.variants[0]?.sku || '';
          }
        }
        return next;
      });
    } catch {
      setLoadError('Unable to reach the ManyFans API server. If hosted on a free tier, it may still be waking up.');
    } finally {
      clearTimeout(wakeTimer);
      setSlowWake(false);
      setLoading(false);
    }
  }, [search, activeTab, sort, filters]);

  useEffect(() => {
    const timer = setTimeout(loadFans, search ? 200 : 0);
    return () => clearTimeout(timer);
  }, [loadFans, search]);

  const activeFilterCount = useMemo(() => {
    let c = 0;
    if (filters.categories.length > 0) c += 1;
    if (filters.maxNoise !== null) c += 1;
    if (filters.minPrice > 0 || filters.maxPrice < 20000000) c += 1;
    return c;
  }, [filters]);

  const flagship = useMemo(
    () => models.find((m) => m.name.includes('P1')) || models[0] || null,
    [models]
  );

  const openFlagship = async () => {
    if (flagship) {
      setDetailModel(flagship);
      setDetailSku(flagship.variants[0]?.sku);
      return;
    }
    try {
      const res = await apiFetch<{ model: FanModel }>('/fans/1');
      setDetailModel(res.model);
      setDetailSku(res.model.variants[0]?.sku);
    } catch {
      document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const resetAll = () => {
    setSearch('');
    setActiveTab('All');
    setSort('featured');
    setFilters(DEFAULT_FILTERS);
  };

  const returnDays = policy?.return_days ?? 7;

  return (
    <div className="pb-20 sm:pb-0">
      {/* HERO SECTION */}
      <section className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 pt-10 sm:pt-16 pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-6">
            <span className="inline-flex items-center rounded-full border border-blue-200/80 bg-blue-50/70 px-3.5 py-1 font-mono text-[11px] font-medium text-[#0066FF]">
              {t('heroBadge')}
            </span>

            <h1 className="mt-6 text-[40px] sm:text-[54px] lg:text-[60px] font-extrabold tracking-[-0.035em] leading-[1.06] text-neutral-950">
              {t('heroTitle1')}
              <br />
              {t('heroTitle2')}
            </h1>

            <p className="mt-5 max-w-[500px] text-[15px] sm:text-[16px] leading-relaxed text-neutral-500">
              {t('heroSub')}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-4">
              <button
                onClick={() =>
                  document.getElementById('collection')?.scrollIntoView({ behavior: 'smooth' })
                }
                className="inline-flex items-center gap-2 rounded-xl bg-neutral-950 px-6 py-3.5 text-[13.5px] font-semibold text-white shadow-sm hover:bg-neutral-800 transition"
              >
                {t('heroExplore')}
                <ArrowRight className="h-4 w-4" />
              </button>
              <button
                onClick={openFlagship}
                className="text-[13.5px] font-semibold text-neutral-900 underline decoration-neutral-400 underline-offset-4 hover:decoration-neutral-950 transition"
              >
                {t('heroFlagship')} ({formatVnd(flagship?.min_price ?? 8900000)})
              </button>
            </div>

            <p className="mt-7 font-mono text-[11.5px] text-neutral-500 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{t('heroNoteShipping')}</span>
              <span className="text-neutral-300">·</span>
              <span>
                {returnDays}-day {t('heroNoteReturns')}
              </span>
              <span className="text-neutral-300">·</span>
              <span>{t('heroNoteWarranty')}</span>
            </p>
          </div>

          <div className="lg:col-span-6">
            <div className="relative overflow-hidden rounded-3xl bg-neutral-100 shadow-sm ring-1 ring-black/5 aspect-[4/3]">
              <img
                src="/images/hero-p1.webp"
                alt="ManyFans P1 Pedestal in minimalist architectural living room"
                className="h-full w-full object-cover"
              />
              <span className="absolute left-4 top-4 rounded-full bg-white/95 backdrop-blur-sm px-3.5 py-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-neutral-900 shadow-xs">
                MANYFANS P1 · ANODIZED 6061 ALUMINUM
              </span>
            </div>
          </div>
        </div>

        {/* 4-Metric Spec Strip */}
        <div className="mt-12 rounded-2xl border border-neutral-200/80 bg-white px-6 sm:px-10 py-7 shadow-[0_8px_30px_rgb(0,0,0,0.03)] grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
          <div>
            <p className="font-mono text-[26px] sm:text-[30px] font-bold tracking-tight text-neutral-950 tabular-nums">
              14 dB
            </p>
            <p className="mt-1 text-[13px] font-semibold text-neutral-800">{t('statNoiseTitle')}</p>
            <p className="text-[11.5px] text-neutral-400">{t('statNoiseSub')}</p>
          </div>
          <div>
            <p className="font-mono text-[26px] sm:text-[30px] font-bold tracking-tight text-neutral-950 tabular-nums">
              52 m³/min
            </p>
            <p className="mt-1 text-[13px] font-semibold text-neutral-800">{t('statAirTitle')}</p>
            <p className="text-[11.5px] text-neutral-400">{t('statAirSub')}</p>
          </div>
          <div>
            <p className="font-mono text-[26px] sm:text-[30px] font-bold tracking-tight text-neutral-950 tabular-nums">
              4.2 W
            </p>
            <p className="mt-1 text-[13px] font-semibold text-neutral-800">{t('statPowerTitle')}</p>
            <p className="text-[11.5px] text-neutral-400">{t('statPowerSub')}</p>
          </div>
          <div>
            <p className="font-mono text-[26px] sm:text-[30px] font-bold tracking-tight text-neutral-950 tabular-nums">
              24 Months
            </p>
            <p className="mt-1 text-[13px] font-semibold text-neutral-800">{t('statWarrantyTitle')}</p>
            <p className="text-[11.5px] text-neutral-400">{t('statWarrantySub')}</p>
          </div>
        </div>
      </section>

      {/* 01. CURATED FAN CATALOGUE */}
      <section
        id="collection"
        className="mt-6 border-t border-neutral-100 mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-14"
      >
        <p className="font-mono text-[11.5px] font-semibold text-[#0066FF]">{t('catEyebrow')}</p>
        <h2 className="mt-1.5 text-[28px] sm:text-[34px] font-extrabold tracking-tight text-neutral-950">
          {t('catTitle')}
        </h2>

        {/* Search / Category Pills / Filters / Sort bar */}
        <div className="mt-7 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative w-full lg:w-[270px]">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('searchPlaceholder')}
              className="w-full rounded-xl border border-neutral-200 bg-white pl-9 pr-3.5 py-2 text-[13px] placeholder:text-neutral-400 focus:border-[#0066FF] focus:ring-2 focus:ring-blue-100 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
            {CATEGORY_TABS.map((cat) => {
              const selected = filters.categories.length === 0 && activeTab === cat;
              return (
                <button
                  key={cat}
                  onClick={() => {
                    setFilters((p) => ({ ...p, categories: [] }));
                    setActiveTab(cat);
                  }}
                  className={`whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition ${
                    selected
                      ? 'bg-neutral-950 text-white shadow-2xs'
                      : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => setFilterOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-[12.5px] font-semibold transition ${
                activeFilterCount > 0
                  ? 'border-[#0066FF] bg-blue-50 text-[#0066FF]'
                  : 'border-neutral-200 bg-white text-neutral-800 hover:bg-neutral-50'
              }`}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {t('filters')}
              {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
            </button>

            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              aria-label="Sort fans"
              className="rounded-xl border border-neutral-200 bg-white px-3 py-2 text-[12.5px] font-medium text-neutral-800 focus:border-[#0066FF] focus:outline-none"
            >
              <option value="featured">{t('sortFeatured')}</option>
              <option value="price_asc">{t('sortPriceAsc')}</option>
              <option value="price_desc">{t('sortPriceDesc')}</option>
              <option value="quietest">{t('sortQuietest')}</option>
              <option value="airflow_desc">{t('sortAirflow')}</option>
            </select>
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <div className="mt-8 space-y-4">
            {slowWake && (
              <div className="rounded-xl border border-blue-100 bg-blue-50/70 px-4 py-3 text-center text-xs font-medium text-[#0066FF]">
                Waking up ManyFans API server (free hosting cold start takes ~30–45 seconds on first visit)...
              </div>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-[420px] rounded-2xl border border-neutral-200/80 bg-neutral-50 animate-pulse"
                />
              ))}
            </div>
          </div>
        ) : loadError ? (
          <div className="mt-8 rounded-2xl border border-amber-200 bg-amber-50/70 py-14 text-center px-6">
            <p className="text-sm font-semibold text-amber-950">{loadError}</p>
            <button
              onClick={loadFans}
              className="mt-4 rounded-xl bg-neutral-950 px-5 py-2.5 text-xs font-semibold text-white hover:bg-neutral-800"
            >
              Retry loading catalogue
            </button>
          </div>
        ) : models.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-dashed border-neutral-200 bg-neutral-50/70 py-16 text-center px-6">
            <p className="text-sm font-semibold text-neutral-800">{t('noMatches')}</p>
            <button
              onClick={resetAll}
              className="mt-4 rounded-xl bg-neutral-950 px-4 py-2 text-xs font-semibold text-white hover:bg-neutral-800"
            >
              {t('resetFilters')}
            </button>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {models.map((m) => {
              const selectedSku = cardSkus[m.model_id] || m.variants[0]?.sku;
              const variant = m.variants.find((v) => v.sku === selectedSku) || m.variants[0];
              const isCompared = compareIds.includes(m.model_id);
              const img = m.image_refs?.[0] || '/images/fan-p1.webp';
              const available = variant?.available ?? 0;

              return (
                <article
                  key={m.model_id}
                  className="group flex flex-col rounded-2xl border border-neutral-200/90 bg-white p-4 transition hover:border-neutral-300 hover:shadow-[0_12px_30px_rgb(0,0,0,0.05)]"
                >
                  {/* Photo with interactive + Compare pill */}
                  <div className="relative overflow-hidden rounded-xl bg-neutral-100 aspect-[3/2]">
                    <img
                      src={img}
                      alt={m.name}
                      onClick={() => {
                        setDetailModel(m);
                        setDetailSku(variant?.sku);
                      }}
                      className="h-full w-full object-cover cursor-pointer transition duration-500 group-hover:scale-[1.03]"
                    />
                    <button
                      onClick={() => toggleCompare(m.model_id, m.name)}
                      className={`absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold shadow-xs transition ${
                        isCompared
                          ? 'bg-[#0066FF] text-white'
                          : 'bg-white/95 text-neutral-800 hover:bg-white'
                      }`}
                    >
                      {isCompared ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                      {isCompared ? t('compared') : t('compare')}
                    </button>
                  </div>

                  {/* Meta line */}
                  <div className="mt-4 flex items-center justify-between gap-2">
                    <span className="font-mono text-[11px] text-neutral-500">
                      {m.category} · {m.power_w} W{m.blade_cm ? ` · ${m.blade_cm} cm` : ''}
                    </span>
                    {m.features?.badge && (
                      <span className="rounded-md bg-blue-50 px-2 py-0.5 text-[10.5px] font-semibold text-[#0066FF]">
                        {m.features.badge}
                      </span>
                    )}
                  </div>

                  {/* Title & Tagline */}
                  <h3
                    onClick={() => {
                      setDetailModel(m);
                      setDetailSku(variant?.sku);
                    }}
                    className="mt-1.5 text-[17px] font-bold tracking-tight text-neutral-950 cursor-pointer hover:text-[#0066FF] transition"
                  >
                    {m.name}
                  </h3>
                  <p className="mt-1 text-[12.5px] text-neutral-500 leading-relaxed line-clamp-2 min-h-[38px]">
                    {m.features?.tagline ||
                      `${m.speed_count} speeds · ${m.warranty_months}-month warranty`}
                  </p>

                  {/* Color swatches + Price */}
                  <div className="mt-4 flex items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      {m.variants.map((v) => {
                        const active = v.sku === variant?.sku;
                        return (
                          <button
                            key={v.sku}
                            onClick={() => setCardSkus((p) => ({ ...p, [m.model_id]: v.sku }))}
                            title={`${v.options?.finish || v.sku} (${v.available} available)`}
                            className={`h-4 w-4 rounded-full transition ${
                              active
                                ? 'ring-2 ring-offset-2 ring-neutral-900'
                                : 'ring-1 ring-black/15 hover:scale-110'
                            }`}
                            style={{ backgroundColor: v.options?.colorHex || '#cbd5e1' }}
                            aria-label={v.options?.finish || v.sku}
                          />
                        );
                      })}
                      <span className="ml-1 text-[10.5px] text-neutral-400 font-mono">
                        {available > 0 ? `${available} left` : t('outOfStock')}
                      </span>
                    </div>

                    <p className="font-mono text-[15.5px] font-bold text-neutral-950 tabular-nums">
                      {formatVnd(variant?.price ?? m.min_price)}
                    </p>
                  </div>

                  {/* Actions */}
                  <div className="mt-4 flex items-center gap-2">
                    <button
                      disabled={!variant || available <= 0}
                      onClick={() => variant && addToCart(variant.sku, 1)}
                      className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-neutral-950 px-3.5 py-2.5 text-[12.5px] font-semibold text-white hover:bg-neutral-800 disabled:bg-neutral-300 transition"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      {available > 0 ? t('addToCart') : t('outOfStock')}
                    </button>
                    <button
                      onClick={() => {
                        setDetailModel(m);
                        setDetailSku(variant?.sku);
                      }}
                      className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-[12.5px] font-semibold text-neutral-800 hover:bg-neutral-50 transition"
                    >
                      {t('specs')}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 02. FIELD VERIFICATION — REVIEWS */}
      <section id="reviews" className="border-t border-neutral-200/70 bg-white">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 py-16">
          <h2 className="text-[24px] sm:text-[28px] font-extrabold tracking-tight text-neutral-950">
            {t('revTitle')}
          </h2>

          <div className="mt-8 grid grid-cols-1 md:grid-cols-3 gap-6">
            {REVIEWS.map((r) => (
              <blockquote
                key={r.author}
                className="flex flex-col justify-between rounded-2xl border border-neutral-200/80 bg-[#F9FAFB] p-6"
              >
                <div>
                  <p className="font-mono text-[10.5px] font-semibold uppercase tracking-wide text-[#0066FF]">
                    {r.metric}
                  </p>
                  <p className="mt-3 text-[14px] leading-relaxed text-neutral-800">{r.quote}</p>
                </div>
                <footer className="mt-5 text-[12px] text-neutral-500">{r.author}</footer>
              </blockquote>
            ))}
          </div>
        </div>
      </section>

      {/* 03. CAD/BIM CTA BANNER & FOOTER */}
      <footer id="contact" className="border-t border-neutral-200/70 bg-white">
        <div className="mx-auto max-w-[1240px] px-4 sm:px-6 lg:px-8 pt-12 pb-16">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-2xl bg-[#0A0A0A] px-6 sm:px-8 py-7 text-white">
            <p className="text-[16px] sm:text-[18px] font-bold tracking-tight">{t('ctaText')}</p>
            <button
              onClick={() => setDossierOpen(true)}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#0066FF] px-5 py-2.5 text-[13px] font-semibold text-white hover:bg-[#0052CC] transition"
            >
              {t('ctaBtn')}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-8 text-[12.5px] text-neutral-500">
            <div>
              <p className="font-bold text-neutral-950">
                Many<span className="text-[#0066FF]">Fans</span> {t('footerBrand')}
              </p>
              <p className="mt-1.5">{t('footerShowroom')}</p>
              <p className="mt-0.5">Hotline: 1900 6868 · support@manyfans.vn</p>
            </div>
            <div>
              <p className="font-bold text-neutral-950">{t('footerProducts')}</p>
              <p className="mt-1.5">Pedestal P1 / P2 · Studio Desk D2</p>
              <p className="mt-0.5">Cordless B3 · Wall W4 · Aero Ceiling C5</p>
            </div>
            <div>
              <p className="font-bold text-neutral-950">{t('footerPolicies')}</p>
              <p className="mt-1.5">{returnDays}-day whole-order returns from delivery</p>
              <p className="mt-0.5">
                Standard shipping {formatVnd(policy?.shipping_rules?.defaultFee ?? 35000)}
              </p>
              <p className="mt-0.5">
                {user?.role === 'Customer' ? (
                  <Link to="/orders" className="text-[#0066FF] hover:underline font-medium">
                    {t('footerTracking')} →
                  </Link>
                ) : (
                  <button
                    onClick={() => openAuth('signin', 'Sign in to track your orders.')}
                    className="text-[#0066FF] hover:underline font-medium"
                  >
                    {t('footerTracking')} →
                  </button>
                )}
              </p>
            </div>
          </div>
        </div>
      </footer>

      {/* 4.4.1.4 Mobile Storefront Sticky Bottom Bar */}
      {flagship && (
        <div className="sm:hidden fixed bottom-0 inset-x-0 z-30 border-t border-neutral-200 bg-white/95 backdrop-blur-md px-4 py-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] text-neutral-500 leading-tight">{flagship.name}</p>
            <p className="font-mono text-[15px] font-bold text-neutral-950 tabular-nums">
              {formatVnd(flagship.min_price)}
            </p>
          </div>
          <button
            onClick={() => flagship.variants[0] && addToCart(flagship.variants[0].sku, 1)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 px-5 py-2.5 text-[13px] font-semibold text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            {t('addToCart')}
          </button>
        </div>
      )}

      {/* Modals & Drawers */}
      <ProductDetailModal
        model={detailModel}
        initialSku={detailSku}
        onClose={() => setDetailModel(null)}
      />
      <FilterDrawer
        open={filterOpen}
        value={filters}
        matchCount={models.length}
        onApply={(next) => {
          setFilters(next);
          if (next.categories.length > 0) setActiveTab('All');
        }}
        onReset={resetAll}
        onClose={() => setFilterOpen(false)}
      />
      <DossierModal open={dossierOpen} onClose={() => setDossierOpen(false)} />
    </div>
  );
}
