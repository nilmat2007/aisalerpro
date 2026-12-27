import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/auth/require-admin';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from('pup_pap_releases')
    .select('*')
    .order('published_at', { ascending: false })
    .limit(30);

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json({ releases: data || [] }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdmin();
    const body = await request.json();
    const version = String(body?.version || '').trim().replace(/^[vV]/, '');
    const downloadUrl = String(body?.downloadUrl || '').trim();
    const sha256 = String(body?.sha256 || '').trim().toLowerCase();
    const changelogRaw = String(body?.changelog || '').trim();
    const forceUpdate = Boolean(body?.forceUpdate);

    if (!/^\d+\.\d+\.\d+$/.test(version)) {
      return NextResponse.json(
        { error: 'รูปแบบเวอร์ชันต้องเป็น X.Y.Z เช่น 1.0.0 หรือ 1.1.0' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    if (downloadUrl) {
      let parsed: URL;
      try {
        parsed = new URL(downloadUrl);
      } catch {
        return NextResponse.json(
          { error: 'ลิงก์ดาวน์โหลดไม่ถูกต้อง' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      if (parsed.protocol !== 'https:') {
        return NextResponse.json(
          { error: 'ลิงก์ดาวน์โหลดอัปเดตต้องเป็น HTTPS เท่านั้น (https://...)' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      // Guard against publishing broken 404 / private GitHub Releases links to customers
      const hostLow = parsed.hostname.toLowerCase();
      const isPrivateOrLocal =
        hostLow === 'localhost' ||
        hostLow === '127.0.0.1' ||
        hostLow === '0.0.0.0' ||
        hostLow.startsWith('10.') ||
        hostLow.startsWith('192.168.') ||
        hostLow.startsWith('169.254.') ||
        /^172\.(1[6-9]|2\d|3[01])\./.test(hostLow) ||
        hostLow.endsWith('.local');

      if (!isPrivateOrLocal && !body?.skipReachabilityCheck) {
        try {
          const headRes = await fetch(downloadUrl, {
            method: 'HEAD',
            redirect: 'manual',
            signal: AbortSignal.timeout(6000),
            headers: { 'User-Agent': 'PUP-PAP-DOLA-Release-Check/1.0' },
          });
          if (headRes.status === 404 || headRes.status === 401 || headRes.status === 403) {
            const isGithub = hostLow === 'github.com' || hostLow.endsWith('.github.com');
            return NextResponse.json(
              {
                error: isGithub
                  ? `ลิงก์ GitHub นี้เข้าถึงแบบสาธารณะไม่ได้ (HTTP ${headRes.status}) — สาเหตุที่พบบ่อยคือ Repo เป็น Private หรือยังไม่ได้อัปโหลดไฟล์ .exe! กรุณาใช้ Public Repo แยกเฉพาะ Releases (เช่น pup-pap-dola-releases) เพื่อป้องกันซอร์สโค้ดหลุดครับ`
                  : `ลิงก์ดาวน์โหลดเข้าถึงแบบสาธารณะไม่ได้ (HTTP ${headRes.status}) กรุณาตรวจสอบสิทธิ์แชร์หรือลิงก์อีกครั้ง`,
                reachabilityStatus: headRes.status,
              },
              { status: 400, headers: NO_STORE_HEADERS }
            );
          }
        } catch (reachErr: any) {
          console.warn('[admin/dola-releases] HEAD check skipped:', reachErr?.message || reachErr);
        }
      }
    }

    if (sha256 && !/^[0-9a-f]{64}$/.test(sha256)) {
      return NextResponse.json(
        { error: 'SHA256 ต้องเป็นรหัส Hex 64 ตัวอักษร (หรือเว้นว่าง)' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    // Deduplicate existing SHA256 marker lines before appending the single authoritative SHA256
    const cleanedChangelog = changelogRaw
      .split(/\r?\n/)
      .filter((ln) => !/^\s*sha256[:\s`]+[0-9a-f]{64}\s*$/i.test(ln.trim()))
      .join('\n')
      .trim();
    const changelogWithSha = sha256
      ? `${cleanedChangelog ? `${cleanedChangelog}\n` : ''}SHA256: ${sha256}`
      : cleanedChangelog;

    const nowIso = new Date().toISOString();
    const extendedPayload = {
      version,
      download_url: downloadUrl,
      changelog: changelogWithSha,
      sha256,
      force_update: forceUpdate,
      published_at: nowIso,
    };

    let res = await supabase
      .from('pup_pap_releases')
      .upsert(extendedPayload, { onConflict: 'version' })
      .select('*')
      .single();

    if (
      res.error &&
      (res.error.code === 'PGRST204' ||
        res.error.code === '42703' ||
        /column .* does not exist/i.test(res.error.message || ''))
    ) {
      res = await supabase
        .from('pup_pap_releases')
        .upsert(
          {
            version,
            download_url: downloadUrl,
            changelog: changelogWithSha,
            force_update: forceUpdate,
            published_at: nowIso,
          },
          { onConflict: 'version' }
        )
        .select('*')
        .single();
    }

    if (res.error) {
      return NextResponse.json(
        { error: res.error.message },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    // Keep public `tools.version` for `puppap-dola` in sync automatically
    await supabase
      .from('tools')
      .update({ version: `v${version}`, updated_at: nowIso })
      .eq('slug', 'puppap-dola');

    return NextResponse.json({ ok: true, release: res.data }, { headers: NO_STORE_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Internal Server Error' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
