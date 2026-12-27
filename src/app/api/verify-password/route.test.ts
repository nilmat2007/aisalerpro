import { describe, test, expect, beforeEach, vi } from 'vitest';

const mockGetUser = vi.fn();
const mockToolSingle = vi.fn();
const mockLicenseMaybeSingle = vi.fn();
const mockUserToolsUpsert = vi.fn();
const mockLicenseUpdateEqStatus = vi.fn();
const mockRpc = vi.fn();
const mockAdminRpc = vi.fn();
const mockDolaLicenseMaybeSingle = vi.fn();
const mockDolaLicenseUpdateEq = vi.fn();
const mockCampaignMaybeSingle = vi.fn();
const mockGetMemberDolaLicenseInfo = vi.fn();
const mockGetLatestDolaRelease = vi.fn();

vi.mock('@/lib/dola-license', () => ({
  getMemberDolaLicenseInfo: (...args: any[]) => mockGetMemberDolaLicenseInfo(...args),
  getLatestDolaRelease: (...args: any[]) => mockGetLatestDolaRelease(...args),
}));

interface RateLimitRow {
  id: string;
  ip_hash: string;
  endpoint: string;
  created_at: string;
}

let mockRateLimitRows: RateLimitRow[] = [];
let mockRateLimitSelectError: { message: string } | null = null;
let mockRateLimitInsertError: { message: string } | null = null;

vi.mock('@/lib/supabase/admin', () => ({
  supabaseAdmin: {
    rpc: (...args: any[]) => mockAdminRpc(...args),
    storage: {
      from: () => ({
        createSignedUrls: vi.fn(async (paths: string[]) => ({
          data: paths.map((p, idx) => ({
            path: p,
            signedUrl: `https://example.supabase.co/storage/v1/object/sign/member-tutorials/${p}?token=T${idx + 1}`,
            error: null,
          })),
          error: null,
        })),
      }),
    },
    from: (table: string) => {
      if (table === 'rate_limit_attempts') {
        let filterIpHash = '';
        let filterEndpoint = '';
        let filterWindowStart = '';
        return {
          select: () => ({
            eq: (_col1: string, val1: string) => {
              filterIpHash = val1;
              return {
                eq: (_col2: string, val2: string) => {
                  filterEndpoint = val2;
                  return {
                    gte: (_col3: string, val3: string) => {
                      filterWindowStart = val3;
                      return {
                        order: () => {
                          if (mockRateLimitSelectError) {
                            return Promise.resolve({
                              data: null,
                              error: mockRateLimitSelectError,
                            });
                          }
                          const matched = mockRateLimitRows.filter(
                            (r) =>
                              r.ip_hash === filterIpHash &&
                              r.endpoint === filterEndpoint &&
                              new Date(r.created_at).getTime() >=
                                new Date(filterWindowStart).getTime()
                          );
                          return Promise.resolve({ data: matched, error: null });
                        },
                      };
                    },
                  };
                },
              };
            },
          }),
          insert: (row: Omit<RateLimitRow, 'id'>) => {
            if (mockRateLimitInsertError) {
              return Promise.resolve({
                data: null,
                error: mockRateLimitInsertError,
              });
            }
            mockRateLimitRows.push({
              id: `rl-${mockRateLimitRows.length + 1}`,
              ...row,
            });
            return Promise.resolve({ data: null, error: null });
          },
        };
      }
      if (table === 'pup_pap_licenses') {
        return {
          select: () => ({
            ilike: (_col: string, val: string) => ({
              maybeSingle: () => mockDolaLicenseMaybeSingle(val),
            }),
          }),
          update: (payload: Record<string, unknown>) => ({
            eq: (_col: string, id: string) => mockDolaLicenseUpdateEq(id, payload),
          }),
        };
      }
      if (table === 'pup_pap_campaigns') {
        return {
          select: () => ({
            ilike: (_col: string, val: string) => ({
              maybeSingle: () => mockCampaignMaybeSingle(val),
            }),
          }),
        };
      }
      return {};
    },
  },
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: mockGetUser,
    },
    rpc: mockRpc,
    from: (table: string) => {
      if (table === 'tools') {
        return {
          select: () => ({
            eq: () => ({
              single: mockToolSingle,
            }),
          }),
        };
      }
      if (table === 'license_keys') {
        return {
          select: () => ({
            ilike: (_col: string, val: string) => ({
              maybeSingle: () => mockLicenseMaybeSingle(val),
            }),
          }),
          update: () => ({
            eq: () => ({
              eq: mockLicenseUpdateEqStatus,
            }),
          }),
        };
      }
      if (table === 'user_tools') {
        return {
          upsert: mockUserToolsUpsert,
        };
      }
      if (table === 'pup_pap_licenses') {
        return {
          select: () => ({
            ilike: (_col: string, val: string) => ({
              maybeSingle: () => mockDolaLicenseMaybeSingle(val),
            }),
          }),
          update: (payload: Record<string, unknown>) => ({
            eq: (_col: string, id: string) => mockDolaLicenseUpdateEq(id, payload),
          }),
        };
      }
      if (table === 'pup_pap_campaigns') {
        return {
          select: () => ({
            ilike: (_col: string, val: string) => ({
              maybeSingle: () => mockCampaignMaybeSingle(val),
            }),
          }),
        };
      }
      return {};
    },
  })),
}));

