import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sanitizeGuideStep } from '@/lib/guide-data';
import { hasToolDemoWalkthrough } from '@/components/ToolDemoWalkthroughVideo';

const SECRET_FLOW_URL = 'https://flow.google.com/shared/tool/SECRET_DRAMA_FLOW_XYZ';
const SECRET_TUTORIAL_URL = 'https://drive.google.com/file/d/SECRET_MEMBER_ONLY_TUTORIAL/preview';
const SECRET_PASSWORD = 'TOP_SECRET_DRAMA_PASSWORD';
const SECRET_GUIDE_DRIVE = 'https://drive.google.com/drive/folders/SECRET_ADMIN_BACKUP';
const SECRET_SIGNED_VIDEO_1 =
  'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/sign/member-tutorials/puppap-drama/tutorial-1-720p.mp4?token=SIGNED_TOKEN_1';
const SECRET_SIGNED_VIDEO_2 =
  'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/sign/member-tutorials/puppap-drama/tutorial-2-720p.mp4?token=SIGNED_TOKEN_2';
const SECRET_SIGNED_POSTER_1 =
  'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/sign/member-tutorials/puppap-drama/tutorial-1-poster.webp?token=SIGNED_POSTER_1';
const SECRET_SIGNED_POSTER_2 =
  'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/sign/member-tutorials/puppap-drama/tutorial-2-poster.webp?token=SIGNED_POSTER_2';

const mockDramaTool = {
  id: 'tool-drama-uuid',
  slug: 'puppap-drama',
  name: 'PUP PAP DRAMA',
  description: 'Drama tool',
  price: '699 บาท',
  version: 'v6.6.19',
  is_active: true,
  is_coming_soon: false,
  flow_url: SECRET_FLOW_URL,
  trial_enabled: false,
  trial_flow_url: null,
  demo_video_url: SECRET_TUTORIAL_URL,
  password: SECRET_PASSWORD,
  features: {
    category: 'film',
    guide_drive_url: SECRET_GUIDE_DRIVE,
    tutorial_video_url: SECRET_TUTORIAL_URL,
    tutorial_videos: [
      {
        id: 'puppap-drama-tutorial-1',
        title: 'คลิปที่ 1: Unique Face',
        description: 'สอนล็อกหน้าตัวละคร',
        storage_bucket: 'member-tutorials',
        storage_path: 'puppap-drama/tutorial-1-720p.mp4',
        poster_path: 'puppap-drama/tutorial-1-poster.webp',
        duration_label: '4:00 นาที · HD 16:9',
      },
      {
        id: 'puppap-drama-tutorial-2',
        title: 'คลิปที่ 2: ละครเรื่องแรกจนจบ',
        description: 'สร้างละครสั้นครบทุกขั้นตอน',
        storage_bucket: 'member-tutorials',
        storage_path: 'puppap-drama/tutorial-2-720p.mp4',
        poster_path: 'puppap-drama/tutorial-2-poster.webp',
        duration_label: '6:00 นาที · HD 16:9',
      },
    ],
  },
};

const mockGuideSections = [
  {
    id: 'sec-1',
    tool_id: 'tool-drama-uuid',
    title: 'วิธีใช้งานเบื้องต้น',
    icon: '🎬',
    description: 'ขั้นตอนทั่วไป',
    sort_order: 1,
    steps: [
      {
        id: 'step-1',
        section_id: 'sec-1',
        step_number: 1,
        title: 'เปิดโปรแกรม',
        content: 'กดปุ่มเปิดโปรแกรมหลังจากปลดล็อก',
        code_block: 'LOCKED_FLOW_LINK',
      },
    ],
  },
];

