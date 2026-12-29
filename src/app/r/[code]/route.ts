import { NextResponse, type NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export const RELAY_CODE_RE = /^[a-z0-9]{8,12}$/;
export const TRYCLOUDFLARE_URL_RE = /^https:\/\/[a-zA-Z0-9-]+\.trycloudflare\.com$/;

const NO_CACHE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
  Pragma: 'no-cache',
  'X-Robots-Tag': 'noindex, nofollow',
  'Referrer-Policy': 'no-referrer',
};

const HTML_SECURITY_HEADERS: Record<string, string> = {
  ...NO_CACHE_HEADERS,
  'Content-Type': 'text/html; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; form-action 'none'",
};

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBangkokDateTime(iso?: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('th-TH', {
      timeZone: 'Asia/Bangkok',
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  } catch {
    return '';
  }
}

function renderStatusHtml(params: {
  title: string;
  badge: string;
  badgeColor: 'amber' | 'rose';
  heading: string;
  message: string;
  subMessage?: string;
  showAutoRetry?: boolean;
  codeLabel?: string;
}): string {
  const badgeBg =
    params.badgeColor === 'amber'
      ? 'background:rgba(245,158,11,0.16);color:#fcd34d;border:1px solid rgba(245,158,11,0.4);'
      : 'background:rgba(244,63,94,0.16);color:#fda4af;border:1px solid rgba(244,63,94,0.4);';

  const autoRetryBlock = params.showAutoRetry
    ? `<p id="retry-countdown" style="margin:12px 0 0;font-size:12px;color:#94a3b8;">กำลังลองเชื่อมต่อใหม่อัตโนมัติใน <b id="sec" style="color:#fbbf24;">10</b> วินาที...</p>
       <script>
         (function(){
           var s = 10;
           var el = document.getElementById('sec');
           var timer = setInterval(function(){
             s--;
             if (el) el.textContent = String(Math.max(0, s));
             if (s <= 0) { clearInterval(timer); location.reload(); }
           }, 1000);
         })();
       </script>`
    : '';

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <meta name="robots" content="noindex, nofollow" />
  <title>${escapeHtml(params.title)} — PUP PAP DOLA</title>
</head>
<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px;background:radial-gradient(circle at top,#1e293b 0%,#090d16 70%);color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Noto Sans Thai',sans-serif;box-sizing:border-box;">
  <main style="width:100%;max-width:440px;background:rgba(15,23,42,0.92);border:1px solid rgba(148,163,184,0.22);border-radius:24px;padding:28px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,0.5);">
    <div style="display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:999px;font-size:12px;font-weight:700;${badgeBg}">
      ${escapeHtml(params.badge)}
    </div>
    <h1 style="margin:16px 0 10px;font-size:21px;line-height:1.35;font-weight:800;color:#ffffff;">
      ${escapeHtml(params.heading)}
    </h1>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#cbd5e1;">
      ${escapeHtml(params.message)}
    </p>
    ${
      params.subMessage
        ? `<p style="margin:0 0 18px;font-size:12px;line-height:1.5;color:#94a3b8;background:rgba(2,6,23,0.65);border:1px solid rgba(148,163,184,0.16);border-radius:12px;padding:10px 12px;">${escapeHtml(params.subMessage)}</p>`
        : ''
    }
    ${
      params.codeLabel
        ? `<div style="margin:0 0 18px;font-size:11px;color:#64748b;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;">Relay ID: ${escapeHtml(params.codeLabel)}</div>`
        : ''
    }
    <div style="display:flex;flex-direction:column;gap:10px;margin-top:8px;">
      <button type="button" onclick="location.reload()" style="min-height:46px;width:100%;border:0;border-radius:14px;background:linear-gradient(135deg,#f59e0b,#ea580c);color:#0f172a;font-size:15px;font-weight:800;cursor:pointer;">
        🔄 ลองเชื่อมต่ออีกครั้ง
      </button>
      <a href="https://puppapai.vercel.app/tool/puppap-dola" style="min-height:44px;display:inline-flex;align-items:center;justify-content:center;border-radius:14px;background:rgba(30,41,59,0.9);border:1px solid rgba(148,163,184,0.24);color:#e2e8f0;font-size:13px;font-weight:700;text-decoration:none;">
        กลับไปหน้า PUP PAP DOLA
      </a>
    </div>
    ${autoRetryBlock}
  </main>
</body>
</html>`;
}

export function isValidRelayTargetUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  return TRYCLOUDFLARE_URL_RE.test(trimmed);
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ code: string }> }
) {
  const { code } = await context.params;
  const cleanCode = String(code || '').trim().toLowerCase();

  // 1. Strict code format validation before touching Supabase (prevents garbage & XSS)
  if (!RELAY_CODE_RE.test(cleanCode)) {
    return new NextResponse(
      renderStatusHtml({
        title: 'ไม่พบรหัสลิงก์',
        badge: 'ไม่พบรหัสลิงก์ถาวร',
        badgeColor: 'rose',
        heading: 'รูปแบบลิงก์ถาวรไม่ถูกต้อง',
        message:
          'กรุณาสแกน QR Code จากโปรแกรม PUP PAP DOLA บนคอมพิวเตอร์ใหม่อีกครั้งครับ',
      }),
      { status: 404, headers: HTML_SECURITY_HEADERS }
    );
  }

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const supabaseAnonKey = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '').trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    return new NextResponse(
      renderStatusHtml({
        title: 'ระบบไม่พร้อมใช้งานชั่วคราว',
        badge: 'กำลังเชื่อมต่อเซิร์ฟเวอร์',
        badgeColor: 'amber',
        heading: 'ระบบ Relay ยังไม่พร้อมใช้งานชั่วคราว',
        message: 'กรุณาลองใหม่อีกครั้งในอีกสักครู่ครับ',
        showAutoRetry: true,
      }),
      { status: 503, headers: { ...HTML_SECURITY_HEADERS, 'Retry-After': '10' } }
    );
  }

  // 2. Resolve latest live Quick Tunnel URL via SECURITY DEFINER RPC (Zero-Leak)
  let rpcPayload: any = null;
  try {
    const rpcRes = await fetch(`${supabaseUrl}/rest/v1/rpc/resolve_pup_pap_remote_relay`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ p_code: cleanCode }),
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });

    if (!rpcRes.ok) {
      throw new Error(`RPC HTTP ${rpcRes.status}`);
    }
    rpcPayload = await rpcRes.json();
  } catch {
    return new NextResponse(
      renderStatusHtml({
        title: 'เชื่อมต่อเซิร์ฟเวอร์ขัดข้องชั่วคราว',
        badge: 'กำลังลองเชื่อมต่อใหม่',
        badgeColor: 'amber',
        heading: 'ไม่สามารถเชื่อมต่อระบบ Relay ได้ชั่วคราว',
        message: 'ระบบกำลังลองเชื่อมต่อให้อัตโนมัติ หรือแตะปุ่มด้านล่างเพื่อลองใหม่ทันทีครับ',
        showAutoRetry: true,
        codeLabel: cleanCode,
      }),
      { status: 503, headers: { ...HTML_SECURITY_HEADERS, 'Retry-After': '10' } }
    );
  }

  // 3. Not found
  if (!rpcPayload || !rpcPayload.found) {
    return new NextResponse(
      renderStatusHtml({
        title: 'ไม่พบรหัสลิงก์ถาวร',
        badge: 'ไม่พบรหัสนี้ในระบบ',
        badgeColor: 'rose',
        heading: 'ไม่พบรหัสลิงก์ถาวรนี้ในระบบ',
        message:
          'รหัสนี้อาจยังไม่เคยเปิดโหมด Cloud หรือถูกสุ่มรหัสใหม่แล้ว กรุณาเปิดโปรแกรม PUP PAP DOLA แล้วสแกน QR Code ล่าสุดครับ',
        codeLabel: cleanCode,
      }),
      { status: 404, headers: HTML_SECURITY_HEADERS }
    );
  }

  // 4. Online + strict Open-Redirect allowlist verification
  const targetUrl = typeof rpcPayload.target_url === 'string'
    ? rpcPayload.target_url.trim().replace(/\/+$/, '')
    : '';

  if (rpcPayload.is_online === true && isValidRelayTargetUrl(targetUrl)) {
    return new NextResponse(null, {
      status: 302,
      headers: {
        ...NO_CACHE_HEADERS,
        Location: targetUrl,
      },
    });
  }

  // 5. Offline (or stale > 6h / target_url failed allowlist)
  const lastSeenThai = formatBangkokDateTime(rpcPayload.updated_at);
  return new NextResponse(
    renderStatusHtml({
      title: 'คอมพิวเตอร์ยังไม่เปิดโหมด Cloud',
      badge: 'ออฟไลน์ · รอเปิดโหมด Cloud',
      badgeColor: 'amber',
      heading: 'คอมพิวเตอร์ยังไม่เปิดโหมด Cloud',
      message:
        'กรุณาเปิดโปรแกรม PUP PAP DOLA บนคอมพิวเตอร์แล้วเปิดสวิตช์ "โหมด Cloud" จากนั้นรอสักครู่หน้านี้จะพาเข้าใช้งานให้อัตโนมัติครับ',
      subMessage: lastSeenThai
        ? `อัปเดตสถานะล่าสุด: ${lastSeenThai} (ลิงก์จะออฟไลน์อัตโนมัติหากปิดเครื่องหรือเกิน 6 ชม.)`
        : 'หากเพิ่งเปิดโหมด Cloud บนคอมพิวเตอร์ รอประมาณ 5–10 วินาทีแล้วกดลองใหม่ครับ',
      showAutoRetry: true,
      codeLabel: cleanCode,
    }),
    { status: 503, headers: { ...HTML_SECURITY_HEADERS, 'Retry-After': '10' } }
  );
}
