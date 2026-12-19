import { useEffect, useState } from 'react';
import { LayoutDashboard, LogOut, Menu, X } from 'lucide-react';
import type { PageRoute } from '../types';
import { useAuth } from './AuthContext';
import { BrandLogo } from './BrandLogo';
import { useToast } from './ToastContext';

interface NavbarProps {
  currentPage: PageRoute;
  onNavigate: (
    page: PageRoute,
    opts?: {
      bloodGroup?: string;
      authTab?: 'login' | 'register' | 'admin';
      scrollToId?: string;
    },
  ) => void;
}

const NAV_ITEMS: Array<{ label: string; route: PageRoute; scrollToId?: string }> = [
  { label: 'Home', route: 'home' },
  { label: '3D Vault', route: 'home', scrollToId: 'blood-vault-3d' },
  { label: 'Donors', route: 'find-donors' },
  { label: 'Requests', route: 'blood-requests' },
  { label: 'Map', route: 'map-finder' },
  { label: 'Chats', route: 'messages' },
];

const MOBILE_EXTRA_ITEMS: Array<{ label: string; route: PageRoute }> = [
  { label: 'How It Works', route: 'how-it-works' },
  { label: 'About', route: 'about' },
  { label: 'Contact', route: 'contact' },
];

export function Navbar({ currentPage, onNavigate }: NavbarProps) {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleNav = (
    route: PageRoute,
    opts?: {
      bloodGroup?: string;
      authTab?: 'login' | 'register' | 'admin';
      scrollToId?: string;
    },
  ) => {
    setMobileOpen(false);
    onNavigate(route, opts);
  };

  const handleLogout = async () => {
    setMobileOpen(false);
    await logout();
    showToast('info', 'Signed out', 'You have safely signed out of DonorLoop.');
    onNavigate('home');
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-40 px-3 pt-3 sm:px-6 sm:pt-4">
      <div
        className={`pointer-events-auto mx-auto flex h-15 max-w-7xl items-center justify-between gap-4 rounded-2xl border px-4 transition-all duration-200 sm:px-5 ${
          scrolled
            ? 'border-[#F8E8DC]/18 bg-[#190D27]/88 shadow-[0_18px_42px_-16px_rgba(25,13,39,0.75)] backdrop-blur-xl'
            : 'border-[#F8E8DC]/14 bg-[#190D27]/55 shadow-[0_12px_32px_-16px_rgba(25,13,39,0.5)] backdrop-blur-lg'
        }`}
      >
        {/* Zone 1: Brand mark */}
        <button
          type="button"
          onClick={() => handleNav('home')}
          className="cursor-pointer rounded-lg py-1 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FF4D6D]"
          aria-label="DonorLoop home"
        >
          <BrandLogo size={30} inverted />
        </button>

        {/* Zone 2: Clean single-line links */}
        <nav className="hidden items-center gap-3.5 xl:gap-6 lg:flex" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const active = !item.scrollToId && currentPage === item.route;
            return (
              <button
                key={item.label}
                type="button"
                onClick={() => handleNav(item.route, item.scrollToId ? { scrollToId: item.scrollToId } : undefined)}
                className={`relative cursor-pointer whitespace-nowrap shrink-0 py-1.5 text-[13px] font-medium transition-colors ${
                  item.scrollToId
                    ? 'text-[#FF8298] hover:text-[#FFF8F4]'
                    : active
                      ? 'text-[#FFF8F4]'
                      : 'text-[#D8C7F2]/80 hover:text-[#FFF8F4]'
                }`}
              >
                {item.label}
                {active && (
                  <span className="absolute inset-x-0 -bottom-0.5 h-[2px] rounded-full bg-gradient-to-r from-[#FF4D6D] to-[#F8E8DC]" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Auth / primary action */}
        <div className="hidden items-center gap-2.5 shrink-0 lg:flex">
          {user ? (
            <>
              <button
                type="button"
                onClick={() => handleNav('dashboard')}
                className="dl-btn-primary inline-flex cursor-pointer items-center gap-2 whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-[13px] font-semibold text-white transition-all"
              >
                <LayoutDashboard className="h-3.5 w-3.5" />
                Dashboard
              </button>
              <button
                type="button"
                onClick={() => void handleLogout()}
                title={`Sign out (${user.fullName})`}
                className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap shrink-0 rounded-xl border border-[#F8E8DC]/18 bg-white/6 px-3 py-2 text-[13px] font-medium text-[#F8E8DC] transition-colors hover:bg-white/12 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => handleNav('auth', { authTab: 'login' })}
                className="cursor-pointer whitespace-nowrap shrink-0 rounded-xl px-3.5 py-2 text-[13px] font-medium text-[#F8E8DC] transition-colors hover:bg-white/10 hover:text-white"
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => handleNav('donor-register')}
                className="dl-btn-primary cursor-pointer whitespace-nowrap shrink-0 rounded-xl px-4 py-2 text-[13px] font-semibold text-white transition-all"
              >
                Become a Donor
              </button>
            </>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[#F8E8DC]/20 bg-white/5 text-[#FFF8F4] lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile Glass Drawer */}
      {mobileOpen && (
        <div className="pointer-events-auto mx-auto mt-2 max-w-7xl overflow-hidden rounded-2xl border border-[#F8E8DC]/18 bg-[#190D27]/95 p-4 shadow-2xl backdrop-blur-xl lg:hidden">
          <div className="flex flex-col gap-1">
            {[...NAV_ITEMS, ...MOBILE_EXTRA_ITEMS].map((item) => {
              const scrollId =
                'scrollToId' in item && typeof item.scrollToId === 'string'
                  ? item.scrollToId
                  : undefined;
              return (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => handleNav(item.route, scrollId ? { scrollToId: scrollId } : undefined)}
                  className={`rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-colors ${
                    scrollId
                      ? 'text-[#FF8298] hover:bg-white/8 hover:text-white'
                      : currentPage === item.route
                        ? 'bg-gradient-to-r from-[#D7193F]/30 to-transparent text-[#FFF8F4]'
                        : 'text-[#D8C7F2]/85 hover:bg-white/8 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>
          <div className="mt-4 flex flex-col gap-2 border-t border-[#F8E8DC]/12 pt-4">
            {user ? (
              <>
                <button
                  type="button"
                  onClick={() => handleNav('dashboard')}
                  className="dl-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
                >
                  <LayoutDashboard className="h-4 w-4" />
                  Dashboard ({user.role})
                </button>
                <button
                  type="button"
                  onClick={() => void handleLogout()}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#F8E8DC]/20 bg-white/5 px-4 py-2.5 text-sm font-medium text-[#F8E8DC]"
                >
                  <LogOut className="h-4 w-4" />
                  Sign out
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => handleNav('auth', { authTab: 'login' })}
                  className="rounded-xl border border-[#F8E8DC]/20 bg-white/5 px-4 py-2.5 text-sm font-medium text-[#FFF8F4]"
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => handleNav('donor-register')}
                  className="dl-btn-primary rounded-xl px-4 py-2.5 text-sm font-semibold text-white"
                >
                  Become a Donor
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
