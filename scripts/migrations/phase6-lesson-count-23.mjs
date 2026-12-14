#!/usr/bin/env node
/**
 * Reversible DB Migration: Phase 6 — Sync course lesson count from 22 -> 23 in Supabase `tools`
 * (`tiktok-ai-affiliate.name/description`, `puppap-all-in-one.name/description/features.highlights`).
 *
 * SAFETY:
 * - Only replaces explicit lesson patterns (`22 บทเรียน` / `22 บท`); NEVER touches video duration `(22 วิ)` / `0:22`.
 * - Idempotent: re-running after apply yields 0 changes.
 * - Defaults to `--dry-run` (read-only SELECT + full untruncated diff output, zero writes).
 * - `--dry-run` ALWAYS wins even if combined with `--rollback` or `--apply` (never mutates DB).
 * - Requires explicit `--apply` (without `--dry-run`) to mutate Supabase, and ALWAYS saves a rollback
 *   snapshot to `scripts/migrations/rollback/phase6-lesson-count-before.json` before writing.
 * - Supports `--rollback` and `--rollback --dry-run`.
 *
 * Usage:
 *   node scripts/migrations/phase6-lesson-count-23.mjs --dry-run
 *   node scripts/migrations/phase6-lesson-count-23.mjs --rollback --dry-run
 *   node scripts/migrations/phase6-lesson-count-23.mjs --apply
 *   node scripts/migrations/phase6-lesson-count-23.mjs --rollback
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

export const COURSE_LESSON_COUNT = 23;
export const TARGET_SLUGS = ['tiktok-ai-affiliate', 'puppap-all-in-one'];
export const ROLLBACK_DIR = path.resolve(process.cwd(), 'scripts/migrations/rollback');
export const ROLLBACK_FILE = path.join(ROLLBACK_DIR, 'phase6-lesson-count-before.json');

export function replaceLessonCountOnly(value) {
  if (typeof value !== 'string') return value;
  return value
    .replace(/22(\s*บทเรียน)/g, `${COURSE_LESSON_COUNT}$1`)
    .replace(/22(\s*บท)(?!เรียน)/g, `${COURSE_LESSON_COUNT}$1`);
}

function replaceHighlightsOnly(features) {
  if (!features || typeof features !== 'object' || Array.isArray(features)) {
    return { nextFeatures: features, highlightsChanged: false, beforeHighlights: null, afterHighlights: null };
  }
  if (!Array.isArray(features.highlights)) {
    return { nextFeatures: features, highlightsChanged: false, beforeHighlights: null, afterHighlights: null };
  }
  const beforeHighlights = features.highlights;
  const afterHighlights = beforeHighlights.map((item) =>
    typeof item === 'string' ? replaceLessonCountOnly(item) : item
  );
  const highlightsChanged = JSON.stringify(beforeHighlights) !== JSON.stringify(afterHighlights);
  const nextFeatures = highlightsChanged
    ? { ...features, highlights: afterHighlights }
    : features;
  return { nextFeatures, highlightsChanged, beforeHighlights, afterHighlights };
}

export function computePhase6RowUpdate(row) {
  const nextName = replaceLessonCountOnly(row.name);
  const nextDescription = replaceLessonCountOnly(row.description);
  const { nextFeatures, highlightsChanged, beforeHighlights, afterHighlights } =
    replaceHighlightsOnly(row.features);

  const nameChanged = nextName !== row.name;
  const descriptionChanged = nextDescription !== row.description;

  return {
    id: row.id,
    slug: row.slug,
    nameChanged,
    descriptionChanged,
    highlightsChanged,
    changed: nameChanged || descriptionChanged || highlightsChanged,
    before: {
      name: row.name,
      description: row.description,
      features: row.features ?? null,
      highlights: beforeHighlights,
    },
    after: {
      name: nextName,
      description: nextDescription,
      features: nextFeatures ?? null,
      highlights: afterHighlights,
    },
  };
}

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

function printFullFieldDiff(slug, field, beforeVal, afterVal) {
  const beforeStr =
    typeof beforeVal === 'string' ? beforeVal : JSON.stringify(beforeVal ?? null);
  const afterStr =
    typeof afterVal === 'string' ? afterVal : JSON.stringify(afterVal ?? null);
  const changed = beforeStr !== afterStr;
  console.log(`\n--- ${slug}.${field} (${changed ? 'CHANGED' : 'UNCHANGED'}) ---`);
  console.log(`  BEFORE: ${beforeStr}`);
  console.log(`  AFTER : ${afterStr}`);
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

  const { data: rows, error } = await supabase
    .from('tools')
    .select('id, slug, name, description, features, updated_at')
    .in('slug', TARGET_SLUGS)
    .order('slug', { ascending: true });

  if (error) throw error;
  if (!rows || rows.length === 0) {
    throw new Error(`No rows found in public.tools for slugs: ${TARGET_SLUGS.join(', ')}`);
  }

  console.log(`=== Phase 6 Migration (${modeLabel}) : Lesson Count 22 -> ${COURSE_LESSON_COUNT} ===`);

  if (isRollback) {
    if (fs.existsSync(ROLLBACK_FILE)) {
      const snapshot = JSON.parse(fs.readFileSync(ROLLBACK_FILE, 'utf8'));
      if (!Array.isArray(snapshot?.rows)) {
        throw new Error(`Invalid rollback snapshot format in ${ROLLBACK_FILE}`);
      }
      const rowById = new Map(rows.map((r) => [r.id, r]));
      let wouldRestore = 0;
      for (const entry of snapshot.rows) {
        const current = rowById.get(entry.id);
        printFullFieldDiff(entry.slug, 'name (ROLLBACK)', current?.name, entry.before.name);
        printFullFieldDiff(
          entry.slug,
          'description (ROLLBACK)',
          current?.description,
          entry.before.description
        );
        if (entry.before.features?.highlights || current?.features?.highlights) {
          printFullFieldDiff(
            entry.slug,
            'features.highlights (ROLLBACK)',
            current?.features?.highlights ?? null,
            entry.before.features?.highlights ?? null
          );
        }
        if (
          current?.name !== entry.before.name ||
          current?.description !== entry.before.description ||
          JSON.stringify(current?.features ?? null) !== JSON.stringify(entry.before.features ?? null)
        ) {
          wouldRestore++;
        }
      }

      if (isDryRun) {
        console.log(
          `\nRows that would be restored on --rollback: ${wouldRestore}/${snapshot.rows.length}`
        );
        console.log('ROLLBACK DRY-RUN COMPLETE: 0 rows modified in Supabase.');
        return;
      }

      let restored = 0;
      for (const entry of snapshot.rows) {
        const payload = {
          name: entry.before.name,
          description: entry.before.description,
        };
        if (entry.before.features !== undefined) {
          payload.features = entry.before.features;
        }
        const { error: restoreErr } = await supabase
          .from('tools')
          .update(payload)
          .eq('id', entry.id);
        if (restoreErr) throw restoreErr;
        restored++;
      }
      console.log(`\nROLLBACK COMPLETE: Restored ${restored} row(s) in public.tools.`);
      return;
    }

    if (isDryRun) {
      console.log(
        `\nSnapshot not yet created (${ROLLBACK_FILE}) because --apply has not been run. Simulating rollback from post-apply state back to current DB rows:`
      );
      let simulatedRestore = 0;
      for (const row of rows) {
        const plan = computePhase6RowUpdate(row);
        printFullFieldDiff(row.slug, 'name (SIMULATED ROLLBACK)', plan.after.name, plan.before.name);
        printFullFieldDiff(
          row.slug,
          'description (SIMULATED ROLLBACK)',
          plan.after.description,
          plan.before.description
        );
        if (plan.before.highlights || plan.after.highlights) {
          printFullFieldDiff(
            row.slug,
            'features.highlights (SIMULATED ROLLBACK)',
            plan.after.highlights,
            plan.before.highlights
          );
        }
        if (plan.changed) simulatedRestore++;
      }
      console.log(
        `\nSimulated rows restored on --rollback: ${simulatedRestore}/${rows.length}`
      );
      console.log('ROLLBACK DRY-RUN COMPLETE: 0 rows modified in Supabase.');
      return;
    }

    throw new Error(`Rollback snapshot not found at ${ROLLBACK_FILE}`);
  }

  if (isDryRun) {
    let changedCount = 0;
    let secondPassChanges = 0;
    for (const row of rows) {
      const firstPass = computePhase6RowUpdate(row);
      const secondPass = computePhase6RowUpdate({
        ...row,
        name: firstPass.after.name,
        description: firstPass.after.description,
        features: firstPass.after.features,
      });
      printFullFieldDiff(row.slug, 'name', firstPass.before.name, firstPass.after.name);
      printFullFieldDiff(
        row.slug,
        'description',
        firstPass.before.description,
        firstPass.after.description
      );
      if (firstPass.before.highlights || firstPass.after.highlights) {
        printFullFieldDiff(
          row.slug,
          'features.highlights',
          firstPass.before.highlights,
          firstPass.after.highlights
        );
      }
      if (firstPass.changed) changedCount++;
      if (secondPass.changed) secondPassChanges++;
    }
    console.log(`\nRows that would be updated on --apply: ${changedCount}/${rows.length}`);
    console.log(
      `Idempotency check (2nd pass changes): ${secondPassChanges} (${secondPassChanges === 0 ? 'IDEMPOTENT OK' : 'NOT IDEMPOTENT'})`
    );
    console.log(`Rollback snapshot path (created only on --apply): ${ROLLBACK_FILE}`);
    console.log('DRY-RUN COMPLETE: 0 rows modified in Supabase.');
    return;
  }

  // --apply (without --dry-run)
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
          features: row.features ?? null,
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
    const plan = computePhase6RowUpdate(row);
    printFullFieldDiff(row.slug, 'name', plan.before.name, plan.after.name);
    printFullFieldDiff(row.slug, 'description', plan.before.description, plan.after.description);
    if (plan.before.highlights || plan.after.highlights) {
      printFullFieldDiff(
        row.slug,
        'features.highlights',
        plan.before.highlights,
        plan.after.highlights
      );
    }
    if (!plan.changed) continue;

    const payload = {
      name: plan.after.name,
      description: plan.after.description,
    };
    if (plan.highlightsChanged) {
      payload.features = plan.after.features;
    }

    const { error: updateErr } = await supabase
      .from('tools')
      .update(payload)
      .eq('id', row.id);
    if (updateErr) throw updateErr;
    updated++;
  }
  console.log(`\nAPPLY COMPLETE: Updated ${updated} row(s) in public.tools.`);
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
