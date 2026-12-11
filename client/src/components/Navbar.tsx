import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Menu, X, ShieldCheck, LogOut, User as UserIcon, Package } from 'lucide-react';
import { Logo } from './Logo';
import { useAuth } from '../context/AuthContext';
import { useStore } from '../context/StoreContext';
import { useLang } from '../context/LangContext';

/**
 * Sticky storefront navigation matching Figma mockup (4.4.1.1 & 4.4.1.10 Account Menu and Sign Out).
 * Note: "Engineering" link intentionally omitted per ManyFans_Design_Report_Updated.docx.
 */
export function Navbar() {
  const { user, logout } = useAuth();
  const { cart, compareIds, setCartOpen, setCompareOpen, openAuth, pushToast } = useStore();
  const { lang, setLang, t } = useLang();
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const dropRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (dropRef.current && !dropRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const scrollToSection = (id: string) => {
    setMobileOpen(false);
    if (location.pathname !== '/') {
      navigate('/');
      setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
      }, 120);
      return;
    }
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });
  };

  const handleSignOut = async () => {
    setMenuOpen(false);
    setMobileOpen(false);
    await logout();
    pushToast('You have signed out.', 'info');
    navigate('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-neutral-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-4 sm:px-6 lg:px-8">
        <Link to="/" className="shrink-0" onClick={() => setMobileOpen(false)}>
          <Logo />
        </Link>

        {/* Center nav — matches Figma: Collection | Reviews | Contact */}
        <nav className="hidden md:flex items-center gap-8 text-[13.5px] font-medium text-neutral-500">
          <button
            onClick={() => scrollToSection('collection')}
            className={`transition hover:text-neutral-950 ${
              location.pathname === '/' ? 'text-neutral-950 font-semibold' : ''
            }`}
          >
            {t('navCollection')}
          </button>
          <button
            onClick={() => scrollToSection('reviews')}
            className="transition hover:text-neutral-950"
          >
            {t('navReviews')}
          </button>
          <button
            onClick={() => scrollToSection('contact')}
            className="transition hover:text-neutral-950"
          >
            {t('navContact')}
          </button>
        </nav>

        {/* Right actions */}
        <div className="flex items-center gap-2 sm:gap-3.5">
          {/* VI | EN Toggle */}
          <div className="hidden sm:inline-flex items-center rounded-lg border border-neutral-200 bg-neutral-50 px-1 py-0.5 font-mono text-[11px]">
            <button
              onClick={() => setLang('vi')}
              className={`px-1.5 py-0.5 rounded transition ${
                lang === 'vi' ? 'bg-white font-bold text-neutral-950 shadow-2xs' : 'text-neutral-400 hover:text-neutral-700'
              }`}
            >
              VI
            </button>
            <span className="text-neutral-300 mx-0.5">|</span>
            <button
              onClick={() => setLang('en')}
              className={`px-1.5 py-0.5 rounded transition ${
                lang === 'en' ? 'bg-white font-bold text-neutral-950 shadow-2xs' : 'text-neutral-400 hover:text-neutral-700'
              }`}
            >
              EN
            </button>
          </div>

          {/* Compare (n) */}
          <button
            onClick={() => setCompareOpen(true)}
            className="hidden sm:inline-flex items-center text-[13px] font-semibold text-[#0066FF] hover:text-[#0052CC] px-1.5 py-1 rounded-md transition"
          >
            {t('navCompare')} ({compareIds.length})
          </button>

          {/* Account Menu (4.4.1.10) or Sign In trigger */}
          {user ? (
            <div className="relative" ref={dropRef}>
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-neutral-800 hover:bg-neutral-100 transition"
                aria-expanded={menuOpen}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500" />
                {t('navAccount')}
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-72 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xl shadow-black/10 z-50">
                  <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#0066FF]">
                    U3 · ACCOUNT MENU
                  </p>
                  <h3 className="mt-1.5 text-lg font-bold tracking-tight text-neutral-950">
                    {t('navAccount')}
                  </h3>
                  <p className="mt-1 text-[13px] text-neutral-500 truncate">
                    {t('signedInAs')} <span className="font-medium text-neutral-800">{user.email}</span>
                  </p>

                  <div className="mt-4 flex flex-col gap-1 border-t border-neutral-100 pt-3">
                    {user.role === 'Administrator' && (
                      <Link
                        to="/admin/products"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2 py-2 text-[13.5px] font-medium text-[#0066FF] hover:bg-blue-50 transition"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {t('navAdmin')}
                      </Link>
                    )}
                    <Link
                      to="/profile"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-2 py-2 text-[13.5px] font-medium text-[#0066FF] hover:bg-blue-50 transition"
                    >
                      <UserIcon className="h-4 w-4" />
                      {t('personalProfile')}
                    </Link>
                    {user.role === 'Customer' && (
                      <Link
                        to="/orders"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-2 py-2 text-[13.5px] font-medium text-[#0066FF] hover:bg-blue-50 transition"
                      >
                        <Package className="h-4 w-4" />
                        {t('myOrders')}
                      </Link>
                    )}
                  </div>

                  <button
                    onClick={handleSignOut}
                    className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-neutral-950 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-neutral-800 transition"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {t('signOut')}
                  </button>
                </div>
              )}
            </div>
          ) : (
            <button
              onClick={() => openAuth('signin')}
              className="hidden sm:inline-flex items-center text-[13px] font-medium text-neutral-700 hover:text-neutral-950 px-2 py-1.5 rounded-lg hover:bg-neutral-100 transition"
            >
              {t('navAccount')}
            </button>
          )}

          {/* Cart pill button matching Figma */}
          {user?.role === 'Administrator' ? (
            <Link
              to="/admin/products"
              className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-neutral-800 transition"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin
            </Link>
          ) : (
            <button
              onClick={() => {
                if (!user) {
                  openAuth('signin', 'Sign in with a customer account to view and manage your shopping cart.');
                } else {
                  setCartOpen(true);
                }
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-950 px-3.5 py-2 text-[12.5px] font-semibold text-white hover:bg-neutral-800 transition tabular-nums"
            >
              {t('navCart')} ({cart.itemCount})
            </button>
          )}

          {/* Mobile menu toggle */}
          <button
            onClick={() => setMobileOpen((v) => !v)}
            className="sm:hidden inline-flex items-center justify-center rounded-lg p-2 text-neutral-700 hover:bg-neutral-100"
            aria-label="Toggle menu"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile menu dropdown */}
      {mobileOpen && (
        <div className="sm:hidden border-t border-neutral-200 bg-white px-4 py-4 space-y-3">
          <div className="flex flex-col gap-1 text-sm font-medium">
            <button onClick={() => scrollToSection('collection')} className="text-left py-2 text-neutral-900">
              {t('navCollection')}
            </button>
            <button onClick={() => scrollToSection('reviews')} className="text-left py-2 text-neutral-600">
              {t('navReviews')}
            </button>
            <button onClick={() => scrollToSection('contact')} className="text-left py-2 text-neutral-600">
              {t('navContact')}
            </button>
            <button
              onClick={() => {
                setMobileOpen(false);
                setCompareOpen(true);
              }}
              className="text-left py-2 text-[#0066FF] font-semibold"
            >
              {t('navCompare')} ({compareIds.length})
            </button>
          </div>
          <div className="border-t border-neutral-100 pt-3 flex items-center justify-between">
            <span className="text-xs text-neutral-500">Language</span>
            <div className="inline-flex rounded-lg border border-neutral-200 p-0.5 font-mono text-xs">
              <button
                onClick={() => setLang('vi')}
                className={`px-2 py-1 rounded ${lang === 'vi' ? 'bg-neutral-900 text-white' : 'text-neutral-500'}`}
              >
                VI
              </button>
              <button
                onClick={() => setLang('en')}
                className={`px-2 py-1 rounded ${lang === 'en' ? 'bg-neutral-900 text-white' : 'text-neutral-500'}`}
              >
                EN
              </button>
            </div>
          </div>
          <div className="border-t border-neutral-100 pt-3 space-y-2">
            {user ? (
              <>
                <p className="text-xs text-neutral-500">{user.email}</p>
                <div className="flex flex-wrap gap-2">
                  {user.role === 'Administrator' && (
                    <Link
                      to="/admin/products"
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-[#0066FF]"
                    >
                      {t('navAdmin')}
                    </Link>
                  )}
                  <Link
                    to="/profile"
                    onClick={() => setMobileOpen(false)}
                    className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-800"
                  >
                    {t('personalProfile')}
                  </Link>
                  {user.role === 'Customer' && (
                    <Link
                      to="/orders"
                      onClick={() => setMobileOpen(false)}
                      className="rounded-lg border border-neutral-200 px-3 py-1.5 text-xs font-medium text-neutral-800"
                    >
                      {t('myOrders')}
                    </Link>
                  )}
                  <button
                    onClick={handleSignOut}
                    className="rounded-lg bg-neutral-950 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    {t('signOut')}
                  </button>
                </div>
              </>
            ) : (
              <button
                onClick={() => {
                  setMobileOpen(false);
                  openAuth('signin');
                }}
                className="w-full rounded-xl bg-neutral-950 py-2.5 text-sm font-semibold text-white"
              >
                {t('navSignIn')} / Register
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
