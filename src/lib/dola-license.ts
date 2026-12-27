import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  DOLA_DEFAULT_LIFETIME_AI_QUOTA,
  DOLA_PLAN_DEFAULT_DAYS,
  DOLA_PLAN_LABELS,
  DOLA_TOOL_SLUG,
  DOLA_VALID_PLANS,
  isDesktopLicenseTool,
  type DolaLicensePlan,
  type DolaReleaseInfo,
  type MemberDolaLicenseInfo,
} from '@/lib/dola-product';

export { DOLA_TOOL_SLUG, isDesktopLicenseTool };

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateDolaLicenseKey(prefix = 'PPD'): string {
  const block = (len = 4) => {
    let out = '';
    for (let i = 0; i < len; i++) {
      out += KEY_ALPHABET[crypto.randomInt(0, KEY_ALPHABET.length)];
    }
    return out;
  };
  return `${prefix}-${block()}-${block()}-${block()}`;
}

export function getBangkokDateString(now: Date = new Date()): string {
  // Format YYYY-MM-DD in Asia/Bangkok (UTC+7)
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}

export function computeExpiresAtIso(
  plan: DolaLicensePlan,
  customDays?: number | null,
  fromDate: Date = new Date()
): string | null {
  if (plan === 'lifetime') return null;
  const days =
    typeof customDays === 'number' && customDays > 0
      ? customDays
      : DOLA_PLAN_DEFAULT_DAYS[plan] ?? 30;
  return new Date(fromDate.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

export function normalizeDolaPlan(raw?: string | null): DolaLicensePlan {
  const cleaned = String(raw || 'lifetime').trim().toLowerCase();
  if ((DOLA_VALID_PLANS as readonly string[]).includes(cleaned)) {
    return cleaned as DolaLicensePlan;
  }
  return 'lifetime';
}

function isMissingColumnError(error: any): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '');
  return (
    code === 'PGRST204' ||
    code === '42703' ||
    /column .* does not exist/i.test(msg) ||
    /could not find the .* column/i.test(msg)
  );
}

