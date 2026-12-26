/**
 * Reversible Seed Script: Add / Update `puppap-dola` (PUP PAP DOLA Desktop App ฿599 Lifetime) in `public.tools`
 *
 * SAFETY:
 * - Defaults to `--dry-run` (read-only SELECT + full diff preview, zero writes).
 * - Requires explicit `--apply` to upsert into Supabase `tools`.
 * - Sets `exclude_from_all_in_one: true` so the ฿999 All-in-One Flow bundle remains separate.
 *
 * Usage:
 *   node scripts/migrations/seed-puppap-dola-tool.mjs --dry-run
 *   node scripts/migrations/seed-puppap-dola-tool.mjs --apply
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const PUPPAP_DOLA_TOOL_PAYLOAD = {
  slug: 'puppap-dola',
  name: 'PUP PAP DOLA — โปรแกรมสร้างละครสั้น & คลิปไวรัล AI บน Windows',
  icon: '💻',
  poster_url: '/images/poster-puppap-dola.webp',
  logo_url: '/images/logo-puppap-dola.webp',
  password: 'none',
  description: [
    'โปรแกรมติดตั้งบน Windows (Desktop App .exe) สำหรับสร้างละครสั้นและซีรีส์ AI ครบจบในเครื่องเดียว ซื้อขาดครั้งเดียว ฿599 ไม่มีรายเดือน',
    '- ระบบ Co-Director 5 แท็บ + VOX Studio พากย์เสียงไทยและตัดต่ออัตโนมัติในเครื่อง',
    '- รับ License Key (PPD-XXXX-XXXX-XXXX) อัตโนมัติทันทีหลังชำระเงิน ผูกสิทธิ์กับเครื่องของคุณ',
    '- แถมโควต้า AI กลางฟรี 15 ครั้ง/วัน (รีเซ็ตทุกเที่ยงคืน) + โหมดฟรี Chrome CDP และใส่ API Key ส่วนตัวได้ไม่จำกัด',
    '- รองรับอัปเดตเวอร์ชันใหม่อัตโนมัติภายในโปรแกรม (Auto-Update) ฟรีตลอดชีพ',
  ].join('\n'),
  price: '599 บาท',
  badge_text: '💻 โปรแกรม Windows (.exe)',
  badge_color: 'amber',
  version: 'v1.0.0',
  is_active: true,
  is_coming_soon: false,
  sort_order: 1,
  flow_url: '',
  trial_enabled: false,
  trial_flow_url: null,
  features: {
    category: 'desktop_app',
    delivery_type: 'desktop_license',
    desktop_product: 'puppap-dola',
    license_plan: 'lifetime',
    ai_daily_limit: 15,
    exclude_from_all_in_one: true,
    original_price: '1990',
    short_title: 'โปรแกรม DOLA PC',
    tier_required: 'pro',
    tags: ['desktop_app', 'windows', 'dola', 'drama', 'series', 'film', 'autopost'],
    models_used: ['Windows 10/11 (.exe)', 'Chrome CDP Free', 'Managed AI Proxy (15/วัน)'],
  },
};

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) process.env[key] = val;
  }
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has('--dry-run') || !args.has('--apply');

  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: existing, error: fetchErr } = await supabase
    .from('tools')
    .select('id, slug, name, price, version, is_active, is_coming_soon, features')
    .eq('slug', PUPPAP_DOLA_TOOL_PAYLOAD.slug)
    .maybeSingle();

  if (fetchErr) throw fetchErr;

  console.log('=== PUP PAP DOLA Tool Seed ===');
  console.log('Mode:', isDryRun ? 'DRY-RUN (no DB writes)' : 'APPLY');
  console.log('Existing row:', existing ? { id: existing.id, slug: existing.slug, price: existing.price } : '(none — will INSERT)');
  console.log('Target payload:', JSON.stringify({
    slug: PUPPAP_DOLA_TOOL_PAYLOAD.slug,
    name: PUPPAP_DOLA_TOOL_PAYLOAD.name,
    price: PUPPAP_DOLA_TOOL_PAYLOAD.price,
    version: PUPPAP_DOLA_TOOL_PAYLOAD.version,
    features: PUPPAP_DOLA_TOOL_PAYLOAD.features,
  }, null, 2));

  if (isDryRun) {
    console.log('\n[DRY-RUN] Zero writes performed. Pass --apply to write to Supabase.');
    return;
  }

  if (existing?.id) {
    const mergedFeatures = {
      ...(typeof existing.features === 'object' && existing.features ? existing.features : {}),
      ...PUPPAP_DOLA_TOOL_PAYLOAD.features,
    };
    const { data: updated, error: updateErr } = await supabase
      .from('tools')
      .update({
        ...PUPPAP_DOLA_TOOL_PAYLOAD,
        features: mergedFeatures,
        updated_at: new Date().toISOString(),
      })
      .eq('id', existing.id)
      .select('id, slug, name, price, version, is_active')
      .single();
    if (updateErr) throw updateErr;
    console.log('[APPLIED] Updated puppap-dola tool:', updated);
  } else {
    const { data: inserted, error: insertErr } = await supabase
      .from('tools')
      .insert(PUPPAP_DOLA_TOOL_PAYLOAD)
      .select('id, slug, name, price, version, is_active')
      .single();
    if (insertErr) throw insertErr;
    console.log('[APPLIED] Inserted puppap-dola tool:', inserted);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error('[seed-puppap-dola-tool] ERROR:', err);
    process.exit(1);
  });
}
