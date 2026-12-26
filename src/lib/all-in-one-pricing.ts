import { getPriceInfo } from '@/lib/price-utils';

export const COURSE_LESSON_COUNT = 23 as const;

export const COURSE_BUNDLE_SLUGS = [
  'tiktok-ai-affiliate',
  'puppap-fashion-studio',
  'puppap-ugc-product',
] as const;

export const COURSE_BUNDLE_BONUS_TOOL_SLUGS = [
  'puppap-fashion-studio',
  'puppap-ugc-product',
] as const;

export const ALL_IN_ONE_SLUG = 'puppap-all-in-one' as const;
export const ALL_IN_ONE_TOOL_ID = '422e791a-a8f5-4821-9ae2-097adfcfa4d5' as const;

export const EXCLUDED_FROM_ALL_IN_ONE_SLUGS: readonly string[] = ['puppap-dola'];

export type CourseBundleSlug = (typeof COURSE_BUNDLE_SLUGS)[number];

export function isCourseBundleSlug(slug?: string | null): slug is CourseBundleSlug {
  if (!slug) return false;
  return (COURSE_BUNDLE_SLUGS as readonly string[]).includes(slug);
}

export function isAllInOneSlug(slug?: string | null): boolean {
  if (!slug) return false;
  return slug === ALL_IN_ONE_SLUG || slug === '-799-ai-';
}

export function isAllInOnePackageRow(tool: any): boolean {
  if (!tool) return false;
  if (isAllInOneSlug(tool.slug)) return true;
  if (tool.id === ALL_IN_ONE_TOOL_ID) return true;
  const feat =
    tool.features && typeof tool.features === 'object' && !Array.isArray(tool.features)
      ? tool.features
      : null;
  if (feat?.category === 'bundle' || tool.category === 'bundle') return true;
  return false;
}

export function isToolEligibleForAllInOne(
  tool:
    | {
        id?: string | null;
        slug?: string | null;
        is_active?: boolean | null;
        is_coming_soon?: boolean | null;
        features?: any;
      }
    | null
    | undefined
): boolean {
  if (!tool || !tool.slug) return false;
  if (tool.is_active === false) return false;
  if (
    tool.is_coming_soon === true &&
    tool.slug !== 'tiktok-ai-affiliate' &&
    tool.slug !== ALL_IN_ONE_SLUG
  ) {
    return false;
  }
  if ((EXCLUDED_FROM_ALL_IN_ONE_SLUGS as readonly string[]).includes(tool.slug)) {
    return false;
  }
  const feat =
    tool.features && typeof tool.features === 'object' && !Array.isArray(tool.features)
      ? tool.features
      : null;
  if (feat?.exclude_from_all_in_one === true) {
    return false;
  }
  return true;
}

export interface ShowcaseToolItem {
  id: string;
  slug: string;
  name: string;
  shortTitle: string;
  icon: string;
  posterUrl: string | null;
  logoUrl: string | null;
  standalonePrice: number;
  priceLabel: string; // เช่น "฿699", "฿299", หรือ "ฟรีในแพ็ก" เมื่อ standalonePrice === 0
  isCourse: boolean;
}

export interface AllInOnePricingSummary {
  isEmpty: boolean;                // true เมื่อ itemCount === 0 (caller จะ return null ทันที)
  items: ShowcaseToolItem[];
  itemCount: number;               // จำนวนรายการทั้งหมดในแพ็ก (เช่น 7)
  toolOnlyCount: number;           // จำนวนโปรแกรม AI ไม่รวมคอร์ส (เช่น 6)
  packagePrice: number;            // ดึงสดจากแถว puppap-all-in-one ใน rawTools (fallback 999)
  packagePriceFormatted: string;   // เช่น "999"
  totalSeparateValue: number;      // ผลรวม standalonePrice จริงของทุกรายการ (เช่น 2,054)
  totalSeparateFormatted: string;  // เช่น "2,054"
  savingsAmount: number;           // Math.max(0, totalSeparateValue - packagePrice) (เช่น 1,055)
  savingsFormatted: string;        // เช่น "1,055"
  discountPercent: number;         // คำนวณสดจาก Math.round((savingsAmount / totalSeparateValue) * 100)
  unitCostAvg: number;             // Math.round(packagePrice / Math.max(1, itemCount)) (เช่น 143)
  coursePrice: number;             // ราคาขายจริงของคอร์สจากรายการ (เช่น 159)
  coursePriceFormatted: string;    // เช่น "159"
  courseBonusToolsValue: number;   // ผลรวม standalonePrice ของ COURSE_BUNDLE_BONUS_TOOL_SLUGS (เช่น 299 + 299 = 598)
  courseBonusToolsFormatted: string; // เช่น "598"
  currentItem: ShowcaseToolItem | null;
  currentItemIndex: number;        // 0-based index (-1 ถ้าไม่ได้อยู่ในแพ็กหรือถูก exclude)
  isCurrentToolEligible: boolean;  // false ถ้าไม่อยู่ในแพ็กหรือตั้งค่า exclude_from_all_in_one = true
  upgradeDiffAmount: number;       // 0 ถ้า currentItem === null, มิฉะนั้น Math.max(0, packagePrice - currentItem.standalonePrice)
  upgradeDiffFormatted: string;    // เช่น "700" หรือ "300"
  shouldUseDiffFraming: boolean;   // true เฉพาะเมื่อ currentItem.standalonePrice >= 250 && upgradeDiffAmount <= 750
}

