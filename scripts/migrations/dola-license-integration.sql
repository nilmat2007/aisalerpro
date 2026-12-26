-- ============================================================================
-- PUP PAP DOLA <-> puppapai.vercel.app Integration Migration (Supabase SQL Editor)
-- Additive & Idempotent — Safe to run multiple times without downtime.
-- ============================================================================

-- 1. Link desktop license rows to website users & orders for 100% idempotent provisioning
ALTER TABLE public.pup_pap_licenses
  ADD COLUMN IF NOT EXISTS user_id uuid NULL,
  ADD COLUMN IF NOT EXISTS user_email text NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS order_id uuid NULL,
  ADD COLUMN IF NOT EXISTS hwid_reset_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_hwid_reset_at timestamptz NULL;

-- Prevent duplicate keys for the exact same website order_id at DB level
CREATE UNIQUE INDEX IF NOT EXISTS idx_pup_pap_licenses_order_id_unique
  ON public.pup_pap_licenses (order_id)
  WHERE order_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pup_pap_licenses_user_id
  ON public.pup_pap_licenses (user_id)
  WHERE user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pup_pap_licenses_user_email_lower
  ON public.pup_pap_licenses (lower(user_email))
  WHERE user_email <> '';

-- Keep RLS enabled (anon must NEVER read/write pup_pap_licenses directly)
ALTER TABLE public.pup_pap_licenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pup_pap_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pup_pap_ai_usage ENABLE ROW LEVEL SECURITY;

-- 2. Add optional sha256 column on pup_pap_releases for clean verification
ALTER TABLE public.pup_pap_releases
  ADD COLUMN IF NOT EXISTS sha256 text NOT NULL DEFAULT '';

-- Update get_pup_pap_latest_release() to also return sha256
CREATE OR REPLACE FUNCTION public.get_pup_pap_latest_release()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_rel public.pup_pap_releases%ROWTYPE;
BEGIN
    SELECT * INTO v_rel
    FROM public.pup_pap_releases
    ORDER BY published_at DESC
    LIMIT 1;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'ok', true,
            'version', '1.0.0',
            'download_url', '',
            'changelog', '',
            'sha256', '',
            'force_update', false
        );
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'version', v_rel.version,
        'download_url', v_rel.download_url,
        'changelog', v_rel.changelog,
        'sha256', coalesce(v_rel.sha256, ''),
        'force_update', v_rel.force_update,
        'published_at', v_rel.published_at
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_pup_pap_latest_release() TO anon, authenticated;

-- 3. Update Managed DeepSeek AI Proxy Daily Quota:
--    - lifetime: 15 requests/day by default (configurable anytime via site_settings key 'dola_ai_daily_limit_lifetime')
--    - trial_7d: 15 requests/day
--    - monthly/quarterly/yearly: 50 requests/day
--    (Free Chrome CDP mode & user's own API key remain unlimited inside the desktop app!)
CREATE OR REPLACE FUNCTION public.check_and_consume_pup_pap_ai_quota(
    p_key text,
    p_hwid text,
    p_version text DEFAULT '1.0.0'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_lic jsonb;
    v_key_clean text := upper(trim(coalesce(p_key, '')));
    v_plan text;
    v_limit integer;
    v_custom_limit_text text;
    v_today date := (now() AT TIME ZONE 'Asia/Bangkok')::date;
    v_used integer := 0;
BEGIN
    -- 1. Validate License + Expiry + HWID via existing RPC
    v_lic := public.verify_pup_pap_license(v_key_clean, p_hwid, p_version);
    IF coalesce((v_lic->>'ok')::boolean, false) = false THEN
        RETURN jsonb_build_object(
            'ok', false,
            'http_status', 403,
            'code', coalesce(v_lic->>'code', 'license_invalid'),
            'message', coalesce(v_lic->>'message', 'License Key ไม่ถูกต้องหรือหมดอายุ')
        );
    END IF;

    -- 2. Resolve daily limit by plan (lifetime defaults to 15/day, editable via site_settings)
    v_plan := lower(coalesce(v_lic->>'plan', 'lifetime'));
    IF v_plan = 'trial_7d' THEN
        v_limit := 15;
    ELSIF v_plan = 'lifetime' THEN
        v_limit := 15;
        BEGIN
            SELECT value INTO v_custom_limit_text
            FROM public.site_settings
            WHERE key = 'dola_ai_daily_limit_lifetime'
            LIMIT 1;
            IF v_custom_limit_text IS NOT NULL AND v_custom_limit_text ~ '^\d+$' THEN
                v_limit := GREATEST(1, LEAST(500, v_custom_limit_text::integer));
            END IF;
        EXCEPTION WHEN undefined_table THEN
            v_limit := 15;
        END;
    ELSE
        v_limit := 50;
    END IF;

    -- 3. Upsert today's usage row (Bangkok timezone) and consume atomically
    INSERT INTO public.pup_pap_ai_usage (license_key, usage_date, req_count, tokens_used, updated_at)
    VALUES (v_key_clean, v_today, 0, 0, now())
    ON CONFLICT (license_key, usage_date) DO NOTHING;

    UPDATE public.pup_pap_ai_usage
    SET req_count = req_count + 1,
        updated_at = now()
    WHERE license_key = v_key_clean
      AND usage_date = v_today
      AND req_count < v_limit
    RETURNING req_count INTO v_used;

    IF NOT FOUND THEN
        SELECT req_count INTO v_used
        FROM public.pup_pap_ai_usage
        WHERE license_key = v_key_clean AND usage_date = v_today;

        RETURN jsonb_build_object(
            'ok', false,
            'http_status', 429,
            'code', 'daily_quota_exceeded',
            'plan', v_plan,
            'daily_limit', v_limit,
            'used_today', coalesce(v_used, v_limit),
            'remaining_today', 0,
            'message', format('ใช้โควต้า AI กลางครบ %s/%s ครั้งสำหรับวันนี้แล้ว (รีเซ็ตเที่ยงคืนเวลาไทย — โหมดฟรี Chrome CDP และ API Key ส่วนตัวยังใช้ได้ไม่จำกัด)', coalesce(v_used, v_limit), v_limit)
        );
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'plan', v_plan,
        'daily_limit', v_limit,
        'used_today', v_used,
        'remaining_today', greatest(0, v_limit - v_used),
        'usage_date', v_today
    );
END;
$$;

GRANT EXECUTE ON FUNCTION public.check_and_consume_pup_pap_ai_quota(text, text, text) TO anon, authenticated, service_role;
