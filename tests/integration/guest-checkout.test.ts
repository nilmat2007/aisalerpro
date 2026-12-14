import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  buildAndroidChromeIntent,
  buildLineExternalUrl,
  detectInAppBrowser,
  extractCheckoutSlug,
  sanitizeNextPath,
} from '@/lib/in-app-browser';
import {
  evaluateSlipAgeDecision,
  LATE_SLIP_REVIEW_MAX_MINUTES,
} from '@/lib/slip-verifier';
import { isValidTrackPathname } from '@/lib/visitor-analytics';
import { generatePromptPayPayload, PROMPTPAY_ID } from '@/lib/promptpay';

// Mock Supabase & next/navigation for server route & page verification
const mockToolRow = {
  id: 'tool-drama-id',
  slug: 'puppap-drama',
  name: 'PUP PAP DRAMA',
  price: '699 บาท',
  is_active: true,
  is_coming_soon: false,
  flow_url: 'https://flow.google.com/shared/tool/SECRET_FLOW_SHOULD_NEVER_LEAK',
  password: 'SECRET_PASSWORD_123',
};

const mockCourseRow = {
  id: 'tool-course-id',
  slug: 'tiktok-ai-affiliate',
  name: 'คอร์สนายหน้า TikTok ด้วย AI ปักตะกร้า',
  price: '159 บาท',
  is_active: true,
  is_coming_soon: false,
  flow_url: null,
  password: null,
};

const mockAllInOneRow = {
  id: '422e791a-a8f5-4821-9ae2-097adfcfa4d5',
  slug: 'puppap-all-in-one',
  name: 'แพ็กเกจเหมาๆ ปุ๊บ ปั๊บ 999',
  price: '999 บาท',
  is_active: true,
  is_coming_soon: false,
  flow_url: null,
  password: null,
};

const mockBySlug: Record<string, any> = {
  'puppap-drama': mockToolRow,
  'tiktok-ai-affiliate': mockCourseRow,
  'puppap-all-in-one': mockAllInOneRow,
};

vi.mock('@/lib/supabase', () => {
  const createChain = () => {
    let targetSlug: string | null = null;
    const chain: any = {
      select: () => chain,
      eq: (col: string, val: string) => {
        if (col === 'slug') targetSlug = val;
        return chain;
      },
      order: async () => ({
        data: [mockToolRow, mockCourseRow, mockAllInOneRow],
        error: null,
      }),
      maybeSingle: async () => ({
        data: targetSlug && mockBySlug[targetSlug] ? { ...mockBySlug[targetSlug] } : null,
        error: null,
      }),
      single: async () => ({
        data: targetSlug && mockBySlug[targetSlug] ? { ...mockBySlug[targetSlug] } : null,
        error: null,
      }),
    };
    return chain;
  };
  return {
    supabase: {
      from: () => createChain(),
    },
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: null }, error: null })),
    },
  })),
}));

const mockRedirect = vi.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
vi.mock('next/navigation', () => ({
  redirect: (url: string) => mockRedirect(url),
}));

import { GET as getQrPng } from '@/app/api/checkout/qr/[slug]/route';
import { POST as postOrders } from '@/app/api/orders/route';
import CheckoutPage from '@/app/checkout/[slug]/page';