let mockCurrentUser: { id: string; email: string } | null = null;
let mockOwnedIds: string[] = [];
let mockActiveTrial: { id: string; expires_at: string } | null = null;

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: () => ({
    storage: {
      from: () => ({
        createSignedUrls: vi.fn(async (paths: string[]) => ({
          data: paths.map((p) => {
            if (p.includes('tutorial-1-720p.mp4')) return { path: p, signedUrl: SECRET_SIGNED_VIDEO_1, error: null };
            if (p.includes('tutorial-2-720p.mp4')) return { path: p, signedUrl: SECRET_SIGNED_VIDEO_2, error: null };
            if (p.includes('tutorial-1-poster.webp')) return { path: p, signedUrl: SECRET_SIGNED_POSTER_1, error: null };
            if (p.includes('tutorial-2-poster.webp')) return { path: p, signedUrl: SECRET_SIGNED_POSTER_2, error: null };
            return { path: p, signedUrl: null, error: 'not found' };
          }),
          error: null,
        })),
      }),
    },
  }),
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    cache: <T extends (...args: any[]) => any>(fn: T) => fn,
  };
});

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: mockCurrentUser }, error: null })),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          in: () => ({ ilike: async () => ({ data: [] }) }),
          eq: () => ({
            ilike: () => ({
              order: () => ({ limit: () => ({ maybeSingle: async () => ({ data: null }) }) }),
            }),
          }),
        }),
      }),
    }),
  })),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          eq: () => ({
            eq: () => ({ maybeSingle: async () => ({ data: mockActiveTrial }) }),
          }),
        }),
      }),
    }),
  },
}));

vi.mock('@/lib/tool-queries', () => ({
  getToolBySlug: vi.fn(async (slug: string) => (slug === 'puppap-drama' ? { ...mockDramaTool } : null)),
  getAllPublicToolsForShowcase: vi.fn(async () => [
    {
      id: 'tool-drama-uuid',
      slug: 'puppap-drama',
      name: 'PUP PAP DRAMA',
      price: '699 บาท',
      is_active: true,
      is_coming_soon: false,
    },
  ]),
}));

vi.mock('@/lib/guide-data', async () => {
  const actual = await vi.importActual<typeof import('@/lib/guide-data')>('@/lib/guide-data');
  return {
    ...actual,
    getSanitizedGuideSections: vi.fn(async () => mockGuideSections),
  };
});

vi.mock('@/lib/course-bundle', () => ({
  resolveUserBundleAccess: vi.fn(async () => ({
    ownedToolIds: mockOwnedIds,
    needsBackgroundSync: false,
  })),
  attemptCourseBundleHeal: vi.fn(async () => ({ healed: false })),
}));

vi.mock('@/lib/ai-slip-config', () => ({
  isAdminBypassActiveForEmail: vi.fn(async () => false),
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
}));

import ToolPage from '@/app/tool/[slug]/page';

