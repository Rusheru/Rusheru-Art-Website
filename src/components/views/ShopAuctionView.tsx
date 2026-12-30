import { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  CheckCircle,
  ClockCountdown,
  Gavel,
  Info,
  LockSimple,
  ShoppingBag,
  Tag,
  Trophy,
  WarningCircle,
  X,
} from '@phosphor-icons/react';
import type { PublicBid, ShopItem, SiteSettings } from '../../types/cms';
import { fetchPublicBids, placeShopBid, supabase } from '../../lib/supabase';
import { formatCurrency } from '../../lib/socialEmbed';

interface ShopAuctionViewProps {
  items: ShopItem[];
  loading: boolean;
  settings: SiteSettings;
  onRefreshShop: () => Promise<void>;
}

function useNowTick(enabled: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [enabled]);
  return now;
}

function formatCountdown(targetIso: string | null, nowMs: number): { ended: boolean; label: string } {
  if (!targetIso) return { ended: false, label: 'Open deadline' };
  const diff = new Date(targetIso).getTime() - nowMs;
  if (diff <= 0) return { ended: true, label: 'Auction closed' };
  const totalSec = Math.floor(diff / 1000);
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const parts: string[] = [];
  if (d > 0) parts.push(`${d}d`);
  parts.push(`${String(h).padStart(2, '0')}h`);
  parts.push(`${String(m).padStart(2, '0')}m`);
  parts.push(`${String(s).padStart(2, '0')}s`);
  return { ended: false, label: parts.join(' ') };
}

