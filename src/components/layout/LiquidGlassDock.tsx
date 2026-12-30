import { motion } from 'motion/react';
import {
  BookOpenText,
  House,
  ImagesSquare,
  LockSimple,
  Moon,
  SealCheck,
  ShieldCheck,
  ShoppingBag,
  Sun,
} from '@phosphor-icons/react';
import type { AppTab, SiteSettings, ThemeMode } from '../../types/cms';

interface LiquidGlassDockProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  isAdmin: boolean;
  settings: SiteSettings;
}

const NAV_ITEMS: Array<{ id: Exclude<AppTab, 'admin'>; label: string; shortLabel: string; icon: typeof House }> = [
  { id: 'studio', label: 'Studio', shortLabel: 'Studio', icon: House },
  { id: 'gallery', label: 'Gallery', shortLabel: 'Gallery', icon: ImagesSquare },
  { id: 'sketchbook', label: 'Sketchbook', shortLabel: 'Book', icon: BookOpenText },
  { id: 'shop', label: 'Shop & Bids', shortLabel: 'Shop', icon: ShoppingBag },
  { id: 'verify', label: 'Verify COA', shortLabel: 'Verify', icon: SealCheck },
];

export function LiquidGlassDock({
  activeTab,
  onSelectTab,
  theme,
  onToggleTheme,
  isAdmin,
  settings,
}: LiquidGlassDockProps) {
  return (
    <>
      {/* Subtle Top Viewport Optical Fade Mask so scrolled text never peeks above floating pills */}
      <div
        aria-hidden="true"
        className="fixed top-0 inset-x-0 h-20 z-30 pointer-events-none"
        style={{
          background:
            'linear-gradient(180deg, var(--bg-ground) 0%, color-mix(in srgb, var(--bg-ground) 72%, transparent) 58%, transparent 100%)',
        }}
      />

      {/* Desktop Top Floating iOS Liquid Glass Bar */}
      <header className="fixed top-4 inset-x-0 z-40 px-4 sm:px-6 pointer-events-none">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          {/* Brand Pill */}
          <button
            type="button"
            onClick={() => onSelectTab('studio')}
            className="liquid-glass-pill pointer-events-auto flex items-center gap-2.5 pl-1.5 pr-4 py-1.5 min-h-[46px] cursor-pointer transition-transform duration-200 hover:-translate-y-0.5"
            aria-label={`${settings.brand_name} Studio Home`}
          >
            <span className="w-8 h-8 rounded-full overflow-hidden border border-[var(--border-hairline)] shrink-0 bg-[var(--bg-paper)]">
              <img src="./assets/brand-avatar.png" alt="" className="w-full h-full object-cover" />
            </span>
            <span className="font-semibold tracking-[0.12em] text-sm text-[var(--ink-primary)]">
              {settings.brand_name}
            </span>
          </button>

          {/* Desktop Center Navigation Pill */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 p-1.5 liquid-glass-pill pointer-events-auto"
          >
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className="relative flex items-center gap-2 px-4 min-h-[40px] rounded-full text-sm font-medium cursor-pointer transition-colors"
                  style={{
                    color: isActive ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                  }}
                >
                  {isActive && (
                    <motion.span
                      layoutId="active-glass-pill-desktop"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-full"
                      style={{ background: 'var(--pill-active-bg)' }}
                    />
                  )}
                  <Icon size={17} weight={isActive ? 'fill' : 'regular'} className="relative z-10" aria-hidden="true" />
                  <span className="relative z-10">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Right Controls: Theme Switch + Owner Admin */}
          <div className="liquid-glass-pill pointer-events-auto flex items-center gap-1 p-1.5">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark charcoal glass mode' : 'Switch to light vellum glass mode'}
              title={theme === 'light' ? 'Dark Charcoal Glass' : 'Light Vellum Glass'}
              className="flex items-center justify-center w-10 h-10 rounded-full text-[var(--ink-primary)] hover:bg-[var(--accent-gold-soft)] transition-colors cursor-pointer"
            >
              {theme === 'light' ? <Moon size={18} weight="regular" /> : <Sun size={18} weight="regular" />}
            </button>

            <button
              type="button"
              onClick={() => onSelectTab('admin')}
              aria-label="Owner Super Admin CMS"
              aria-current={activeTab === 'admin' ? 'page' : undefined}
              title={isAdmin ? 'Super Admin CMS (Signed In)' : 'Owner Admin Login'}
              className="relative flex items-center gap-1.5 px-3 min-h-[40px] rounded-full text-xs font-semibold transition-colors cursor-pointer"
              style={{
                background: activeTab === 'admin' ? 'var(--pill-active-bg)' : 'transparent',
                color: activeTab === 'admin' ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
              }}
            >
              {isAdmin ? (
                <ShieldCheck size={17} weight="fill" style={{ color: activeTab === 'admin' ? 'inherit' : 'var(--status-verified)' }} />
              ) : (
                <LockSimple size={17} weight="regular" />
              )}
              <span className="hidden sm:inline">{isAdmin ? 'CMS' : 'Admin'}</span>
              {isAdmin && (
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: 'var(--status-verified)' }}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Bottom Floating iOS Liquid Glass Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 pointer-events-none"
      >
        <div className="liquid-glass-pill pointer-events-auto grid grid-cols-5 gap-0.5 p-1.5 max-w-md mx-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className="relative flex flex-col items-center justify-center gap-0.5 min-h-[48px] rounded-full text-[11px] font-medium cursor-pointer"
                style={{
                  color: isActive ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                }}
              >
                {isActive && (
                  <motion.span
                    layoutId="active-glass-pill-mobile"
                    transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-full"
                    style={{ background: 'var(--pill-active-bg)' }}
                  />
                )}
                <Icon size={19} weight={isActive ? 'fill' : 'regular'} className="relative z-10" aria-hidden="true" />
                <span className="relative z-10 leading-none">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
