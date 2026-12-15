import { describe, test, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  sanitizeToolForPublic,
  getToolTutorialEmbedUrl,
  mergePreservedSensitiveToolFields,
  type Tool,
} from '@/lib/sanitize-tool';
import {
  FASHION_GUIDE_SECTIONS,
  UGC_PRODUCT_GUIDE_SECTIONS,
} from '../../scripts/backfill-course-bundle.mjs';

const MOCK_FASHION_TOOL: Tool = {
  id: '5fa1de55-2b29-4c48-924c-97bff74b2419',
  name: 'PUP PAP Fashion Studio',
  slug: 'puppap-fashion-studio',
  icon: '👗',
  poster_url: '/images/poster-puppap-fashion-studio.jpg',
  logo_url: '/images/poster-puppap-fashion-studio.jpg',
  password: 'SECRET_PASSWORD_123',
  description: 'Fashion AI Tool',
  price: '299',
  badge_text: '🎁 แถมฟรีในคอร์ส ฿299',
  badge_color: 'pink',
  version: '1.0.0',
  is_active: true,
  is_coming_soon: false,
  sort_order: 2,
  flow_url: 'https://flow.google.com/shared/tool/7cd5fff0-d917-41c2-b530-acc8ae147dcc',
  trial_enabled: true,
  trial_flow_url: 'https://flow.google.com/shared/tool/7cd5fff0-d917-41c2-b530-acc8ae147dcc',
  demo_video_url: 'https://drive.google.com/file/d/15sLvHbTux0cO32NbKeE7E7mIcmsBxs9H/preview',
  features: {
    category: 'flow_tool',
    original_price: '990',
    bundle_with_course: 'tiktok-ai-affiliate',
    guide_drive_url: 'https://drive.google.com/drive/folders/1v8Kyr1GRW7mqA5sd6SiZvLJFayOOQjiA?usp=drive_link',
    tutorial_video_url: 'https://drive.google.com/file/d/15sLvHbTux0cO32NbKeE7E7mIcmsBxs9H/preview',
  },
};