export function ShopAuctionView({ items, loading, settings, onRefreshShop }: ShopAuctionViewProps) {
  const hasActiveAuction = useMemo(
    () => items.some((i) => i.bidding_enabled && i.ends_at && new Date(i.ends_at).getTime() > Date.now()),
    [items],
  );
  const nowMs = useNowTick(hasActiveAuction);
  const [modeFilter, setModeFilter] = useState<'all' | 'auction' | 'direct'>('all');
  const [mediumFilter, setMediumFilter] = useState<string>('all');
  const [selectedItem, setSelectedItem] = useState<ShopItem | null>(null);
  const [bidsByItem, setBidsByItem] = useState<Record<string, PublicBid[]>>({});
  const [loadingBids, setLoadingBids] = useState(false);

  // Bid Form State
  const [bidEmail, setBidEmail] = useState('');
  const [bidAmount, setBidAmount] = useState('');
  const [maxBudget, setMaxBudget] = useState('');
  const [bidAlias, setBidAlias] = useState('');
  const [bidMessage, setBidMessage] = useState('');
  const [submittingBid, setSubmittingBid] = useState(false);
  const [bidError, setBidError] = useState<string | null>(null);
  const [bidSuccess, setBidSuccess] = useState<string | null>(null);

  const loadBidsForItem = useCallback(async (shopItemId: string) => {
    setLoadingBids(true);
    try {
      const rows = await fetchPublicBids(shopItemId);
      setBidsByItem((prev) => ({ ...prev, [shopItemId]: rows }));
    } catch {
      // Keep existing state on transient error
    } finally {
      setLoadingBids(false);
    }
  }, []);

  // Preload bids for all live auction listings so cards show real current highest bid
  useEffect(() => {
    items
      .filter((i) => i.bidding_enabled)
      .forEach((i) => {
        void loadBidsForItem(i.id);
      });
  }, [items, loadBidsForItem]);

  // Realtime refresh when shop_items change
  useEffect(() => {
    const channel = supabase
      .channel('shop-live-updates')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'shop_items' }, () => {
        void onRefreshShop();
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [onRefreshShop]);

  const mediums = useMemo(() => {
    const set = new Set<string>();
    items.forEach((i) => {
      if (i.medium) set.add(i.medium);
    });
    return ['all', ...Array.from(set)];
  }, [items]);

  const filtered = useMemo(() => {
    return items.filter((item) => {
      if (modeFilter === 'auction' && !item.bidding_enabled) return false;
      if (modeFilter === 'direct' && item.bidding_enabled) return false;
      if (mediumFilter !== 'all' && item.medium !== mediumFilter) return false;
      return true;
    });
  }, [items, modeFilter, mediumFilter]);

  const openItemSheet = (item: ShopItem) => {
    setSelectedItem(item);
    setBidError(null);
    setBidSuccess(null);
    if (item.bidding_enabled) {
      void loadBidsForItem(item.id);
      const currentBids = bidsByItem[item.id] ?? [];
      const activeBids = currentBids.filter((b) => b.claim_status !== 'forfeited');
      const highest = activeBids[0]?.amount ?? null;
      const minNext = highest !== null ? highest + item.bid_increment : item.starting_bid ?? item.price ?? 1000;
      setBidAmount(String(minNext));
      setMaxBudget(String(minNext));
    }
  };

  const selectedBids = selectedItem ? bidsByItem[selectedItem.id] ?? [] : [];
  const activeSelectedBids = selectedBids.filter((b) => b.claim_status !== 'forfeited');
  const currentHighest = activeSelectedBids[0]?.amount ?? null;
  const minNextBid = selectedItem
    ? currentHighest !== null
      ? currentHighest + selectedItem.bid_increment
      : selectedItem.starting_bid ?? selectedItem.price ?? 1000
    : 0;

  const selectedCountdown = selectedItem
    ? formatCountdown(selectedItem.ends_at, nowMs)
    : { ended: false, label: '' };

  const currentClaimant = selectedBids.find((b) => b.is_current_claimant) ?? null;

  const resolveCascadeNotice = (item: ShopItem) => {
    const raw = item.cascade_notice?.trim() || settings.default_cascade_notice;
    return raw.replace(/\{hours\}/g, String(item.claim_window_hours || settings.default_claim_window_hours));
  };

  const handlePlaceBid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    setBidError(null);
    setBidSuccess(null);

    const parsedAmount = Number(bidAmount);
    const parsedMax = maxBudget.trim() ? Number(maxBudget) : parsedAmount;
    if (!bidEmail.trim() || !bidEmail.includes('@')) {
      setBidError('Please enter a valid email address before submitting your bid.');
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount < minNextBid) {
      setBidError(
        `Minimum valid bid is ${formatCurrency(minNextBid, selectedItem.currency)} (+${formatCurrency(selectedItem.bid_increment, selectedItem.currency)} increment).`,
      );
      return;
    }
    if (!Number.isFinite(parsedMax) || parsedMax < parsedAmount) {
      setBidError('Your maximum budget cannot be lower than your bid amount.');
      return;
    }

    setSubmittingBid(true);
    try {
      const res = await placeShopBid({
        shopItemId: selectedItem.id,
        bidderEmail: bidEmail.trim(),
        amount: parsedAmount,
        maxBudget: parsedMax,
        bidderAlias: bidAlias.trim(),
        message: bidMessage.trim(),
      });
      setBidSuccess(
        `Bid placed at ${formatCurrency(res.amount, selectedItem.currency)} as ${res.masked_email}. Next minimum bid is now ${formatCurrency(res.next_minimum_bid, selectedItem.currency)}.`,
      );
      setBidAmount(String(res.next_minimum_bid));
      setMaxBudget(String(res.next_minimum_bid));
      setBidMessage('');
      await loadBidsForItem(selectedItem.id);
    } catch (err) {
      setBidError(err instanceof Error ? err.message : 'Unable to place bid right now.');
    } finally {
      setSubmittingBid(false);
    }
  };

  return (
    <div className="space-y-8 pb-28 md:pb-16">
      {/* Header + Mode & Medium Filters */}
      <div className="liquid-glass rounded-[28px] p-6 sm:p-8 space-y-5">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2 max-w-[60ch]">
            <h1 className="text-3xl sm:text-4xl font-semibold text-[var(--ink-primary)]">
              Original Drawings &amp; Timed Auctions
            </h1>
            <p className="text-sm sm:text-base text-[var(--ink-secondary)]">
              Acquire available studio pieces across mediums via direct purchase or transparent timed bidding with server-masked bidder privacy.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                ['all', 'All Pieces'],
                ['auction', 'Live Bidding'],
                ['direct', 'Direct Buy'],
              ] as const
            ).map(([key, label]) => {
              const active = modeFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setModeFilter(key)}
                  className="min-h-[40px] px-4 rounded-full text-sm font-medium cursor-pointer transition-colors"
                  style={{
                    background: active ? 'var(--pill-active-bg)' : 'var(--bg-elevated)',
                    color: active ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                    border: '1px solid var(--border-hairline)',
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {mediums.length > 2 && (
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border-hairline)]">
            <span className="text-xs font-medium text-[var(--ink-muted)] mr-1">Medium:</span>
            {mediums.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMediumFilter(m)}
                className="min-h-[34px] px-3 rounded-full text-xs font-medium cursor-pointer"
                style={{
                  background: mediumFilter === m ? 'var(--accent-gold-soft)' : 'transparent',
                  color: mediumFilter === m ? 'var(--ink-primary)' : 'var(--ink-secondary)',
                  border: '1px solid var(--border-hairline)',
                }}
              >
                {m === 'all' ? 'All Mediums' : m}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Shop & Auction Grid */}
      {loading ? (
        <div className="grid md:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <div key={n} className="archival-mat rounded-[28px] h-[440px] animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="liquid-glass rounded-[28px] p-10 text-center space-y-2">
          <p className="text-lg font-medium text-[var(--ink-primary)]">No shop pieces match your filter.</p>
          <p className="text-sm text-[var(--ink-secondary)]">
            Switch mediums or add drawings and timed auctions from the Super Admin CMS.
          </p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6 lg:gap-8">
          {filtered.map((item, idx) => {
            const itemBids = (bidsByItem[item.id] ?? []).filter((b) => b.claim_status !== 'forfeited');
            const highest = itemBids[0]?.amount ?? null;
            const nextMin =
              highest !== null ? highest + item.bid_increment : item.starting_bid ?? item.price ?? 0;
            const timer = formatCountdown(item.ends_at, nowMs);
            const cover = item.images[0] || './assets/sketch-backdrop.png';

            return (
              <motion.article
                key={item.id}
                initial={{ opacity: 0, y: 18 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.4, delay: idx * 0.05, ease: [0.22, 1, 0.36, 1] }}
                className="archival-mat rounded-[28px] overflow-hidden flex flex-col"
              >
                {/* Crisp Unblurred Artwork */}
                <div className="relative bg-[#131417] aspect-[4/3] overflow-hidden">
                  <img src={cover} alt={item.title} loading="lazy" decoding="async" className="w-full h-full object-cover" />
                  <div className="absolute top-3.5 left-3.5 flex flex-wrap gap-2">
                    <span className="liquid-glass-pill px-3.5 py-1.5 text-xs font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1.5">
                      {item.bidding_enabled ? (
                        <>
                          <Gavel size={14} aria-hidden="true" />
                          <span>{timer.ended ? 'Auction Closed' : 'Live Auction'}</span>
                        </>
                      ) : (
                        <>
                          <Tag size={14} aria-hidden="true" />
                          <span>Direct Purchase</span>
                        </>
                      )}
                    </span>
                    {item.status !== 'available' && (
                      <span className="liquid-glass-pill px-3 py-1.5 text-xs font-semibold uppercase text-[var(--accent-gold)]">
                        {item.status}
                      </span>
                    )}
                  </div>
                </div>

                {/* Details + Pricing / Auction Snapshot */}
                <div className="p-6 flex-1 flex flex-col justify-between gap-5">
                  <div className="space-y-2.5">
                    <div>
                      <h2 className="text-xl font-semibold text-[var(--ink-primary)]">{item.title}</h2>
                      <p className="text-sm text-[var(--ink-secondary)]">
                        {[item.medium, item.dimensions].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    {item.description && (
                      <p className="text-sm text-[var(--ink-secondary)] leading-relaxed line-clamp-3">
                        {item.description}
                      </p>
                    )}
                  </div>

                  {item.bidding_enabled ? (
                    <div className="space-y-4">
                      <div className="grid grid-cols-2 gap-3 rounded-[18px] p-4 bg-[var(--bg-ground)] border border-[var(--border-hairline)]">
                        <div>
                          <p className="text-xs text-[var(--ink-muted)]">
                            {highest !== null ? 'Current Highest Bid' : 'Starting Bid'}
                          </p>
                          <p className="text-xl font-semibold text-[var(--ink-primary)] tabular-nums mt-0.5">
                            {formatCurrency(highest ?? item.starting_bid ?? item.price, item.currency)}
                          </p>
                          <p className="text-[11px] text-[var(--ink-secondary)] tabular-nums mt-0.5">
                            Next min: {formatCurrency(nextMin, item.currency)} (+
                            {formatCurrency(item.bid_increment, item.currency)})
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-xs text-[var(--ink-muted)] inline-flex items-center justify-end gap-1">
                            <ClockCountdown size={13} aria-hidden="true" />
                            <span>{timer.ended ? 'Status' : 'Ends In'}</span>
                          </p>
                          <p className="text-sm sm:text-base font-semibold text-[var(--ink-primary)] tabular-nums mt-1">
                            {timer.label}
                          </p>
                          <p className="text-[11px] text-[var(--ink-secondary)] tabular-nums mt-0.5">
                            {itemBids.length} {itemBids.length === 1 ? 'bid' : 'bids'} · {item.claim_window_hours}h claim
                          </p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => openItemSheet(item)}
                        className="ios-btn-primary w-full"
                      >
                        <Gavel size={18} aria-hidden="true" />
                        <span>{timer.ended ? 'View Auction Outcome & Queue' : 'Enter Bid & View Ladder'}</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-4 pt-3 border-t border-[var(--border-hairline)]">
                      <div>
                        <p className="text-xs text-[var(--ink-muted)]">Fixed Studio Price</p>
                        <p className="text-2xl font-semibold text-[var(--ink-primary)] tabular-nums">
                          {formatCurrency(item.price, item.currency)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => openItemSheet(item)}
                        disabled={item.status !== 'available'}
                        className="ios-btn-primary"
                      >
                        <ShoppingBag size={18} aria-hidden="true" />
                        <span>{item.status === 'available' ? 'Acquire Piece' : 'Sold'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </motion.article>
            );
          })}
        </div>
      )}

      {/* Auction Bidding / Direct Purchase Glass Sheet */}
      {selectedItem && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="shop-sheet-title"
          onClick={() => setSelectedItem(null)}
        >
          <div
            className="liquid-glass-strong rounded-[28px] max-w-4xl w-full max-h-[92svh] overflow-y-auto p-5 sm:p-7 space-y-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 id="shop-sheet-title" className="text-2xl font-semibold text-[var(--ink-primary)]">
                  {selectedItem.title}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">
                  {[selectedItem.medium, selectedItem.dimensions].filter(Boolean).join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Close item sheet"
                className="w-11 h-11 rounded-full flex items-center justify-center bg-[var(--bg-ground)] border border-[var(--border-hairline)] cursor-pointer shrink-0"
              >
                <X size={20} />
              </button>
            </div>

            <div className="grid lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Crisp Artwork + Cascade Policy */}
              <div className="lg:col-span-5 space-y-4">
                <div className="archival-mat rounded-[20px] p-2.5">
                  <img
                    src={selectedItem.images[0] || './assets/sketch-backdrop.png'}
                    alt={selectedItem.title}
                    className="w-full aspect-[4/3] object-cover rounded-[14px] bg-[#131417]"
                  />
                </div>

                {selectedItem.description && (
                  <p className="text-sm text-[var(--ink-secondary)] leading-relaxed">{selectedItem.description}</p>
                )}

                {selectedItem.bidding_enabled && (
                  <div className="rounded-[18px] p-4 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-[var(--ink-primary)]">
                      <Info size={16} style={{ color: 'var(--accent-gold)' }} aria-hidden="true" />
                      <span>Winner &amp; Runner-Up Cascade Policy</span>
                    </div>
                    <p className="text-xs text-[var(--ink-secondary)] leading-relaxed">
                      {resolveCascadeNotice(selectedItem)}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] tabular-nums">
                      Increment: +{formatCurrency(selectedItem.bid_increment, selectedItem.currency)} · Claim window:{' '}
                      {selectedItem.claim_window_hours}h per ranked bidder
                    </p>
                  </div>
                )}
              </div>

              {/* Right Column: Live Auction Form & Masked Ladder OR Direct Purchase */}
              <div className="lg:col-span-7 space-y-5">
                {selectedItem.bidding_enabled ? (
                  <>
                    {/* Live Metrics Strip */}
                    <div className="grid grid-cols-3 gap-2.5 rounded-[18px] p-4 bg-[var(--bg-elevated)] border border-[var(--border-hairline)]">
                      <div>
                        <p className="text-[11px] text-[var(--ink-muted)]">
                          {currentHighest !== null ? 'Highest Bid' : 'Starting Bid'}
                        </p>
                        <p className="text-lg font-semibold text-[var(--ink-primary)] tabular-nums">
                          {formatCurrency(currentHighest ?? selectedItem.starting_bid ?? 0, selectedItem.currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[var(--ink-muted)]">Min Next Bid</p>
                        <p className="text-lg font-semibold text-[var(--accent-gold)] tabular-nums">
                          {formatCurrency(minNextBid, selectedItem.currency)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[var(--ink-muted)]">Deadline</p>
                        <p className="text-sm font-semibold text-[var(--ink-primary)] tabular-nums mt-1">
                          {selectedCountdown.label}
                        </p>
                      </div>
                    </div>

                    {/* Active Post-Auction Cascade Banner */}
                    {selectedCountdown.ended && currentClaimant && (
                      <div className="rounded-[18px] p-4 bg-[var(--accent-gold-soft)] border border-[var(--border-strong)] space-y-1.5">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[var(--ink-primary)]">
                          <Trophy size={18} style={{ color: 'var(--accent-gold)' }} aria-hidden="true" />
                          <span>
                            {selectedItem.claimed_by_bid_id === currentClaimant.id
                              ? `Confirmed Winner: Rank #${currentClaimant.rank_no} (${currentClaimant.masked_email})`
                              : `Active Claim Window: Rank #${currentClaimant.rank_no} (${currentClaimant.masked_email})`}
                          </span>
                        </div>
                        {currentClaimant.claim_expires_at && (
                          <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                            Time remaining before passing to Rank #{currentClaimant.rank_no + 1}:{' '}
                            <strong>{formatCountdown(currentClaimant.claim_expires_at, nowMs).label}</strong>
                          </p>
                        )}
                      </div>
                    )}

                    {/* Pre-Bid Gate Form */}
                    {!selectedCountdown.ended && selectedItem.status === 'available' && (
                      <form
                        onSubmit={handlePlaceBid}
                        className="rounded-[20px] p-5 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-base font-semibold text-[var(--ink-primary)]">Place Your Bid</h3>
                          <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                            <LockSimple size={13} aria-hidden="true" />
                            Email masked publicly
                          </span>
                        </div>

                        {bidError && (
                          <div
                            role="alert"
                            className="flex items-start gap-2 rounded-[12px] p-3 text-xs bg-red-500/10 border border-red-500/25 text-[var(--status-danger)]"
                          >
                            <WarningCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{bidError}</span>
                          </div>
                        )}

                        {bidSuccess && (
                          <div
                            role="status"
                            className="flex items-start gap-2 rounded-[12px] p-3 text-xs bg-emerald-500/10 border border-emerald-500/25 text-[var(--status-verified)]"
                          >
                            <CheckCircle size={16} className="shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{bidSuccess}</span>
                          </div>
                        )}

                        <div className="space-y-1">
                          <label htmlFor="bid-email" className="text-xs font-medium text-[var(--ink-secondary)]">
                            Email Address (required for winner / runner-up notice)
                          </label>
                          <input
                            id="bid-email"
                            type="email"
                            required
                            placeholder="jeangrey123@gmail.com"
                            value={bidEmail}
                            onChange={(e) => setBidEmail(e.target.value)}
                            className="ios-input"
                          />
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            Privacy protected: displays publicly as <span className="font-medium">jeangrey***@gmail.com</span>.
                          </p>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3">
                          <div className="space-y-1">
                            <label htmlFor="bid-amount" className="text-xs font-medium text-[var(--ink-secondary)]">
                              Bid Amount ({selectedItem.currency})
                            </label>
                            <input
                              id="bid-amount"
                              type="number"
                              min={minNextBid}
                              step={selectedItem.bid_increment}
                              required
                              value={bidAmount}
                              onChange={(e) => setBidAmount(e.target.value)}
                              className="ios-input tabular-nums"
                            />
                          </div>
                          <div className="space-y-1">
                            <label htmlFor="bid-max" className="text-xs font-medium text-[var(--ink-secondary)]">
                              Max Price You Can Offer ({selectedItem.currency})
                            </label>
                            <input
                              id="bid-max"
                              type="number"
                              min={Number(bidAmount) || minNextBid}
                              value={maxBudget}
                              onChange={(e) => setMaxBudget(e.target.value)}
                              className="ios-input tabular-nums"
                            />
                          </div>
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            placeholder="Optional display initials / alias"
                            value={bidAlias}
                            onChange={(e) => setBidAlias(e.target.value)}
                            className="ios-input"
                          />
                          <input
                            type="text"
                            placeholder="Optional note for Rusheru"
                            value={bidMessage}
                            onChange={(e) => setBidMessage(e.target.value)}
                            className="ios-input"
                          />
                        </div>

                        <button type="submit" disabled={submittingBid} className="ios-btn-primary w-full">
                          <Gavel size={18} aria-hidden="true" />
                          <span>
                            {submittingBid
                              ? 'Verifying & Recording Bid...'
                              : `Submit Bid (${formatCurrency(Number(bidAmount) || minNextBid, selectedItem.currency)})`}
                          </span>
                        </button>
                      </form>
                    )}

                    {/* Masked Live Bid History Ladder */}
                    <div className="space-y-2.5">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-semibold text-[var(--ink-primary)]">
                          Live Bid Ladder ({selectedBids.length})
                        </h3>
                        <span className="text-[11px] text-[var(--ink-muted)]">
                          Ranked highest to lowest · Runner-up cascade order
                        </span>
                      </div>

                      {loadingBids && selectedBids.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)] py-4">Loading bids...</p>
                      ) : selectedBids.length === 0 ? (
                        <div className="rounded-[16px] p-5 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] text-center text-xs text-[var(--ink-secondary)]">
                          No bids yet. Open the bidding at{' '}
                          <strong className="tabular-nums">
                            {formatCurrency(selectedItem.starting_bid ?? selectedItem.price ?? 1000, selectedItem.currency)}
                          </strong>
                          .
                        </div>
                      ) : (
                        <div className="divide-y divide-[var(--border-hairline)] rounded-[18px] bg-[var(--bg-elevated)] border border-[var(--border-hairline)] overflow-hidden">
                          {selectedBids.map((bid) => (
                            <div
                              key={bid.id}
                              className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
                            >
                              <div className="flex items-center gap-3 min-w-0">
                                <span
                                  className="w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold tabular-nums shrink-0"
                                  style={{
                                    background: bid.rank_no === 1 ? 'var(--pill-active-bg)' : 'var(--bg-ground)',
                                    color: bid.rank_no === 1 ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                                  }}
                                >
                                  #{bid.rank_no}
                                </span>
                                <div className="min-w-0">
                                  <p className="font-medium text-[var(--ink-primary)] truncate tabular-nums">
                                    {bid.masked_email}
                                  </p>
                                  <p className="text-[11px] text-[var(--ink-muted)] tabular-nums">
                                    {new Date(bid.created_at).toLocaleString('en-PH', {
                                      month: 'short',
                                      day: 'numeric',
                                      hour: '2-digit',
                                      minute: '2-digit',
                                    })}
                                    {bid.claim_status === 'forfeited' && ' · Passed to next bidder'}
                                    {bid.is_current_claimant && ' · Active Claim Turn'}
                                  </p>
                                </div>
                              </div>
                              <span className="font-semibold text-[var(--ink-primary)] tabular-nums shrink-0">
                                {formatCurrency(bid.amount, selectedItem.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  /* Direct Purchase Panel */
                  <div className="rounded-[20px] p-6 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-5">
                    <div>
                      <p className="text-xs text-[var(--ink-muted)]">Fixed Acquisition Price</p>
                      <p className="text-3xl font-semibold text-[var(--ink-primary)] tabular-nums mt-1">
                        {formatCurrency(selectedItem.price, selectedItem.currency)}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)] mt-1 tabular-nums">
                        {selectedItem.stock ? `${selectedItem.stock} available` : 'Original 1-of-1 piece'} · Includes signed physical COA
                      </p>
                    </div>

                    <div className="space-y-2.5">
                      <a
                        href={settings.instagram_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ios-btn-primary w-full justify-between px-5"
                      >
                        <span>Reserve &amp; Order via Instagram</span>
                        <ArrowUpRight size={17} aria-hidden="true" />
                      </a>
                      <a
                        href={settings.facebook_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="ios-btn-glass w-full justify-between px-5"
                      >
                        <span>Reserve &amp; Order via Facebook</span>
                        <ArrowUpRight size={17} aria-hidden="true" />
                      </a>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
