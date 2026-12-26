import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  generateDolaLicenseKey,
  provisionDolaLicenseForOrder,
  revokeDolaLicenseForOrder,
} from '@/lib/dola-license';
import { isDesktopLicenseTool, DOLA_TOOL_SLUG } from '@/lib/dola-product';
import {
  isToolEligibleForAllInOne,
  getAllInOnePricing,
  DEFAULT_SHOWCASE_TOOLS,
} from '@/lib/all-in-one-pricing';
import { buildOrderApprovedEmail } from '@/lib/email';
import { isFloatingPromoExcludedPath } from '@/components/FloatingPromoWidget';

function createMockDolaSupabase(options?: { simulateMissingExtendedColumns?: boolean }) {
  const rows: any[] = [];
  let seq = 1;

  const makeQuery = (table: string) => {
    const filters: Array<(r: any) => boolean> = [];
    let pendingInsert: any = null;
    let pendingUpdate: any = null;

    const matchRows = () =>
      table === 'pup_pap_licenses' ? rows.filter((r) => filters.every((fn) => fn(r))) : [];

    const chain: any = {
      select: () => chain,
      eq: (col: string, val: any) => {
        if (options?.simulateMissingExtendedColumns && ['order_id', 'user_id', 'user_email'].includes(col)) {
          chain._colErr = { code: '42703', message: `column "${col}" does not exist` };
        }
        filters.push((r) => r[col] === val);
        return chain;
      },
      ilike: (col: string, pattern: string) => {
        if (options?.simulateMissingExtendedColumns && ['order_id', 'user_id', 'user_email'].includes(col)) {
          chain._colErr = { code: '42703', message: `column "${col}" does not exist` };
        }
        const regex = new RegExp(
          '^' + pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$',
          'i'
        );
        filters.push((r) => regex.test(String(r[col] ?? '')));
        return chain;
      },
      order: () => chain,
      limit: () => chain,
      insert: (payload: any) => {
        pendingInsert = payload;
        return chain;
      },
      update: (payload: any) => {
        pendingUpdate = payload;
        return chain;
      },
      maybeSingle: async () => {
        if (chain._colErr) return { data: null, error: chain._colErr };
        const matched = matchRows();
        return { data: matched[0] ?? null, error: null };
      },
      single: async () => {
        if (pendingInsert) {
          if (
            options?.simulateMissingExtendedColumns &&
            ('order_id' in pendingInsert || 'user_id' in pendingInsert)
          ) {
            return {
              data: null,
              error: { code: 'PGRST204', message: "Could not find the 'order_id' column" },
            };
          }
          if (
            pendingInsert.order_id &&
            rows.some((r) => r.order_id && r.order_id === pendingInsert.order_id)
          ) {
            return { data: null, error: { code: '23505', message: 'duplicate order_id' } };
          }
          const created = {
            id: `lic-${seq++}`,
            created_at: new Date().toISOString(),
            ...pendingInsert,
          };
          rows.push(created);
          return { data: created, error: null };
        }
        const matched = matchRows();
        return { data: matched[0] ?? null, error: null };
      },
      then: (resolve: any) => {
        if (chain._colErr) {
          return resolve({ data: null, error: chain._colErr });
        }
        if (pendingUpdate) {
          const matched = matchRows();
          for (const r of matched) {
            Object.assign(r, pendingUpdate);
          }
          return resolve({ data: matched, error: null });
        }
        return resolve({ data: matchRows(), error: null });
      },
    };
    return chain;
  };

  return {
    rows,
    from: (table: string) => makeQuery(table),
  } as any;
}

