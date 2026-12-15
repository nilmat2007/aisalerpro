import { describe, it, expect, vi, beforeEach } from 'vitest';

const SIGNED_1 =
  'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/sign/member-tutorials/puppap-drama/tutorial-1-720p.mp4?token=FRESH_1';
const SIGNED_2 =
  'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/sign/member-tutorials/puppap-drama/tutorial-2-720p.mp4?token=FRESH_2';

const mockTool = {
  id: '2b27df04-d2a1-45e5-a749-871219edfa81',
  slug: 'puppap-drama',
  name: 'PUP PAP DRAMA',
  is_active: true,
  is_coming_soon: false,
  features: {
    tutorial_videos: [
      {
        id: 'puppap-drama-tutorial-1',
        title: 'คลิปที่ 1',
        storage_bucket: 'member-tutorials',
        storage_path: 'puppap-drama/tutorial-1-720p.mp4',
      },
      {
        id: 'puppap-drama-tutorial-2',
        title: 'คลิปที่ 2',
        storage_bucket: 'member-tutorials',
        storage_path: 'puppap-drama/tutorial-2-720p.mp4',
      },
    ],
  },
};

let mockUser: { id: string; email: string } | null = null;
let mockAccess = { hasAccess: false, isTrial: false, hasFullAccess: false };
let mockFoundTool: any = mockTool;

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: vi.fn(async () => ({ data: { user: mockUser }, error: null })),
    },
  })),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: vi.fn(async () => ({ data: mockFoundTool, error: null })),
        }),
      }),
    }),
  },
}));

vi.mock('@/lib/tool-access', () => ({
  resolveUserToolAccess: vi.fn(async () => mockAccess),
}));

vi.mock('@/lib/supabase/admin', () => ({
  getSupabaseAdmin: () => ({
    storage: {
      from: () => ({
        createSignedUrls: vi.fn(async (paths: string[]) => ({
          data: paths.map((p) => ({
            path: p,
            signedUrl: p.includes('tutorial-1') ? SIGNED_1 : SIGNED_2,
            error: null,
          })),
          error: null,
        })),
      }),
    },
  }),
}));

import { POST } from '@/app/api/tools/[id]/tutorial-videos/refresh/route';
import { resolveMemberTutorialVideos } from '@/lib/member-tutorial-videos';

describe('POST /api/tools/[id]/tutorial-videos/refresh Security & Signing', () => {
  beforeEach(() => {
    mockUser = null;
    mockAccess = { hasAccess: false, isTrial: false, hasFullAccess: false };
    mockFoundTool = mockTool;
  });

  it('returns 401 with no-store for unauthenticated guest', async () => {
    const res = await POST(new Request('http://localhost:3000/api/tools/x/tutorial-videos/refresh', { method: 'POST' }), {
      params: Promise.resolve({ id: mockTool.id }),
    });
    expect(res.status).toBe(401);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const json = await res.json();
    expect(JSON.stringify(json)).not.toContain('FRESH_1');
  });

  it('returns 403 for logged-in user without entitlement', async () => {
    mockUser = { id: 'u-1', email: 'guest@example.com' };
    mockAccess = { hasAccess: false, isTrial: false, hasFullAccess: false };

    const res = await POST(new Request('http://localhost:3000/api/tools/x/tutorial-videos/refresh', { method: 'POST' }), {
      params: Promise.resolve({ id: mockTool.id }),
    });
    expect(res.status).toBe(403);
    expect(res.headers.get('cache-control')).toContain('no-store');
    const json = await res.json();
    expect(JSON.stringify(json)).not.toContain('FRESH_1');
  });

  it('returns 403 for trial-only user (not full access)', async () => {
    mockUser = { id: 'u-trial', email: 'trial@example.com' };
    mockAccess = { hasAccess: true, isTrial: true, hasFullAccess: false };

    const res = await POST(new Request('http://localhost:3000/api/tools/x/tutorial-videos/refresh', { method: 'POST' }), {
      params: Promise.resolve({ id: mockTool.id }),
    });
    expect(res.status).toBe(403);
  });

  it('returns 200 with fresh Signed URLs and Cache-Control: no-store for entitled member', async () => {
    mockUser = { id: 'u-buyer', email: 'buyer@example.com' };
    mockAccess = { hasAccess: true, isTrial: false, hasFullAccess: true };

    const res = await POST(new Request('http://localhost:3000/api/tools/x/tutorial-videos/refresh', { method: 'POST' }), {
      params: Promise.resolve({ id: mockTool.id }),
    });
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toContain('no-store');

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.tutorial_videos).toHaveLength(2);
    expect(json.tutorial_videos[0].videoUrl).toBe(SIGNED_1);
    expect(json.tutorial_videos[1].videoUrl).toBe(SIGNED_2);
  });

  it('resolveMemberTutorialVideos fails closed when hasFullAccess is false', async () => {
    const result = await resolveMemberTutorialVideos(mockTool as any, false);
    expect(result).toEqual([]);
  });
});