const SHORT_TITLE_MAP: Record<string, string> = {
  'tiktok-ai-affiliate': `คอร์สเรียน ${COURSE_LESSON_COUNT} บท`,
  'ugc-batch': 'คลิปรีวิวขายดุ',
  'ai-content-factory': 'โรงงานผลิตคลิป',
  'puppap-fashion-studio': 'แฟชั่น & นายแบบ',
  'puppap-ugc-product': 'คลิปปักตะกร้า',
  'pup-podcast-studio': 'พอดแคสต์ เล่าเรื่อง',
  'pup-pap-banana-ai-studio': 'โชว์ใช้สินค้า',
  'pup-pap-storypro': 'ละครสั้น ซีรีส์',
  'puppap-asmr': 'คลิป ASMR ขายของ',
  'puppap-drama': 'ละครสั้น ดราม่า',
  'puppap-renovate': 'คลิปรีโนเวทบ้าน',
  'puppap-medical-docu': 'คลิปหมอ & สารคดี',
  'puppap-affiliate-factory': 'โกดัง & สายพานป้ายยา',
  'puppap-talking-3d': 'สิ่งของ & อวัยวะ 3D',
  'puppap-transformer-mecha': 'หุ่นรบ & แปลงร่าง',
  'puppap-story-theatre': 'เรื่องผี & นิทานธรรมะ',
  'puppap-dola': 'โปรแกรม DOLA PC',
};

