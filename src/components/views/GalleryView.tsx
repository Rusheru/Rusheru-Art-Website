import { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  ChatCircle,
  FacebookLogo,
  Fire,
  HandsClapping,
  Heart,
  InstagramLogo,
  LockKey,
  MagnifyingGlassPlus,
  ShareFat,
  Sparkle,
  TiktokLogo,
  X,
} from '@phosphor-icons/react';
import type { PublicGalleryItem, ReactionMap, ReactionType } from '../../types/cms';
import { sendArtworkReaction } from '../../lib/supabase';
import { formatCompactCount } from '../../lib/socialEmbed';

interface GalleryViewProps {
  items: PublicGalleryItem[];
  loading: boolean;
  onReactionUpdated: (artworkId: string, counts: ReactionMap) => void;
}

const REACTION_BUTTONS: Array<{ type: ReactionType; label: string; icon: typeof Heart }> = [
  { type: 'heart', label: 'Love', icon: Heart },
  { type: 'fire', label: 'Fire', icon: Fire },
  { type: 'sparkles', label: 'Craft', icon: Sparkle },
  { type: 'applause', label: 'Applause', icon: HandsClapping },
];

function PlatformIcon({ platform }: { platform: string | null | undefined }) {
  const key = (platform ?? '').toLowerCase();
  if (key.includes('insta')) return <InstagramLogo size={16} aria-hidden="true" />;
  if (key.includes('face')) return <FacebookLogo size={16} aria-hidden="true" />;
  return <TiktokLogo size={16} aria-hidden="true" />;
}