describe('Guest QR-First Checkout & In-App Browser Guidance Suite', () => {
  beforeEach(() => {
    mockRedirect.mockClear();
  });

  it('1. detectInAppBrowser accurately identifies Messenger, Facebook, IG, LINE, TikTok, Android WebView, and plain browsers', () => {
    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/21E219 [FBAN/MessengerForiOS;FBAV/450.0.0]'
      )
    ).toEqual({ isInApp: true, app: 'messenger', os: 'ios' });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 [FB_IAB/MESSENGER;FBAV/450.0]'
      )
    ).toEqual({ isInApp: true, app: 'messenger', os: 'android' });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 [FBAN/FB4A;FBAV/455.0.0]'
      )
    ).toEqual({ isInApp: true, app: 'facebook', os: 'android' });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Instagram 310.0'
      )
    ).toEqual({ isInApp: true, app: 'instagram', os: 'ios' });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1 Line/14.5.0'
      )
    ).toEqual({ isInApp: true, app: 'line', os: 'ios' });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 BytedanceWebview/d8a21c6'
      )
    ).toEqual({ isInApp: true, app: 'tiktok', os: 'android' });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/UQ1A; wv) AppleWebKit/537.36 Chrome/124.0 Mobile Safari/537.36'
      )
    ).toEqual({ isInApp: true, app: 'webview', os: 'android' });

    // Plain Chrome & Safari must NOT trigger the in-app notice
    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 Chrome/124.0.0.0 Mobile Safari/537.36'
      )
    ).toEqual({ isInApp: false, app: null, os: 'android' });

    expect(
      detectInAppBrowser(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Version/17.4 Mobile/15E148 Safari/604.1'
      )
    ).toEqual({ isInApp: false, app: null, os: 'ios' });
  });

  it('2. sanitizeNextPath blocks open redirects and preserves exact checkout tool URLs across LINE/Android Chrome handoffs', () => {
    expect(sanitizeNextPath('/checkout/puppap-drama?slip=1')).toBe('/checkout/puppap-drama?slip=1');
    expect(sanitizeNextPath('https://evil.com/phish')).toBe('/');
    expect(sanitizeNextPath('//evil.com/phish')).toBe('/');
    expect(sanitizeNextPath('/\\evil.com')).toBe('/');
    expect(sanitizeNextPath('javascript:alert(1)')).toBe('/');
    expect(sanitizeNextPath('/checkout/x\r\nSet-Cookie: a=1')).toBe('/');
    expect(extractCheckoutSlug('/checkout/puppap-drama?slip=1')).toBe('puppap-drama');

    const loginUrl = 'https://puppapai.vercel.app/login?next=%2Fcheckout%2Fpuppap-drama%3Fslip%3D1';
    expect(buildLineExternalUrl(loginUrl)).toContain('openExternalBrowser=1');
    expect(buildLineExternalUrl(loginUrl)).toContain('next=%2Fcheckout%2Fpuppap-drama%3Fslip%3D1');
    expect(buildAndroidChromeIntent(loginUrl)).toContain('package=com.android.chrome');
    expect(buildAndroidChromeIntent(loginUrl)).toContain('puppap-drama');
  });

  it('3. evaluateSlipAgeDecision routes 30m..24h slips to manual_review and rejects >24h slips', () => {
    // 25 min -> passes (null)
    expect(
      evaluateSlipAgeDecision({
        ageMinutes: 25,
        maxAgeMinutes: 30,
        qrTransRef: 'REF123',
        qrHash: 'qr123',
        imgHash: 'img123',
      })
    ).toBeNull();

    // 45 min -> manual_review with [AI-LATE-REVIEW ...]
    const lateRes = evaluateSlipAgeDecision({
      ageMinutes: 45,
      maxAgeMinutes: 30,
      transferDatetimeText: '13 ธ.ค. 2569 10:15',
      qrTransRef: 'REF456',
      qrHash: 'qr456',
      imgHash: 'img456',
    });
    expect(lateRes?.decision).toBe('manual_review');
    expect(lateRes?.fingerprintTag).toContain('[AI-LATE-REVIEW ref:REF456 qr:qr456 img:img456]');

    // Exactly 24h (1440 min) -> still manual_review
    expect(
      evaluateSlipAgeDecision({
        ageMinutes: LATE_SLIP_REVIEW_MAX_MINUTES,
        maxAgeMinutes: 30,
        qrTransRef: 'REF789',
        imgHash: 'img789',
      })?.decision
    ).toBe('manual_review');

    // 25 hours (1500 min) -> rejected with [AI-REJECTED-OLD ...]
    const expiredRes = evaluateSlipAgeDecision({
      ageMinutes: 1500,
      maxAgeMinutes: 30,
      qrTransRef: 'REF999',
      imgHash: 'img999',
    });
    expect(expiredRes?.decision).toBe('rejected');
    expect(expiredRes?.fingerprintTag).toContain('[AI-REJECTED-OLD ref:REF999');
  });

  it('4. Guest /checkout/[slug] renders QR directly without redirecting to /login and leaks zero secrets', async () => {
    const element: any = await CheckoutPage({
      params: Promise.resolve({ slug: 'puppap-drama' }),
    });

    expect(mockRedirect).not.toHaveBeenCalled();
    expect(element?.props?.isGuest).toBe(true);
    expect(element?.props?.alreadyOwned).toBe(false);
    expect(element?.props?.tool?.slug).toBe('puppap-drama');

    const serialized = JSON.stringify(element?.props || {});
    expect(serialized).not.toContain('SECRET_FLOW_SHOULD_NEVER_LEAK');
    expect(serialized).not.toContain('SECRET_PASSWORD_123');
  });

  it('5. GET /api/checkout/qr/[slug] returns a PNG with no-store header and ignores tampered query params', async () => {
    const req = new Request('https://puppapai.vercel.app/api/checkout/qr/puppap-drama?amount=1');
    const res = await getQrPng(req, { params: Promise.resolve({ slug: 'puppap-drama' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('image/png');
    expect(res.headers.get('cache-control')).toContain('no-store');
    const bytes = new Uint8Array(await res.arrayBuffer());
    // PNG magic signature: 89 50 4E 47
    expect(bytes[0]).toBe(0x89);
    expect(bytes[1]).toBe(0x50);
    expect(bytes[2]).toBe(0x4e);
    expect(bytes[3]).toBe(0x47);

    // Unknown slug -> 404
    const res404 = await getQrPng(new Request('https://puppapai.vercel.app/api/checkout/qr/nope'), {
      params: Promise.resolve({ slug: 'nope' }),
    });
    expect(res404.status).toBe(404);
  });

  it('6. POST /api/orders still blocks unauthenticated guests with 401 and new funnel events pass allowlist', async () => {
    const res = await postOrders(
      new Request('https://puppapai.vercel.app/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ toolId: 'tool-drama-id', amount: 699 }),
      })
    );
    expect(res.status).toBe(401);

    expect(isValidTrackPathname('/event/checkout_guest_view')).toBe(true);
    expect(isValidTrackPathname('/event/checkout_slip_login_click')).toBe(true);
    expect(isValidTrackPathname('/event/login_inapp_notice_shown')).toBe(true);
    expect(isValidTrackPathname('/event/login_open_external_click')).toBe(true);
  });

  it('7. Switching from ฿159 course checkout to ฿999 All-in-One updates both checkout amount and PromptPay QR PNG', async () => {
    const courseEl: any = await CheckoutPage({
      params: Promise.resolve({ slug: 'tiktok-ai-affiliate' }),
    });
    const bundleEl: any = await CheckoutPage({
      params: Promise.resolve({ slug: 'puppap-all-in-one' }),
    });

    expect(courseEl?.props?.tool?.price).toBe('159 บาท');
    expect(bundleEl?.props?.tool?.price).toBe('999 บาท');

    // PromptPay EMVCo payload tag 54 encodes exact locked amount
    const payload159 = generatePromptPayPayload(PROMPTPAY_ID, 159);
    const payload999 = generatePromptPayPayload(PROMPTPAY_ID, 999);
    expect(payload159).toContain('5406159.00');
    expect(payload999).toContain('5406999.00');
    expect(payload159).not.toBe(payload999);

    // Server QR PNG endpoint returns distinct valid PNGs for 159 vs 999
    const qr159Res = await getQrPng(
      new Request('https://puppapai.vercel.app/api/checkout/qr/tiktok-ai-affiliate'),
      { params: Promise.resolve({ slug: 'tiktok-ai-affiliate' }) }
    );
    const qr999Res = await getQrPng(
      new Request('https://puppapai.vercel.app/api/checkout/qr/puppap-all-in-one'),
      { params: Promise.resolve({ slug: 'puppap-all-in-one' }) }
    );
    expect(qr159Res.status).toBe(200);
    expect(qr999Res.status).toBe(200);
    const buf159 = Buffer.from(await qr159Res.arrayBuffer());
    const buf999 = Buffer.from(await qr999Res.arrayBuffer());
    expect(buf999[0]).toBe(0x89);
    expect(buf999[1]).toBe(0x50);
    expect(buf159.equals(buf999)).toBe(false);
  });
});
