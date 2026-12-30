export type AppTab = 'studio' | 'gallery' | 'sketchbook' | 'shop' | 'verify' | 'admin';

export type ThemeMode = 'light' | 'dark';

export interface ServiceOffering {
  title: string;
  detail: string;
}

export interface SiteSettings {
  id: number;
  brand_name: string;
  artist_full_name: string;
  role_line: string;
  hero_headline: string;
  hero_subtext: string;
  about_heading: string;
  about_body: string;
  commission_note: string;
  backdrop_sketch_url: string;
  backdrop_opacity: number;
  default_theme: ThemeMode;
  tiktok_url: string;
  facebook_url: string;
  instagram_url: string;
  booking_url: string;
  default_bid_increment: number;
  default_claim_window_hours: number;
  default_cascade_notice: string;
  services_json: ServiceOffering[];
  updated_at?: string;
}

export interface ExternalReactions {
  likes?: number;
  comments?: number;
  shares?: number;
  views?: number;
  platform?: string;
}

export type ReactionType = 'heart' | 'fire' | 'sparkles' | 'applause';
export type ReactionMap = Partial<Record<ReactionType, number>>;

export interface PublicGalleryItem {
  id: string;
  title: string;
  medium: string | null;
  dimensions: string | null;
  date_created: string | null;
  description: string | null;
  category: string | null;
  work_type: string | null;
  image_url: string | null;
  social_platform: string | null;
  social_post_url: string | null;
  external_reactions: ExternalReactions | null;
  reactions_enabled: boolean;
  is_event_work: boolean;
  event_type: string | null;
  venue: string | null;
  has_coa: boolean;
  client_display: string;
  sort_order: number;
  created_at: string;
  onsite_reactions: ReactionMap;
}

export interface AdminArtwork {
  id: string;
  certificate_no: string;
  artist_name: string | null;
  title: string;
  client: string | null;
  medium: string | null;
  dimensions: string | null;
  date_created: string | null;
  description: string | null;
  category: string | null;
  work_type: string | null;
  image_url: string | null;
  is_published: boolean;
  show_in_gallery: boolean;
  coa_privacy_mode: 'masked' | 'hidden' | 'public';
  coa_unlock_pin: string | null;
  allow_lastname_unlock: boolean;
  social_platform: string | null;
  social_post_url: string | null;
  process_video_url: string | null;
  process_media: unknown[];
  external_reactions: ExternalReactions | null;
  reactions_enabled: boolean;
  is_event_work: boolean;
  event_type: string | null;
  venue: string | null;
  sort_order: number;
  created_at: string;
}

export interface VerifiedCertificate {
  id: string;
  certificate_no: string;
  artist_name: string;
  title: string;
  client_display: string;
  coa_privacy_mode: 'masked' | 'hidden' | 'public';
  is_client_unlocked: boolean;
  can_unlock: boolean;
  medium: string | null;
  dimensions: string | null;
  date_created: string | null;
  description: string | null;
  image_url: string | null;
  process_video_url: string | null;
  process_media: unknown[];
  social_platform: string | null;
  social_post_url: string | null;
  external_reactions: ExternalReactions | null;
  reactions_enabled: boolean;
  onsite_reactions: ReactionMap;
}

export interface ShopItem {
  id: string;
  title: string;
  category: string | null;
  medium: string;
  dimensions: string | null;
  price: number | null;
  currency: string;
  stock: number | null;
  images: string[];
  description: string | null;
  for_sale: boolean;
  bidding_enabled: boolean;
  starting_bid: number | null;
  bid_increment: number;
  claim_window_hours: number;
  cascade_notice: string | null;
  manual_claim_rank_offset: number;
  claimed_by_bid_id: string | null;
  ends_at: string | null;
  status: 'available' | 'sold' | 'reserved' | 'archived';
  is_published: boolean;
  created_at: string;
}

export interface PublicBid {
  id: string;
  rank_no: number;
  masked_email: string;
  bidder_alias: string | null;
  amount: number;
  claim_status: 'active' | 'claimed' | 'forfeited';
  created_at: string;
  is_current_claimant: boolean;
  claim_expires_at: string | null;
}

export interface AdminBid {
  id: string;
  shop_item_id: string | null;
  artwork_id: string | null;
  bidder_name: string;
  bidder_email: string;
  amount: number;
  max_budget: number | null;
  message: string | null;
  claim_status: 'active' | 'claimed' | 'forfeited';
  created_at: string;
}

export interface Sketchbook {
  id: string;
  title: string;
  subtitle: string | null;
  cover_color: string;
  cover_image_url: string | null;
  paper_tone: string;
  sort_order: number;
  is_published: boolean;
  created_at: string;
  pages?: SketchbookPage[];
}

export interface SketchbookPage {
  id: string;
  sketchbook_id: string;
  page_number: number;
  image_url: string;
  title: string | null;
  notes: string | null;
  medium: string | null;
  date_sketched: string | null;
  page_bg?: string;
  fit_mode?: 'cover' | 'contain';
  crop_position?: string;
  layout_mode?: 'single' | 'spread-left' | 'spread-right';
  created_at: string;
}
