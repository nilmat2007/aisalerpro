import type { SupabaseClient, User } from '@supabase/supabase-js';
import { supabase as supabaseAdmin } from '@/lib/supabase';
import {
  resolveUserBundleAccess,
  attemptCourseBundleHeal,
} from '@/lib/course-bundle';
import { isAdminBypassActiveForEmail } from '@/lib/ai-slip-config';
import type { Tool } from '@/lib/sanitize-tool';

export interface ResolvedToolAccess {
  hasAccess: boolean;
  isTrial: boolean;
  hasFullAccess: boolean;
  isAdminBypass: boolean;
}

/**
 * Shared server-side entitlement resolver for `/tool/[slug]` SSR and authenticated
 * tool media endpoints (e.g., Signed URL refresh).
 */
export async function resolveUserToolAccess(
  supabase: SupabaseClient,
  user: Pick<User, 'id' | 'email'> | null,
  tool: Pick<Tool, 'id' | 'is_active' | 'is_coming_soon'>
): Promise<ResolvedToolAccess> {
  if (!user) {
    return { hasAccess: false, isTrial: false, hasFullAccess: false, isAdminBypass: false };
  }

  let hasAccess = false;
  let isTrial = false;

  const [adminBypass, bundleAccess] = await Promise.all([
    isAdminBypassActiveForEmail(user.email),
    resolveUserBundleAccess(supabaseAdmin, user.id, user.email || ''),
  ]);

  if (adminBypass) {
    hasAccess = true;
  }
  if (bundleAccess.ownedToolIds.includes(tool.id)) {
    hasAccess = true;
  }
  if (bundleAccess.needsBackgroundSync) {
    await attemptCourseBundleHeal(supabaseAdmin, user.id, user.email || '');
  }

  if (!hasAccess && user.email) {
    // Auto-heal if user has an activated license key or approved order for this specific tool under their email
    const [{ data: keysList }, { data: approvedOrder }] = await Promise.all([
      supabase
        .from('license_keys')
        .select('id, status')
        .eq('tool_id', tool.id)
        .in('status', ['activated', 'revoked'])
        .ilike('activated_email', user.email),
      supabase
        .from('orders')
        .select('id, license_key_id')
        .eq('tool_id', tool.id)
        .eq('status', 'approved')
        .ilike('user_email', user.email)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const existingKey = (keysList || []).find((k: any) => k.status === 'activated');
    const revokedKeyIds = new Set(
      (keysList || []).filter((k: any) => k.status === 'revoked').map((k: any) => k.id)
    );
    const hasRevokedKeyOnly = !existingKey && revokedKeyIds.size > 0;
    const validOrder =
      approvedOrder &&
      !hasRevokedKeyOnly &&
      (!approvedOrder.license_key_id || !revokedKeyIds.has(approvedOrder.license_key_id))
        ? approvedOrder
        : null;

    if (existingKey || validOrder) {
      hasAccess = true;
      await supabaseAdmin.from('user_tools').upsert(
        {
          user_id: user.id,
          tool_id: tool.id,
          license_key_id: existingKey?.id || validOrder?.license_key_id || null,
          activated_at: new Date().toISOString(),
          is_active: true,
        },
        { onConflict: 'user_id,tool_id' }
      );
    }
  }

  if (!hasAccess && tool.is_active && !tool.is_coming_soon) {
    // เช็ค trial เฉพาะเครื่องมือที่เปิดใช้งานอยู่เท่านั้น (7-day expiry check)
    const { data: trial } = await supabaseAdmin
      .from('user_trials')
      .select('*')
      .eq('user_id', user.id)
      .eq('tool_id', tool.id)
      .eq('status', 'active')
      .maybeSingle();

    if (trial) {
      const startMs = new Date(trial.started_at || trial.created_at || Date.now()).getTime();
      const expiresMs = trial.expires_at
        ? new Date(trial.expires_at).getTime()
        : startMs + 7 * 24 * 60 * 60 * 1000;
      if (expiresMs > Date.now()) {
        hasAccess = true;
        isTrial = true;
      } else {
        await supabaseAdmin.from('user_trials').update({ status: 'expired' }).eq('id', trial.id);
      }
    }
  }

  return {
    hasAccess,
    isTrial,
    hasFullAccess: hasAccess && !isTrial,
    isAdminBypass: Boolean(adminBypass),
  };
}