function extractSha256FromText(text?: string | null): string {
  if (!text) return '';
  const m = String(text).match(/sha256[:\s`]+([0-9a-fA-F]{64})/i);
  return m ? m[1].toLowerCase() : '';
}

function buildOrderTag(orderId: string): string {
  return `[order:${orderId}]`;
}

function buildUserTag(userId: string): string {
  return `[uid:${userId}]`;
}

async function findExistingLicenseByOrder(
  sb: SupabaseClient,
  orderId: string
): Promise<any | null> {
  // 1. Try dedicated `order_id` column first
  const byCol = await sb
    .from('pup_pap_licenses')
    .select('*')
    .eq('order_id', orderId)
    .limit(1)
    .maybeSingle();

  if (!byCol.error && byCol.data) {
    return byCol.data;
  }

  // 2. Fallback to `[order:<orderId>]` marker in `note` (works both before and after DDL migration)
  const byNote = await sb
    .from('pup_pap_licenses')
    .select('*')
    .ilike('note', `%${buildOrderTag(orderId)}%`)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!byNote.error && byNote.data) {
    return byNote.data;
  }

  return null;
}

export interface ProvisionDolaLicenseResult {
  ok: boolean;
  licenseKey: string | null;
  licenseId: string | null;
  alreadyProvisioned: boolean;
  plan: DolaLicensePlan;
  expiresAt: string | null;
  error?: string;
}

/**
 * Idempotent provisioning of a PUP PAP DOLA desktop license key (`PPD-XXXX-XXXX-XXXX`)
 * for an approved website order. Calling this repeatedly with the same `orderId`
 * ALWAYS returns the exact same license key and never mints duplicates.
 */
export async function provisionDolaLicenseForOrder(params: {
  orderId: string;
  userId?: string | null;
  userEmail?: string | null;
  customerName?: string | null;
  plan?: string | null;
  customDays?: number | null;
  supabaseClient?: SupabaseClient;
}): Promise<ProvisionDolaLicenseResult> {
  const sb = params.supabaseClient || getSupabaseAdmin();
  const orderId = String(params.orderId || '').trim();
  const plan = normalizeDolaPlan(params.plan || 'lifetime');

  if (!orderId) {
    return {
      ok: false,
      licenseKey: null,
      licenseId: null,
      alreadyProvisioned: false,
      plan,
      expiresAt: null,
      error: 'MISSING_ORDER_ID',
    };
  }

  // 1. Idempotency check: return existing key if this order already provisioned one
  const existing = await findExistingLicenseByOrder(sb, orderId);
  if (existing?.license_key) {
    return {
      ok: true,
      licenseKey: String(existing.license_key),
      licenseId: existing.id ? String(existing.id) : null,
      alreadyProvisioned: true,
      plan: normalizeDolaPlan(existing.plan || plan),
      expiresAt: existing.expires_at ?? null,
    };
  }

  const cleanEmail = String(params.userEmail || '').trim().toLowerCase();
  const cleanName =
    String(params.customerName || '').trim() ||
    (cleanEmail.includes('@') ? cleanEmail.split('@')[0] : 'ลูกค้า PUP PAP AI');
  const expiresAt = computeExpiresAtIso(plan, params.customDays);

  const noteParts = [
    buildOrderTag(orderId),
    params.userId ? buildUserTag(String(params.userId)) : '',
    'ออกคีย์อัตโนมัติจากเว็บ PUP PAP AI',
  ].filter(Boolean);
  const noteStr = noteParts.join(' ');

  // 2. Insert new cryptographic key (retry on unlikely key collision; recover on order_id race)
  let useExtendedColumns = true;
  for (let attempt = 0; attempt < 5; attempt++) {
    const candidateKey = generateDolaLicenseKey('PPD');
    const basePayload: Record<string, any> = {
      license_key: candidateKey,
      customer_name: cleanName,
      contact_line: cleanEmail,
      plan,
      status: 'active',
      hwid: '',
      expires_at: expiresAt,
      note: noteStr,
    };

    const insertPayload = useExtendedColumns
      ? {
          ...basePayload,
          order_id: orderId,
          user_id: params.userId || null,
          user_email: cleanEmail,
        }
      : basePayload;

    const { data, error } = await sb
      .from('pup_pap_licenses')
      .insert(insertPayload)
      .select('id, license_key, plan, expires_at')
      .single();

    if (!error && data?.license_key) {
      return {
        ok: true,
        licenseKey: String(data.license_key),
        licenseId: data.id ? String(data.id) : null,
        alreadyProvisioned: false,
        plan: normalizeDolaPlan(data.plan || plan),
        expiresAt: data.expires_at ?? null,
      };
    }

    // If extended columns haven't been migrated yet, retry cleanly with base schema columns
    if (useExtendedColumns && isMissingColumnError(error)) {
      useExtendedColumns = false;
      continue;
    }

    // Handle concurrent race on unique order_id or key collision
    if (String(error?.code || '') === '23505') {
      const raced = await findExistingLicenseByOrder(sb, orderId);
      if (raced?.license_key) {
        return {
          ok: true,
          licenseKey: String(raced.license_key),
          licenseId: raced.id ? String(raced.id) : null,
          alreadyProvisioned: true,
          plan: normalizeDolaPlan(raced.plan || plan),
          expiresAt: raced.expires_at ?? null,
        };
      }
      // Otherwise retry with a freshly generated license_key
      continue;
    }

    return {
      ok: false,
      licenseKey: null,
      licenseId: null,
      alreadyProvisioned: false,
      plan,
      expiresAt,
      error: error?.message || 'INSERT_FAILED',
    };
  }

  return {
    ok: false,
    licenseKey: null,
    licenseId: null,
    alreadyProvisioned: false,
    plan,
    expiresAt,
    error: 'KEY_GENERATION_RETRIES_EXHAUSTED',
  };
}

export interface RevokeDolaLicenseResult {
  ok: boolean;
  revokedKeys: string[];
  error?: string;
}

/**
 * Auto-bans any `pup_pap_licenses` row linked to a revoked/refunded order or member
 * so the desktop app immediately locks out on its next online license verification.
 */
export async function revokeDolaLicenseForOrder(params: {
  orderId?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  reason?: string | null;
  supabaseClient?: SupabaseClient;
}): Promise<RevokeDolaLicenseResult> {
  const sb = params.supabaseClient || getSupabaseAdmin();
  const orderId = String(params.orderId || '').trim();
  const userId = String(params.userId || '').trim();
  const userEmail = String(params.userEmail || '').trim().toLowerCase();
  const reason = String(params.reason || 'admin_revoke').trim();

  const matchedRows = new Map<string, any>();

  const collect = (rows: any[] | null | undefined) => {
    for (const r of rows || []) {
      if (r?.id) matchedRows.set(String(r.id), r);
    }
  };

  if (orderId) {
    const byOrderCol = await sb
      .from('pup_pap_licenses')
      .select('id, license_key, status, note')
      .eq('order_id', orderId);
    if (!byOrderCol.error) collect(byOrderCol.data);

    const byOrderNote = await sb
      .from('pup_pap_licenses')
      .select('id, license_key, status, note')
      .ilike('note', `%${buildOrderTag(orderId)}%`);
    if (!byOrderNote.error) collect(byOrderNote.data);
  }

  // Fallback when revoking directly from member management without an orderId
  if (matchedRows.size === 0 && !orderId) {
    if (userId) {
      const byUidCol = await sb
        .from('pup_pap_licenses')
        .select('id, license_key, status, note')
        .eq('user_id', userId)
        .eq('status', 'active');
      if (!byUidCol.error) collect(byUidCol.data);

      const byUidNote = await sb
        .from('pup_pap_licenses')
        .select('id, license_key, status, note')
        .ilike('note', `%${buildUserTag(userId)}%`)
        .eq('status', 'active');
      if (!byUidNote.error) collect(byUidNote.data);
    }
    if (userEmail) {
      const byEmailCol = await sb
        .from('pup_pap_licenses')
        .select('id, license_key, status, note')
        .ilike('user_email', userEmail)
        .eq('status', 'active');
      if (!byEmailCol.error) collect(byEmailCol.data);

      const byContact = await sb
        .from('pup_pap_licenses')
        .select('id, license_key, status, note')
        .ilike('contact_line', userEmail)
        .eq('status', 'active');
      if (!byContact.error) collect(byContact.data);
    }
  }

  const revokedKeys: string[] = [];
  const stamp = new Date().toISOString();

  for (const [id, row] of matchedRows.entries()) {
    const existingNote = String(row.note || '').trim();
    const revokeMarker = `[REVOKED:${reason} at ${stamp}]`;
    const nextNote = existingNote ? `${existingNote} | ${revokeMarker}` : revokeMarker;

    const { error } = await sb
      .from('pup_pap_licenses')
      .update({ status: 'banned', note: nextNote })
      .eq('id', id);

    if (!error && row.license_key) {
      revokedKeys.push(String(row.license_key));
    }
  }

  return { ok: true, revokedKeys };
}

export async function getConfiguredLifetimeAiQuota(
  sb?: SupabaseClient
): Promise<number> {
  const client = sb || getSupabaseAdmin();
  try {
    const { data } = await client
      .from('site_settings')
      .select('value')
      .eq('key', 'dola_ai_daily_limit_lifetime')
      .maybeSingle();
    const parsed = Number.parseInt(String(data?.value || ''), 10);
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 500) {
      return parsed;
    }
  } catch {
    // Fallback to default
  }
  return DOLA_DEFAULT_LIFETIME_AI_QUOTA;
}

export async function getLatestDolaRelease(
  sb?: SupabaseClient
): Promise<DolaReleaseInfo | null> {
  const client = sb || getSupabaseAdmin();
  const { data, error } = await client
    .from('pup_pap_releases')
    .select('*')
    .order('published_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error || !data) return null;

  return {
    version: String(data.version || '1.0.0'),
    downloadUrl: String(data.download_url || '').trim(),
    changelog: String(data.changelog || '').trim(),
    sha256: String((data as any).sha256 || '').trim() || extractSha256FromText(data.changelog),
    forceUpdate: Boolean(data.force_update),
    publishedAt: data.published_at ? String(data.published_at) : null,
  };
}

/**
 * Fetches the authenticated member's own PUP PAP DOLA desktop license info,
 * today's Managed AI Proxy usage, and the latest release download link.
 * NEVER call this for guests (`hasFullAccess === false`).
 */
export async function getMemberDolaLicenseInfo(params: {
  userId: string;
  userEmail?: string | null;
  toolId?: string | null;
  defaultPlan?: string | null;
  supabaseClient?: SupabaseClient;
}): Promise<MemberDolaLicenseInfo | null> {
  const sb = params.supabaseClient || getSupabaseAdmin();
  const userId = String(params.userId || '').trim();
  const userEmail = String(params.userEmail || '').trim().toLowerCase();

  if (!userId && !userEmail) return null;

  const candidates: any[] = [];
  const seenIds = new Set<string>();
  const pushRows = (rows: any[] | null | undefined) => {
    for (const r of rows || []) {
      if (r?.id && !seenIds.has(String(r.id))) {
        seenIds.add(String(r.id));
        candidates.push(r);
      }
    }
  };

  if (userId) {
    const byUid = await sb
      .from('pup_pap_licenses')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(5);
    if (!byUid.error) pushRows(byUid.data);

    const byUidNote = await sb
      .from('pup_pap_licenses')
      .select('*')
      .ilike('note', `%${buildUserTag(userId)}%`)
      .order('created_at', { ascending: false })
      .limit(5);
    if (!byUidNote.error) pushRows(byUidNote.data);
  }

  if (userEmail) {
    const byEmail = await sb
      .from('pup_pap_licenses')
      .select('*')
      .ilike('user_email', userEmail)
      .order('created_at', { ascending: false })
      .limit(5);
    if (!byEmail.error) pushRows(byEmail.data);

    const byContact = await sb
      .from('pup_pap_licenses')
      .select('*')
      .ilike('contact_line', userEmail)
      .order('created_at', { ascending: false })
      .limit(5);
    if (!byContact.error) pushRows(byContact.data);
  }

  // Self-heal for real paying buyers who have an approved order for this tool
  // but missed provisioning (e.g., transient error before RLS fix)
  if (candidates.length === 0 && params.toolId && userId) {
    const { data: approvedOrder } = await sb
      .from('orders')
      .select('id, user_id, user_email')
      .eq('tool_id', params.toolId)
      .eq('user_id', userId)
      .eq('status', 'approved')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (approvedOrder?.id) {
      const healed = await provisionDolaLicenseForOrder({
        orderId: String(approvedOrder.id),
        userId,
        userEmail: userEmail || String(approvedOrder.user_email || ''),
        plan: params.defaultPlan || 'lifetime',
        supabaseClient: sb,
      });
      if (healed.ok && healed.licenseId) {
        const { data: healedRow } = await sb
          .from('pup_pap_licenses')
          .select('*')
          .eq('id', healed.licenseId)
          .maybeSingle();
        if (healedRow) pushRows([healedRow]);
      }
    }
  }

  // Prefer the newest active key; fall back to newest key overall (so banned/expired state is clear)
  candidates.sort(
    (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
  );
  const chosen =
    candidates.find((c) => String(c.status || '').toLowerCase() === 'active') || candidates[0];

  const [latestRelease, lifetimeQuota] = await Promise.all([
    getLatestDolaRelease(sb),
    getConfiguredLifetimeAiQuota(sb),
  ]);

  if (!chosen?.license_key) {
    return null;
  }

  const todayBangkok = getBangkokDateString();
  const { data: usageRow } = await sb
    .from('pup_pap_ai_usage')
    .select('req_count, tokens_used, usage_date')
    .eq('license_key', String(chosen.license_key).toUpperCase())
    .eq('usage_date', todayBangkok)
    .maybeSingle();

  const plan = normalizeDolaPlan(chosen.plan);
  const dailyLimit = plan === 'lifetime' ? lifetimeQuota : plan === 'trial_7d' ? 15 : 50;
  const usedToday = Number(usageRow?.req_count || 0);
  const tokensUsed = Number(usageRow?.tokens_used || 0);

  const expiresAt = chosen.expires_at ? String(chosen.expires_at) : null;
  const durationDays =
    typeof chosen.duration_days === 'number' && chosen.duration_days > 0
      ? chosen.duration_days
      : Number(chosen.duration_days || 0) > 0
        ? Number(chosen.duration_days)
        : null;
  const isLifetime = !expiresAt && plan === 'lifetime' && !durationDays;
  const isPendingActivation = !expiresAt && !isLifetime;
  const daysLeft = isLifetime
    ? null
    : isPendingActivation
      ? (durationDays ?? DOLA_PLAN_DEFAULT_DAYS[plan] ?? 7)
      : Math.max(
          0,
          Math.ceil((new Date(expiresAt as string).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
        );
  const basePlanLabel =
    DOLA_PLAN_LABELS[plan] ||
    (durationDays ? `ทดลองใช้ ${durationDays} วัน` : plan);
  const planLabel = isPendingActivation
    ? `${basePlanLabel} · รอเปิดใช้งาน`
    : basePlanLabel;
  const hwid = String(chosen.hwid || '').trim();

  return {
    licenseKey: String(chosen.license_key),
    status: String(chosen.status || 'active').toLowerCase(),
    plan,
    planLabel,
    expiresAt,
    isLifetime,
    daysLeft,
    hwid,
    isMachineBound: hwid.length > 0,
    lastSeenAt: chosen.last_seen_at ? String(chosen.last_seen_at) : null,
    appVersion: String(chosen.app_version || '').trim(),
    aiUsage: {
      usageDate: todayBangkok,
      usedToday,
      dailyLimit,
      remainingToday: Math.max(0, dailyLimit - usedToday),
      tokensUsed,
    },
    latestRelease,
  };
}