import { POST, hashIpHmac } from './route';

function makeRequest(body: Record<string, unknown>, ip = '10.0.0.1') {
  return new Request('http://localhost:3000/api/verify-password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-forwarded-for': ip,
    },
    body: JSON.stringify(body),
  });
}

const ACTIVE_TOOL = {
  id: 'tool-1',
  name: 'Pro Flow Tool',
  slug: 'pro-flow-tool',
  icon: '⚡',
  poster_url: null,
  logo_url: null,
  password: 'LEGACY-SECRET-PASSWORD',
  description: 'Test tool',
  price: '990',
  badge_text: 'PRO',
  badge_color: 'cyan',
  version: '2.0',
  is_active: true,
  is_coming_soon: false,
  sort_order: 1,
  flow_url: 'https://labs.google/fx/tools/flow/shared/tool/secret-1234',
  trial_enabled: true,
  trial_flow_url: 'https://labs.google/fx/tools/flow/shared/tool/trial-5678',
  features: {},
};

describe('POST /api/verify-password — Truth Table & Security Checks', () => {
  beforeEach(() => {
    mockRateLimitRows = [];
    mockRateLimitSelectError = null;
    mockRateLimitInsertError = null;
    vi.clearAllMocks();
    mockUserToolsUpsert.mockResolvedValue({ data: null, error: null });
    mockLicenseUpdateEqStatus.mockResolvedValue({ data: null, error: null });
    mockRpc.mockResolvedValue({ data: { success: true }, error: null });
    mockAdminRpc.mockResolvedValue({ data: null, error: null });
    mockDolaLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockDolaLicenseUpdateEq.mockResolvedValue({ data: null, error: null });
    mockCampaignMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockGetMemberDolaLicenseInfo.mockResolvedValue({
      licenseKey: 'PPD-TRL-ABC123',
      status: 'active',
      plan: 'trial_7d',
      planLabel: 'ทดลองใช้ 7 วัน · รอเปิดใช้งาน',
      expiresAt: null,
      isLifetime: false,
      daysLeft: 7,
      hwid: '',
      isMachineBound: false,
      lastSeenAt: null,
      appVersion: '',
      aiUsage: { usageDate: '2026-12-27', usedToday: 0, dailyLimit: 15, remainingToday: 15, tokensUsed: 0 },
      latestRelease: {
        version: '1.0.0',
        downloadUrl: 'https://github.com/nilmat2007/pup-pap-dola/releases/download/v1.0.0/PUP_PAP_DOLA_Setup_v1.0.0.exe',
        changelog: '',
        sha256: 'abd00424',
        forceUpdate: true,
        publishedAt: null,
      },
    });
    mockGetLatestDolaRelease.mockResolvedValue({
      version: '1.0.0',
      downloadUrl: 'https://github.com/nilmat2007/pup-pap-dola/releases/download/v1.0.0/PUP_PAP_DOLA_Setup_v1.0.0.exe',
      changelog: '',
      sha256: 'abd00424',
      forceUpdate: true,
      publishedAt: null,
    });
  });

  test('Row 1: activated | user = null | tool.is_active = true → 401 "ต้องล็อกอิน" (no flow_url)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockToolSingle.mockResolvedValue({ data: ACTIVE_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'key-1',
        key_code: 'PHM-AAAA-BBBB',
        tool_id: 'tool-1',
        status: 'activated',
        activated_by: 'owner-user-id',
        activated_email: 'owner@example.com',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-1', password: '  phm-aaaa-bbbb  ' }));
    const json = await res.json();

    expect(res.status).toBe(401);
    expect(json.error).toContain('ต้องล็อกอิน');
    expect(json).not.toHaveProperty('flow_url');
    expect(JSON.stringify(json)).not.toContain(ACTIVE_TOOL.flow_url);
  });

  test('Row 2: activated | user != owner | tool.is_active = true → 403 "ไม่ใช่เจ้าของคีย์" (no flow_url)', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'intruder-user-id', email: 'intruder@example.com' } },
    });
    mockToolSingle.mockResolvedValue({ data: ACTIVE_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'key-1',
        key_code: 'PHM-AAAA-BBBB',
        tool_id: 'tool-1',
        status: 'activated',
        activated_by: 'owner-user-id',
        activated_email: 'owner@example.com',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-AAAA-BBBB' }));
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toContain('ไม่ใช่เจ้าของคีย์');
    expect(json).not.toHaveProperty('flow_url');
    expect(JSON.stringify(json)).not.toContain(ACTIVE_TOOL.flow_url);
  });

  test('Row 3: activated | user = owner | tool.is_active = true → 200 + flow_url (and normalizes .trim().toUpperCase())', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-user-id', email: 'owner@example.com' } },
    });
    mockToolSingle.mockResolvedValue({ data: ACTIVE_TOOL, error: null });
    mockLicenseMaybeSingle.mockImplementation((queriedKey: string) => {
      expect(queriedKey).toBe('PHM-AAAA-BBBB');
      return Promise.resolve({
        data: {
          id: 'key-1',
          key_code: 'PHM-AAAA-BBBB',
          tool_id: 'tool-1',
          status: 'activated',
          activated_by: 'owner-user-id',
          activated_email: 'owner@example.com',
        },
        error: null,
      });
    });

    const res = await POST(makeRequest({ toolId: 'tool-1', password: '  phm-aaaa-bbbb \n' }));
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.flow_url).toBe(ACTIVE_TOOL.flow_url);
    expect(json.tool).not.toHaveProperty('password');
    expect(mockUserToolsUpsert).toHaveBeenCalledWith(
      expect.objectContaining({
        user_id: 'owner-user-id',
        tool_id: 'tool-1',
        license_key_id: 'key-1',
        is_active: true,
      }),
      { onConflict: 'user_id,tool_id' }
    );
  });

  test('Row 4: activated | any user | tool.is_active = false → 403 "ปิดปรับปรุง" (no flow_url)', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-user-id', email: 'owner@example.com' } },
    });
    mockToolSingle.mockResolvedValue({
      data: { ...ACTIVE_TOOL, is_active: false },
      error: null,
    });
    mockLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'key-1',
        key_code: 'PHM-AAAA-BBBB',
        tool_id: 'tool-1',
        status: 'activated',
        activated_by: 'owner-user-id',
        activated_email: 'owner@example.com',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-AAAA-BBBB' }));
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toContain('ปิดปรับปรุง');
    expect(json).not.toHaveProperty('flow_url');
    expect(JSON.stringify(json)).not.toContain(ACTIVE_TOOL.flow_url);
  });

  test('Row 5: expired | any user | any tool.is_active → 403 + วันหมดอายุ (no flow_url)', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-user-id', email: 'owner@example.com' } },
    });
    mockToolSingle.mockResolvedValue({ data: ACTIVE_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'key-exp',
        key_code: 'PHM-EXPR-1111',
        tool_id: 'tool-1',
        status: 'expired',
        activated_by: 'owner-user-id',
        expires_at: '2026-10-31',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-EXPR-1111' }));
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toContain('2026-10-31');
    expect(json).not.toHaveProperty('flow_url');
  });

  test('Row 6: revoked | any user | any tool.is_active → 403 "ถูกยกเลิก" (no flow_url)', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-user-id', email: 'owner@example.com' } },
    });
    mockToolSingle.mockResolvedValue({ data: ACTIVE_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'key-rev',
        key_code: 'PHM-REVK-2222',
        tool_id: 'tool-1',
        status: 'revoked',
        activated_by: 'owner-user-id',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-REVK-2222' }));
    const json = await res.json();

    expect(res.status).toBe(403);
    expect(json.error).toContain('ถูกยกเลิก');
    expect(json).not.toHaveProperty('flow_url');
  });

  test('Row 7: activated + activated_by IS NULL | any user | any tool.is_active → 500 + log error (data corruption)', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'owner-user-id', email: 'owner@example.com' } },
    });
    mockToolSingle.mockResolvedValue({ data: ACTIVE_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'key-corrupt',
        key_code: 'PHM-NULL-9999',
        tool_id: 'tool-1',
        status: 'activated',
        activated_by: null,
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-NULL-9999' }));
    const json = await res.json();

    expect(res.status).toBe(500);
    expect(errorSpy).toHaveBeenCalled();
    expect(json).not.toHaveProperty('flow_url');
    errorSpy.mockRestore();
  });

  test('Rate limit: blocks 6th request within 1 minute from same IP with 429 and logs IP + timestamp', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockToolSingle.mockResolvedValue({ data: ACTIVE_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });

    const clientIp = '203.0.113.77';
    const expectedHash = hashIpHmac(clientIp);
    expect(expectedHash).toMatch(/^[a-f0-9]{64}$/);
    expect(expectedHash).not.toContain(clientIp);

    for (let i = 0; i < 5; i++) {
      const r = await POST(makeRequest({ toolId: 'tool-1', password: 'WRONG' }, clientIp));
      expect(r.status).toBe(401);
    }

    expect(mockRateLimitRows).toHaveLength(5);
    expect(mockRateLimitRows[0].ip_hash).toBe(expectedHash);
    expect(mockRateLimitRows[0].endpoint).toBe('/api/verify-password');

    const sixthRes = await POST(makeRequest({ toolId: 'tool-1', password: 'WRONG' }, clientIp));
    const sixthJson = await sixthRes.json();

    expect(sixthRes.status).toBe(429);
    expect(sixthJson).not.toHaveProperty('flow_url');
    expect(warnSpy).toHaveBeenCalledWith(
      '[verify-password] Failed attempt',
      expect.objectContaining({
        ip: clientIp,
        timestamp: expect.any(String),
      })
    );
    warnSpy.mockRestore();
  });

  test('RED-A (1): checkRateLimit fails closed (429) when selectError occurs', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockRateLimitSelectError = { message: 'Could not find the table public.rate_limit_attempts' };

    const res = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-AAAA-BBBB' }, '198.51.100.10'));
    const json = await res.json();

    expect(res.status).toBe(429);
    expect(json).not.toHaveProperty('flow_url');
    expect(errorSpy).toHaveBeenCalledWith(
      '[verify-password] Rate limit selectError (failing closed):',
      mockRateLimitSelectError
    );
    errorSpy.mockRestore();
  });

  test('RED-A (2): checkRateLimit fails closed (429) when insertError occurs', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockRateLimitInsertError = { message: 'insert into rate_limit_attempts failed' };

    const res = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-AAAA-BBBB' }, '198.51.100.11'));
    const json = await res.json();

    expect(res.status).toBe(429);
    expect(json).not.toHaveProperty('flow_url');
    expect(errorSpy).toHaveBeenCalledWith(
      '[verify-password] Rate limit insertError (failing closed):',
      mockRateLimitInsertError
    );
    errorSpy.mockRestore();
  });

  test('Returns signed tutorial_videos on valid unlock and never leaks on invalid credentials', async () => {
    const toolWithTutorials = {
      ...ACTIVE_TOOL,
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
    mockGetUser.mockResolvedValue({ data: { user: { id: 'owner-1', email: 'buyer@example.com' } } });
    mockToolSingle.mockResolvedValue({ data: toolWithTutorials, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'key-tut',
        key_code: 'PHM-TUTO-RIAL',
        tool_id: 'tool-1',
        status: 'activated',
        activated_by: 'owner-1',
      },
      error: null,
    });
    mockUserToolsUpsert.mockResolvedValue({ error: null });

    const okRes = await POST(makeRequest({ toolId: 'tool-1', password: 'PHM-TUTO-RIAL' }, '198.51.100.21'));
    const okJson = await okRes.json();
    expect(okRes.status).toBe(200);
    expect(okJson.tutorial_videos).toHaveLength(2);
    expect(okJson.tutorial_videos[0].videoUrl).toContain('tutorial-1-720p.mp4?token=T1');
    expect(okJson.tutorial_videos[1].videoUrl).toContain('tutorial-2-720p.mp4?token=T2');

    // Invalid credential must not return tutorial_videos
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    const badRes = await POST(makeRequest({ toolId: 'tool-1', password: 'WRONG-PASS' }, '198.51.100.22'));
    const badJson = await badRes.json();
    expect(badRes.status).toBe(401);
    expect(badJson).not.toHaveProperty('tutorial_videos');
  });

  // === PUP PAP DOLA Desktop License & Campaign Code Tests ===
  const DOLA_TOOL = {
    ...ACTIVE_TOOL,
    id: 'tool-dola',
    name: 'PUP PAP DOLA',
    slug: 'puppap-dola',
    features: { delivery_type: 'desktop_license' },
  };

  test('DOLA PPD key requires Google login (401 when guest)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockToolSingle.mockResolvedValue({ data: DOLA_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockDolaLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'dlic-1',
        license_key: 'PPD-AAAA-BBBB-CCCC',
        status: 'active',
        plan: 'lifetime',
        duration_days: null,
        expires_at: null,
        user_id: null,
        user_email: '',
        contact_line: '',
        note: '',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-dola', password: 'PPD-AAAA-BBBB-CCCC' }, '10.1.0.1'));
    const json = await res.json();
    expect(res.status).toBe(401);
    expect(json.error).toContain('เข้าสู่ระบบด้วย Google');
  });

  test('DOLA PPD key owned by another email is blocked (403)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u-2', email: 'other@example.com' } } });
    mockToolSingle.mockResolvedValue({ data: DOLA_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockDolaLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'dlic-2',
        license_key: 'PPD-OWN1-OWN2-OWN3',
        status: 'active',
        plan: 'lifetime',
        duration_days: null,
        expires_at: null,
        user_id: 'u-1',
        user_email: 'owner@example.com',
        contact_line: 'owner@example.com',
        note: '',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-dola', password: 'PPD-OWN1-OWN2-OWN3' }, '10.1.0.2'));
    const json = await res.json();
    expect(res.status).toBe(403);
    expect(json.error).toContain('อีเมลอื่น');
  });

  test('DOLA unbound PPD key binds to authenticated user (200)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: { id: 'u-buyer', email: 'buyer@example.com' } } });
    mockToolSingle.mockResolvedValue({ data: DOLA_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockDolaLicenseMaybeSingle.mockResolvedValue({
      data: {
        id: 'dlic-3',
        license_key: 'PPD-NEW1-NEW2-NEW3',
        status: 'active',
        plan: 'lifetime',
        duration_days: null,
        expires_at: null,
        user_id: null,
        user_email: '',
        contact_line: '',
        note: '',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-dola', password: 'ppd-new1-new2-new3' }, '10.1.0.3'));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.source).toBe('dola_license');
    expect(mockDolaLicenseUpdateEq).toHaveBeenCalledWith(
      'dlic-3',
      expect.objectContaining({ user_id: 'u-buyer', user_email: 'buyer@example.com' })
    );
    expect(mockUserToolsUpsert).toHaveBeenCalled();
  });

  test('DOLA campaign code FREE7D requires Google login (401)', async () => {
    mockGetUser.mockResolvedValue({ data: { user: null } });
    mockToolSingle.mockResolvedValue({ data: DOLA_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockCampaignMaybeSingle.mockResolvedValue({
      data: {
        id: 'camp-1',
        campaign_code: 'FREE7D',
        title: 'ทดลองใช้ฟรี 7 วัน',
        duration_days: 7,
        active: true,
        ends_at: null,
        max_slots: 50,
        used_slots: 1,
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-dola', password: 'FREE7D' }, '10.1.0.4'));
    const json = await res.json();
    expect(res.status).toBe(401);
    expect(json.requireLogin).toBe(true);
    expect(mockAdminRpc).not.toHaveBeenCalled();
  });

  test('DOLA campaign code FREE7D claims pending trial key via service_role RPC (200)', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'u-trial', email: 'trial@example.com', user_metadata: { full_name: 'Tester' } } },
    });
    mockToolSingle.mockResolvedValue({ data: DOLA_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockCampaignMaybeSingle.mockResolvedValue({
      data: {
        id: 'camp-1',
        campaign_code: 'FREE7D',
        title: 'ทดลองใช้ฟรี 7 วัน',
        duration_days: 7,
        active: true,
        ends_at: null,
        max_slots: 50,
        used_slots: 1,
      },
      error: null,
    });
    mockAdminRpc.mockResolvedValue({
      data: {
        ok: true,
        code: 'claimed_pending',
        license_key: 'PPD-TRL-ABC123',
        duration_days: 7,
        campaign_code: 'FREE7D',
        message: 'รับสิทธิ์ทดลองใช้ฟรี 7 วันสำเร็จ!',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-dola', password: 'free7d' }, '10.1.0.5'));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.claimedTrial).toBe(true);
    expect(json.licenseKey).toBe('PPD-TRL-ABC123');
    expect(json.dolaLicense.licenseKey).toBe('PPD-TRL-ABC123');
    expect(json.dolaRelease.downloadUrl).toContain('PUP_PAP_DOLA_Setup_v1.0.0.exe');
    expect(mockAdminRpc).toHaveBeenCalledWith('claim_pup_pap_campaign_web', {
      p_code: 'FREE7D',
      p_user_id: 'u-trial',
      p_email: 'trial@example.com',
      p_name: 'Tester',
    });
    expect(mockUserToolsUpsert).toHaveBeenCalled();
  });

  test('DOLA campaign code FREE7D returns Thai 400 when campaign_full', async () => {
    mockGetUser.mockResolvedValue({
      data: { user: { id: 'u-late', email: 'late@example.com' } },
    });
    mockToolSingle.mockResolvedValue({ data: DOLA_TOOL, error: null });
    mockLicenseMaybeSingle.mockResolvedValue({ data: null, error: null });
    mockCampaignMaybeSingle.mockResolvedValue({
      data: {
        id: 'camp-1',
        campaign_code: 'FREE7D',
        title: 'ทดลองใช้ฟรี 7 วัน',
        duration_days: 7,
        active: true,
        ends_at: null,
        max_slots: 50,
        used_slots: 50,
      },
      error: null,
    });
    mockAdminRpc.mockResolvedValue({
      data: {
        ok: false,
        code: 'campaign_full',
        message: 'สิทธิ์แคมเปญนี้เต็มครบจำนวนแล้วครับ ขอบคุณที่ให้ความสนใจ!',
      },
      error: null,
    });

    const res = await POST(makeRequest({ toolId: 'tool-dola', password: 'FREE7D' }, '10.1.0.6'));
    const json = await res.json();
    expect(res.status).toBe(400);
    expect(json.code).toBe('campaign_full');
    expect(json.error).toContain('เต็มครบจำนวน');
  });
});