// ตรงกับข้อมูลจริงในตาราง public.tools บน Supabase 100% (ไม่มี dead features.original_price)
export const DEFAULT_SHOWCASE_TOOLS: any[] = [
  {
    id: 'default-course',
    slug: 'tiktok-ai-affiliate',
    name: `คอร์สนายหน้า TikTok ด้วย AI ปักตะกร้า (${COURSE_LESSON_COUNT} บทเรียน)`,
    icon: '🎓',
    poster_url: '/images/poster-course-tiktok-ai.jpg',
    logo_url: '/images/poster-course-tiktok-ai.jpg',
    price: '159 บาท',
    category: 'course',
    is_active: true,
    is_coming_soon: false,
    sort_order: 10,
  },
  {
    id: 'default-ugc-batch',
    slug: 'ugc-batch',
    name: 'Ai SALER PRO - UGC Batch',
    icon: '🎬',
    poster_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/poster_1794299895219.jpeg',
    logo_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/logo_1794299907740.jpeg',
    price: '699 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 1,
  },
  {
    id: 'default-content-factory',
    slug: 'ai-content-factory',
    name: 'AI Content Factory',
    icon: '🎥',
    poster_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/poster_1794299928881.jpeg',
    logo_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/logo_1794299945973.jpeg',
    price: '299 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-fashion',
    slug: 'puppap-fashion-studio',
    name: 'PUP PAP Fashion Studio',
    icon: '👗',
    poster_url: '/images/poster-puppap-fashion-studio.jpg',
    logo_url: '/images/poster-puppap-fashion-studio.jpg',
    price: '299',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-ugc-product',
    slug: 'puppap-ugc-product',
    name: 'PUPPAP AI UGC Product',
    icon: '✨',
    poster_url: '/images/poster-puppap-ugc-product.jpg',
    logo_url: '/images/poster-puppap-ugc-product.jpg',
    price: '299',
    is_active: true,
    is_coming_soon: false,
    sort_order: 3,
  },
  {
    id: 'default-podcast',
    slug: 'pup-podcast-studio',
    name: 'PUP AI Podcast Studio',
    icon: '🎙️',
    poster_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/poster_1794285429589.jpeg',
    logo_url: '/images/logo-puppap-ai.png',
    price: '499 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 3,
  },
  {
    id: 'default-banana',
    slug: 'pup-pap-banana-ai-studio',
    name: 'PUP PAP Banana AI Studio',
    icon: '🧼',
    poster_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/poster_1794145940853.jpeg',
    logo_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/logo_1794145953332.jpeg',
    price: '0 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 4,
  },
  {
    id: 'default-storypro',
    slug: 'pup-pap-storypro',
    name: 'PUP PAP StoryPro V7.0 DECK',
    icon: '📦',
    poster_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/poster_1794117210595.jpg',
    logo_url: 'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/logo_1794117213578.jpg',
    price: '299 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 5,
  },
  {
    id: 'default-asmr',
    slug: 'puppap-asmr',
    name: 'PUP PAP ASMR',
    icon: '🎧',
    poster_url: '/images/poster-puppap-asmr.jpg',
    logo_url: '/images/poster-puppap-asmr.jpg',
    price: '299 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 4,
  },
  {
    id: 'default-drama',
    slug: 'puppap-drama',
    name: 'PUP PAP DRAMA (Studio Director v6.6.19)',
    icon: '🎭',
    poster_url: '/images/poster-puppap-drama.jpg',
    logo_url: '/images/poster-puppap-drama.jpg',
    price: '699 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-renovate',
    slug: 'puppap-renovate',
    name: 'PUP PAP RENOVATE (Easy Renovate AI Studio v4.0 Pro)',
    icon: '🏚️',
    poster_url: '/images/poster-puppap-renovate.jpg',
    logo_url: '/images/poster-puppap-renovate.jpg',
    price: '399 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-medical-docu',
    slug: 'puppap-medical-docu',
    name: 'PUP PAP MEDICAL & DOCU-VIRAL (สตูดิโอพยาบาล/หมอให้ความรู้ & สารคดีไวรัล v4.0 Pro)',
    icon: '👩‍⚕️',
    poster_url: '/images/poster-puppap-medical-docu.jpg',
    logo_url: '/images/poster-puppap-medical-docu.jpg',
    price: '399 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-affiliate-factory',
    slug: 'puppap-affiliate-factory',
    name: 'PUP PAP AFFILIATE & FACTORY LIVE (สตูดิโอโกดังแพ็คของ & สายพานโรงงานป้ายยา v4.1 Pro)',
    icon: '🏭',
    poster_url: '/images/poster-puppap-affiliate-factory.jpg',
    logo_url: '/images/poster-puppap-affiliate-factory.jpg',
    price: '399 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-talking-3d',
    slug: 'puppap-talking-3d',
    name: 'PUP PAP TALKING 3D & ORGAN LAB (สตูดิโอสิ่งของพูดได้ & อวัยวะ 3D ป้ายยา v4.1 Pro)',
    icon: '🧠',
    poster_url: '/images/poster-puppap-talking-3d.jpg',
    logo_url: '/images/poster-puppap-talking-3d.jpg',
    price: '399 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-transformer-mecha',
    slug: 'puppap-transformer-mecha',
    name: 'PUP PAP TRANSFORMER & MECHA MORPH BAY (สตูดิโอหุ่นยนต์แปลงร่าง & สินค้ากลายร่างป้ายยา v4.1 Pro)',
    icon: '🤖',
    poster_url: '/images/poster-puppap-transformer-mecha.jpg',
    logo_url: '/images/poster-puppap-transformer-mecha.jpg',
    price: '299 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
  {
    id: 'default-story-theatre',
    slug: 'puppap-story-theatre',
    name: 'PUP PAP GHOST & GHIBLI / DHAMMA STORY THEATRE (สตูดิโอเรื่องผี & นิทานจิบลิ/ธรรมะ v4.1 Pro)',
    icon: '👻',
    poster_url: '/images/poster-puppap-story-theatre.jpg',
    logo_url: '/images/poster-puppap-story-theatre.jpg',
    price: '399 บาท',
    is_active: true,
    is_coming_soon: false,
    sort_order: 2,
  },
];

export function resolveStandalonePrice(tool: any): number {
  const pInfo = getPriceInfo(tool?.price ?? '0', tool?.features);
  return Math.max(0, pInfo.numericPrice);
}

export function getShortVisualTitle(tool: any): string {
  if (!tool) return 'เครื่องมือ AI';
  if (tool.slug && SHORT_TITLE_MAP[tool.slug]) {
    return SHORT_TITLE_MAP[tool.slug];
  }
  const feat = typeof tool.features === 'object' && tool.features ? tool.features : {};
  if (typeof feat.short_title === 'string' && feat.short_title.trim()) {
    return feat.short_title.trim();
  }
  return String(tool.name || 'เครื่องมือ AI')
    .replace(/^PUP\s*PAP\s*(AI\s*)?/i, '')
    .replace(/^Ai\s*SALER\s*PRO\s*-\s*/i, '')
    .trim()
    .slice(0, 18);
}

export function getAllInOnePricing(
  rawTools?: any[] | null,
  currentToolSlug?: string | null,
  packagePriceOverride?: number
): AllInOnePricingSummary {
  const sourceList = Array.isArray(rawTools) ? rawTools : DEFAULT_SHOWCASE_TOOLS;

  // ดึงราคาแพ็กเกจจากแถว puppap-all-in-one ใน DB อัตโนมัติ (ถ้ามี)
  const packageTool = sourceList.find((t) => isAllInOnePackageRow(t));
  const packageToolPrice = packageTool ? resolveStandalonePrice(packageTool) : 0;
  const packagePrice =
    typeof packagePriceOverride === 'number' && packagePriceOverride > 0
      ? packagePriceOverride
      : packageToolPrice > 0
        ? packageToolPrice
        : 999;

  const eligibleRaw = sourceList.filter(
    (t) => t && !isAllInOnePackageRow(t) && isToolEligibleForAllInOne(t)
  );

  const items: ShowcaseToolItem[] = eligibleRaw.map((t, idx) => {
    const isCourse = t.slug === 'tiktok-ai-affiliate' || t.category === 'course';
    const standalonePrice = resolveStandalonePrice(t);
    const priceLabel =
      standalonePrice > 0 ? `฿${standalonePrice.toLocaleString('en-US')}` : 'ฟรีในแพ็ก';

    return {
      id: String(t.id || `slot-${idx}`),
      slug: String(t.slug || `tool-${idx}`),
      name: String(t.name || 'เครื่องมือ AI'),
      shortTitle: getShortVisualTitle(t),
      icon: String(t.icon || (isCourse ? '🎓' : '🎬')),
      posterUrl: t.poster_url || t.logo_url || null,
      logoUrl: t.logo_url || t.poster_url || null,
      standalonePrice,
      priceLabel,
      isCourse,
    };
  });

  const itemCount = items.length;
  const isEmpty = itemCount === 0;
  const toolOnlyCount = items.filter((i) => !i.isCourse).length;

  const totalSeparateValue = items.reduce((acc, it) => acc + it.standalonePrice, 0);
  const savingsAmount = isEmpty ? 0 : Math.max(0, totalSeparateValue - packagePrice);
  // หมายเหตุ: discountPercent คำนวณสดจากข้อมูลจริง (เช่น 1055 / 2054 = 51%) ไม่ใช่ค่าคงที่
  const discountPercent =
    !isEmpty && totalSeparateValue > 0
      ? Math.min(95, Math.max(0, Math.round((savingsAmount / totalSeparateValue) * 100)))
      : 0;
  const unitCostAvg = isEmpty ? 0 : Math.round(packagePrice / itemCount);

  const courseItem = items.find((i) => i.isCourse);
  const coursePrice = courseItem ? courseItem.standalonePrice : 159;
  const courseBonusToolsValue = items
    .filter((i) => (COURSE_BUNDLE_BONUS_TOOL_SLUGS as readonly string[]).includes(i.slug))
    .reduce((acc, it) => acc + it.standalonePrice, 0);

  const currentItemIndex = currentToolSlug
    ? items.findIndex((it) => it.slug === currentToolSlug)
    : -1;
  const currentItem = currentItemIndex >= 0 ? items[currentItemIndex] : null;
  const isCurrentToolEligible = Boolean(currentItem);

  const upgradeDiffAmount = currentItem
    ? Math.max(0, packagePrice - currentItem.standalonePrice)
    : 0;

  const shouldUseDiffFraming = Boolean(
    currentItem && currentItem.standalonePrice >= 250 && upgradeDiffAmount <= 750
  );

  return {
    isEmpty,
    items,
    itemCount,
    toolOnlyCount,
    packagePrice,
    packagePriceFormatted: packagePrice.toLocaleString('en-US'),
    totalSeparateValue,
    totalSeparateFormatted: totalSeparateValue.toLocaleString('en-US'),
    savingsAmount,
    savingsFormatted: savingsAmount.toLocaleString('en-US'),
    discountPercent,
    unitCostAvg,
    coursePrice,
    coursePriceFormatted: coursePrice.toLocaleString('en-US'),
    courseBonusToolsValue,
    courseBonusToolsFormatted: courseBonusToolsValue.toLocaleString('en-US'),
    currentItem,
    currentItemIndex,
    isCurrentToolEligible,
    upgradeDiffAmount,
    upgradeDiffFormatted: upgradeDiffAmount.toLocaleString('en-US'),
    shouldUseDiffFraming,
  };
}
