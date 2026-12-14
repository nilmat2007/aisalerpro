import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  summarizeToolMetaDescription,
  parseStructuredDescription,
} from '@/lib/tool-description';
import {
  replaceLessonCountOnly,
  computePhase6RowUpdate,
} from '../../scripts/migrations/phase6-lesson-count-23.mjs';
import {
  NEW_NAME as PHASE5_NEW_NAME,
  NEW_LEAD as PHASE5_NEW_LEAD,
  CONFIRMED_BULLETS as PHASE5_BULLETS,
  NEW_DESCRIPTION as PHASE5_NEW_DESCRIPTION,
} from '../../scripts/migrations/phase5-drama-copy.mjs';

const mockGetToolBySlug = vi.fn();

vi.mock('@/lib/tool-queries', () => ({
  getToolBySlug: (...args: any[]) => mockGetToolBySlug(...args),
  getAllPublicToolsForShowcase: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
  }),
}));

vi.mock('@/lib/supabase', () => ({
  supabase: {},
}));

vi.mock('@/lib/guide-data', () => ({
  getSanitizedGuideSections: vi.fn().mockResolvedValue([]),
}));

vi.mock('@/lib/ai-slip-config', () => ({
  isAdminBypassActiveForEmail: vi.fn().mockResolvedValue(false),
}));

