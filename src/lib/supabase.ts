import { createClient } from '@supabase/supabase-js';
import type {
  PublicBid,
  PublicGalleryItem,
  ReactionMap,
  ReactionType,
  ShopItem,
  SiteSettings,
  Sketchbook,
  SketchbookPage,
  VerifiedCertificate,
} from '../types/cms';

export const SUPABASE_URL = 'https://hjueysbuefukzhgualvu.supabase.co';
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_42VwSV7xyWNfa4iDY8Nsgw_LDva3XXB';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

export const DEFAULT_SITE_SETTINGS: SiteSettings = {
  id: 1,
  brand_name: 'RUSHERU',
  artist_full_name: 'Russel M. Crebillo',
  role_line: 'Live Sketch Artist · Portrait Artist',
  hero_headline: 'Hand-drawn portraits and live event sketches on archival paper.',
  hero_subtext:
    'Commissioned graphite and charcoal portraits, flip-through studio sketchbooks, original drawings for direct sale or timed auction, and verified Certificates of Authenticity.',
  about_heading: 'Drawn by hand from graphite and charcoal on vellum.',
  about_body:
    'Hi, I am Rusheru (Russel M. Crebillo), a self-taught portrait and live event sketch artist from the Philippines. Every commission is drawn by hand on heavy archival vellum, sealed with a numbered Certificate of Authenticity, and documented behind the scenes.',
  commission_note:
    'Open for custom solo, couple, and family portraits as well as live guest sketching for weddings, birthdays, and private events.',
  backdrop_sketch_url: './assets/sketch-backdrop.png',
  backdrop_opacity: 0.24,
  default_theme: 'light',
  tiktok_url: 'https://www.tiktok.com/@rusheru_seng',
  facebook_url: 'https://www.facebook.com/share/1Cgv52Jggd/?mibextid=wwXIfr',
  instagram_url: 'https://www.instagram.com/rusheruuu',
  booking_url: 'https://www.instagram.com/rusheruuu',
  default_bid_increment: 200,
  default_claim_window_hours: 24,
  default_cascade_notice:
    'Highest bidder has {hours} hours after auction close to confirm payment and shipping. If unclaimed when the timer expires, purchase rights automatically pass to the 2nd highest bidder for {hours} hours, then to the 3rd bidder, and so on until claimed.',
  services_json: [
    {
      title: 'Custom Graphite & Charcoal Portraits',
      detail: 'Solo, couple, and family portraits drawn on archival vellum with numbered physical COA.',
    },
    {
      title: 'Live Event Sketching',
      detail: 'On-site guest portraits drawn live during weddings, birthdays, and brand gatherings.',
    },
    {
      title: 'Original Studies & Auctions',
      detail: 'Limited studio drawings across mediums available for direct purchase or timed bidding.',
    },
  ],
};

export async function fetchSiteSettings(): Promise<SiteSettings> {
  const { data, error } = await supabase.from('site_settings').select('*').eq('id', 1).maybeSingle();
  if (error || !data) return DEFAULT_SITE_SETTINGS;
  return {
    ...DEFAULT_SITE_SETTINGS,
    ...data,
    backdrop_opacity: Number(data.backdrop_opacity ?? DEFAULT_SITE_SETTINGS.backdrop_opacity),
    default_bid_increment: Number(data.default_bid_increment ?? 200),
    default_claim_window_hours: Number(data.default_claim_window_hours ?? 24),
    services_json: Array.isArray(data.services_json) ? data.services_json : DEFAULT_SITE_SETTINGS.services_json,
  };
}

export async function fetchPublicGallery(): Promise<PublicGalleryItem[]> {
  const { data, error } = await supabase.rpc('get_public_gallery');
  if (error) throw error;
  return (data ?? []) as PublicGalleryItem[];
}

export async function verifyCertificateRecord(
  certificateNo: string,
  unlockInput?: string | null,
): Promise<VerifiedCertificate | null> {
  const { data, error } = await supabase.rpc('verify_certificate', {
    p_certificate_no: certificateNo.trim(),
    p_unlock_input: unlockInput?.trim() || null,
  });
  if (error) throw error;
  const rows = (data ?? []) as VerifiedCertificate[];
  return rows.length > 0 ? rows[0] : null;
}

