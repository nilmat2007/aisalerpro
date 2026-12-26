import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/auth/require-admin';
import {
  computeExpiresAtIso,
  generateDolaLicenseKey,
  getBangkokDateString,
  getConfiguredLifetimeAiQuota,
  normalizeDolaPlan,
} from '@/lib/dola-license';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const supabase = getSupabaseAdmin();
  const todayBangkok = getBangkokDateString();

  const [licensesRes, usageTodayRes, lifetimeDailyQuota] = await Promise.all([
    supabase
      .from('pup_pap_licenses')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(500),
    supabase
      .from('pup_pap_ai_usage')
      .select('license_key, usage_date, req_count, tokens_used, updated_at')
      .eq('usage_date', todayBangkok),
    getConfiguredLifetimeAiQuota(supabase),
  ]);

  if (licensesRes.error) {
    return NextResponse.json(
      { error: licensesRes.error.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  const usageMap = new Map<string, { req_count: number; tokens_used: number; updated_at?: string }>();
  let requestsToday = 0;
  let tokensToday = 0;

  for (const row of usageTodayRes.data || []) {
    const k = String(row.license_key || '').toUpperCase();
    const reqCount = Number(row.req_count || 0);
    const tok = Number(row.tokens_used || 0);
    usageMap.set(k, {
      req_count: reqCount,
      tokens_used: tok,
      updated_at: row.updated_at,
    });
    requestsToday += reqCount;
    tokensToday += tok;
  }

  const licenses = (licensesRes.data || []).map((row: any) => {
    const keyUpper = String(row.license_key || '').toUpperCase();
    const usage = usageMap.get(keyUpper) || { req_count: 0, tokens_used: 0 };
    const plan = normalizeDolaPlan(row.plan);
    const dailyLimit =
      plan === 'lifetime' ? lifetimeDailyQuota : plan === 'trial_7d' ? 15 : 50;
    return {
      ...row,
      ai_used_today: usage.req_count,
      ai_tokens_today: usage.tokens_used,
      ai_daily_limit: dailyLimit,
    };
  });

  const stats = {
    total: licenses.length,
    active: licenses.filter((l: any) => String(l.status).toLowerCase() === 'active').length,
    bound: licenses.filter((l: any) => String(l.hwid || '').trim().length > 0).length,
    banned: licenses.filter((l: any) => String(l.status).toLowerCase() !== 'active').length,
    requestsToday,
    tokensToday,
    lifetimeDailyQuota,
    usageDate: todayBangkok,
  };

  return NextResponse.json({ licenses, stats }, { headers: NO_STORE_HEADERS });
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdmin();
    const body = await request.json();

    // Action A: Update configurable daily AI quota for lifetime keys
    if (body?.action === 'update_quota') {
      const nextQuota = Number.parseInt(String(body.lifetimeDailyQuota ?? ''), 10);
      if (!Number.isFinite(nextQuota) || nextQuota < 1 || nextQuota > 500) {
        return NextResponse.json(
          { error: 'โควต้า AI รายวันต้องเป็นตัวเลขระหว่าง 1 ถึง 500 ครั้ง/วัน' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }

      const { error } = await supabase
        .from('site_settings')
        .upsert(
          {
            key: 'dola_ai_daily_limit_lifetime',
            value: String(nextQuota),
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        );

      if (error) {
        return NextResponse.json(
          { error: error.message },
          { status: 500, headers: NO_STORE_HEADERS }
        );
      }

      return NextResponse.json(
        { ok: true, lifetimeDailyQuota: nextQuota },
        { headers: NO_STORE_HEADERS }
      );
    }

    // Action B: Create 1..20 new PUP PAP DOLA License Keys (`PPD-XXXX-XXXX-XXXX`)
    const plan = normalizeDolaPlan(body?.plan || 'lifetime');
    const quantity = Math.min(20, Math.max(1, Number.parseInt(String(body?.quantity ?? '1'), 10) || 1));
    const customDays =
      body?.customDays !== undefined && body?.customDays !== null && String(body.customDays).trim() !== ''
        ? Number.parseInt(String(body.customDays), 10)
        : null;
    const baseName = String(body?.customerName || 'ลูกค้า PUP PAP DOLA').trim() || 'ลูกค้า PUP PAP DOLA';
    const contactLine = String(body?.contactLine || '').trim();
    const note = String(body?.note || '').trim();
    const expiresAt = computeExpiresAtIso(plan, customDays);

    const rowsToInsert = [];
    for (let i = 0; i < quantity; i++) {
      rowsToInsert.push({
        license_key: generateDolaLicenseKey('PPD'),
        customer_name: quantity > 1 ? `${baseName} #${i + 1}` : baseName,
        contact_line: contactLine,
        plan,
        status: 'active',
        hwid: '',
        expires_at: expiresAt,
        note: note || 'สร้างจากหน้า Admin Web',
      });
    }

    const { data, error } = await supabase
      .from('pup_pap_licenses')
      .insert(rowsToInsert)
      .select('*');

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ ok: true, keys: data || [] }, { headers: NO_STORE_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Internal Server Error' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
