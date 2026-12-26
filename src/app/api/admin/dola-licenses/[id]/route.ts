import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { requireAdmin } from '@/lib/auth/require-admin';

const NO_STORE_HEADERS = { 'Cache-Control': 'no-store' };

export async function PATCH(
  request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const supabase = getSupabaseAdmin();
    const { id } = await props.params;
    const body = await request.json();
    const action = String(body?.action || '').trim();

    const { data: existing, error: findErr } = await supabase
      .from('pup_pap_licenses')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (findErr || !existing) {
      return NextResponse.json(
        { error: 'ไม่พบ License Key ที่ระบุ' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    let updatePayload: Record<string, any> = {};

    if (action === 'reset_hwid') {
      updatePayload = {
        hwid: '',
        hwid_reset_count: Number(existing.hwid_reset_count || 0) + 1,
        last_hwid_reset_at: new Date().toISOString(),
      };
    } else if (action === 'ban') {
      updatePayload = { status: 'banned' };
    } else if (action === 'unban') {
      updatePayload = { status: 'active' };
    } else if (action === 'set_lifetime') {
      updatePayload = { plan: 'lifetime', expires_at: null, status: 'active' };
    } else if (action === 'extend_days') {
      const days = Number.parseInt(String(body?.days ?? '30'), 10);
      if (!Number.isFinite(days) || days < 1 || days > 3650) {
        return NextResponse.json(
          { error: 'จำนวนวันต้องอยู่ระหว่าง 1 ถึง 3650 วัน' },
          { status: 400, headers: NO_STORE_HEADERS }
        );
      }
      const nowMs = Date.now();
      const currentExpMs = existing.expires_at ? new Date(existing.expires_at).getTime() : 0;
      const baseMs = Math.max(nowMs, Number.isFinite(currentExpMs) ? currentExpMs : 0);
      const nextExpIso = new Date(baseMs + days * 24 * 60 * 60 * 1000).toISOString();
      updatePayload = {
        expires_at: nextExpIso,
        status: 'active',
        plan: existing.plan === 'lifetime' ? 'monthly' : existing.plan,
      };
    } else if (action === 'update_meta') {
      if (body.customerName !== undefined) {
        updatePayload.customer_name = String(body.customerName || '').trim();
      }
      if (body.contactLine !== undefined) {
        updatePayload.contact_line = String(body.contactLine || '').trim();
      }
      if (body.note !== undefined) {
        updatePayload.note = String(body.note || '').trim();
      }
    } else {
      return NextResponse.json(
        { error: 'action ไม่ถูกต้อง' },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }

    let res = await supabase
      .from('pup_pap_licenses')
      .update(updatePayload)
      .eq('id', id)
      .select('*')
      .single();

    // Graceful fallback if optional extended columns (`hwid_reset_count`) haven't been migrated yet
    if (
      res.error &&
      action === 'reset_hwid' &&
      (res.error.code === 'PGRST204' ||
        res.error.code === '42703' ||
        /column .* does not exist/i.test(res.error.message || ''))
    ) {
      res = await supabase
        .from('pup_pap_licenses')
        .update({ hwid: '' })
        .eq('id', id)
        .select('*')
        .single();
    }

    if (res.error) {
      return NextResponse.json(
        { error: res.error.message },
        { status: 500, headers: NO_STORE_HEADERS }
      );
    }

    return NextResponse.json({ ok: true, license: res.data }, { headers: NO_STORE_HEADERS });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || 'Internal Server Error' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}

export async function DELETE(
  _request: Request,
  props: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const supabase = getSupabaseAdmin();
  const { id } = await props.params;
  const { error } = await supabase.from('pup_pap_licenses').delete().eq('id', id);

  if (error) {
    return NextResponse.json(
      { error: error.message },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }

  return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
}
