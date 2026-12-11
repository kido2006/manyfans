import { useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  Box,
  Layers,
  ShoppingBag,
  RotateCcw,
  Users,
  ShieldCheck,
  BarChart3,
  PanelLeftClose,
  PanelLeftOpen,
  ExternalLink,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { Logo } from '../../components/Logo';
import { useAuth } from '../../context/AuthContext';
import { useStore } from '../../context/StoreContext';

const NAV_ITEMS = [
  { to: '/admin/products', label: 'Products & SKUs', icon: Box },
  { to: '/admin/inventory', label: 'Inventory & Stock', icon: Layers },
  { to: '/admin/orders', label: 'Orders & COD', icon: ShoppingBag },
  { to: '/admin/returns', label: 'Returns & Refunds', icon: RotateCcw },
  { to: '/admin/accounts', label: 'Accounts & Roles', icon: Users },
  { to: '/admin/policies', label: 'Store Policies', icon: ShieldCheck },
  { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3 },
];

export function AdminLayout() {
  const { user, loading, logout } = useAuth();
  const { openAuth, pushToast } = useStore();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-neutral-400">
        Checking administrator session...
      </div>
    );
  }

  if (!user || user.role !== 'Administrator') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center px-4 text-center bg-neutral-50">
        <Logo admin />
        <h1 className="mt-6 text-xl font-bold text-neutral-950">Administrator access required</h1>
        <p className="mt-2 max-w-sm text-sm text-neutral-500">
          {user
            ? `You are signed in as ${user.email} (${user.role}). Sign in with an active Administrator account to open the console.`
            : 'Please sign in with an active Administrator account (e.g. khoi.nguyen@manyfans.vn).'}
        </p>
        <div className="mt-6 flex items-center gap-3">
          <button
            onClick={() => openAuth('signin', 'Sign in with an Administrator account.')}
            className="rounded-xl bg-neutral-950 px-5 py-2.5 text-sm font-semibold text-white hover:bg-neutral-800"
          >
            Sign in as Admin
          </button>
          <Link
            to="/"
            className="rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            Storefront
          </Link>
        </div>
      </div>
    );
  }

  const initials = user.display_name
    .split(/\s+/)
    .slice(-2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  const handleSignOut = async () => {
    await logout();
    pushToast('Signed out of Admin Console.', 'info');
    navigate('/');
  };

  const renderNav = (onNav?: () => void) => (
    <nav className="flex-1 px-3 py-4 space-y-1">
      {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNav}
          title={collapsed ? label : undefined}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition ${
              isActive
                ? 'bg-neutral-950 text-white shadow-xs'
                : 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-950'
            } ${collapsed ? 'justify-center px-2' : ''}`
          }
        >
          <Icon className="h-4 w-4 shrink-0" />
          {!collapsed && <span className="truncate">{label}</span>}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC]">
      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:flex flex-col border-r border-neutral-200/80 bg-white sticky top-0 h-screen transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[74px]' : 'w-[244px]'
        }`}
      >
        <div className="flex h-16 items-center justify-between px-4 border-b border-neutral-100">
          <Link to="/admin/products">
            <Logo admin compact={collapsed} />
          </Link>
          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              className="rounded-lg border border-neutral-200 p-1 text-neutral-400 hover:bg-neutral-50 hover:text-neutral-700"
              title="Collapse sidebar"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {collapsed && (
          <div className="flex justify-center pt-3">
            <button
              onClick={() => setCollapsed(false)}
              className="rounded-lg border border-neutral-200 p-1.5 text-neutral-400 hover:bg-neutral-50 hover:text-neutral-700"
              title="Expand sidebar"
            >
              <PanelLeftOpen className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {renderNav()}

        {/* Bottom links & profile card matching Figma */}
        <div className="p-3 border-t border-neutral-100 space-y-2">
          {!collapsed && (
            <Link
              to="/"
              className="flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition"
            >
              <span>View Storefront</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}

          <div
            className={`flex items-center gap-2.5 rounded-2xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 ${
              collapsed ? 'justify-center' : ''
            }`}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 font-mono text-[11px] font-bold text-[#0066FF]">
              {initials || 'AD'}
            </div>
            {!collapsed && (
              <div className="min-w-0 flex-1">
                <Link
                  to="/profile"
                  className="block truncate text-[12.5px] font-bold text-neutral-950 hover:text-[#0066FF]"
                >
                  {user.display_name}
                </Link>
                <span className="block text-[10.5px] text-neutral-400">Administrator</span>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={handleSignOut}
                className="rounded-lg p-1.5 text-neutral-400 hover:bg-white hover:text-rose-600 transition"
                title="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Main area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile header */}
        <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between border-b border-neutral-200 bg-white px-4">
          <Logo admin />
          <div className="flex items-center gap-2">
            <Link to="/" className="text-xs font-medium text-[#0066FF] px-2 py-1">
              Storefront
            </Link>
            <button
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-neutral-700 hover:bg-neutral-100"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {mobileOpen && (
          <div
            className="lg:hidden fixed inset-0 z-50 flex bg-black/35"
            onClick={() => setMobileOpen(false)}
          >
            <div
              className="w-64 bg-white h-full flex flex-col shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex h-14 items-center justify-between px-4 border-b border-neutral-100">
                <Logo admin />
                <button onClick={() => setMobileOpen(false)} className="p-1.5 text-neutral-500">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {renderNav(() => setMobileOpen(false))}
              <div className="p-3 border-t border-neutral-100">
                <button
                  onClick={handleSignOut}
                  className="w-full flex items-center justify-center gap-2 rounded-xl bg-neutral-950 py-2.5 text-xs font-semibold text-white"
                >
                  <LogOut className="h-3.5 w-3.5" /> Sign out
                </button>
              </div>
            </div>
          </div>
        )}

        <main className="flex-1 mx-auto w-full max-w-[1220px] px-4 sm:px-6 lg:px-8 pt-7 sm:pt-8 pb-20">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