export function GalleryView({ items, loading, onReactionUpdated }: GalleryViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [lightboxItem, setLightboxItem] = useState<PublicGalleryItem | null>(null);
  const [reactingKey, setReactingKey] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    items.forEach((item) => {
      if (item.category) set.add(item.category.toLowerCase());
      if (item.is_event_work) set.add('live event');
    });
    return ['all', ...Array.from(set)];
  }, [items]);

  const filtered = useMemo(() => {
    if (selectedCategory === 'all') return items;
    if (selectedCategory === 'live event') return items.filter((i) => i.is_event_work);
    return items.filter((i) => (i.category ?? '').toLowerCase() === selectedCategory);
  }, [items, selectedCategory]);

  const handleReact = async (item: PublicGalleryItem, type: ReactionType) => {
    const key = `${item.id}:${type}`;
    if (reactingKey === key) return;
    setReactingKey(key);
    try {
      const updated = await sendArtworkReaction(item.id, type);
      onReactionUpdated(item.id, updated);
    } catch {
      // Fail gracefully without interrupting browsing
    } finally {
      setReactingKey(null);
    }
  };

  return (
    <div className="space-y-8 pb-28 md:pb-16">
      {/* Header & Filter Bar */}
      <div className="liquid-glass rounded-[28px] p-6 sm:p-8 flex flex-col md:flex-row md:items-end justify-between gap-5">
        <div className="space-y-2 max-w-[60ch]">
          <h1 className="text-3xl sm:text-4xl font-semibold text-[var(--ink-primary)]">
            Commissioned Works Archive
          </h1>
          <p className="text-sm sm:text-base text-[var(--ink-secondary)]">
            Selected graphite, charcoal, and live event pieces. Client details and Certificate of Authenticity numbers remain sealed in public view to protect collector verification.
          </p>
        </div>

        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Filter gallery by category">
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat)}
                className="min-h-[40px] px-4 rounded-full text-sm font-medium capitalize cursor-pointer transition-colors"
                style={{
                  background: active ? 'var(--pill-active-bg)' : 'var(--bg-elevated)',
                  color: active ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                {cat === 'all' ? `All Works (${items.length})` : cat}
              </button>
            );
          })}
        </div>
      </div>

      {/* Gallery Grid — Editorial Asymmetric Archival Frames */}
      {loading ? (
        <div className="grid md:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <div key={n} className="archival-mat rounded-[26px] p-5 h-[420px] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="liquid-glass rounded-[26px] p-10 text-center space-y-2">
          <p className="text-lg font-medium text-[var(--ink-primary)]">No artworks in this category yet.</p>
          <p className="text-sm text-[var(--ink-secondary)]">
            Switch filters or publish new commission works from the Super Admin CMS.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6 lg:gap-8">
          {filtered.map((item, idx) => {
            const ext = item.external_reactions ?? {};
            const extPlatform = ext.platform || item.social_platform || 'Social';
            return (
              <motion.article
                key={item.id}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
                className="archival-mat rounded-[28px] overflow-hidden flex flex-col"
              >
                {/* Opaque Unblurred Artwork Surface */}
                <button
                  type="button"
                  onClick={() => setLightboxItem(item)}
                  className="group relative w-full bg-[#131417] aspect-[4/3] overflow-hidden cursor-zoom-in text-left"
                  aria-label={`Inspect ${item.title} in full detail`}
                >
                  {item.image_url ? (
                    <img
                      src={item.image_url}
                      alt={`${item.title} — ${item.medium ?? 'Hand-drawn artwork'}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-sm text-[var(--ink-muted)]">
                      Artwork preview pending upload
                    </div>
                  )}

                  <span className="liquid-glass-pill absolute top-3.5 right-3.5 w-10 h-10 flex items-center justify-center text-[var(--ink-primary)] opacity-90 group-hover:opacity-100">
                    <MagnifyingGlassPlus size={18} aria-hidden="true" />
                  </span>
                </button>

                {/* Metadata + Privacy Shield + Synced Social & On-Site Reactions */}
                <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between gap-4">
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h2 className="text-xl font-semibold text-[var(--ink-primary)]">{item.title}</h2>
                        <p className="text-sm text-[var(--ink-secondary)]">
                          {[item.medium, item.dimensions].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      {item.date_created && (
                        <span className="text-xs text-[var(--ink-muted)] tabular-nums pt-1">
                          {new Date(item.date_created).toLocaleDateString('en-US', {
                            month: 'short',
                            day: 'numeric',
                            year: 'numeric',
                          })}
                        </span>
                      )}
                    </div>

                    {item.description && (
                      <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{item.description}</p>
                    )}

                    {/* Sealed Collector & COA Protection Strip */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[14px] px-3.5 py-2.5 bg-[var(--bg-ground)] border border-[var(--border-hairline)] text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                        <LockKey size={15} style={{ color: 'var(--accent-gold)' }} aria-hidden="true" />
                        <span>
                          {item.has_coa
                            ? 'COA Sealed · Collector Identity Protected'
                            : 'Private Studio Commission'}
                        </span>
                      </span>
                      <span className="text-[var(--ink-muted)]">Certificate No. hidden in public gallery</span>
                    </div>
                  </div>

                  {/* External Social Platform Synced Metrics + On-Site Visitor Reactions */}
                  <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
                    {item.social_post_url && (
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-3 text-[var(--ink-secondary)] tabular-nums">
                          <span className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-primary)]">
                            <PlatformIcon platform={extPlatform} />
                            <span>{extPlatform}</span>
                          </span>
                          {Number(ext.likes ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <Heart size={13} weight="fill" aria-hidden="true" />
                              {formatCompactCount(ext.likes)}
                            </span>
                          )}
                          {Number(ext.comments ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <ChatCircle size={13} aria-hidden="true" />
                              {formatCompactCount(ext.comments)}
                            </span>
                          )}
                          {Number(ext.shares ?? 0) > 0 && (
                            <span className="inline-flex items-center gap-1">
                              <ShareFat size={13} aria-hidden="true" />
                              {formatCompactCount(ext.shares)}
                            </span>
                          )}
                        </div>
                        <a
                          href={item.social_post_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[var(--accent-gold)] hover:underline"
                        >
                          <span>View Post</span>
                          <ArrowUpRight size={13} aria-hidden="true" />
                        </a>
                      </div>
                    )}

                    {item.reactions_enabled && (
                      <div className="flex flex-wrap items-center gap-2">
                        {REACTION_BUTTONS.map(({ type, label, icon: Icon }) => {
                          const count = Number(item.onsite_reactions?.[type] ?? 0);
                          const busy = reactingKey === `${item.id}:${type}`;
                          return (
                            <button
                              key={type}
                              type="button"
                              onClick={() => handleReact(item, type)}
                              disabled={busy}
                              aria-label={`${label} ${item.title} (${count})`}
                              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-full text-xs font-medium bg-[var(--bg-ground)] border border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] active:scale-95 transition cursor-pointer tabular-nums"
                            >
                              <Icon size={15} weight={count > 0 ? 'duotone' : 'regular'} aria-hidden="true" />
                              <span>{count}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Crisp Full-Resolution Lightbox */}
      {lightboxItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/75 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="lightbox-title"
          onClick={() => setLightboxItem(null)}
        >
          <div
            className="archival-mat rounded-[26px] max-w-4xl w-full max-h-[90svh] overflow-auto p-4 sm:p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="lightbox-title" className="text-xl font-semibold text-[var(--ink-primary)]">
                  {lightboxItem.title}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">
                  {[lightboxItem.medium, lightboxItem.dimensions].filter(Boolean).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxItem(null)}
                aria-label="Close artwork inspection"
                className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--bg-ground)] border border-[var(--border-hairline)] cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
            <div className="rounded-[18px] overflow-hidden bg-[#101114] flex items-center justify-center">
              <img
                src={lightboxItem.image_url || ''}
                alt={lightboxItem.title}
                className="max-h-[68svh] w-auto object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-[var(--ink-secondary)]">
              <p className="max-w-[60ch]">{lightboxItem.description}</p>
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--ink-primary)]">
                <LockKey size={15} style={{ color: 'var(--accent-gold)' }} aria-hidden="true" />
                COA &amp; Client Details Protected
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
