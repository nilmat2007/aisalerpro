#!/usr/bin/env node
/**
 * Reversible DB Migration: Phase 6 — Sync course lesson count from 22 -> 23 in Supabase `tools`
 * (`tiktok-ai-affiliate.name/description`, `puppap-all-in-one.name/description`).
 *
 * SAFETY:
 * - Only replaces explicit lesson patterns (`22 บทเรียน` / `22 บท`); NEVER touches video duration `(22 วิ)` / `0:22`.
 * - Defaults to `--dry-run` (read-only SELECT + diff output, zero writes).
 * - Requires explicit `--apply` to mutate Supabase, and ALWAYS saves a rollback snapshot to
 *   `scripts/migrations/rollback/phase6-lesson-count-before.json` before writing.
 * - Supports `--rollback` to restore exact original values from the snapshot JSON.
 *
 * Usage:
 *   node scripts/migrations/phase6-lesson-count-23.mjs --dry-run
 *   node scripts/migrations/phase6-lesson-count-23.mjs --apply
 *   node scripts/migrations/phase6-lesson-count-23.mjs --rollback
 */

import fs from 'node:fs';
import path from 'node:path';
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

loadEnv();

const COURSE_LESSON_COUNT = 23;
const TARGET_SLUGS = ['tiktok-ai-affiliate', 'puppap-all-in-one'];
const ROLLBACK_DIR = path.resolve(process.cwd(), 'scripts/migrations/rollback');
const ROLLBACK_FILE = path.join(ROLLBACK_DIR, 'phase6-lesson-count-before.json');

const args = new Set(process.argv.slice(2));
const mode = args.has('--rollback')
  ? 'rollback'
  : args.has('--apply')
    ? 'apply'
    : 'dry-run';

function replaceLessonCountOnly(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(/22(\s*บทเรียน)/g, `${COURSE_LESSON_COUNT}$1`)
    .replace(/22(\s*บท)(?!เรียน)/g, `${COURSE_LESSON_COUNT}$1`);
}

function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  }
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

function printFieldDiff(slug, field, beforeVal, afterVal) {
  const changed = beforeVal !== afterVal;
  console.log(`\n--- ${slug}.${field} (${changed ? 'CHANGED' : 'UNCHANGED'}) ---`);
  console.log(`  BEFORE: ${JSON.stringify(beforeVal)}`);
  console.log(`  AFTER : ${JSON.stringify(afterVal)}`);
}

async function main() {
  const supabase = getSupabaseAdmin();

  const { data: rows, error } = await supabase
    .from('tools')
    .select('id, slug, name, description, updated_at')
    .in('slug', TARGET_SLUGS)
    .order('slug', { ascending: true });

  if (error) throw error;
  if (!rows || rows.length === 0) {
    throw new Error(`No rows found in public.tools for slugs: ${TARGET_SLUGS.join(', ')}`);
  }

  console.log(`=== Phase 6 Migration (${mode.toUpperCase()}) : Lesson Count 22 -> ${COURSE_LESSON_COUNT} ===`);

  if (mode === 'dry-run') {
    let changedCount = 0;
    for (const row of rows) {
      const nextName = replaceLessonCountOnly(row.name);
      const nextDesc = replaceLessonCountOnly(row.description);
      printFieldDiff(row.slug, 'name', row.name, nextName);
      printFieldDiff(row.slug, 'description', row.description, nextDesc);
      if (nextName !== row.name || nextDesc !== row.description) changedCount++;
    }
    console.log(`\nRows that would be updated on --apply: ${changedCount}/${rows.length}`);
    console.log(`Rollback snapshot path (created only on --apply): ${ROLLBACK_FILE}`);
    console.log('DRY-RUN COMPLETE: 0 rows modified in Supabase.');
    return;
  }

  if (mode === 'apply') {
    fs.mkdirSync(ROLLBACK_DIR, { recursive: true });
    if (!fs.existsSync(ROLLBACK_FILE) || args.has('--force-backup')) {
      const snapshot = {
        capturedAt: new Date().toISOString(),
        migration: 'phase6-lesson-count-23',
        rows: rows.map((row) => ({
          id: row.id,
          slug: row.slug,
          before: {
            name: row.name,
            description: row.description,
            updated_at: row.updated_at,
          },
        })),
      };
      fs.writeFileSync(ROLLBACK_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
      console.log(`Saved rollback snapshot -> ${ROLLBACK_FILE}`);
    } else {
      console.log(`Preserving existing rollback snapshot at ${ROLLBACK_FILE} (pass --force-backup to overwrite)`);
    }

    let updated = 0;
    for (const row of rows) {
      const nextName = replaceLessonCountOnly(row.name);
      const nextDesc = replaceLessonCountOnly(row.description);
      printFieldDiff(row.slug, 'name', row.name, nextName);
      printFieldDiff(row.slug, 'description', row.description, nextDesc);
      if (nextName === row.name && nextDesc === row.description) continue;

      const { error: updateErr } = await supabase
        .from('tools')
        .update({ name: nextName, description: nextDesc })
        .eq('id', row.id);
      if (updateErr) throw updateErr;
      updated++;
    }
    console.log(`\nAPPLY COMPLETE: Updated ${updated} row(s) in public.tools.`);
    return;
  }

  if (mode === 'rollback') {
    if (!fs.existsSync(ROLLBACK_FILE)) {
      throw new Error(`Rollback snapshot not found at ${ROLLBACK_FILE}`);
    }
    const snapshot = JSON.parse(fs.readFileSync(ROLLBACK_FILE, 'utf8'));
    if (!Array.isArray(snapshot?.rows)) {
      throw new Error(`Invalid rollback snapshot format in ${ROLLBACK_FILE}`);
    }

    let restored = 0;
    for (const entry of snapshot.rows) {
      const { error: restoreErr } = await supabase
        .from('tools')
        .update({
          name: entry.before.name,
          description: entry.before.description,
        })
        .eq('id', entry.id);
      if (restoreErr) throw restoreErr;
      console.log(`Restored ${entry.slug} (${entry.id})`);
      restored++;
    }
    console.log(`\nROLLBACK COMPLETE: Restored ${restored} row(s) in public.tools.`);
  }
}

main().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