describe('PUP PAP DOLA Web Integration & Security Tests', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('1. generateDolaLicenseKey produces valid PPD-XXXX-XXXX-XXXX format', () => {
    const key = generateDolaLicenseKey();
    expect(key).toMatch(/^PPD-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('2. Idempotent provisioning: approving the same orderId twice returns the EXACT same key and never creates duplicates', async () => {
    const mockSb = createMockDolaSupabase();

    const first = await provisionDolaLicenseForOrder({
      orderId: 'ord-dola-001',
      userId: 'usr-001',
      userEmail: 'buyer@example.com',
      customerName: 'คุณสมชาย',
      plan: 'lifetime',
      supabaseClient: mockSb,
    });

    expect(first.ok).toBe(true);
    expect(first.alreadyProvisioned).toBe(false);
    expect(first.licenseKey).toMatch(/^PPD-/);
    expect(first.expiresAt).toBeNull();
    expect(mockSb.rows).toHaveLength(1);

    // Duplicate webhook / admin double-click with same orderId
    const second = await provisionDolaLicenseForOrder({
      orderId: 'ord-dola-001',
      userId: 'usr-001',
      userEmail: 'buyer@example.com',
      customerName: 'คุณสมชาย',
      plan: 'lifetime',
      supabaseClient: mockSb,
    });

    expect(second.ok).toBe(true);
    expect(second.alreadyProvisioned).toBe(true);
    expect(second.licenseKey).toBe(first.licenseKey);
    expect(mockSb.rows).toHaveLength(1);
  });

  it('3. Idempotent fallback works seamlessly even BEFORE extended DDL columns are applied', async () => {
    const mockSb = createMockDolaSupabase({ simulateMissingExtendedColumns: true });

    const first = await provisionDolaLicenseForOrder({
      orderId: 'ord-dola-pre-ddl',
      userId: 'usr-002',
      userEmail: 'early@example.com',
      plan: 'lifetime',
      supabaseClient: mockSb,
    });

    expect(first.ok).toBe(true);
    expect(first.licenseKey).toMatch(/^PPD-/);
    expect(mockSb.rows).toHaveLength(1);
    expect(mockSb.rows[0].note).toContain('[order:ord-dola-pre-ddl]');

    const second = await provisionDolaLicenseForOrder({
      orderId: 'ord-dola-pre-ddl',
      userId: 'usr-002',
      userEmail: 'early@example.com',
      plan: 'lifetime',
      supabaseClient: mockSb,
    });

    expect(second.ok).toBe(true);
    expect(second.alreadyProvisioned).toBe(true);
    expect(second.licenseKey).toBe(first.licenseKey);
    expect(mockSb.rows).toHaveLength(1);
  });

  it('4. Auto-revoke sync bans the linked PPD license key when an order is revoked/refunded', async () => {
    const mockSb = createMockDolaSupabase();

    const prov = await provisionDolaLicenseForOrder({
      orderId: 'ord-dola-revoke-1',
      userId: 'usr-003',
      userEmail: 'refund@example.com',
      plan: 'lifetime',
      supabaseClient: mockSb,
    });
    expect(mockSb.rows[0].status).toBe('active');

    const rev = await revokeDolaLicenseForOrder({
      orderId: 'ord-dola-revoke-1',
      userId: 'usr-003',
      userEmail: 'refund@example.com',
      reason: 'refund',
      supabaseClient: mockSb,
    });

    expect(rev.ok).toBe(true);
    expect(rev.revokedKeys).toEqual([prov.licenseKey]);
    expect(mockSb.rows[0].status).toBe('banned');
    expect(mockSb.rows[0].note).toContain('[REVOKED:refund');
  });

  it('5. PUP PAP DOLA is excluded from the ฿999 All-in-One bundle (both by slug and features flag)', () => {
    const dolaTool = {
      id: 'dola-id',
      slug: DOLA_TOOL_SLUG,
      name: 'PUP PAP DOLA',
      price: '599 บาท',
      is_active: true,
      is_coming_soon: false,
      features: {
        category: 'desktop_app',
        delivery_type: 'desktop_license',
        exclude_from_all_in_one: true,
      },
    };

    expect(isDesktopLicenseTool(dolaTool)).toBe(true);
    expect(isToolEligibleForAllInOne(dolaTool)).toBe(false);
    // Even if DB flag were somehow omitted, EXCLUDED_FROM_ALL_IN_ONE_SLUGS still protects it
    expect(
      isToolEligibleForAllInOne({
        ...dolaTool,
        features: { category: 'desktop_app' },
      })
    ).toBe(false);

    const pricing = getAllInOnePricing([...DEFAULT_SHOWCASE_TOOLS, dolaTool], DOLA_TOOL_SLUG);
    expect(pricing.isCurrentToolEligible).toBe(false);
    expect(pricing.items.some((i) => i.slug === DOLA_TOOL_SLUG)).toBe(false);
  });

  it('6. Approval email for PUP PAP DOLA includes the PPD license key and Windows setup instructions', () => {
    const html = buildOrderApprovedEmail({
      customerName: 'สมชาย',
      toolName: 'PUP PAP DOLA',
      toolSlug: DOLA_TOOL_SLUG,
      keyCode: 'PPD-ABCD-EFGH-2345',
      amount: '599 บาท',
      isDesktopApp: true,
    });

    expect(html).toContain('PPD-ABCD-EFGH-2345');
    expect(html).toContain('License Key สำหรับกรอกในโปรแกรม Windows');
    expect(html).toContain('https://puppapai.vercel.app/tool/puppap-dola');
    expect(html).toContain('ดาวน์โหลดโปรแกรม');
  });

  it('7. Zero-Leak Client Boundary & Admin RBAC guard check across all new files', () => {
    const clientFiles = [
      'src/components/DesktopLicensePortalCard.tsx',
      'src/app/tool/[slug]/ToolGuideClient.tsx',
      'src/app/admin/dola-licenses/page.tsx',
    ];

    for (const rel of clientFiles) {
      const code = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      expect(code).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(code).not.toContain("from '@/lib/dola-license'");
      expect(code).not.toContain("from '@/lib/supabase'");
    }

    const adminRoutes = [
      'src/app/api/admin/dola-licenses/route.ts',
      'src/app/api/admin/dola-licenses/[id]/route.ts',
      'src/app/api/admin/dola-releases/route.ts',
    ];

    for (const rel of adminRoutes) {
      const code = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      expect(code).toContain('requireAdmin()');
      expect(code).toContain('if (!auth.ok) return auth.response');
      expect(code).toContain("from '@/lib/supabase/admin'");
      expect(code).not.toContain("from '@/lib/supabase'");
    }

    // Core DOLA service must use service-role admin client (getSupabaseAdmin), never anon @/lib/supabase
    const dolaServiceCode = fs.readFileSync(
      path.join(process.cwd(), 'src/lib/dola-license.ts'),
      'utf8'
    );
    expect(dolaServiceCode).toContain("from '@/lib/supabase/admin'");
    expect(dolaServiceCode).not.toContain("from '@/lib/supabase'");

    // Order/revoke routes must not pass the anon supabase client into DOLA provisioning/revocation
    const hookFiles = [
      'src/app/api/orders/route.ts',
      'src/app/api/admin/orders/[id]/route.ts',
      'src/app/api/telegram/webhook/route.ts',
      'src/app/api/admin/members/[id]/revoke/route.ts',
    ];
    for (const rel of hookFiles) {
      const code = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      expect(code).not.toMatch(/(provision|revoke)DolaLicenseForOrder\(\{[\s\S]{0,300}supabaseClient:/);
    }
  });

  it('8. Floating ฿999 promo bar is hidden on /tool/puppap-dola and portal always renders download section without raw backticks', () => {
    expect(isFloatingPromoExcludedPath('/tool/puppap-dola')).toBe(true);
    expect(isFloatingPromoExcludedPath('/tool/puppap-drama')).toBe(false);

    const portalCode = fs.readFileSync(
      path.join(process.cwd(), 'src/components/DesktopLicensePortalCard.tsx'),
      'utf8'
    );
    expect(portalCode).not.toContain('(`PPD-...`)');
    expect(portalCode).toContain('downloadSection');
    expect(portalCode).toContain('/admin/dola-licenses');
  });
});
