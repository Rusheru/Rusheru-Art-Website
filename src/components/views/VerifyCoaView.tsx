import { useCallback, useEffect, useRef, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowUpRight,
  ChatCircle,
  CheckCircle,
  FacebookLogo,
  FilmStrip,
  Fire,
  HandsClapping,
  Heart,
  InstagramLogo,
  LockKey,
  LockKeyOpen,
  MagnifyingGlass,
  PlayCircle,
  QrCode,
  SealCheck,
  ShareFat,
  Sparkle,
  TiktokLogo,
  WarningCircle,
} from '@phosphor-icons/react';
import type { ReactionMap, ReactionType, SiteSettings, VerifiedCertificate } from '../../types/cms';
import { sendArtworkReaction, verifyCertificateRecord } from '../../lib/supabase';
import { formatCompactCount, parseSocialVideoUrl } from '../../lib/socialEmbed';

interface VerifyCoaViewProps {
  settings: SiteSettings;
  initialCertNo: string | null;
  arrivedFromQr: boolean;
}

const REACTION_BUTTONS: Array<{ type: ReactionType; label: string; icon: typeof Heart }> = [
  { type: 'heart', label: 'Love', icon: Heart },
  { type: 'fire', label: 'Fire', icon: Fire },
  { type: 'sparkles', label: 'Craft', icon: Sparkle },
  { type: 'applause', label: 'Applause', icon: HandsClapping },
];

