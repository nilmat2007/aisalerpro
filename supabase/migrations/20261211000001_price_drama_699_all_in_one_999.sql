-- =============================================================================
-- Migration: 20261211000001_price_drama_699_all_in_one_999.sql
-- Purpose:
--   1. Raise PUP PAP DRAMA ('puppap-drama') from 599 THB to 699 THB.
--   2. Raise All-in-One bundle ('puppap-all-in-one') from 799 THB to 999 THB
--      and keep its display name in sync.
-- Note: Existing approved orders/licenses are unaffected (entitlements are not price-based).
-- =============================================================================

UPDATE public.tools
SET
  price = '699 บาท',
  updated_at = now()
WHERE slug = 'puppap-drama';

UPDATE public.tools
SET
  price = '999 บาท',
  name = replace(name, 'ปุ๊บ ปั๊บ 799', 'ปุ๊บ ปั๊บ 999'),
  updated_at = now()
WHERE slug = 'puppap-all-in-one';
