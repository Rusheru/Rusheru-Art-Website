import { useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  ArrowUpRight,
  BookOpenText,
  CalendarCheck,
  FacebookLogo,
  ImagesSquare,
  InstagramLogo,
  SealCheck,
  ShoppingBag,
  TiktokLogo,
  X,
} from '@phosphor-icons/react';
import type { AppTab, PublicGalleryItem, SiteSettings } from '../../types/cms';

interface StudioHomeViewProps {
  settings: SiteSettings;
  featuredWorks: PublicGalleryItem[];
  onNavigate: (tab: AppTab) => void;
}

export function StudioHomeView({ settings, featuredWorks, onNavigate }: StudioHomeViewProps) {
  const [inquiryOpen, setInquiryOpen] = useState(false);
  const heroWork = featuredWorks[0];

  return (
    <div className="space-y-12 md:space-y-16 pb-28 md:pb-16">
      {/* Opening — Artifact-Led Composition */}
      <section className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-center">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7 liquid-glass rounded-[28px] p-7 sm:p-10 space-y-6"
        >
          <div className="flex items-center gap-3">
            <img
              src="./assets/brand-avatar.png"
              alt={settings.artist_full_name}
              className="w-11 h-11 rounded-full object-cover border border-[var(--border-hairline)]"
            />
            <div>
              <p className="text-sm font-semibold text-[var(--ink-primary)]">{settings.artist_full_name}</p>
              <p className="text-xs text-[var(--ink-secondary)]">{settings.role_line}</p>
            </div>
          </div>

          <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight leading-[1.08] text-[var(--ink-primary)]">
            {settings.hero_headline}
          </h1>

          <p className="text-base sm:text-lg text-[var(--ink-secondary)] max-w-[60ch] leading-relaxed">
            {settings.hero_subtext}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button type="button" onClick={() => onNavigate('gallery')} className="ios-btn-primary">
              <ImagesSquare size={18} weight="regular" aria-hidden="true" />
              <span>Explore Gallery</span>
            </button>
            <button type="button" onClick={() => onNavigate('sketchbook')} className="ios-btn-glass">
              <BookOpenText size={18} weight="regular" aria-hidden="true" />
              <span>Open Sketchbook</span>
            </button>
            <button type="button" onClick={() => onNavigate('verify')} className="ios-btn-glass">
              <SealCheck size={18} weight="regular" aria-hidden="true" />
              <span>Verify COA</span>
            </button>
          </div>

          {/* Direct Social Presence */}
          <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center gap-2.5">
            <a
              href={settings.tiktok_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-btn-glass !min-h-[40px] !px-3.5 text-sm"
            >
              <TiktokLogo size={17} aria-hidden="true" />
              <span>TikTok</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <a
              href={settings.instagram_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-btn-glass !min-h-[40px] !px-3.5 text-sm"
            >
              <InstagramLogo size={17} aria-hidden="true" />
              <span>Instagram</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
            <a
              href={settings.facebook_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-btn-glass !min-h-[40px] !px-3.5 text-sm"
            >
              <FacebookLogo size={17} aria-hidden="true" />
              <span>Facebook</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </div>
        </motion.div>

        {/* Right: Crisp Unblurred Archival Portrait Mount */}
        <motion.figure
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-5 archival-mat rounded-[28px] p-4 sm:p-5 space-y-4"
        >
          <div className="rounded-[18px] overflow-hidden bg-[#141416] aspect-[4/3]">
            <img
              src={heroWork?.image_url || './assets/works/rmc-2026-1125-01.png'}
              alt={heroWork?.title || 'Hand-drawn graphite and charcoal portrait on archival vellum'}
              className="w-full h-full object-cover"
            />
          </div>
          <figcaption className="flex items-start justify-between gap-4 px-1">
            <div>
              <p className="font-semibold text-[var(--ink-primary)]">
                {heroWork?.title || 'Commissioned Family Portrait'}
              </p>
              <p className="text-sm text-[var(--ink-secondary)]">
                {heroWork?.medium || 'Graphite & Charcoal on Vellum'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('shop')}
              className="ios-btn-glass !min-h-[40px] !px-3.5 text-xs shrink-0"
            >
              <ShoppingBag size={15} aria-hidden="true" />
              <span>Shop &amp; Bids</span>
            </button>
          </figcaption>
        </motion.figure>
      </section>

      {/* Studio Story + Inset iOS Offerings List */}
      <section className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        <div className="lg:col-span-6 liquid-glass rounded-[28px] p-7 sm:p-9 space-y-5">
          <h2 className="text-2xl sm:text-3xl font-semibold text-[var(--ink-primary)]">
            {settings.about_heading}
          </h2>
          <p className="text-[var(--ink-secondary)] leading-relaxed max-w-[65ch]">{settings.about_body}</p>
          <p className="text-sm text-[var(--ink-secondary)] leading-relaxed max-w-[65ch]">
            {settings.commission_note}
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <button type="button" onClick={() => setInquiryOpen(true)} className="ios-btn-primary">
              <CalendarCheck size={18} aria-hidden="true" />
              <span>Book Commission or Event</span>
            </button>
            <button type="button" onClick={() => onNavigate('verify')} className="ios-btn-glass">
              <span>Have a physical COA?</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Grouped iOS Inset List — No SaaS 3-Icon Grid */}
        <div className="lg:col-span-6 liquid-glass rounded-[28px] p-6 sm:p-8 space-y-3">
          <h2 className="text-xl font-semibold text-[var(--ink-primary)] px-2 pb-1">Studio Offerings</h2>
          <div className="divide-y divide-[var(--border-hairline)] rounded-[20px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] overflow-hidden">
            {settings.services_json.map((svc, idx) => (
              <div key={idx} className="p-5 space-y-1.5">
                <h3 className="text-base font-semibold text-[var(--ink-primary)]">{svc.title}</h3>
                <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{svc.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Quick Commission / Event Inquiry Sheet */}
      {inquiryOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="inquiry-sheet-title"
          onClick={() => setInquiryOpen(false)}
        >
          <div
            className="liquid-glass-strong rounded-[28px] max-w-lg w-full p-6 sm:p-8 space-y-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="inquiry-sheet-title" className="text-xl font-semibold text-[var(--ink-primary)]">
                  Book a Portrait or Live Sketching Event
                </h2>
                <p className="text-sm text-[var(--ink-secondary)] mt-1">
                  Send your photo reference, preferred size, or event date directly through Rusheru&apos;s official channels.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInquiryOpen(false)}
                aria-label="Close booking dialog"
                className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--accent-gold-soft)] cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>

            <div className="space-y-2.5">
              <a
                href={settings.instagram_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-btn-primary w-full justify-between px-5"
              >
                <span className="flex items-center gap-2.5">
                  <InstagramLogo size={19} aria-hidden="true" />
                  <span>Message on Instagram (@rusheruuu)</span>
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
              <a
                href={settings.facebook_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-btn-glass w-full justify-between px-5"
              >
                <span className="flex items-center gap-2.5">
                  <FacebookLogo size={19} aria-hidden="true" />
                  <span>Message on Facebook</span>
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
              <a
                href={settings.tiktok_url}
                target="_blank"
                rel="noopener noreferrer"
                className="ios-btn-glass w-full justify-between px-5"
              >
                <span className="flex items-center gap-2.5">
                  <TiktokLogo size={19} aria-hidden="true" />
                  <span>View Process Clips on TikTok (@rusheru_seng)</span>
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
