/**
 * In-app browser detection (Messenger / Facebook / Instagram / LINE / TikTok / Android WebView).
 * Google blocks OAuth inside embedded webviews (`disallowed_useragent`), so the login page
 * uses this to show "open in Chrome/Safari" guidance instead of a dead-end Google error.
 */

export type InAppApp =
  | 'messenger'
  | 'facebook'
  | 'instagram'
  | 'line'
  | 'tiktok'
  | 'webview'
  | null;

export type DeviceOs = 'ios' | 'android' | 'other';

export interface InAppDetection {
  isInApp: boolean;
  app: InAppApp;
  os: DeviceOs;
}

export const IN_APP_LABELS: Record<Exclude<InAppApp, null>, string> = {
  messenger: 'Messenger',
  facebook: 'Facebook',
  instagram: 'Instagram',
  line: 'LINE',
  tiktok: 'TikTok',
  webview: 'แอปแชท',
};

export function detectOs(ua: string): DeviceOs {
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'other';
}

export function detectInAppBrowser(rawUa: string | null | undefined): InAppDetection {
  const ua = String(rawUa || '');
  const os = detectOs(ua);
  let app: InAppApp = null;

  if (/FBAN\/Messenger|FB_IAB\/MESSENGER|MessengerForiOS|MessengerLite/i.test(ua)) {
    app = 'messenger';
  } else if (/FBAN|FBAV|FB_IAB|FBIOS|FB4A/i.test(ua)) {
    app = 'facebook';
  } else if (/Instagram/i.test(ua)) {
    app = 'instagram';
  } else if (/\bLine\/\d+/i.test(ua)) {
    app = 'line';
  } else if (/BytedanceWebview|musical_ly|TikTok|trill_/i.test(ua)) {
    app = 'tiktok';
  } else if (os === 'android' && /;\s*wv\)/i.test(ua)) {
    app = 'webview';
  }

  return { isInApp: app !== null, app, os };
}

/**
 * Only allows same-site relative paths ("/checkout/x?slip=1").
 * Blocks open redirects such as "https://evil.com", "//evil.com", "/\\evil.com" and "javascript:".
 */
export function sanitizeNextPath(next: string | null | undefined, fallback = '/'): string {
  if (!next || typeof next !== 'string') return fallback;
  const trimmed = next.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (/[\r\n\t]/.test(trimmed)) return fallback;
  if (trimmed.length > 300) return fallback;
  return trimmed;
}

/** LINE's official parameter that forces the link to open in the device's default browser. */
export function buildLineExternalUrl(href: string): string {
  try {
    const url = new URL(href);
    url.searchParams.set('openExternalBrowser', '1');
    return url.toString();
  } catch {
    return href;
  }
}

/** Android intent URL that asks the OS to open the same page in Google Chrome. */
export function buildAndroidChromeIntent(href: string): string {
  try {
    const url = new URL(href);
    const scheme = url.protocol.replace(':', '') || 'https';
    return `intent://${url.host}${url.pathname}${url.search}#Intent;scheme=${scheme};package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(href)};end`;
  } catch {
    return href;
  }
}

/** Short Thai label for a checkout `next` path, e.g. "/checkout/puppap-drama?slip=1" -> "puppap-drama". */
export function extractCheckoutSlug(nextPath: string): string | null {
  const m = /^\/checkout\/([a-zA-Z0-9_-]+)/.exec(nextPath || '');
  return m ? m[1] : null;
}