describe('Tool Embedded Video Player & Under-Video Guide Security Tests', () => {
  test('(ก) Guest does NOT receive demo_video_url or Google Drive File ID in sanitized JSON', () => {
    const guestTool = sanitizeToolForPublic(MOCK_FASHION_TOOL, {
      session: null,
      hasAccess: false,
      isTrial: false,
    });

    expect(guestTool).not.toHaveProperty('demo_video_url');
    expect(guestTool).not.toHaveProperty('flow_url');
    expect(guestTool).not.toHaveProperty('password');

    const serialized = JSON.stringify(guestTool);
    expect(serialized).not.toContain('15sLvHbTux0cO32NbKeE7E7mIcmsBxs9H');
    expect(serialized).not.toContain('7cd5fff0-d917-41c2-b530-acc8ae147dcc');
  });

  test('(ข) Both Guest and Unlocked Member do NOT receive features.guide_drive_url (admin-only DB backup)', () => {
    const guestTool = sanitizeToolForPublic(MOCK_FASHION_TOOL, {
      session: null,
      hasAccess: false,
      isTrial: false,
    });
    const memberTool = sanitizeToolForPublic(MOCK_FASHION_TOOL, {
      session: null,
      hasAccess: true,
      isTrial: false,
    });

    expect((guestTool.features as any)?.guide_drive_url).toBeUndefined();
    expect((memberTool.features as any)?.guide_drive_url).toBeUndefined();
    expect(JSON.stringify(guestTool)).not.toContain('1v8Kyr1GRW7mqA5sd6SiZvLJFayOOQjiA');
    expect(JSON.stringify(memberTool)).not.toContain('1v8Kyr1GRW7mqA5sd6SiZvLJFayOOQjiA');
  });

  test('(ค) Unlocked Member (hasAccess=true) receives demo_video_url and getToolTutorialEmbedUrl formats /preview', () => {
    const memberTool = sanitizeToolForPublic(MOCK_FASHION_TOOL, {
      session: null,
      hasAccess: true,
      isTrial: false,
    });

    expect(memberTool.demo_video_url).toBe(
      'https://drive.google.com/file/d/15sLvHbTux0cO32NbKeE7E7mIcmsBxs9H/preview'
    );
    expect(
      getToolTutorialEmbedUrl(
        'https://drive.google.com/file/d/11aHTA5eEu0YIaWM8GQDP-IBUeGkZ0tUT/view?usp=sharing'
      )
    ).toBe('https://drive.google.com/file/d/11aHTA5eEu0YIaWM8GQDP-IBUeGkZ0tUT/preview');
    expect(getToolTutorialEmbedUrl('locked')).toBe('');
    expect(getToolTutorialEmbedUrl('')).toBe('');
  });

  test('(ง) mergePreservedSensitiveToolFields prevents PUT /api/tools/[id] from overwriting real video_url, prompts, or guide_drive_url with sanitized placeholders', () => {
    const existingCourseInDb = {
      id: 'course-1',
      slug: 'tiktok-ai-affiliate',
      flow_url: 'https://flow.google.com/shared/tool/real-flow',
      demo_video_url: 'https://drive.google.com/file/d/REAL_DEMO_ID/preview',
      password: 'REAL_PASSWORD',
      features: {
        guide_drive_url:
          'https://drive.google.com/drive/folders/1v8Kyr1GRW7mqA5sd6SiZvLJFayOOQjiA?usp=drive_link',
        bundle_bonus_slugs: ['puppap-fashion-studio', 'puppap-ugc-product'],
        lessons: [
          {
            id: 1,
            title: 'บทที่ 1',
            video_url: 'https://drive.google.com/file/d/176lrTuyL191x7iMBykblw-D_ZXu7urS8/preview',
            is_free_preview: true,
            prompts: [{ step: 'Step 1', prompt: 'REAL_PROMPT_1' }],
          },
          {
            id: 14,
            title: 'วิธีทำคลิปมินิมอลปักตะกร้า',
            video_url: 'https://drive.google.com/file/d/REAL_LESSON_14_DRIVE_ID/preview',
            is_free_preview: false,
            flow_tool_slug: 'puppap-ugc-product',
            prompts: [{ step: 'Step 14', prompt: 'REAL_PROMPT_14' }],
          },
        ],
      },
    };

    // Simulate a payload coming from a client that accidentally held sanitized lesson placeholders
    const incomingSanitizedSavePayload = {
      name: 'คอร์สนายหน้า TikTok ด้วย AI (อัปเดตชื่อ)',
      flow_url: null,
      password: 'none',
      features: {
        category: 'course',
        lessons: [
          {
            id: 1,
            title: 'บทที่ 1',
            video_url: 'https://drive.google.com/file/d/176lrTuyL191x7iMBykblw-D_ZXu7urS8/preview',
            is_free_preview: true,
            prompts: null,
          },
          {
            id: 14,
            title: 'วิธีทำคลิปมินิมอลปักตะกร้า',
            video_url: 'locked',
            is_free_preview: false,
            prompts: null,
          },
        ],
      },
    };

    const merged = mergePreservedSensitiveToolFields(
      existingCourseInDb,
      incomingSanitizedSavePayload
    );

    expect(merged.flow_url).toBe('https://flow.google.com/shared/tool/real-flow');
    expect(merged.demo_video_url).toBe('https://drive.google.com/file/d/REAL_DEMO_ID/preview');
    expect(merged.password).toBe('REAL_PASSWORD');
    expect(merged.features.guide_drive_url).toBe(
      'https://drive.google.com/drive/folders/1v8Kyr1GRW7mqA5sd6SiZvLJFayOOQjiA?usp=drive_link'
    );
    expect(merged.features.lessons[1].video_url).toBe(
      'https://drive.google.com/file/d/REAL_LESSON_14_DRIVE_ID/preview'
    );
    expect(merged.features.lessons[1].prompts).toEqual([
      { step: 'Step 14', prompt: 'REAL_PROMPT_14' },
    ]);
    expect(merged.features.lessons[1].flow_tool_slug).toBe('puppap-ugc-product');
  });

  test('(จ) Guide sections match the .txt files and contain zero Google Drive folder links in UI or steps', () => {
    expect(FASHION_GUIDE_SECTIONS).toHaveLength(3);
    expect(UGC_PRODUCT_GUIDE_SECTIONS).toHaveLength(4);

    const allGuideJson = JSON.stringify({
      FASHION_GUIDE_SECTIONS,
      UGC_PRODUCT_GUIDE_SECTIONS,
    });
    expect(allGuideJson).not.toContain('drive.google.com/drive/folders');
    expect(allGuideJson).not.toContain('1v8Kyr1GRW7mqA5sd6SiZvLJFayOOQjiA');
    expect(allGuideJson).toContain('Safe Storyline Shield');
    expect(allGuideJson).toContain('Strict Product Lock');

    const toolGuideClientCode = fs.readFileSync(
      path.join(process.cwd(), 'src/app/tool/[slug]/ToolGuideClient.tsx'),
      'utf8'
    );
    expect(toolGuideClientCode).not.toContain('guideDriveUrl');
    expect(toolGuideClientCode).not.toContain('1v8Kyr1GRW7mqA5sd6SiZvLJFayOOQjiA');
    expect(toolGuideClientCode).toContain('PUP PAP AI Embedded Video Player');
  });

  test('(ฉ) PUP PAP DRAMA pre-purchase walkthrough uses native HTML5 MP4, WebP poster, iOS fullscreen, below-video mobile controls, and mutual exclusion (no Drive iframe or chapter chips)', () => {
    const walkthroughCode = fs.readFileSync(
      path.join(process.cwd(), 'src/components/ToolDemoWalkthroughVideo.tsx'),
      'utf8'
    );

    // Must use fast-start Supabase MP4 + dedicated 16:9 WebP poster instead of Google Drive iframe
    expect(walkthroughCode).toContain(
      'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/walkthroughs/puppap-drama-demo-720p.mp4'
    );
    expect(walkthroughCode).toContain('/images/walkthrough-puppap-drama-poster.webp');
    expect(walkthroughCode).not.toContain('1NB3C-7fcDTbXyJyGRGX5PdMGiRl6Ha8-');

    // Poster asset must exist on disk
    expect(
      fs.existsSync(
        path.join(process.cwd(), 'public/images/walkthrough-puppap-drama-poster.webp')
      )
    ).toBe(true);

    // Must preserve click-to-play facade, iOS native fullscreen, below-video controls, and mutual exclusion
    expect(walkthroughCode).toContain('data-testid="walkthrough-facade-play-btn"');
    expect(walkthroughCode).toContain('data-testid="walkthrough-native-video"');
    expect(walkthroughCode).toContain('webkitEnterFullscreen');
    expect(walkthroughCode).toContain('data-testid="walkthrough-mobile-controls"');
    expect(walkthroughCode).toContain('ขยายเต็มจอแนวนอน');
    expect(walkthroughCode).toContain('puppap-media-active');
    expect(walkthroughCode).toContain('playsInline');
  });

  test('(ช) Member-only tutorial_videos are sanitized (zero storage_path/bucket/URLs) and preserved across admin saves', () => {
    const mockDramaWithPrivateTutorials: Tool = {
      ...MOCK_FASHION_TOOL,
      id: 'drama-id',
      slug: 'puppap-drama',
      name: 'PUP PAP DRAMA',
      demo_video_url: null,
      features: {
        category: 'film',
        tutorial_videos: [
          {
            id: 'puppap-drama-tutorial-1',
            title: 'คลิปที่ 1: Unique Face',
            description: 'สร้างตัวละคร',
            storage_bucket: 'member-tutorials',
            storage_path: 'puppap-drama/tutorial-1-720p.mp4',
            poster_path: 'puppap-drama/tutorial-1-poster.webp',
            duration_label: '4:15 นาที · HD 16:9',
          },
          {
            id: 'puppap-drama-tutorial-2',
            title: 'คลิปที่ 2: ละครเรื่องแรก',
            description: 'ครบทุกขั้นตอน',
            storage_bucket: 'member-tutorials',
            storage_path: 'puppap-drama/tutorial-2-720p.mp4',
            poster_path: 'puppap-drama/tutorial-2-poster.webp',
            duration_label: '4:24 นาที · HD 16:9',
          },
          {
            id: 'puppap-drama-tutorial-3',
            title: 'คลิปที่ 3: สร้างภาพปก Cover Poster',
            description: 'สร้างโปสเตอร์ละครสั้น',
            storage_bucket: 'member-tutorials',
            storage_path: 'puppap-drama/tutorial-3-720p.mp4',
            poster_path: 'puppap-drama/tutorial-3-poster.webp',
            duration_label: '1:52 นาที · HD 16:9',
          },
        ],
      },
    };

    const guestSanitized = sanitizeToolForPublic(mockDramaWithPrivateTutorials, {
      session: null,
      hasAccess: false,
      isTrial: false,
    });

    const guestList = (guestSanitized.features as any)?.tutorial_videos;
    expect(guestList).toHaveLength(3);
    expect(guestList[0]).toEqual({
      id: 'puppap-drama-tutorial-1',
      title: 'คลิปที่ 1: Unique Face',
      description: 'สร้างตัวละคร',
      duration_label: '4:15 นาที · HD 16:9',
      locked: true,
    });
    const guestJson = JSON.stringify(guestSanitized);
    expect(guestJson).not.toContain('member-tutorials');
    expect(guestJson).not.toContain('tutorial-1-720p.mp4');
    expect(guestJson).not.toContain('tutorial-2-720p.mp4');
    expect(guestJson).not.toContain('tutorial-3-720p.mp4');
    expect(guestJson).not.toContain('tutorial-1-poster.webp');
    expect(guestJson).not.toContain('tutorial-3-poster.webp');

    // Admin save payload that holds sanitized summaries or omits tutorial_videos MUST preserve real storage_path
    const mergedFromSanitized = mergePreservedSensitiveToolFields(mockDramaWithPrivateTutorials, {
      name: 'PUP PAP DRAMA Updated',
      features: {
        category: 'film',
        tutorial_videos: guestList,
      },
    });
    expect(mergedFromSanitized.features.tutorial_videos[0].storage_bucket).toBe('member-tutorials');
    expect(mergedFromSanitized.features.tutorial_videos[0].storage_path).toBe(
      'puppap-drama/tutorial-1-720p.mp4'
    );
    expect(mergedFromSanitized.features.tutorial_videos[1].poster_path).toBe(
      'puppap-drama/tutorial-2-poster.webp'
    );
    expect(mergedFromSanitized.features.tutorial_videos[2].storage_path).toBe(
      'puppap-drama/tutorial-3-720p.mp4'
    );

    const mergedWithoutField = mergePreservedSensitiveToolFields(mockDramaWithPrivateTutorials, {
      name: 'PUP PAP DRAMA Updated 2',
      features: { category: 'film' },
    });
    expect(mergedWithoutField.features.tutorial_videos).toHaveLength(3);
    expect(mergedWithoutField.features.tutorial_videos[2].storage_path).toBe(
      'puppap-drama/tutorial-3-720p.mp4'
    );
  });

  test('(ซ) MemberTutorialVideosSection uses Native HTML5 video, iOS fullscreen, mutual exclusion, and zero hardcoded Drive links', () => {
    const memberPlayerCode = fs.readFileSync(
      path.join(process.cwd(), 'src/components/MemberTutorialVideosSection.tsx'),
      'utf8'
    );
    expect(memberPlayerCode).toContain('data-testid="member-tutorials-locked-card"');
    expect(memberPlayerCode).toContain('data-testid="member-tutorial-native-video"');
    expect(memberPlayerCode).toContain('webkitEnterFullscreen');
    expect(memberPlayerCode).toContain('ขยายเต็มจอแนวนอน');
    expect(memberPlayerCode).toContain('puppap-media-active');
    expect(memberPlayerCode).toContain('/tutorial-videos/refresh');
    expect(memberPlayerCode).not.toContain('drive.google.com');
    expect(memberPlayerCode).not.toContain('1Z7-k2xnsBxD3wixqqc0AocyAuY8CqqP7');
    expect(memberPlayerCode).not.toContain('1NYzWLWTDkorPKNFbDMe1Q06a1paLJfOt');
    expect(memberPlayerCode).not.toContain('1Jgtt1WTtro7jKd94JLsjHgm_Jtp73Z8H');
  });
});
