import { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  CheckCircle,
  Copy,
  DownloadSimple,
  FloppyDisk,
  Gavel,
  ImagesSquare,
  Plus,
  QrCode,
  ShieldCheck,
  SignOut,
  SlidersHorizontal,
  Trash,
  UploadSimple,
  WarningCircle,
} from '@phosphor-icons/react';
import type { AdminArtwork, AdminBid, ShopItem, SiteSettings, Sketchbook } from '../../types/cms';
import { supabase, uploadStudioAsset } from '../../lib/supabase';
import {
  EXISTING_INDEPENDENT_QR_URL,
  buildCertificateVerifyUrl,
  downloadCertificateQrPng,
  downloadUrlQrPng,
  renderQrToDataUrl,
} from '../../lib/qr';
import { formatCurrency } from '../../lib/socialEmbed';
import { SketchbookScanStudioModal } from './SketchbookScanStudioModal';

interface AdminCmsViewProps {
  isAdmin: boolean;
  userEmail: string | null;
  settings: SiteSettings;
  sketchbooks: Sketchbook[];
  onAuthChanged: () => Promise<void>;
  onDataMutated: () => Promise<void>;
}

type CmsSection = 'site' | 'gallery' | 'shop' | 'sketchbook' | 'qr';

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminCmsView({
  isAdmin,
  userEmail,
  settings,
  sketchbooks,
  onAuthChanged,
  onDataMutated,
}: AdminCmsViewProps) {
  // Auth Login State
  const [loginEmail, setLoginEmail] = useState('rusheruart@gmail.com');
  const [loginPassword, setLoginPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authErr, setAuthErr] = useState<string | null>(null);

  // Active CMS Tab
  const [section, setSection] = useState<CmsSection>('site');
  const [toast, setToast] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Site Settings Editor
  const [siteDraft, setSiteDraft] = useState<SiteSettings>(settings);
  useEffect(() => setSiteDraft(settings), [settings]);

  // Admin Artworks / COA Editor
  const [artworks, setArtworks] = useState<AdminArtwork[]>([]);
  const [editingArtwork, setEditingArtwork] = useState<Partial<AdminArtwork> | null>(null);
  const [qrPreviewUrl, setQrPreviewUrl] = useState<string | null>(null);
  const [qrPreviewCert, setQrPreviewCert] = useState<string | null>(null);
  const [qrPreviewJustCreated, setQrPreviewJustCreated] = useState(false);
  const [formQrPreviewUrl, setFormQrPreviewUrl] = useState<string | null>(null);
  const [independentQrCerts, setIndependentQrCerts] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem('rusheru_independent_qr_certs');
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [editingUsesIndependentQr, setEditingUsesIndependentQr] = useState(false);

  // Admin Shop & Bids Editor
  const [shopItems, setShopItems] = useState<ShopItem[]>([]);
  const [editingShop, setEditingShop] = useState<Partial<ShopItem> | null>(null);
  const [expandedBidsItemId, setExpandedBidsItemId] = useState<string | null>(null);
  const [adminBids, setAdminBids] = useState<Record<string, AdminBid[]>>({});

  // Admin Sketchbook Page Form
  const [targetBookId, setTargetBookId] = useState<string>('');
  const [scanStudioOpen, setScanStudioOpen] = useState(false);
  const [pageDraft, setPageDraft] = useState({
    title: '',
    medium: 'Graphite on Vellum',
    date_sketched: '',
    notes: '',
    image_url: '',
  });
  const [bookDraft, setBookDraft] = useState({
    title: '',
    subtitle: '',
    cover_color: '#1E1F24',
    paper_tone: '#F7F4ED',
  });

  // Independent Client QR Config (Rusheru/My-qr-code)
  const [deployBaseUrl, setDeployBaseUrl] = useState('https://rusheru.github.io/Rusheru-Art-Website');
  const [independentTargetCert, setIndependentTargetCert] = useState('');

  const persistIndependentQrMap = useCallback((nextMap: Record<string, boolean>) => {
    setIndependentQrCerts(nextMap);
    try {
      window.localStorage.setItem('rusheru_independent_qr_certs', JSON.stringify(nextMap));
    } catch {
      // Ignore storage quota errors
    }
  }, []);

  useEffect(() => {
    const cert = editingArtwork?.certificate_no?.trim().toUpperCase();
    if (!editingArtwork || !cert) {
      setFormQrPreviewUrl(null);
      return;
    }
    let cancelled = false;
    const targetUrl = editingUsesIndependentQr
      ? EXISTING_INDEPENDENT_QR_URL
      : buildCertificateVerifyUrl(cert, deployBaseUrl);
    void renderQrToDataUrl(targetUrl, 360).then((dataUrl) => {
      if (!cancelled) setFormQrPreviewUrl(dataUrl);
    });
    return () => {
      cancelled = true;
    };
  }, [editingArtwork, editingUsesIndependentQr, deployBaseUrl]);

  const flashToast = (msg: string) => {
    setErrorBanner(null);
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const loadAdminData = useCallback(async () => {
    if (!isAdmin) return;
    const [artRes, shopRes] = await Promise.all([
      supabase.from('artworks').select('*').order('sort_order', { ascending: true }).order('created_at', { ascending: false }),
      supabase.from('shop_items').select('*').order('created_at', { ascending: false }),
    ]);
    if (!artRes.error && artRes.data) setArtworks(artRes.data as AdminArtwork[]);
    if (!shopRes.error && shopRes.data) {
      setShopItems(
        (shopRes.data as ShopItem[]).map((s) => ({
          ...s,
          price: s.price !== null ? Number(s.price) : null,
          starting_bid: s.starting_bid !== null ? Number(s.starting_bid) : null,
          bid_increment: Number(s.bid_increment ?? 200),
          claim_window_hours: Number(s.claim_window_hours ?? 24),
          images: Array.isArray(s.images) ? s.images : [],
        })),
      );
    }
  }, [isAdmin]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  useEffect(() => {
    if (!targetBookId && sketchbooks.length > 0) {
      setTargetBookId(sketchbooks[0].id);
    }
  }, [sketchbooks, targetBookId]);

  const loadBidsForAdmin = async (shopItemId: string) => {
    const { data, error } = await supabase
      .from('bids')
      .select('*')
      .eq('shop_item_id', shopItemId)
      .order('amount', { ascending: false })
      .order('created_at', { ascending: true });
    if (!error && data) {
      setAdminBids((prev) => ({
        ...prev,
        [shopItemId]: (data as AdminBid[]).map((b) => ({
          ...b,
          amount: Number(b.amount),
          max_budget: b.max_budget !== null ? Number(b.max_budget) : null,
        })),
      }));
    }
  };

  // Auth handlers
  const handlePasswordSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthErr(null);
    setAuthMsg(null);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: loginEmail.trim(),
        password: loginPassword,
      });
      if (error) throw error;
      setLoginPassword('');
      await onAuthChanged();
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleMagicLink = async () => {
    if (!loginEmail.trim()) return;
    setAuthBusy(true);
    setAuthErr(null);
    setAuthMsg(null);
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email: loginEmail.trim(),
        options: { emailRedirectTo: `${window.location.origin}${window.location.pathname}#admin` },
      });
      if (error) throw error;
      setAuthMsg('Magic sign-in link sent to your owner email inbox.');
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Could not send magic link.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    await onAuthChanged();
  };

  // Save Site Settings
  const handleSaveSiteSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorBanner(null);
    try {
      const { error } = await supabase
        .from('site_settings')
        .update({
          brand_name: siteDraft.brand_name,
          artist_full_name: siteDraft.artist_full_name,
          role_line: siteDraft.role_line,
          hero_headline: siteDraft.hero_headline,
          hero_subtext: siteDraft.hero_subtext,
          about_heading: siteDraft.about_heading,
          about_body: siteDraft.about_body,
          commission_note: siteDraft.commission_note,
          backdrop_sketch_url: siteDraft.backdrop_sketch_url,
          backdrop_opacity: Number(siteDraft.backdrop_opacity),
          default_theme: siteDraft.default_theme,
          tiktok_url: siteDraft.tiktok_url,
          facebook_url: siteDraft.facebook_url,
          instagram_url: siteDraft.instagram_url,
          booking_url: siteDraft.booking_url,
          default_bid_increment: Number(siteDraft.default_bid_increment),
          default_claim_window_hours: Number(siteDraft.default_claim_window_hours),
          default_cascade_notice: siteDraft.default_cascade_notice,
          updated_at: new Date().toISOString(),
        })
        .eq('id', 1);
      if (error) throw error;
      await onDataMutated();
      flashToast('Site settings & glass backdrop saved live.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save site settings.');
    } finally {
      setSaving(false);
    }
  };

  // Save Artwork / COA
  const handleSaveArtwork = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingArtwork) return;
    setSaving(true);
    setErrorBanner(null);
    try {
      const payload = {
        certificate_no: (editingArtwork.certificate_no || '').trim().toUpperCase(),
        artist_name: editingArtwork.artist_name?.trim() || siteDraft.artist_full_name,
        title: (editingArtwork.title || '').trim(),
        client: editingArtwork.client?.trim() || null,
        medium: editingArtwork.medium?.trim() || null,
        dimensions: editingArtwork.dimensions?.trim() || null,
        date_created: editingArtwork.date_created || null,
        description: editingArtwork.description?.trim() || null,
        category: editingArtwork.category?.trim() || 'portrait',
        image_url: editingArtwork.image_url?.trim() || null,
        is_published: editingArtwork.is_published ?? true,
        show_in_gallery: editingArtwork.show_in_gallery ?? true,
        coa_privacy_mode: editingArtwork.coa_privacy_mode || 'masked',
        coa_unlock_pin: editingArtwork.coa_unlock_pin?.trim() || null,
        allow_lastname_unlock: editingArtwork.allow_lastname_unlock ?? true,
        social_platform: editingArtwork.social_platform || 'tiktok',
        social_post_url: editingArtwork.social_post_url?.trim() || null,
        process_video_url: editingArtwork.process_video_url?.trim() || null,
        external_reactions: editingArtwork.external_reactions ?? {
          likes: 0,
          comments: 0,
          shares: 0,
          platform: 'TikTok',
        },
        reactions_enabled: editingArtwork.reactions_enabled ?? true,
        sort_order: Number(editingArtwork.sort_order ?? 10),
      };

      const isNewArtwork = !editingArtwork.id;
      const savedCertNo = payload.certificate_no;

      if (editingArtwork.id) {
        const { error } = await supabase.from('artworks').update(payload).eq('id', editingArtwork.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('artworks').insert(payload);
        if (error) throw error;
      }

      const nextIndependentMap = { ...independentQrCerts };
      if (editingUsesIndependentQr) {
        nextIndependentMap[savedCertNo] = true;
      } else {
        delete nextIndependentMap[savedCertNo];
      }
      persistIndependentQrMap(nextIndependentMap);

      setEditingArtwork(null);
      await loadAdminData();
      await onDataMutated();
      flashToast('Artwork & COA record saved.');

      if (isNewArtwork && savedCertNo) {
        await handlePreviewQr(savedCertNo, true);
      }
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not save artwork.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteArtwork = async (art: AdminArtwork) => {
    if (!window.confirm(`Delete artwork "${art.title}" (${art.certificate_no}) permanently?`)) return;
    const { error } = await supabase.from('artworks').delete().eq('id', art.id);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    await loadAdminData();
    await onDataMutated();
    flashToast('Artwork removed.');
  };

  const handlePreviewQr = async (certNo: string, justCreated = false) => {
    const cleanCert = certNo.trim().toUpperCase();
    const isIndependent = Boolean(independentQrCerts[cleanCert]);
    const url = isIndependent
      ? EXISTING_INDEPENDENT_QR_URL
      : buildCertificateVerifyUrl(cleanCert, deployBaseUrl);
    const dataUrl = await renderQrToDataUrl(url, 480);
    setQrPreviewCert(cleanCert);
    setQrPreviewUrl(dataUrl);
    setQrPreviewJustCreated(justCreated);
  };

  // Save Shop / Auction Item
  const handleSaveShopItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShop) return;
    setSaving(true);
    setErrorBanner(null);
    try {
      const payload = {
        title: (editingShop.title || '').trim(),
        category: editingShop.category?.trim() || 'Original Drawing',
        medium: editingShop.medium?.trim() || 'Graphite on Vellum',
        dimensions: editingShop.dimensions?.trim() || null,
        price: editingShop.price !== undefined && editingShop.price !== null ? Number(editingShop.price) : null,
        currency: editingShop.currency || 'PHP',
        stock: editingShop.stock !== undefined && editingShop.stock !== null ? Number(editingShop.stock) : 1,
        images: editingShop.images?.length ? editingShop.images : ['./assets/sketch-backdrop.png'],
        description: editingShop.description?.trim() || null,
        for_sale: true,
        bidding_enabled: Boolean(editingShop.bidding_enabled),
        starting_bid: editingShop.starting_bid !== undefined && editingShop.starting_bid !== null ? Number(editingShop.starting_bid) : null,
        bid_increment: Number(editingShop.bid_increment ?? siteDraft.default_bid_increment),
        claim_window_hours: Number(editingShop.claim_window_hours ?? siteDraft.default_claim_window_hours),
        cascade_notice: editingShop.cascade_notice?.trim() || null,
        ends_at: editingShop.ends_at ? new Date(editingShop.ends_at).toISOString() : null,
        status: editingShop.status || 'available',
        is_published: editingShop.is_published ?? true,
      };

      if (editingShop.id) {
        const { error } = await supabase.from('shop_items').update(payload).eq('id', editingShop.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from('shop_items').insert(payload);
        if (error) throw error;
      }
      setEditingShop(null);
      await loadAdminData();
      await onDataMutated();
      flashToast('Shop & auction listing saved.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save shop listing.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteShopItem = async (item: ShopItem) => {
    if (!window.confirm(`Delete shop listing "${item.title}"?`)) return;
    const { error } = await supabase.from('shop_items').delete().eq('id', item.id);
    if (error) {
      setErrorBanner(error.message);
      return;
    }
    await loadAdminData();
    await onDataMutated();
    flashToast('Shop listing deleted.');
  };

  const handleConfirmWinner = async (item: ShopItem, bid: AdminBid) => {
    setSaving(true);
    try {
      await supabase.from('bids').update({ claim_status: 'claimed' }).eq('id', bid.id);
      await supabase
        .from('shop_items')
        .update({ claimed_by_bid_id: bid.id, status: 'sold' })
        .eq('id', item.id);
      await loadBidsForAdmin(item.id);
      await loadAdminData();
      await onDataMutated();
      flashToast(`Marked ${bid.bidder_email} as confirmed winner.`);
    } finally {
      setSaving(false);
    }
  };

  const handlePassToRunnerUp = async (item: ShopItem, bid: AdminBid) => {
    setSaving(true);
    try {
      await supabase.from('bids').update({ claim_status: 'forfeited' }).eq('id', bid.id);
      await loadBidsForAdmin(item.id);
      await onDataMutated();
      flashToast(`Passed purchase rights past ${bid.bidder_email} to the next ranked bidder.`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBid = async (itemId: string, bidId: string) => {
    if (!window.confirm('Delete this bid permanently?')) return;
    await supabase.from('bids').delete().eq('id', bidId);
    await loadBidsForAdmin(itemId);
    await onDataMutated();
    flashToast('Bid removed.');
  };

  // Sketchbook CMS handlers
  const handleAddSketchPage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetBookId || !pageDraft.image_url.trim()) return;
    setSaving(true);
    try {
      const book = sketchbooks.find((b) => b.id === targetBookId);
      const nextNum = (book?.pages?.reduce((m, p) => Math.max(m, p.page_number), 0) ?? 0) + 1;
      const { error } = await supabase.from('sketchbook_pages').insert({
        sketchbook_id: targetBookId,
        page_number: nextNum,
        image_url: pageDraft.image_url.trim(),
        title: pageDraft.title.trim() || `Study Page ${nextNum}`,
        medium: pageDraft.medium.trim() || 'Graphite on Vellum',
        date_sketched: pageDraft.date_sketched.trim() || null,
        notes: pageDraft.notes.trim() || null,
      });
      if (error) throw error;
      setPageDraft({ title: '', medium: 'Graphite on Vellum', date_sketched: '', notes: '', image_url: '' });
      await onDataMutated();
      flashToast('Drawing inserted into sketchbook.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not insert sketchbook page.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateSketchbook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookDraft.title.trim()) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('sketchbooks').insert({
        title: bookDraft.title.trim(),
        subtitle: bookDraft.subtitle.trim() || null,
        cover_color: bookDraft.cover_color,
        paper_tone: bookDraft.paper_tone,
        sort_order: sketchbooks.length + 1,
        is_published: true,
      });
      if (error) throw error;
      setBookDraft({ title: '', subtitle: '', cover_color: '#1E1F24', paper_tone: '#F7F4ED' });
      await onDataMutated();
      flashToast('New hardcover sketchbook created.');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Could not create sketchbook.');
    } finally {
      setSaving(false);
    }
  };

  const cleanTargetCert = independentTargetCert.trim().toUpperCase();
  const specificCoaRedirectUrl = cleanTargetCert
    ? `${deployBaseUrl.replace(/\/$/, '')}/?cert=${encodeURIComponent(cleanTargetCert)}&source=qr#verify`
    : `${deployBaseUrl.replace(/\/$/, '')}/?source=qr#verify`;

  const legacyRedirectHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>RUSHERU — Certificate of Authenticity Verification</title>
  <meta http-equiv="refresh" content="0;url=${specificCoaRedirectUrl}" />
  <script>
    (function () {
      var params = new URLSearchParams(window.location.search);
      var cert = params.get('cert') || ${cleanTargetCert ? `'${cleanTargetCert}'` : "''"};
      var base = '${deployBaseUrl.replace(/\/$/, '')}';
      var target = cert
        ? base + '/?cert=' + encodeURIComponent(cert) + '&source=qr#verify'
        : base + '/?source=qr#verify';
      window.location.replace(target);
    })();
  </script>
</head>
<body style="font-family:-apple-system,system-ui,sans-serif;padding:40px;text-align:center;">
  <p>Redirecting to official RUSHERU Certificate of Authenticity...</p>
  <p><a href="${specificCoaRedirectUrl}">Open Certificate Verification</a></p>
</body>
</html>`;

  /* =========================================================================
     UNAUTHENTICATED OWNER GATE
     ========================================================================= */
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto py-8 pb-28">
        <div className="liquid-glass-strong rounded-[28px] p-7 sm:p-8 space-y-6">
          <div className="space-y-2">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-gold-soft)] border border-[var(--border-hairline)] flex items-center justify-center">
              <ShieldCheck size={24} style={{ color: 'var(--accent-gold)' }} aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-semibold text-[var(--ink-primary)]">Super Admin Studio CMS</h1>
            <p className="text-sm text-[var(--ink-secondary)]">
              Owner-only access protected by Supabase Row-Level Security. Sign in with your registered RUSHERU admin account to manage the entire website.
            </p>
          </div>

          {authErr && (
            <div role="alert" className="rounded-[14px] p-3 text-xs bg-red-500/10 border border-red-500/25 text-[var(--status-danger)]">
              {authErr}
            </div>
          )}
          {authMsg && (
            <div role="status" className="rounded-[14px] p-3 text-xs bg-emerald-500/10 border border-emerald-500/25 text-[var(--status-verified)]">
              {authMsg}
            </div>
          )}

          <form onSubmit={handlePasswordSignIn} className="space-y-3.5">
            <div className="space-y-1">
              <label htmlFor="admin-email" className="text-xs font-medium text-[var(--ink-secondary)]">
                Owner Email
              </label>
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="ios-input"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="admin-password" className="text-xs font-medium text-[var(--ink-secondary)]">
                Password
              </label>
              <input
                id="admin-password"
                type="password"
                required
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="Enter Supabase admin password"
                className="ios-input"
              />
            </div>

            <button type="submit" disabled={authBusy} className="ios-btn-primary w-full">
              <span>{authBusy ? 'Signing In...' : 'Sign In as Super Admin'}</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </form>

          <div className="pt-3 border-t border-[var(--border-hairline)] flex flex-col gap-2">
            <button type="button" onClick={handleMagicLink} disabled={authBusy} className="ios-btn-glass w-full text-xs">
              Send Magic Login Link to Email Instead
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* =========================================================================
     AUTHENTICATED SUPER ADMIN CMS WORKSPACE (Operate Mode)
     ========================================================================= */
  return (
    <div className="space-y-6 pb-28 md:pb-16">
      {/* Top Admin Header */}
      <div className="liquid-glass rounded-[26px] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent-gold-soft)] border border-[var(--border-hairline)] flex items-center justify-center">
            <ShieldCheck size={22} weight="fill" style={{ color: 'var(--status-verified)' }} aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-[var(--ink-primary)]">
              RUSHERU Custom CMS
            </h1>
            <p className="text-xs text-[var(--ink-secondary)]">
              Super Admin session: <strong>{userEmail}</strong> · Changes update the live site immediately
            </p>
          </div>
        </div>

        <button type="button" onClick={handleSignOut} className="ios-btn-glass !min-h-[40px] text-xs">
          <SignOut size={16} aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Status Toast / Error */}
      {toast && (
        <div role="status" className="rounded-[16px] px-4 py-3 bg-emerald-500/12 border border-emerald-500/30 text-sm text-[var(--status-verified)] flex items-center gap-2">
          <CheckCircle size={18} weight="fill" aria-hidden="true" />
          <span>{toast}</span>
        </div>
      )}
      {errorBanner && (
        <div role="alert" className="rounded-[16px] px-4 py-3 bg-red-500/12 border border-red-500/30 text-sm text-[var(--status-danger)] flex items-center gap-2">
          <WarningCircle size={18} weight="fill" aria-hidden="true" />
          <span>{errorBanner}</span>
        </div>
      )}

      {/* CMS Section Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['site', 'Site & Sketch Theme', SlidersHorizontal],
            ['gallery', `Gallery & COAs (${artworks.length})`, ImagesSquare],
            ['shop', `Shop & Auctions (${shopItems.length})`, Gavel],
            ['sketchbook', `Sketchbooks (${sketchbooks.length})`, BookOpenText],
            ['qr', 'Independent QR & COA', QrCode],
          ] as const
        ).map(([id, label, Icon]) => {
          const active = section === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setSection(id)}
              className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-full text-sm font-medium cursor-pointer"
              style={{
                background: active ? 'var(--pill-active-bg)' : 'var(--glass-bg-strong)',
                color: active ? 'var(--pill-active-ink)' : 'var(--ink-secondary)',
                border: '1px solid var(--border-hairline)',
              }}
            >
              <Icon size={17} aria-hidden="true" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* ===================================================================
          TAB 1: SITE SETTINGS & SKETCH-BEHIND-GLASS THEME
          =================================================================== */}
      {section === 'site' && (
        <form onSubmit={handleSaveSiteSettings} className="liquid-glass rounded-[28px] p-6 sm:p-8 space-y-6">
          <div className="grid md:grid-cols-2 gap-4">
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
              <span>Brand Name</span>
              <input
                type="text"
                value={siteDraft.brand_name}
                onChange={(e) => setSiteDraft((s) => ({ ...s, brand_name: e.target.value }))}
                className="ios-input"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
              <span>Artist Full Name (Printed on Digital COAs)</span>
              <input
                type="text"
                value={siteDraft.artist_full_name}
                onChange={(e) => setSiteDraft((s) => ({ ...s, artist_full_name: e.target.value }))}
                className="ios-input"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-2">
              <span>Hero Headline</span>
              <input
                type="text"
                value={siteDraft.hero_headline}
                onChange={(e) => setSiteDraft((s) => ({ ...s, hero_headline: e.target.value }))}
                className="ios-input"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-2">
              <span>Hero Subtext</span>
              <textarea
                rows={2}
                value={siteDraft.hero_subtext}
                onChange={(e) => setSiteDraft((s) => ({ ...s, hero_subtext: e.target.value }))}
                className="ios-input"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-2">
              <span>About Story</span>
              <textarea
                rows={3}
                value={siteDraft.about_body}
                onChange={(e) => setSiteDraft((s) => ({ ...s, about_body: e.target.value }))}
                className="ios-input"
              />
            </label>
          </div>

          {/* Background Sketch Behind Glass Controls */}
          <div className="rounded-[20px] p-5 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-4">
            <h2 className="text-base font-semibold text-[var(--ink-primary)]">Sketch Behind iOS Glass Backdrop</h2>
            <div className="grid md:grid-cols-3 gap-4 items-end">
              <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-2">
                <span>Backdrop Drawing URL</span>
                <input
                  type="text"
                  value={siteDraft.backdrop_sketch_url}
                  onChange={(e) => setSiteDraft((s) => ({ ...s, backdrop_sketch_url: e.target.value }))}
                  className="ios-input"
                />
              </label>
              <label className="ios-btn-glass cursor-pointer w-full">
                <UploadSimple size={17} aria-hidden="true" />
                <span>Upload New Sketch</span>
                <input
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (!f) return;
                    setSaving(true);
                    try {
                      const url = await uploadStudioAsset(f, 'backdrops');
                      setSiteDraft((s) => ({ ...s, backdrop_sketch_url: url }));
                    } finally {
                      setSaving(false);
                    }
                  }}
                />
              </label>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                <span>Backdrop Visibility Opacity ({Math.round(siteDraft.backdrop_opacity * 100)}%)</span>
                <input
                  type="range"
                  min={0.08}
                  max={0.45}
                  step={0.02}
                  value={siteDraft.backdrop_opacity}
                  onChange={(e) => setSiteDraft((s) => ({ ...s, backdrop_opacity: Number(e.target.value) }))}
                  className="w-full"
                />
              </label>
              <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                <span>Default Glass Mode</span>
                <select
                  value={siteDraft.default_theme}
                  onChange={(e) => setSiteDraft((s) => ({ ...s, default_theme: e.target.value as 'light' | 'dark' }))}
                  className="ios-input"
                >
                  <option value="light">Light Vellum Studio Glass</option>
                  <option value="dark">Dark Charcoal &amp; Gold Glass</option>
                </select>
              </label>
            </div>
          </div>

          {/* Default Auction & Social Links */}
          <div className="grid md:grid-cols-3 gap-4">
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
              <span>TikTok URL</span>
              <input
                type="url"
                value={siteDraft.tiktok_url}
                onChange={(e) => setSiteDraft((s) => ({ ...s, tiktok_url: e.target.value }))}
                className="ios-input"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
              <span>Instagram URL</span>
              <input
                type="url"
                value={siteDraft.instagram_url}
                onChange={(e) => setSiteDraft((s) => ({ ...s, instagram_url: e.target.value }))}
                className="ios-input"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
              <span>Facebook URL</span>
              <input
                type="url"
                value={siteDraft.facebook_url}
                onChange={(e) => setSiteDraft((s) => ({ ...s, facebook_url: e.target.value }))}
                className="ios-input"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
              <span>Default Bid Increment (PHP)</span>
              <input
                type="number"
                value={siteDraft.default_bid_increment}
                onChange={(e) => setSiteDraft((s) => ({ ...s, default_bid_increment: Number(e.target.value) }))}
                className="ios-input tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
              <span>Default Winner Claim Window (Hours)</span>
              <input
                type="number"
                min={1}
                value={siteDraft.default_claim_window_hours}
                onChange={(e) => setSiteDraft((s) => ({ ...s, default_claim_window_hours: Number(e.target.value) }))}
                className="ios-input tabular-nums"
              />
            </label>
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-3">
              <span>Default Cascading Runner-Up Policy Text (use {'{hours}'} placeholder)</span>
              <textarea
                rows={2}
                value={siteDraft.default_cascade_notice}
                onChange={(e) => setSiteDraft((s) => ({ ...s, default_cascade_notice: e.target.value }))}
                className="ios-input"
              />
            </label>
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="ios-btn-primary">
              <FloppyDisk size={18} aria-hidden="true" />
              <span>{saving ? 'Saving...' : 'Save Site Configuration'}</span>
            </button>
          </div>
        </form>
      )}

      {/* ===================================================================
          TAB 2: GALLERY & COA CERTIFICATES MANAGER
          =================================================================== */}
      {section === 'gallery' && (
        <div className="space-y-5">
          <div className="flex justify-between items-center">
            <p className="text-sm text-[var(--ink-secondary)]">
              Manage commission records, client privacy masking, behind-the-process social videos, and per-COA QR codes.
            </p>
            <button
              type="button"
              onClick={() => {
                const now = new Date();
                const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}${String(now.getDate()).padStart(2, '0')}`;
                setEditingUsesIndependentQr(false);
                setEditingArtwork({
                  certificate_no: `RMC-${stamp}-${String(artworks.length + 1).padStart(2, '0')}`,
                  artist_name: siteDraft.artist_full_name,
                  title: '',
                  client: '',
                  medium: 'Graphite & Charcoal on Vellum',
                  dimensions: 'A4 Archival Vellum (210 × 297 mm)',
                  category: 'portrait',
                  coa_privacy_mode: 'masked',
                  allow_lastname_unlock: true,
                  is_published: true,
                  show_in_gallery: true,
                  reactions_enabled: true,
                  social_platform: 'tiktok',
                  external_reactions: { likes: 0, comments: 0, shares: 0, platform: 'TikTok' },
                  sort_order: artworks.length + 1,
                });
              }}
              className="ios-btn-primary"
            >
              <Plus size={17} aria-hidden="true" />
              <span>Add Artwork / COA</span>
            </button>
          </div>

          {editingArtwork && (
            <form onSubmit={handleSaveArtwork} className="liquid-glass-strong rounded-[26px] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
                  {editingArtwork.id ? 'Edit Artwork & COA' : 'New Commission & COA Record'}
                </h2>
                <button type="button" onClick={() => setEditingArtwork(null)} className="ios-btn-glass !min-h-[36px] text-xs">
                  Cancel
                </button>
              </div>

              <div className="grid md:grid-cols-3 gap-3.5">
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Certificate No. (Hidden in Gallery)</span>
                  <input
                    required
                    type="text"
                    value={editingArtwork.certificate_no || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, certificate_no: e.target.value }))}
                    className="ios-input uppercase tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Artwork Title</span>
                  <input
                    required
                    type="text"
                    value={editingArtwork.title || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, title: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Client Full Name (Protected on Public Views)</span>
                  <input
                    type="text"
                    value={editingArtwork.client || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, client: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Medium</span>
                  <input
                    type="text"
                    value={editingArtwork.medium || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, medium: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Dimensions</span>
                  <input
                    type="text"
                    value={editingArtwork.dimensions || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, dimensions: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Date Created</span>
                  <input
                    type="date"
                    value={editingArtwork.date_created || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, date_created: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>COA Client Privacy Mode</span>
                  <select
                    value={editingArtwork.coa_privacy_mode || 'masked'}
                    onChange={(e) =>
                      setEditingArtwork((a) => ({
                        ...a,
                        coa_privacy_mode: e.target.value as 'masked' | 'hidden' | 'public',
                      }))
                    }
                    className="ios-input"
                  >
                    <option value="masked">Masked (J*** V******** + Collector Unlock)</option>
                    <option value="hidden">Fully Hidden (Protected Collector)</option>
                    <option value="public">Public Full Name on COA Verify</option>
                  </select>
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Optional COA Unlock PIN</span>
                  <input
                    type="text"
                    placeholder="Optional private code"
                    value={editingArtwork.coa_unlock_pin || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, coa_unlock_pin: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Category</span>
                  <input
                    type="text"
                    value={editingArtwork.category || 'portrait'}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, category: e.target.value }))}
                    className="ios-input"
                  />
                </label>
              </div>

              {/* Image Upload + URL */}
              <div className="grid md:grid-cols-3 gap-3 items-end">
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-2">
                  <span>Artwork Image URL</span>
                  <input
                    type="text"
                    value={editingArtwork.image_url || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, image_url: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="ios-btn-glass cursor-pointer w-full">
                  <UploadSimple size={16} aria-hidden="true" />
                  <span>Upload Image</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const url = await uploadStudioAsset(f, 'artworks');
                      setEditingArtwork((a) => ({ ...a, image_url: url }));
                    }}
                  />
                </label>
              </div>

              {/* Behind-the-Process Video & External Social Sync */}
              <div className="grid md:grid-cols-2 gap-3.5">
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Behind-the-Process Video URL (TikTok / IG Reel / FB / YouTube / MP4)</span>
                  <input
                    type="url"
                    placeholder="https://www.tiktok.com/@rusheru_seng/video/..."
                    value={editingArtwork.process_video_url || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, process_video_url: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>External Social Post URL</span>
                  <input
                    type="url"
                    value={editingArtwork.social_post_url || ''}
                    onChange={(e) => setEditingArtwork((a) => ({ ...a, social_post_url: e.target.value }))}
                    className="ios-input"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Social Platform Label</span>
                  <input
                    type="text"
                    value={editingArtwork.external_reactions?.platform || 'TikTok'}
                    onChange={(e) =>
                      setEditingArtwork((a) => ({
                        ...a,
                        social_platform: e.target.value.toLowerCase(),
                        external_reactions: { ...(a?.external_reactions ?? {}), platform: e.target.value },
                      }))
                    }
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Synced Likes</span>
                  <input
                    type="number"
                    value={editingArtwork.external_reactions?.likes ?? 0}
                    onChange={(e) =>
                      setEditingArtwork((a) => ({
                        ...a,
                        external_reactions: { ...(a?.external_reactions ?? {}), likes: Number(e.target.value) },
                      }))
                    }
                    className="ios-input tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Synced Comments</span>
                  <input
                    type="number"
                    value={editingArtwork.external_reactions?.comments ?? 0}
                    onChange={(e) =>
                      setEditingArtwork((a) => ({
                        ...a,
                        external_reactions: { ...(a?.external_reactions ?? {}), comments: Number(e.target.value) },
                      }))
                    }
                    className="ios-input tabular-nums"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Synced Shares</span>
                  <input
                    type="number"
                    value={editingArtwork.external_reactions?.shares ?? 0}
                    onChange={(e) =>
                      setEditingArtwork((a) => ({
                        ...a,
                        external_reactions: { ...(a?.external_reactions ?? {}), shares: Number(e.target.value) },
                      }))
                    }
                    className="ios-input tabular-nums"
                  />
                </label>
              </div>

              <textarea
                rows={2}
                placeholder="Artwork description..."
                value={editingArtwork.description || ''}
                onChange={(e) => setEditingArtwork((a) => ({ ...a, description: e.target.value }))}
                className="ios-input"
              />

              <div className="rounded-[20px] border border-[var(--border-hairline)] bg-[var(--glass-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-2 max-w-xl">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--ink-primary)]">
                    Physical COA QR Code Generator
                  </p>
                  <div className="flex flex-wrap gap-3 text-xs text-[var(--ink-primary)]">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="coaQrMode"
                        checked={!editingUsesIndependentQr}
                        onChange={() => setEditingUsesIndependentQr(false)}
                      />
                      <span>Generate New COA QR (redirects to this drawing&apos;s COA)</span>
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="radio"
                        name="coaQrMode"
                        checked={editingUsesIndependentQr}
                        onChange={() => setEditingUsesIndependentQr(true)}
                      />
                      <span>Uses Existing Independent QR (Rusheru/My-qr-code)</span>
                    </label>
                  </div>
                  <p className="text-[11px] text-[var(--ink-secondary)] break-all">
                    {editingUsesIndependentQr
                      ? `Independent client QR: ${EXISTING_INDEPENDENT_QR_URL} (kept separate from your main portfolio & other COAs)`
                      : editingArtwork.certificate_no
                        ? `Scan destination: ${buildCertificateVerifyUrl(editingArtwork.certificate_no, deployBaseUrl)}`
                        : 'Enter a Certificate No. above to generate its downloadable QR code.'}
                  </p>
                  {editingArtwork.certificate_no && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const cert = editingArtwork.certificate_no!.trim().toUpperCase();
                          if (editingUsesIndependentQr) {
                            void downloadUrlQrPng(EXISTING_INDEPENDENT_QR_URL, `RUSHERU-INDEPENDENT-QR-${cert}.png`);
                          } else {
                            void downloadCertificateQrPng(cert, deployBaseUrl);
                          }
                        }}
                        className="ios-btn-glass !min-h-[34px] !px-3 text-xs"
                      >
                        <DownloadSimple size={14} aria-hidden="true" />
                        <span>Download QR PNG</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const cert = editingArtwork.certificate_no!.trim().toUpperCase();
                          const target = editingUsesIndependentQr
                            ? EXISTING_INDEPENDENT_QR_URL
                            : buildCertificateVerifyUrl(cert, deployBaseUrl);
                          void navigator.clipboard.writeText(target);
                          flashToast('Copied COA QR destination link.');
                        }}
                        className="ios-btn-glass !min-h-[34px] !px-3 text-xs"
                      >
                        <Copy size={14} aria-hidden="true" />
                        <span>Copy Link</span>
                      </button>
                    </div>
                  )}
                </div>

                {formQrPreviewUrl && (
                  <img
                    src={formQrPreviewUrl}
                    alt="Live COA QR preview"
                    className="w-24 h-24 rounded-[14px] border border-[var(--border-hairline)] shrink-0"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap gap-4 text-xs font-medium text-[var(--ink-primary)]">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingArtwork.is_published ?? true}
                      onChange={(e) => setEditingArtwork((a) => ({ ...a, is_published: e.target.checked }))}
                    />
                    <span>Published</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingArtwork.show_in_gallery ?? true}
                      onChange={(e) => setEditingArtwork((a) => ({ ...a, show_in_gallery: e.target.checked }))}
                    />
                    <span>Show in Public Gallery (COA stays hidden)</span>
                  </label>
                </div>

                <button type="submit" disabled={saving} className="ios-btn-primary">
                  <FloppyDisk size={17} aria-hidden="true" />
                  <span>{saving ? 'Saving...' : 'Save Artwork Record'}</span>
                </button>
              </div>
            </form>
          )}

          {/* List of All Artworks & COA QR Actions */}
          <div className="space-y-3">
            {artworks.map((art) => (
              <div
                key={art.id}
                className="liquid-glass rounded-[22px] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-16 h-16 rounded-[14px] overflow-hidden bg-[#141416] shrink-0">
                    {art.image_url && <img src={art.image_url} alt="" className="w-full h-full object-cover" />}
                  </div>
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--ink-primary)] truncate">{art.title}</p>
                    <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                      COA: <strong>{art.certificate_no}</strong> · Client: {art.client || 'Unassigned'} ({art.coa_privacy_mode})
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {art.is_published && art.show_in_gallery ? 'Visible in Gallery' : 'Hidden / Verify-Only'}
                      {' · '}
                      {independentQrCerts[art.certificate_no]
                        ? 'Independent QR (My-qr-code)'
                        : 'Auto COA QR'}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handlePreviewQr(art.certificate_no)}
                    className="ios-btn-glass !min-h-[38px] !px-3 text-xs"
                  >
                    <QrCode size={15} aria-hidden="true" />
                    <span>COA QR</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (independentQrCerts[art.certificate_no]) {
                        void downloadUrlQrPng(
                          EXISTING_INDEPENDENT_QR_URL,
                          `RUSHERU-INDEPENDENT-QR-${art.certificate_no.trim().toUpperCase()}.png`,
                        );
                      } else {
                        void downloadCertificateQrPng(art.certificate_no, deployBaseUrl);
                      }
                    }}
                    className="ios-btn-glass !min-h-[38px] !px-3 text-xs"
                  >
                    <DownloadSimple size={15} aria-hidden="true" />
                    <span>PNG</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingUsesIndependentQr(Boolean(independentQrCerts[art.certificate_no]));
                      setEditingArtwork(art);
                    }}
                    className="ios-btn-glass !min-h-[38px] !px-3 text-xs"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteArtwork(art)}
                    aria-label={`Delete ${art.title}`}
                    className="ios-btn-glass !min-h-[38px] !px-2.5 text-xs text-[var(--status-danger)]"
                  >
                    <Trash size={15} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* QR Preview Lightbox */}
          {qrPreviewUrl && qrPreviewCert && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
              onClick={() => {
                setQrPreviewUrl(null);
                setQrPreviewJustCreated(false);
              }}
            >
              <div
                className="liquid-glass-strong rounded-[26px] p-6 max-w-sm w-full text-center space-y-4"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="space-y-1">
                  {qrPreviewJustCreated && (
                    <p className="text-xs font-semibold text-[var(--status-verified)]">
                      COA QR Code Generated — Ready for Print
                    </p>
                  )}
                  <h3 className="text-lg font-semibold text-[var(--ink-primary)] tabular-nums">{qrPreviewCert}</h3>
                </div>
                <img src={qrPreviewUrl} alt={`QR code for ${qrPreviewCert}`} className="w-60 h-60 mx-auto rounded-[16px]" />
                <p className="text-xs text-[var(--ink-secondary)] break-all">
                  {independentQrCerts[qrPreviewCert]
                    ? `${EXISTING_INDEPENDENT_QR_URL} (Independent Client COA QR)`
                    : buildCertificateVerifyUrl(qrPreviewCert, deployBaseUrl)}
                </p>
                <div className="flex flex-wrap gap-2 justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      if (independentQrCerts[qrPreviewCert]) {
                        void downloadUrlQrPng(
                          EXISTING_INDEPENDENT_QR_URL,
                          `RUSHERU-INDEPENDENT-QR-${qrPreviewCert}.png`,
                        );
                      } else {
                        void downloadCertificateQrPng(qrPreviewCert, deployBaseUrl);
                      }
                    }}
                    className="ios-btn-primary text-xs"
                  >
                    <DownloadSimple size={16} aria-hidden="true" />
                    <span>Download Print PNG</span>
                  </button>
                  {independentQrCerts[qrPreviewCert] && (
                    <button
                      type="button"
                      onClick={() => downloadCertificateQrPng(qrPreviewCert, deployBaseUrl)}
                      className="ios-btn-glass text-xs"
                    >
                      <span>Download Verify QR</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setQrPreviewUrl(null);
                      setQrPreviewJustCreated(false);
                    }}
                    className="ios-btn-glass text-xs"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===================================================================
          TAB 3: SHOP & LIVE AUCTIONS MANAGER (With Unmasked Emails & Cascade)
          =================================================================== */}
      {section === 'shop' && (
        <div className="space-y-5">
          <div className="flex justify-between items-center">
            <p className="text-sm text-[var(--ink-secondary)]">
              Create direct-buy drawings or timed auctions, customize bid increments &amp; claim windows, and inspect full bidder emails.
            </p>
            <button
              type="button"
              onClick={() =>
                setEditingShop({
                  title: '',
                  category: 'Original Drawing',
                  medium: 'Graphite on Vellum',
                  dimensions: 'A4 (210 × 297 mm)',
                  price: 1500,
                  currency: 'PHP',
                  stock: 1,
                  images: ['./assets/sketch-backdrop.png'],
                  bidding_enabled: true,
                  starting_bid: 1000,
                  bid_increment: siteDraft.default_bid_increment,
                  claim_window_hours: siteDraft.default_claim_window_hours,
                  ends_at: new Date(Date.now() + 3 * 86400_000).toISOString(),
                  status: 'available',
                  is_published: true,
                })
              }
              className="ios-btn-primary"
            >
              <Plus size={17} aria-hidden="true" />
              <span>Add Shop / Auction Piece</span>
            </button>
          </div>

          {editingShop && (
            <form onSubmit={handleSaveShopItem} className="liquid-glass-strong rounded-[26px] p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--ink-primary)]">
                  {editingShop.id ? 'Edit Shop / Auction Item' : 'New Shop / Auction Listing'}
                </h2>
                <button type="button" onClick={() => setEditingShop(null)} className="ios-btn-glass !min-h-[36px] text-xs">
                  Cancel
                </button>
              </div>

              <div className="grid md:grid-cols-3 gap-3.5">
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Title</span>
                  <input
                    required
                    type="text"
                    value={editingShop.title || ''}
                    onChange={(e) => setEditingShop((s) => ({ ...s, title: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Medium (Any Medium)</span>
                  <input
                    required
                    type="text"
                    placeholder="Graphite, Charcoal, Watercolor, Acrylic..."
                    value={editingShop.medium || ''}
                    onChange={(e) => setEditingShop((s) => ({ ...s, medium: e.target.value }))}
                    className="ios-input"
                  />
                </label>
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                  <span>Status</span>
                  <select
                    value={editingShop.status || 'available'}
                    onChange={(e) =>
                      setEditingShop((s) => ({
                        ...s,
                        status: e.target.value as ShopItem['status'],
                      }))
                    }
                    className="ios-input"
                  >
                    <option value="available">Available</option>
                    <option value="reserved">Reserved</option>
                    <option value="sold">Sold</option>
                    <option value="archived">Archived</option>
                  </select>
                </label>
              </div>

              <div className="flex flex-wrap gap-5 text-xs font-semibold text-[var(--ink-primary)]">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingShop.bidding_enabled)}
                    onChange={(e) => setEditingShop((s) => ({ ...s, bidding_enabled: e.target.checked }))}
                  />
                  <span>Enable Live Timed Bidding / Auction</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingShop.is_published ?? true}
                    onChange={(e) => setEditingShop((s) => ({ ...s, is_published: e.target.checked }))}
                  />
                  <span>Published on Shop</span>
                </label>
              </div>

              {editingShop.bidding_enabled ? (
                <div className="grid md:grid-cols-4 gap-3.5">
                  <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                    <span>Starting Bid (PHP)</span>
                    <input
                      type="number"
                      value={editingShop.starting_bid ?? 1000}
                      onChange={(e) => setEditingShop((s) => ({ ...s, starting_bid: Number(e.target.value) }))}
                      className="ios-input tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                    <span>Bid Increment (e.g. 200)</span>
                    <input
                      type="number"
                      min={1}
                      value={editingShop.bid_increment ?? 200}
                      onChange={(e) => setEditingShop((s) => ({ ...s, bid_increment: Number(e.target.value) }))}
                      className="ios-input tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                    <span>Claim Window (Hours per Turn)</span>
                    <input
                      type="number"
                      min={1}
                      value={editingShop.claim_window_hours ?? 24}
                      onChange={(e) => setEditingShop((s) => ({ ...s, claim_window_hours: Number(e.target.value) }))}
                      className="ios-input tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                    <span>Bidding Deadline (Date &amp; Time)</span>
                    <input
                      type="datetime-local"
                      value={toDatetimeLocalValue(editingShop.ends_at ?? null)}
                      onChange={(e) =>
                        setEditingShop((s) => ({
                          ...s,
                          ends_at: e.target.value ? new Date(e.target.value).toISOString() : null,
                        }))
                      }
                      className="ios-input"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-4">
                    <span>Custom Runner-Up Cascade Message (optional; leave blank to use site default)</span>
                    <textarea
                      rows={2}
                      placeholder={siteDraft.default_cascade_notice}
                      value={editingShop.cascade_notice || ''}
                      onChange={(e) => setEditingShop((s) => ({ ...s, cascade_notice: e.target.value }))}
                      className="ios-input"
                    />
                  </label>
                </div>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3.5">
                  <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                    <span>Direct Purchase Price (PHP)</span>
                    <input
                      type="number"
                      value={editingShop.price ?? 0}
                      onChange={(e) => setEditingShop((s) => ({ ...s, price: Number(e.target.value) }))}
                      className="ios-input tabular-nums"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)]">
                    <span>Stock Quantity</span>
                    <input
                      type="number"
                      min={0}
                      value={editingShop.stock ?? 1}
                      onChange={(e) => setEditingShop((s) => ({ ...s, stock: Number(e.target.value) }))}
                      className="ios-input tabular-nums"
                    />
                  </label>
                </div>
              )}

              <div className="grid md:grid-cols-3 gap-3 items-end">
                <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] md:col-span-2">
                  <span>Cover Image URL</span>
                  <input
                    type="text"
                    value={editingShop.images?.[0] || ''}
                    onChange={(e) => setEditingShop((s) => ({ ...s, images: [e.target.value] }))}
                    className="ios-input"
                  />
                </label>
                <label className="ios-btn-glass cursor-pointer w-full">
                  <UploadSimple size={16} aria-hidden="true" />
                  <span>Upload Drawing</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="sr-only"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (!f) return;
                      const url = await uploadStudioAsset(f, 'shop');
                      setEditingShop((s) => ({ ...s, images: [url] }));
                    }}
                  />
                </label>
              </div>

              <textarea
                rows={2}
                placeholder="Piece description..."
                value={editingShop.description || ''}
                onChange={(e) => setEditingShop((s) => ({ ...s, description: e.target.value }))}
                className="ios-input"
              />

              <div className="flex justify-end">
                <button type="submit" disabled={saving} className="ios-btn-primary">
                  <FloppyDisk size={17} aria-hidden="true" />
                  <span>{saving ? 'Saving...' : 'Save Listing'}</span>
                </button>
              </div>
            </form>
          )}

          {/* Shop Items List + Expandable Full Bidder Cascade Queue */}
          <div className="space-y-3">
            {shopItems.map((item) => {
              const expanded = expandedBidsItemId === item.id;
              const bids = adminBids[item.id] ?? [];
              return (
                <div key={item.id} className="liquid-glass rounded-[22px] p-4 sm:p-5 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <img
                        src={item.images[0] || './assets/sketch-backdrop.png'}
                        alt=""
                        className="w-16 h-16 rounded-[14px] object-cover bg-[#141416] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--ink-primary)] truncate">{item.title}</p>
                        <p className="text-xs text-[var(--ink-secondary)] tabular-nums">
                          {item.bidding_enabled
                            ? `Auction · Start ${formatCurrency(item.starting_bid, item.currency)} · +${formatCurrency(item.bid_increment, item.currency)} · ${item.claim_window_hours}h cascade`
                            : `Direct Buy · ${formatCurrency(item.price, item.currency)}`}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {item.bidding_enabled && (
                        <button
                          type="button"
                          onClick={() => {
                            if (expanded) {
                              setExpandedBidsItemId(null);
                            } else {
                              setExpandedBidsItemId(item.id);
                              void loadBidsForAdmin(item.id);
                            }
                          }}
                          className="ios-btn-glass !min-h-[38px] !px-3 text-xs"
                        >
                          <Gavel size={15} aria-hidden="true" />
                          <span>{expanded ? 'Hide Bidders' : 'Inspect Bidders & Cascade'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditingShop(item)}
                        className="ios-btn-glass !min-h-[38px] !px-3 text-xs"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteShopItem(item)}
                        className="ios-btn-glass !min-h-[38px] !px-2.5 text-xs text-[var(--status-danger)]"
                      >
                        <Trash size={15} />
                      </button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="rounded-[16px] p-4 bg-[var(--bg-elevated)] border border-[var(--border-hairline)] space-y-3">
                      <p className="text-xs font-semibold text-[var(--ink-primary)]">
                        Ranked Bidders (Full Unmasked Emails — Owner Only)
                      </p>
                      {bids.length === 0 ? (
                        <p className="text-xs text-[var(--ink-muted)]">No bids placed on this item yet.</p>
                      ) : (
                        <div className="divide-y divide-[var(--border-hairline)]">
                          {bids.map((b, idx) => (
                            <div key={b.id} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                              <div className="space-y-0.5">
                                <p className="font-semibold text-[var(--ink-primary)] tabular-nums">
                                  #{idx + 1} · {b.bidder_email} — {formatCurrency(b.amount, item.currency)}
                                  {b.max_budget ? ` (Max offer: ${formatCurrency(b.max_budget, item.currency)})` : ''}
                                </p>
                                <p className="text-[var(--ink-muted)]">
                                  Status: <strong>{b.claim_status}</strong>
                                  {b.message ? ` · "${b.message}"` : ''}
                                </p>
                              </div>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  disabled={saving || b.claim_status === 'claimed'}
                                  onClick={() => handleConfirmWinner(item, b)}
                                  className="ios-btn-primary !min-h-[34px] !px-3 text-xs"
                                >
                                  Confirm Winner
                                </button>
                                <button
                                  type="button"
                                  disabled={saving || b.claim_status === 'forfeited'}
                                  onClick={() => handlePassToRunnerUp(item, b)}
                                  className="ios-btn-glass !min-h-[34px] !px-3 text-xs"
                                >
                                  Pass to Next Bidder
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteBid(item.id, b.id)}
                                  className="ios-btn-glass !min-h-[34px] !px-2.5 text-xs text-[var(--status-danger)]"
                                >
                                  <Trash size={14} />
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================================================================
          TAB 4: SKETCHBOOK MANAGER
          =================================================================== */}
      {section === 'sketchbook' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <form onSubmit={handleAddSketchPage} className="liquid-glass rounded-[26px] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-semibold text-[var(--ink-primary)]">Insert Drawing into Sketchbook</h2>
              <button
                type="button"
                onClick={() => setScanStudioOpen(true)}
                disabled={!targetBookId}
                className="ios-btn-primary !min-h-[38px] !px-3.5 text-xs"
              >
                <span>Open Scan &amp; Straighten Studio</span>
              </button>
            </div>
            <p className="text-xs text-[var(--ink-secondary)]">
              Use the interactive <strong>Scan &amp; Straighten Studio</strong> to scan via camera or upload, level crooked drawings, and save either as a <strong>Full 2-Page Spread (Left + Right)</strong> or <strong>Independent Pages</strong>.
            </p>
            <select
              value={targetBookId}
              onChange={(e) => setTargetBookId(e.target.value)}
              className="ios-input"
              required
            >
              {sketchbooks.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.title} ({b.pages?.length ?? 0} pages)
                </option>
              ))}
            </select>
            <label className="ios-btn-glass w-full cursor-pointer">
              <UploadSimple size={16} aria-hidden="true" />
              <span>Upload Sketch Drawing</span>
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const url = await uploadStudioAsset(f, 'sketchbook');
                  setPageDraft((p) => ({ ...p, image_url: url }));
                }}
              />
            </label>
            <input
              type="text"
              required
              placeholder="Image URL"
              value={pageDraft.image_url}
              onChange={(e) => setPageDraft((p) => ({ ...p, image_url: e.target.value }))}
              className="ios-input"
            />
            <div className="grid sm:grid-cols-2 gap-3">
              <input
                type="text"
                placeholder="Page Title"
                value={pageDraft.title}
                onChange={(e) => setPageDraft((p) => ({ ...p, title: e.target.value }))}
                className="ios-input"
              />
              <input
                type="text"
                placeholder="Medium"
                value={pageDraft.medium}
                onChange={(e) => setPageDraft((p) => ({ ...p, medium: e.target.value }))}
                className="ios-input"
              />
            </div>
            <textarea
              rows={2}
              placeholder="Sketch notes..."
              value={pageDraft.notes}
              onChange={(e) => setPageDraft((p) => ({ ...p, notes: e.target.value }))}
              className="ios-input"
            />
            <button type="submit" disabled={saving} className="ios-btn-primary w-full">
              <Plus size={17} aria-hidden="true" />
              <span>Insert Page</span>
            </button>
          </form>

          <form onSubmit={handleCreateSketchbook} className="liquid-glass rounded-[26px] p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[var(--ink-primary)]">Create New Hardcover Journal</h2>
            <input
              type="text"
              required
              placeholder="Journal Title"
              value={bookDraft.title}
              onChange={(e) => setBookDraft((b) => ({ ...b, title: e.target.value }))}
              className="ios-input"
            />
            <input
              type="text"
              placeholder="Subtitle"
              value={bookDraft.subtitle}
              onChange={(e) => setBookDraft((b) => ({ ...b, subtitle: e.target.value }))}
              className="ios-input"
            />
            <div className="grid grid-cols-2 gap-3">
              <label className="text-xs text-[var(--ink-secondary)] space-y-1">
                <span>Cover Color</span>
                <input
                  type="color"
                  value={bookDraft.cover_color}
                  onChange={(e) => setBookDraft((b) => ({ ...b, cover_color: e.target.value }))}
                  className="w-full h-11 rounded-[12px]"
                />
              </label>
              <label className="text-xs text-[var(--ink-secondary)] space-y-1">
                <span>Paper Tone</span>
                <input
                  type="color"
                  value={bookDraft.paper_tone}
                  onChange={(e) => setBookDraft((b) => ({ ...b, paper_tone: e.target.value }))}
                  className="w-full h-11 rounded-[12px]"
                />
              </label>
            </div>
            <button type="submit" disabled={saving} className="ios-btn-primary w-full">
              Create Journal
            </button>
          </form>

          {scanStudioOpen && sketchbooks.find((b) => b.id === targetBookId) && (
            <SketchbookScanStudioModal
              book={sketchbooks.find((b) => b.id === targetBookId)!}
              onClose={() => setScanStudioOpen(false)}
              onSaved={async () => {
                await onDataMutated();
                flashToast('Aligned drawing saved into sketchbook.');
              }}
            />
          )}
        </div>
      )}

      {/* ===================================================================
          TAB 5: INDEPENDENT MY-QR-CODE & PER-COA QR SETTINGS
          =================================================================== */}
      {section === 'qr' && (
        <div className="liquid-glass rounded-[28px] p-6 sm:p-8 space-y-5">
          <div className="space-y-2">
            <h2 className="text-xl font-semibold text-[var(--ink-primary)]">
              Independent Client COA QR (Rusheru/My-qr-code) &amp; New Commission QRs
            </h2>
            <p className="text-sm text-[var(--ink-secondary)] max-w-[68ch]">
              Your existing QR code at <code>https://rusheru.github.io/My-qr-code/</code> is <strong>independent</strong> — it belongs to the specific client drawing(s) whose physical COA already carries it, <strong>not</strong> as a main QR code for the whole portfolio website. Keep <code>Rusheru/My-qr-code</code> as-is, and use <strong>Gallery &amp; COAs</strong> to auto-generate a separate downloadable PNG QR code for every new commissioned drawing with a COA.
            </p>
          </div>

          <div className="grid md:grid-cols-2 gap-4 max-w-3xl">
            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] block">
              <span>Portfolio Website Base URL (for New Commission COA QRs)</span>
              <input
                type="url"
                value={deployBaseUrl}
                onChange={(e) => setDeployBaseUrl(e.target.value)}
                className="ios-input"
              />
            </label>

            <label className="space-y-1 text-xs font-medium text-[var(--ink-secondary)] block">
              <span>Optional: Lock My-qr-code Redirect to Specific COA No.</span>
              <input
                type="text"
                placeholder="e.g. RMC-2026-1125-01 (leave blank to keep standalone)"
                value={independentTargetCert}
                onChange={(e) => setIndependentTargetCert(e.target.value)}
                className="ios-input uppercase tabular-nums"
              />
            </label>
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-[var(--ink-secondary)]">
              Optional snippet — only use this in <code>Rusheru/My-qr-code/index.html</code> if you want that specific physical COA QR to forward to its digital COA record on this site:
            </p>
            <pre className="rounded-[18px] p-4 bg-[#121316] text-[#e6e4de] text-xs overflow-x-auto leading-relaxed">
              {legacyRedirectHtml}
            </pre>
          </div>

          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(legacyRedirectHtml);
              flashToast('Copied optional per-COA redirect index.html to clipboard.');
            }}
            className="ios-btn-primary"
          >
            <Copy size={17} aria-hidden="true" />
            <span>Copy Optional Per-COA Redirect HTML</span>
          </button>
        </div>
      )}
    </div>
  );
}