describe('Tool Page SSR Guide Sanitization & Guest vs Member Isolation', () => {
  beforeEach(() => {
    mockCurrentUser = null;
    mockOwnedIds = [];
    mockActiveTrial = null;
  });

  it('1. sanitizeGuideStep redacts flow.google.com and labs.google links while keeping safe snippets', () => {
    const redactedFlow = sanitizeGuideStep({
      id: '1',
      code_block: 'https://flow.google.com/shared/tool/abc123',
    });
    expect(redactedFlow.code_block).toBe('LOCKED_FLOW_LINK');

    const redactedLabs = sanitizeGuideStep({
      id: '2',
      code_block: 'เปิด https://labs.google/fx/tools/flow แล้ววาง prompt',
    });
    expect(redactedLabs.code_block).toBe('LOCKED_FLOW_LINK');

    const safePrompt = sanitizeGuideStep({
      id: '3',
      code_block: 'Prompt: สร้างละครสั้นแนวตั้ง 9:16',
    });
    expect(safePrompt.code_block).toBe('Prompt: สร้างละครสั้นแนวตั้ง 9:16');
  });

  it('2. Guest SSR props for /tool/puppap-drama leak ZERO secret fields while keeping public 6-min walkthrough enabled', async () => {
    mockCurrentUser = null;
    mockOwnedIds = [];

    const element = (await ToolPage({
      params: Promise.resolve({ slug: 'puppap-drama' }),
    })) as any;

    const props = element.props;
    expect(props.hasAccess).toBe(false);
    expect(props.loggedIn).toBe(false);
    expect(props.initialFlowUrl).toBe('');
    expect(props.initialTutorialVideoUrl).toBe('');
    expect(props.initialTutorialVideos).toEqual([]);
    expect(props.lockedTutorialVideos).toHaveLength(2);
    expect(props.lockedTutorialVideos[0].locked).toBe(true);
    expect(props.initialTool).toBeTruthy();
    expect(props.initialGuides).toHaveLength(1);

    // Ensure ZERO secret URLs, passwords, or member-only tutorial IDs appear anywhere in serialized guest props
    const serialized = JSON.stringify(props);
    expect(serialized).not.toContain(SECRET_FLOW_URL);
    expect(serialized).not.toContain(SECRET_TUTORIAL_URL);
    expect(serialized).not.toContain(SECRET_PASSWORD);
    expect(serialized).not.toContain(SECRET_GUIDE_DRIVE);
    expect(serialized).not.toContain(SECRET_SIGNED_VIDEO_1);
    expect(serialized).not.toContain(SECRET_SIGNED_VIDEO_2);
    expect(serialized).not.toContain('member-tutorials');
    expect(serialized).not.toContain('tutorial-1-720p.mp4');
    expect(serialized).not.toContain('tutorial-2-720p.mp4');
    expect(serialized).not.toContain('flow.google.com');
    expect(serialized).not.toContain('labs.google');

    // Public pre-purchase walkthrough facade uses separate public config and remains visible to guests
    expect(hasToolDemoWalkthrough('puppap-drama')).toBe(true);
  });

  it('3. Unlocked Member SSR props receive real flow_url and member tutorial video (never stale guest data)', async () => {
    mockCurrentUser = { id: 'member-123', email: 'buyer@example.com' };
    mockOwnedIds = ['tool-drama-uuid'];

    const element = (await ToolPage({
      params: Promise.resolve({ slug: 'puppap-drama' }),
    })) as any;

    const props = element.props;
    expect(props.hasAccess).toBe(true);
    expect(props.loggedIn).toBe(true);
    expect(props.userEmail).toBe('buyer@example.com');
    expect(props.initialFlowUrl).toBe(SECRET_FLOW_URL);
    expect(props.initialTutorialVideoUrl).toBe(SECRET_TUTORIAL_URL);
    expect(props.initialTutorialVideos).toHaveLength(2);
    expect(props.initialTutorialVideos[0].videoUrl).toBe(SECRET_SIGNED_VIDEO_1);
    expect(props.initialTutorialVideos[1].videoUrl).toBe(SECRET_SIGNED_VIDEO_2);
    expect(props.initialTutorialVideos[0].posterUrl).toBe(SECRET_SIGNED_POSTER_1);
    expect(props.initialTool?.demo_video_url).toBe(SECRET_TUTORIAL_URL);
    // Admin-only backup Drive folder must STILL never leak even to buyers
    expect(JSON.stringify(props)).not.toContain(SECRET_GUIDE_DRIVE);
  });

  it('4. Trial-only user (isTrial=true) receives ZERO member tutorial Signed URLs', async () => {
    mockCurrentUser = { id: 'trial-user', email: 'trial@example.com' };
    mockOwnedIds = [];
    mockActiveTrial = {
      id: 'trial-1',
      expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    };

    const element = (await ToolPage({
      params: Promise.resolve({ slug: 'puppap-drama' }),
    })) as any;

    const props = element.props;
    expect(props.hasAccess).toBe(true);
    expect(props.isTrial).toBe(true);
    expect(props.initialTutorialVideos).toEqual([]);
    const serialized = JSON.stringify(props);
    expect(serialized).not.toContain(SECRET_SIGNED_VIDEO_1);
    expect(serialized).not.toContain(SECRET_SIGNED_VIDEO_2);
    expect(serialized).not.toContain('member-tutorials');
  });
});
