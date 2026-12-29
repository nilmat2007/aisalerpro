import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { GET, isValidRelayTargetUrl } from '@/app/r/[code]/route';

describe('PUP PAP DOLA Smart Permanent Link Relay (/r/[code])', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://guhdweujxgsbflkvgryb.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test-key';
  });

  afterEach(() => {
    global.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it('1. Rejects invalid relay codes with 404 HTML without calling Supabase and with zero XSS reflection', async () => {
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as any;

    for (const bad of ['short', 'toolong1234567', '<script>alert(1)</script>', '../admin']) {
      const req = new NextRequest(`https://puppapai.vercel.app/r/${encodeURIComponent(bad)}`);
      const res = await GET(req, { params: Promise.resolve({ code: bad }) });
      const html = await res.text();

      expect(res.status).toBe(404);
      expect(res.headers.get('cache-control')).toContain('no-store');
      expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
      expect(html).not.toContain('<script>alert(1)</script>');
    }

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('2. Redirects (302 no-store) when relay is online with a valid trycloudflare.com URL', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          found: true,
          is_online: true,
          target_url: 'https://lucky-cat-42.trycloudflare.com',
          updated_at: new Date().toISOString(),
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as any;

    const req = new NextRequest('https://puppapai.vercel.app/r/wkwmgf45');
    const res = await GET(req, { params: Promise.resolve({ code: 'WkwMgF45' }) });

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://lucky-cat-42.trycloudflare.com');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(res.headers.get('x-robots-tag')).toBe('noindex, nofollow');
  });

  it('3. Blocks Open-Redirect attacks even if RPC returns a non-trycloudflare or insecure URL', async () => {
    expect(isValidRelayTargetUrl('https://ok-node-1.trycloudflare.com')).toBe(true);
    expect(isValidRelayTargetUrl('https://evil.com')).toBe(false);
    expect(isValidRelayTargetUrl('https://trycloudflare.com.evil.com')).toBe(false);
    expect(isValidRelayTargetUrl('http://ok-node-1.trycloudflare.com')).toBe(false);
    expect(isValidRelayTargetUrl('https://ok-node-1.trycloudflare.com/path?a=1')).toBe(false);
    expect(isValidRelayTargetUrl('javascript:alert(1)')).toBe(false);

    for (const evilUrl of [
      'https://evil.com',
      'https://trycloudflare.com.evil.com',
      'http://ok-node-1.trycloudflare.com',
    ]) {
      global.fetch = vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            ok: true,
            found: true,
            is_online: true,
            target_url: evilUrl,
            updated_at: new Date().toISOString(),
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      ) as any;

      const req = new NextRequest('https://puppapai.vercel.app/r/wkwmgf45');
      const res = await GET(req, { params: Promise.resolve({ code: 'wkwmgf45' }) });

      expect(res.status).toBe(503);
      expect(res.headers.get('location')).toBeNull();
    }
  });

  it('4. Returns 503 mobile-friendly Thai offline page with Retry-After when PC Cloud Mode is off', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          found: true,
          is_online: false,
          target_url: '',
          updated_at: '2026-12-29T07:00:00.000Z',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as any;

    const req = new NextRequest('https://puppapai.vercel.app/r/wkwmgf45');
    const res = await GET(req, { params: Promise.resolve({ code: 'wkwmgf45' }) });
    const html = await res.text();

    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('10');
    expect(res.headers.get('cache-control')).toContain('no-store');
    expect(html).toContain('คอมพิวเตอร์ยังไม่เปิดโหมด Cloud');
    expect(html).toContain('ลองเชื่อมต่ออีกครั้ง');
    expect(html).toContain('wkwmgf45');
  });

  it('5. Returns 404 Thai HTML page when relay code does not exist in Supabase', async () => {
    global.fetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ok: true,
          found: false,
          is_online: false,
          target_url: '',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    ) as any;

    const req = new NextRequest('https://puppapai.vercel.app/r/zzzz9999');
    const res = await GET(req, { params: Promise.resolve({ code: 'zzzz9999' }) });
    const html = await res.text();

    expect(res.status).toBe(404);
    expect(html).toContain('ไม่พบรหัสลิงก์ถาวรนี้ในระบบ');
  });

  it('6. src/proxy.ts includes a fast-path bypassing Supabase session refresh for /r/', () => {
    const proxyCode = fs.readFileSync(path.join(process.cwd(), 'src/proxy.ts'), 'utf8');
    expect(proxyCode).toContain("pathname.startsWith('/r/')");
  });
});
