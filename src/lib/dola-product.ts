export const DOLA_TOOL_SLUG = 'puppap-dola' as const;

export const DOLA_DEFAULT_LIFETIME_AI_QUOTA = 15 as const;

export const DOLA_VALID_PLANS = [
  'trial_7d',
  'monthly',
  'quarterly',
  'yearly',
  'lifetime',
] as const;

export type DolaLicensePlan = (typeof DOLA_VALID_PLANS)[number];

export const DOLA_PLAN_DEFAULT_DAYS: Record<DolaLicensePlan, number | null> = {
  trial_7d: 7,
  monthly: 30,
  quarterly: 90,
  yearly: 365,
  lifetime: null,
};

export const DOLA_PLAN_LABELS: Record<DolaLicensePlan, string> = {
  trial_7d: 'ทดลองใช้ 7 วัน',
  monthly: 'รายเดือน (30 วัน)',
  quarterly: 'ราย 3 เดือน (90 วัน)',
  yearly: 'รายปี (365 วัน)',
  lifetime: 'ซื้อขาดตลอดชีพ (Lifetime)',
};

export function isDesktopLicenseTool(
  tool:
    | {
        slug?: string | null;
        features?: any;
      }
    | null
    | undefined
): boolean {
  if (!tool) return false;
  if (tool.slug === DOLA_TOOL_SLUG) return true;
  const feat =
    tool.features && typeof tool.features === 'object' && !Array.isArray(tool.features)
      ? tool.features
      : null;
  return (
    feat?.delivery_type === 'desktop_license' ||
    feat?.category === 'desktop_app' ||
    feat?.desktop_product === DOLA_TOOL_SLUG
  );
}

export interface DolaReleaseInfo {
  version: string;
  downloadUrl: string;
  changelog: string;
  sha256: string;
  forceUpdate: boolean;
  publishedAt: string | null;
}

export interface DolaAiUsageToday {
  usageDate: string;
  usedToday: number;
  dailyLimit: number;
  remainingToday: number;
  tokensUsed: number;
}

export interface MemberDolaLicenseInfo {
  licenseKey: string;
  status: 'active' | 'banned' | string;
  plan: DolaLicensePlan | string;
  planLabel: string;
  expiresAt: string | null;
  isLifetime: boolean;
  daysLeft: number | null;
  hwid: string;
  isMachineBound: boolean;
  lastSeenAt: string | null;
  appVersion: string;
  aiUsage: DolaAiUsageToday;
  latestRelease: DolaReleaseInfo | null;
}
