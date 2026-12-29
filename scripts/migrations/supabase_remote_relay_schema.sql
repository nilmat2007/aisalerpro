-- ============================================================================
-- PUP PAP DOLA (ปุ๊บ ปั๊บ) — Zero-Domain Smart Permanent Link Relay (Supabase)
-- วิธีใช้: คัดลอกทั้งหมดไปวางใน Supabase -> SQL Editor -> กด Run ครั้งเดียวจบ!
-- ความปลอดภัย:
--   - เปิด RLS เต็มรูปแบบ (ไม่อนุญาตให้ anon อ่าน/เขียนตารางตรง)
--   - บังคับผ่าน SECURITY DEFINER RPC (SET search_path = public) เท่านั้น
--   - เก็บเฉพาะ SHA-256 secret_hash (ไม่เก็บ secret ดิบ และไม่เคยเก็บ PIN!)
--   - บังคับ Allowlist เฉพาะ ^https://[a-zA-Z0-9-]+\.trycloudflare\.com$ กัน Open Redirect
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.pup_pap_remote_relays (
    relay_code text PRIMARY KEY
        CHECK (relay_code ~ '^[a-z0-9]{8,12}$'),
    secret_hash text NOT NULL
        CHECK (secret_hash ~ '^[a-f0-9]{64}$'),
    hwid text NOT NULL DEFAULT '',
    target_url text NOT NULL DEFAULT ''
        CHECK (target_url = '' OR target_url ~ '^https://[a-zA-Z0-9-]+\.trycloudflare\.com$'),
    is_online boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_pup_pap_remote_relays_updated_at
    ON public.pup_pap_remote_relays (updated_at DESC);

ALTER TABLE public.pup_pap_remote_relays ENABLE ROW LEVEL SECURITY;

-- ไม่มี policy ตรงให้ anon/authenticated — บังคับเข้าผ่าน RPC ด้านล่างเท่านั้น

-- ============================================================================
-- RPC 1: อัปเดต URL ล่าสุดของเครื่องลูกค้า (ตรวจ secret_hash กันคนอื่นยึดลิงก์ 100%)
-- ============================================================================
CREATE OR REPLACE FUNCTION public.upsert_pup_pap_remote_relay(
    p_code text,
    p_secret_hash text,
    p_target_url text DEFAULT '',
    p_is_online boolean DEFAULT true,
    p_hwid text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := lower(trim(coalesce(p_code, '')));
    v_hash text := lower(trim(coalesce(p_secret_hash, '')));
    v_url  text := rtrim(trim(coalesce(p_target_url, '')), '/');
    v_hwid text := upper(trim(coalesce(p_hwid, '')));
    v_existing_hash text;
BEGIN
    IF v_code !~ '^[a-z0-9]{8,12}$' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'invalid_code', 'message', 'รูปแบบรหัสลิงก์ไม่ถูกต้อง');
    END IF;

    IF v_hash !~ '^[a-f0-9]{64}$' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'invalid_secret', 'message', 'รูปแบบรหัสยืนยันเครื่องไม่ถูกต้อง');
    END IF;

    IF v_url <> '' AND v_url !~ '^https://[a-zA-Z0-9-]+\.trycloudflare\.com$' THEN
        RETURN jsonb_build_object('ok', false, 'code', 'invalid_target_url', 'message', 'อนุญาตเฉพาะลิงก์ https://*.trycloudflare.com เท่านั้น');
    END IF;

    SELECT secret_hash INTO v_existing_hash
    FROM public.pup_pap_remote_relays
    WHERE relay_code = v_code
    FOR UPDATE;

    IF FOUND THEN
        IF v_existing_hash <> v_hash THEN
            RETURN jsonb_build_object('ok', false, 'code', 'forbidden', 'message', 'รหัสลิงก์นี้ถูกใช้งานโดยเครื่องอื่นแล้ว กรุณาสุ่มรหัสใหม่');
        END IF;

        UPDATE public.pup_pap_remote_relays
        SET target_url = CASE WHEN p_is_online THEN v_url ELSE '' END,
            is_online  = COALESCE(p_is_online, false) AND (v_url <> ''),
            hwid       = CASE WHEN v_hwid <> '' THEN v_hwid ELSE hwid END,
            updated_at = now()
        WHERE relay_code = v_code;
    ELSE
        INSERT INTO public.pup_pap_remote_relays (
            relay_code, secret_hash, hwid, target_url, is_online, updated_at, created_at
        ) VALUES (
            v_code,
            v_hash,
            v_hwid,
            CASE WHEN p_is_online THEN v_url ELSE '' END,
            COALESCE(p_is_online, false) AND (v_url <> ''),
            now(),
            now()
        );
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'relay_code', v_code,
        'is_online', COALESCE(p_is_online, false) AND (v_url <> ''),
        'updated_at', now()
    );
END;
$$;

-- ============================================================================
-- RPC 2: ค้นหาปลายทางสำหรับหน้า Redirect (puppapai.vercel.app/r/[code])
-- Zero-Leak: ไม่คืน secret_hash หรือ hwid และตัดสถานะออฟไลน์อัตโนมัติถ้าเกิน 6 ชม.
-- ============================================================================
CREATE OR REPLACE FUNCTION public.resolve_pup_pap_remote_relay(
    p_code text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_code text := lower(trim(coalesce(p_code, '')));
    v_rec  public.pup_pap_remote_relays%ROWTYPE;
    v_fresh boolean := false;
BEGIN
    IF v_code !~ '^[a-z0-9]{8,12}$' THEN
        RETURN jsonb_build_object('ok', true, 'found', false, 'is_online', false, 'target_url', '');
    END IF;

    SELECT * INTO v_rec
    FROM public.pup_pap_remote_relays
    WHERE relay_code = v_code
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', true, 'found', false, 'is_online', false, 'target_url', '');
    END IF;

    v_fresh := v_rec.is_online
        AND v_rec.target_url ~ '^https://[a-zA-Z0-9-]+\.trycloudflare\.com$'
        AND v_rec.updated_at >= (now() - interval '6 hours');

    RETURN jsonb_build_object(
        'ok', true,
        'found', true,
        'is_online', v_fresh,
        'target_url', CASE WHEN v_fresh THEN v_rec.target_url ELSE '' END,
        'updated_at', v_rec.updated_at
    );
END;
$$;

REVOKE ALL ON FUNCTION public.upsert_pup_pap_remote_relay(text, text, text, boolean, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.upsert_pup_pap_remote_relay(text, text, text, boolean, text) TO anon, authenticated;

REVOKE ALL ON FUNCTION public.resolve_pup_pap_remote_relay(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_pup_pap_remote_relay(text) TO anon, authenticated;
