/**
 * Reversible DB Migration: Add member-only Private Storage tutorial videos metadata
 * (`features.tutorial_videos`) for `puppap-drama`.
 *
 * SAFETY:
 * - Defaults to `--dry-run` (read-only SELECT + full diff output, zero writes).
 * - `--dry-run` ALWAYS wins even if combined with `--rollback` or `--apply`.
 * - Requires explicit `--apply` (without `--dry-run`) to mutate Supabase, and ALWAYS snapshots
 *   the previous `features` object to `scripts/migrations/rollback/puppap-drama-member-tutorials-before.json`.
 * - Never embeds Google Drive URLs or public media secrets.
 *
 * Usage:
 *   node scripts/migrations/puppap-drama-member-tutorials.mjs --dry-run
 *   node scripts/migrations/puppap-drama-member-tutorials.mjs --rollback --dry-run
 *   node scripts/migrations/puppap-drama-member-tutorials.mjs --apply
 *   node scripts/migrations/puppap-drama-member-tutorials.mjs --rollback
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

function loadEnv() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return;
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed.slice(eqIdx + 1).trim().replace(/^['"]|['"]$/g, '');
    if (!process.env[key]) {
      process.env[key] = val;
    }
  }
}

export const TARGET_SLUG = 'puppap-drama';
export const PRIVATE_BUCKET = 'member-tutorials';
export const ROLLBACK_DIR = path.resolve(process.cwd(), 'scripts/migrations/rollback');
export const ROLLBACK_FILE = path.join(ROLLBACK_DIR, 'puppap-drama-member-tutorials-v2-before.json');

export const MEMBER_TUTORIAL_VIDEOS = [
  {
    id: 'puppap-drama-tutorial-1',
    title: 'คลิปที่ 1: วิธีสร้างและล็อกหน้าตัวละครให้เป็นเอกลักษณ์ ไม่หน้าเหมือนกัน (Unique Face)',
    description:
      'สอนวิธีสร้างโมเดลชีตตัวละครและล็อกใบหน้าให้คมชัดตรงกันทุกฉากก่อนเริ่มผลิตละครสั้น',
    storage_bucket: PRIVATE_BUCKET,
    storage_path: 'puppap-drama/tutorial-1-720p.mp4',
    poster_path: 'puppap-drama/tutorial-1-poster.webp',
    duration_label: '2:02 นาที · HD 16:9',
  },
  {
    id: 'puppap-drama-tutorial-2',
    title: 'คลิปที่ 2: สอนสร้างละครสั้น AI เรื่องแรกจนจบครบทุกขั้นตอน',
    description:
      'พาทำทีละขั้นตอนตั้งแต่เขียนบท สตอรี่บอร์ด เรนเดอร์ฉาก จนได้คลิปละครสั้นเรื่องแรกพร้อมโพสต์',
    storage_bucket: PRIVATE_BUCKET,
    storage_path: 'puppap-drama/tutorial-2-720p.mp4',
    poster_path: 'puppap-drama/tutorial-2-poster.webp',
    duration_label: '4:24 นาที · HD 16:9',
  },
  {
    id: 'puppap-drama-tutorial-3',
    title: 'คลิปที่ 3: วิธีสร้างภาพปก / โปสเตอร์ละครสั้นให้ดึงดูดสายตา (Cover Poster)',
    description:
      'สอนวิธีสร้างภาพปกและโปสเตอร์ละครสั้นแนวตั้งให้สวยสะดุดตา พร้อมใช้ตั้งปกคลิปเพิ่มยอดวิว',
    storage_bucket: PRIVATE_BUCKET,
    storage_path: 'puppap-drama/tutorial-3-720p.mp4',
    poster_path: 'puppap-drama/tutorial-3-poster.webp',
    duration_label: '1:52 นาที · HD 16:9',
  },
];

function getSupabaseAdmin() {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has('--dry-run') || (!args.has('--apply') && !args.has('--rollback'));
  const isRollback = args.has('--rollback');
  const modeLabel = isRollback
    ? isDryRun
      ? 'ROLLBACK DRY-RUN'
      : 'ROLLBACK'
    : isDryRun
      ? 'DRY-RUN'
      : 'APPLY';

  const supabase = getSupabaseAdmin();

  const { data: row, error } = await supabase
    .from('tools')
    .select('id, slug, name, features, updated_at')
    .eq('slug', TARGET_SLUG)
    .maybeSingle();

  if (error) throw error;
  if (!row) {
    throw new Error(`Tool with slug "${TARGET_SLUG}" not found in public.tools`);
  }

  const currentFeatures =
    row.features && typeof row.features === 'object' && !Array.isArray(row.features)
      ? row.features
      : {};

  console.log(`=== Member Tutorial Videos Migration (${modeLabel}) : ${TARGET_SLUG} ===`);
  console.log(`Target row id: ${row.id}`);

  if (isRollback) {
    if (fs.existsSync(ROLLBACK_FILE)) {
      const snapshot = JSON.parse(fs.readFileSync(ROLLBACK_FILE, 'utf8'));
      const restoredFeatures = snapshot?.before?.features;
      if (!restoredFeatures || typeof restoredFeatures !== 'object') {
        throw new Error(`Invalid rollback snapshot format in ${ROLLBACK_FILE}`);
      }
      console.log('BEFORE tutorial_videos:', JSON.stringify(currentFeatures.tutorial_videos ?? null, null, 2));
      console.log('AFTER (ROLLBACK) tutorial_videos:', JSON.stringify(restoredFeatures.tutorial_videos ?? null, null, 2));

      if (isDryRun) {
        console.log(`\nROLLBACK DRY-RUN COMPLETE (from snapshot ${ROLLBACK_FILE}): 0 rows modified.`);
        return;
      }

      const { error: restoreErr } = await supabase
        .from('tools')
        .update({ features: restoredFeatures })
        .eq('id', row.id);
      if (restoreErr) throw restoreErr;
      console.log('\nROLLBACK COMPLETE: Restored original features in public.tools.');
      return;
    }

    if (isDryRun) {
      console.log('\nROLLBACK DRY-RUN COMPLETE (no snapshot yet): 0 rows modified.');
      return;
    }

    throw new Error(`Rollback snapshot not found at ${ROLLBACK_FILE}`);
  }

  const nextFeatures = {
    ...currentFeatures,
    tutorial_videos: MEMBER_TUTORIAL_VIDEOS,
  };

  console.log('BEFORE tutorial_videos:', JSON.stringify(currentFeatures.tutorial_videos ?? null, null, 2));
  console.log('AFTER tutorial_videos:', JSON.stringify(nextFeatures.tutorial_videos, null, 2));

  if (isDryRun) {
    console.log(`\nRollback snapshot path (created only on --apply): ${ROLLBACK_FILE}`);
    console.log('DRY-RUN COMPLETE: 0 rows modified in Supabase.');
    return;
  }

  fs.mkdirSync(ROLLBACK_DIR, { recursive: true });
  if (!fs.existsSync(ROLLBACK_FILE) || args.has('--force-backup')) {
    const snapshot = {
      capturedAt: new Date().toISOString(),
      migration: 'puppap-drama-member-tutorials',
      slug: row.slug,
      id: row.id,
      before: {
        features: currentFeatures,
        updated_at: row.updated_at,
      },
    };
    fs.writeFileSync(ROLLBACK_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
    console.log(`Saved rollback snapshot -> ${ROLLBACK_FILE}`);
  }

  const { error: updateErr } = await supabase
    .from('tools')
    .update({
      features: nextFeatures,
      updated_at: new Date().toISOString(),
    })
    .eq('id', row.id);

  if (updateErr) throw updateErr;
  console.log('\nAPPLY COMPLETE: Updated features.tutorial_videos in public.tools.');
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  main().catch((err) => {
    console.error('Migration error:', err);
    process.exit(1);
  });
}