export async function fetchPublicShopItems(): Promise<ShopItem[]> {
  const { data, error } = await supabase
    .from('shop_items')
    .select('*')
    .eq('is_published', true)
    .order('bidding_enabled', { ascending: false })
    .order('created_at', { ascending: false });
  if (error) throw error;
  return ((data ?? []) as ShopItem[]).map((item) => ({
    ...item,
    price: item.price !== null ? Number(item.price) : null,
    starting_bid: item.starting_bid !== null ? Number(item.starting_bid) : null,
    bid_increment: Number(item.bid_increment ?? 200),
    claim_window_hours: Number(item.claim_window_hours ?? 24),
    images: Array.isArray(item.images) ? item.images : [],
  }));
}

export async function fetchPublicBids(shopItemId: string): Promise<PublicBid[]> {
  const { data, error } = await supabase.rpc('get_public_bids', {
    p_shop_item_id: shopItemId,
  });
  if (error) throw error;
  return ((data ?? []) as PublicBid[]).map((b) => ({
    ...b,
    amount: Number(b.amount),
  }));
}

export async function placeShopBid(params: {
  shopItemId: string;
  bidderEmail: string;
  amount: number;
  maxBudget?: number | null;
  bidderAlias?: string;
  message?: string;
}): Promise<{ bid_id: string; masked_email: string; amount: number; next_minimum_bid: number }> {
  const { data, error } = await supabase.rpc('place_shop_bid', {
    p_shop_item_id: params.shopItemId,
    p_bidder_email: params.bidderEmail.trim(),
    p_amount: params.amount,
    p_max_budget: params.maxBudget ?? params.amount,
    p_bidder_alias: params.bidderAlias?.trim() || null,
    p_message: params.message?.trim() || null,
  });
  if (error) throw error;
  const rows = (data ?? []) as Array<{
    bid_id: string;
    masked_email: string;
    amount: number;
    next_minimum_bid: number;
  }>;
  if (!rows.length) throw new Error('Bid confirmation did not return a record.');
  return {
    ...rows[0],
    amount: Number(rows[0].amount),
    next_minimum_bid: Number(rows[0].next_minimum_bid),
  };
}

export async function sendArtworkReaction(artworkId: string, reactionType: ReactionType): Promise<ReactionMap> {
  const { data, error } = await supabase.rpc('react_to_artwork', {
    p_artwork_id: artworkId,
    p_reaction_type: reactionType,
  });
  if (error) throw error;
  return (data ?? {}) as ReactionMap;
}

export async function fetchSketchbooks(): Promise<Sketchbook[]> {
  const { data: books, error: bookErr } = await supabase
    .from('sketchbooks')
    .select('*')
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (bookErr) throw bookErr;

  const { data: pages, error: pageErr } = await supabase
    .from('sketchbook_pages')
    .select('*')
    .order('page_number', { ascending: true });
  if (pageErr) throw pageErr;

  const pagesByBook = new Map<string, SketchbookPage[]>();
  for (const page of (pages ?? []) as SketchbookPage[]) {
    const arr = pagesByBook.get(page.sketchbook_id) ?? [];
    arr.push(page);
    pagesByBook.set(page.sketchbook_id, arr);
  }

  return ((books ?? []) as Sketchbook[]).map((book) => ({
    ...book,
    pages: pagesByBook.get(book.id) ?? [],
  }));
}

export async function checkIsSuperAdmin(): Promise<boolean> {
  const { data: sessionData } = await supabase.auth.getSession();
  if (!sessionData.session) return false;
  const { data, error } = await supabase.rpc('is_current_user_admin');
  if (error) return false;
  return Boolean(data);
}

export async function uploadStudioAsset(file: File, folder = 'uploads'): Promise<string> {
  const cleanName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${folder}/${Date.now()}-${cleanName}`;
  const { error } = await supabase.storage.from('artworks').upload(path, file, {
    cacheControl: '3600',
    upsert: true,
  });
  if (error) throw error;
  const { data } = supabase.storage.from('artworks').getPublicUrl(path);
  return data.publicUrl;
}