export function VerifyCoaView({ settings, initialCertNo, arrivedFromQr }: VerifyCoaViewProps) {
  const [certInput, setCertInput] = useState(initialCertNo || '');
  const [certificate, setCertificate] = useState<VerifiedCertificate | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);
  const [unlockOpen, setUnlockOpen] = useState(false);
  const [reactions, setReactions] = useState<ReactionMap>({});
  const [reacting, setReacting] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const runVerification = useCallback(async (code: string, unlock?: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) {
      setErrorMsg('Please enter your Certificate Number (example: RMC-YYYY-MMDD-XX).');
      return;
    }
    setLoading(true);
    setErrorMsg(null);
    setUnlockError(null);
    try {
      const record = await verifyCertificateRecord(clean, unlock);
      if (!record) {
        setCertificate(null);
        setErrorMsg(`No authentic RUSHERU certificate matched "${clean}". Double-check the code printed on your physical COA.`);
        return;
      }
      setCertificate(record);
      setReactions(record.onsite_reactions ?? {});
      if (unlock && !record.is_client_unlocked) {
        setUnlockError('That collector last name or PIN did not match our protected record.');
      } else if (unlock && record.is_client_unlocked) {
        setUnlockOpen(false);
        setUnlockInput('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to verify certificate right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialCertNo) {
      setCertInput(initialCertNo);
      void runVerification(initialCertNo);
    } else if (arrivedFromQr) {
      inputRef.current?.focus();
    }
  }, [initialCertNo, arrivedFromQr, runVerification]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runVerification(certInput);
  };

  const handleUnlockSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!certificate) return;
    void runVerification(certificate.certificate_no, unlockInput);
  };

  const handleReact = async (type: ReactionType) => {
    if (!certificate || reacting) return;
    setReacting(type);
    try {
      const nextCounts = await sendArtworkReaction(certificate.id, type);
      setReactions(nextCounts);
    } finally {
      setReacting(null);
    }
  };

  const parsedVideo = parseSocialVideoUrl(certificate?.process_video_url || certificate?.social_post_url);
  const ext = certificate?.external_reactions ?? {};

  return (
    <div className="space-y-8 pb-28 md:pb-16">
      {/* Official Artist Authenticity Banner (Highlighted when scanned from existing My-qr-code QR) */}
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="liquid-glass rounded-[28px] p-6 sm:p-9 space-y-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2.5 max-w-[62ch]">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--accent-gold-soft)] border border-[var(--border-hairline)] text-xs font-semibold text-[var(--ink-primary)]">
              <SealCheck size={16} weight="fill" style={{ color: 'var(--status-verified)' }} aria-hidden="true" />
              <span>
                {arrivedFromQr
                  ? `Official QR Verified · Authentic ${settings.brand_name} Studio Portal`
                  : `Official ${settings.brand_name} Certificate Verification Registry`}
              </span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-semibold text-[var(--ink-primary)]">
              Verify Certificate of Authenticity
            </h1>
            <p className="text-sm sm:text-base text-[var(--ink-secondary)]">
              Every commissioned artwork by {settings.artist_full_name} ({settings.brand_name}) is registered with a unique physical COA number. Scan the QR code on your certificate or enter the number below to confirm authenticity and view its behind-the-process archive.
            </p>
          </div>

          {/* Official Artist Channels Verification */}
          <div className="flex flex-wrap gap-2 shrink-0">
            <a
              href={settings.tiktok_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-btn-glass !min-h-[40px] !px-3.5 text-xs"
            >
              <TiktokLogo size={16} aria-hidden="true" />
              <span>@rusheru_seng</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
            <a
              href={settings.instagram_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-btn-glass !min-h-[40px] !px-3.5 text-xs"
            >
              <InstagramLogo size={16} aria-hidden="true" />
              <span>@rusheruuu</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
            <a
              href={settings.facebook_url}
              target="_blank"
              rel="noopener noreferrer"
              className="ios-btn-glass !min-h-[40px] !px-3.5 text-xs"
            >
              <FacebookLogo size={16} aria-hidden="true" />
              <span>Facebook</span>
              <ArrowUpRight size={13} aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* Lookup Form */}
        <form onSubmit={handleSearchSubmit} className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <QrCode
              size={19}
              className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--ink-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={inputRef}
              type="text"
              value={certInput}
              onChange={(e) => setCertInput(e.target.value)}
              placeholder="Enter Certificate No. (e.g. RMC-YYYY-MMDD-XX)"
              aria-label="Certificate Number"
              className="ios-input !pl-11 uppercase tabular-nums tracking-wide"
            />
          </div>
          <button type="submit" disabled={loading} className="ios-btn-primary sm:min-w-[180px]">
            <MagnifyingGlass size={18} aria-hidden="true" />
            <span>{loading ? 'Checking Registry...' : 'Verify Artwork'}</span>
          </button>
        </form>

        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-[16px] p-4 bg-red-500/10 border border-red-500/25 text-sm text-[var(--status-danger)]"
          >
            <WarningCircle size={19} className="shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}
      </motion.section>

      {/* Verified Digital Certificate of Authenticity + Behind-the-Process Video */}
      {certificate && (
        <motion.div
          key={certificate.id}
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="grid lg:grid-cols-12 gap-6 lg:gap-8 items-start"
        >
          {/* Left: Official Embossed Digital COA Document */}
          <section className="lg:col-span-7 archival-mat rounded-[28px] p-6 sm:p-9 space-y-6 border-2 border-[var(--accent-gold)]/40">
            <div className="text-center space-y-1.5 border-b border-[var(--border-hairline)] pb-5">
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--status-verified)]">
                <CheckCircle size={16} weight="fill" aria-hidden="true" />
                <span>Verified Authentic Original Artwork</span>
              </div>
              <h2 className="font-coa text-3xl sm:text-4xl tracking-[0.06em] text-[var(--ink-primary)]">
                CERTIFICATE OF AUTHENTICITY
              </h2>
              <p className="text-xs sm:text-sm italic text-[var(--ink-secondary)]">
                This certifies that the artwork recorded below is an original, hand-drawn work created by the artist.
              </p>
            </div>

            <div className="grid sm:grid-cols-12 gap-5 items-center">
              {/* Crisp Artwork Record Image */}
              <div className="sm:col-span-5 rounded-[16px] overflow-hidden bg-[#141416] aspect-[4/3] border border-[var(--border-hairline)]">
                {certificate.image_url ? (
                  <img
                    src={certificate.image_url}
                    alt={certificate.title}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs text-white/60">
                    Archival Record
                  </div>
                )}
              </div>

              {/* Structured COA Ledger */}
              <dl className="sm:col-span-7 divide-y divide-[var(--border-hairline)] text-sm">
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">Artist</dt>
                  <dd className="font-medium text-[var(--ink-primary)] text-right">{certificate.artist_name}</dd>
                </div>
                <div className="py-2 flex justify-between items-center gap-3">
                  <dt className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">Collector</dt>
                  <dd className="font-medium text-[var(--ink-primary)] text-right inline-flex items-center gap-1.5">
                    {certificate.is_client_unlocked ? (
                      <LockKeyOpen size={14} style={{ color: 'var(--status-verified)' }} aria-hidden="true" />
                    ) : (
                      <LockKey size={14} style={{ color: 'var(--accent-gold)' }} aria-hidden="true" />
                    )}
                    <span>{certificate.client_display}</span>
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">Medium</dt>
                  <dd className="text-[var(--ink-primary)] text-right">{certificate.medium || 'Graphite on Vellum'}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">Date Created</dt>
                  <dd className="text-[var(--ink-primary)] text-right tabular-nums">
                    {certificate.date_created
                      ? new Date(certificate.date_created).toLocaleDateString('en-US', {
                          month: '2-digit',
                          day: '2-digit',
                          year: 'numeric',
                        })
                      : 'Archival Studio Record'}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">Artwork</dt>
                  <dd className="font-medium text-[var(--ink-primary)] text-right">{certificate.title}</dd>
                </div>
                <div className="py-2 flex justify-between gap-3">
                  <dt className="text-xs uppercase tracking-wider text-[var(--ink-muted)]">Certificate No.</dt>
                  <dd className="font-semibold text-[var(--accent-gold)] text-right tabular-nums">
                    {certificate.certificate_no}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Optional Collector Privacy Unlock */}
            {certificate.can_unlock && (
              <div className="rounded-[16px] p-4 bg-[var(--bg-ground)] border border-[var(--border-hairline)] space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[var(--ink-secondary)]">
                    Collector name is privacy-masked by default to safeguard client details.
                  </span>
                  <button
                    type="button"
                    onClick={() => setUnlockOpen((v) => !v)}
                    className="text-xs font-semibold text-[var(--accent-gold)] hover:underline cursor-pointer"
                  >
                    {unlockOpen ? 'Hide collector unlock' : 'Are you the collector? Reveal full name'}
                  </button>
                </div>

                {unlockOpen && (
                  <form onSubmit={handleUnlockSubmit} className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="text"
                      value={unlockInput}
                      onChange={(e) => setUnlockInput(e.target.value)}
                      placeholder="Enter collector last name or COA PIN"
                      className="ios-input !min-h-[40px] text-xs"
                      required
                    />
                    <button type="submit" disabled={loading} className="ios-btn-primary !min-h-[40px] text-xs">
                      Verify Collector
                    </button>
                  </form>
                )}
                {unlockError && <p className="text-xs text-[var(--status-danger)]">{unlockError}</p>}
              </div>
            )}

            {/* Gold Authenticity Seal & Signature Footer */}
            <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div
                  className="w-14 h-14 rounded-full flex items-center justify-center border-2 border-[var(--accent-gold)] bg-[var(--accent-gold-soft)] shrink-0"
                  aria-hidden="true"
                >
                  <SealCheck size={28} weight="duotone" style={{ color: 'var(--accent-gold)' }} />
                </div>
                <div className="text-xs text-[var(--ink-secondary)]">
                  <p className="font-semibold text-[var(--ink-primary)]">Certified Original · Hand-Drawn</p>
                  <p>Digital registry matches physical embossed seal.</p>
                </div>
              </div>

              <div className="text-right">
                <p className="font-coa italic text-lg text-[var(--ink-primary)]">{certificate.artist_name}</p>
                <p className="text-[11px] tracking-[0.24em] uppercase text-[var(--ink-muted)]">
                  {settings.brand_name} · ARTIST
                </p>
              </div>
            </div>
          </section>

          {/* Right: Behind-the-Process Video Preview + Synced Social & On-Site Reactions */}
          <aside className="lg:col-span-5 space-y-5">
            <div className="liquid-glass rounded-[28px] p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FilmStrip size={20} style={{ color: 'var(--accent-gold)' }} aria-hidden="true" />
                  <h3 className="text-lg font-semibold text-[var(--ink-primary)]">Behind the Process</h3>
                </div>
                {parsedVideo && (
                  <span className="text-xs font-medium text-[var(--ink-secondary)]">{parsedVideo.label}</span>
                )}
              </div>

              {parsedVideo?.embedUrl ? (
                parsedVideo.platform === 'direct' ? (
                  <video
                    src={parsedVideo.embedUrl}
                    controls
                    playsInline
                    className="w-full rounded-[18px] bg-black max-h-[420px]"
                  />
                ) : (
                  <div
                    className={`w-full rounded-[18px] overflow-hidden bg-black border border-[var(--border-hairline)] ${
                      parsedVideo.aspect === 'portrait' ? 'aspect-[9/14] max-h-[460px]' : 'aspect-video'
                    }`}
                  >
                    <iframe
                      src={parsedVideo.embedUrl}
                      title={`Behind the process video for ${certificate.title}`}
                      className="w-full h-full border-0"
                      allow="autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                )
              ) : (
                <div className="rounded-[20px] p-5 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-4">
                  <div className="relative rounded-[14px] overflow-hidden bg-[#141416] aspect-video flex items-center justify-center">
                    {certificate.image_url && (
                      <img
                        src={certificate.image_url}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover opacity-45"
                      />
                    )}
                    <div className="relative z-10 text-center text-white p-4 space-y-2">
                      <PlayCircle size={44} weight="duotone" className="mx-auto" aria-hidden="true" />
                      <p className="text-sm font-medium">Watch Drawing Process on {parsedVideo?.label || 'Social Media'}</p>
                    </div>
                  </div>
                  {parsedVideo?.originalUrl && (
                    <a
                      href={parsedVideo.originalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ios-btn-primary w-full"
                    >
                      <span>Open Process Video on {parsedVideo.label}</span>
                      <ArrowUpRight size={17} aria-hidden="true" />
                    </a>
                  )}
                </div>
              )}

              {/* Synced External Social Reactions */}
              <div className="rounded-[18px] p-4 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--ink-primary)]">
                    Synced Social Engagement ({ext.platform || certificate.social_platform || 'Social'})
                  </span>
                  {certificate.social_post_url && (
                    <a
                      href={certificate.social_post_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-[var(--accent-gold)] hover:underline"
                    >
                      <span>Original Post</span>
                      <ArrowUpRight size={13} aria-hidden="true" />
                    </a>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-center tabular-nums">
                  <div className="rounded-[12px] p-2.5 bg-[var(--bg-ground)]">
                    <p className="text-sm font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1">
                      <Heart size={14} weight="fill" aria-hidden="true" />
                      {formatCompactCount(ext.likes)}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">Likes</p>
                  </div>
                  <div className="rounded-[12px] p-2.5 bg-[var(--bg-ground)]">
                    <p className="text-sm font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1">
                      <ChatCircle size={14} aria-hidden="true" />
                      {formatCompactCount(ext.comments)}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">Comments</p>
                  </div>
                  <div className="rounded-[12px] p-2.5 bg-[var(--bg-ground)]">
                    <p className="text-sm font-semibold text-[var(--ink-primary)] inline-flex items-center gap-1">
                      <ShareFat size={14} aria-hidden="true" />
                      {formatCompactCount(ext.shares)}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">Shares</p>
                  </div>
                </div>

                {certificate.reactions_enabled && (
                  <div className="pt-2 border-t border-[var(--border-hairline)] space-y-2">
                    <p className="text-[11px] text-[var(--ink-muted)]">Leave an appreciation reaction</p>
                    <div className="flex flex-wrap gap-2">
                      {REACTION_BUTTONS.map(({ type, label, icon: Icon }) => {
                        const count = Number(reactions[type] ?? 0);
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => handleReact(type)}
                            disabled={reacting === type}
                            aria-label={`${label} (${count})`}
                            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-full text-xs font-medium bg-[var(--bg-ground)] border border-[var(--border-hairline)] text-[var(--ink-primary)] hover:border-[var(--border-strong)] active:scale-95 transition cursor-pointer tabular-nums"
                          >
                            <Icon size={15} weight={count > 0 ? 'duotone' : 'regular'} aria-hidden="true" />
                            <span>{count}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </aside>
        </motion.div>
      )}
    </div>
  );
}
