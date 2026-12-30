export interface ParsedSocialVideo {
  platform: 'tiktok' | 'instagram' | 'facebook' | 'youtube' | 'direct' | 'link';
  label: string;
  originalUrl: string;
  embedUrl: string | null;
  aspect: 'portrait' | 'landscape';
}

export function parseSocialVideoUrl(rawUrl: string | null | undefined): ParsedSocialVideo | null {
  if (!rawUrl || !rawUrl.trim()) return null;
  const url = rawUrl.trim();

  // Direct uploaded video
  if (/\.(mp4|webm|mov|m4v)(\?.*)?$/i.test(url)) {
    return {
      platform: 'direct',
      label: 'Studio Process Video',
      originalUrl: url,
      embedUrl: url,
      aspect: 'portrait',
    };
  }

  // YouTube / Shorts
  const ytShort = url.match(/youtube\.com\/shorts\/([a-zA-Z0-9_-]{6,})/i);
  if (ytShort) {
    return {
      platform: 'youtube',
      label: 'YouTube Shorts',
      originalUrl: url,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytShort[1]}`,
      aspect: 'portrait',
    };
  }
  const ytWatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{6,})/i);
  if (ytWatch) {
    return {
      platform: 'youtube',
      label: 'YouTube',
      originalUrl: url,
      embedUrl: `https://www.youtube-nocookie.com/embed/${ytWatch[1]}`,
      aspect: 'landscape',
    };
  }

  // TikTok specific video
  const ttVideo = url.match(/tiktok\.com\/@[^/]+\/video\/(\d+)/i);
  if (ttVideo) {
    return {
      platform: 'tiktok',
      label: 'TikTok',
      originalUrl: url,
      embedUrl: `https://www.tiktok.com/embed/v2/${ttVideo[1]}`,
      aspect: 'portrait',
    };
  }
  if (/tiktok\.com/i.test(url)) {
    return {
      platform: 'tiktok',
      label: 'TikTok',
      originalUrl: url,
      embedUrl: null,
      aspect: 'portrait',
    };
  }

  // Instagram Reel / Post
  const igPost = url.match(/instagram\.com\/(?:reel|p|tv)\/([a-zA-Z0-9_-]+)/i);
  if (igPost) {
    return {
      platform: 'instagram',
      label: 'Instagram Reel',
      originalUrl: url,
      embedUrl: `https://www.instagram.com/p/${igPost[1]}/embed/captioned/`,
      aspect: 'portrait',
    };
  }
  if (/instagram\.com/i.test(url)) {
    return {
      platform: 'instagram',
      label: 'Instagram',
      originalUrl: url,
      embedUrl: null,
      aspect: 'portrait',
    };
  }

  // Facebook video / reel
  if (/facebook\.com\/.*(?:videos|reel|watch)/i.test(url) || /fb\.watch/i.test(url)) {
    return {
      platform: 'facebook',
      label: 'Facebook Video',
      originalUrl: url,
      embedUrl: `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(url)}&show_text=false`,
      aspect: 'portrait',
    };
  }
  if (/facebook\.com/i.test(url)) {
    return {
      platform: 'facebook',
      label: 'Facebook',
      originalUrl: url,
      embedUrl: null,
      aspect: 'landscape',
    };
  }

  return {
    platform: 'link',
    label: 'Social Process Link',
    originalUrl: url,
    embedUrl: null,
    aspect: 'landscape',
  };
}

export function formatCurrency(amount: number | null | undefined, currency = 'PHP'): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  const symbol = currency === 'PHP' ? '₱' : `${currency} `;
  return `${symbol}${Number(amount).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function formatCompactCount(value: number | null | undefined): string {
  const n = Number(value ?? 0);
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