describe('Phase 5–6 Hardening: Meta Description, ToolGuideClient Parsing, & Migration Idempotency', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('1. summarizeToolMetaDescription & /tool/[slug] generateMetadata', () => {
    it('extracts ONLY the first line from a multi-line bullet description with zero newlines or "- "', () => {
      const multiline = [
        'สร้างละครสั้นแนวตั้ง 9:16 จากไอเดียของคุณ หน้าตัวละครตรงกันทุกฉาก',
        '- ล็อกหน้าตัวละครให้ตรงกันทุกฉากด้วยโมเดลชีต 3 ช่อง',
        '- วาดสตอรี่บอร์ด 4 ช่อง ไม่เสียเครดิต',
        '- คุมมุมกล้องและเสียงตัวละครให้สม่ำเสมออัตโนมัติ',
      ].join('\n');

      const result = summarizeToolMetaDescription(multiline, 'PUP PAP DRAMA');
      expect(result).toBe('สร้างละครสั้นแนวตั้ง 9:16 จากไอเดียของคุณ หน้าตัวละครตรงกันทุกฉาก');
      expect(result).not.toContain('\n');
      expect(result).not.toContain('- ');
      expect(result.length).toBeLessThanOrEqual(155);
    });

    it('strips leading "- " if the first line itself starts with a bullet marker', () => {
      const leadingBullet = '- สร้างคลิปรีวิวสินค้าแบบมืออาชีพภายใน 3 นาที\n- รองรับภาษาไทยเต็มรูปแบบ';
      const result = summarizeToolMetaDescription(leadingBullet);
      expect(result).toBe('สร้างคลิปรีวิวสินค้าแบบมืออาชีพภายใน 3 นาที');
      expect(result.startsWith('- ')).toBe(false);
    });

    it('truncates an overly long first line cleanly to <= 155 chars', () => {
      const longFirstLine = 'ก'.repeat(220) + '\n- บรรทัดที่สองที่ไม่ควรโผล่';
      const result = summarizeToolMetaDescription(longFirstLine);
      expect(result.length).toBeLessThanOrEqual(155);
      expect(result.endsWith('...')).toBe(true);
      expect(result).not.toContain('\n');
      expect(result).not.toContain('บรรทัดที่สอง');
    });

    it('generateMetadata of /tool/[slug] produces a single-line meta & og:description from multi-line DB description', async () => {
      mockGetToolBySlug.mockResolvedValue({
        id: 'tool-drama-1',
        slug: 'puppap-drama',
        name: PHASE5_NEW_NAME,
        description: PHASE5_NEW_DESCRIPTION,
      });

      const { generateMetadata } = await import('@/app/tool/[slug]/page');
      const meta = await generateMetadata({
        params: Promise.resolve({ slug: 'puppap-drama' }),
      });

      expect(meta.title).toBe(`${PHASE5_NEW_NAME} | PUP PAP AI`);
      expect(meta.description).toBe(PHASE5_NEW_LEAD);
      expect(String(meta.description)).not.toContain('\n');
      expect(String(meta.description)).not.toContain('- ');
      expect(String(meta.description).length).toBeLessThanOrEqual(155);
      expect(meta.openGraph?.description).toBe(PHASE5_NEW_LEAD);
    });
  });

  describe('2. parseStructuredDescription (ToolGuideClient lead + bullets & single-paragraph fallback)', () => {
    it('parses the new multi-line drama description into 1-line lead + 4 bullets', () => {
      const parsed = parseStructuredDescription(PHASE5_NEW_DESCRIPTION);
      expect(parsed.lead).toBe(PHASE5_NEW_LEAD);
      expect(parsed.bullets).toEqual(PHASE5_BULLETS);
      expect(parsed.bullets).toHaveLength(4);
      // Unconfirmed handover bullet must remain excluded
      expect(PHASE5_NEW_DESCRIPTION).not.toContain('ส่งไม้ต่อ');
      expect(PHASE5_NEW_DESCRIPTION).not.toContain('50 เครดิต');
    });

    it('falls back cleanly to a single paragraph with zero bullets when description has no newlines or + separators', () => {
      const singleParagraph =
        'สร้างคลิปขายสินค้า TikTok โทนขายดุ ปิดการขายรวดเร็ว พร้อมสคริปต์และภาพสินค้า AI';
      const parsed = parseStructuredDescription(singleParagraph);
      expect(parsed.lead).toBe(singleParagraph);
      expect(parsed.bullets).toEqual([]);
    });

    it('splits legacy single-paragraph descriptions joined by " + " into lead + bullets', () => {
      const legacy =
        'สตูดิโอสร้างละครสั้นแนวตั้ง 9:16 + วาดสตอรี่บอร์ด 4 ช่อง + กำกับมุมกล้องอัตโนมัติ + ปุ่มทำตอนต่อไป';
      const parsed = parseStructuredDescription(legacy);
      expect(parsed.lead).toBe('สตูดิโอสร้างละครสั้นแนวตั้ง 9:16');
      expect(parsed.bullets).toEqual([
        'วาดสตอรี่บอร์ด 4 ช่อง',
        'กำกับมุมกล้องอัตโนมัติ',
        'ปุ่มทำตอนต่อไป',
      ]);
    });
  });

  describe('3. Phase 6 Migration idempotency & duration protection', () => {
    it('is strictly idempotent across name, description, and features.highlights: second pass produces 0 changes', () => {
      const sampleRow = {
        id: 'row-1',
        slug: 'puppap-all-in-one',
        name: 'คอร์สนายหน้า TikTok ด้วย AI ปักตะกร้า (22 บทเรียน)',
        description:
          'เรียนครบ 22 บท พร้อมคลิปแนะนำ (22 วิ) และตัวอย่าง 0:22',
        features: {
          highlights: [
            'ปลดล็อกคอร์สเรียนนายหน้า TikTok ด้วย AI ครบ 22 บทเรียน (มูลค่า ฿799)',
            'รับชมตัวอย่างแนะนำคอร์ส (22 วิ)',
          ],
        },
      };

      const pass1 = computePhase6RowUpdate(sampleRow);
      expect(pass1.changed).toBe(true);
      expect(pass1.highlightsChanged).toBe(true);
      expect(pass1.after.name).toBe('คอร์สนายหน้า TikTok ด้วย AI ปักตะกร้า (23 บทเรียน)');
      expect(pass1.after.description).toBe(
        'เรียนครบ 23 บท พร้อมคลิปแนะนำ (22 วิ) และตัวอย่าง 0:22'
      );
      expect(pass1.after.highlights).toEqual([
        'ปลดล็อกคอร์สเรียนนายหน้า TikTok ด้วย AI ครบ 23 บทเรียน (มูลค่า ฿799)',
        'รับชมตัวอย่างแนะนำคอร์ส (22 วิ)',
      ]);

      // Second pass on already-migrated row must be a complete no-op
      const pass2 = computePhase6RowUpdate({
        ...sampleRow,
        name: pass1.after.name,
        description: pass1.after.description,
        features: pass1.after.features,
      });
      expect(pass2.changed).toBe(false);
      expect(pass2.highlightsChanged).toBe(false);
      expect(pass2.after).toEqual(pass1.after);
    });

    it('never mutates "(22 วิ)", "22 วินาที", or "0:22" video durations', () => {
      expect(replaceLessonCountOnly('แตะเปิดเสียง (22 วิ) ความยาว 0:22 / 22 วินาที')).toBe(
        'แตะเปิดเสียง (22 วิ) ความยาว 0:22 / 22 วินาที'
      );
    });
  });
});
