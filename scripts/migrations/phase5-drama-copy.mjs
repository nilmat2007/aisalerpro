#!/usr/bin/env node
/**
 * Reversible DB Migration: Phase 5 — Customer-friendly name & structured description for `puppap-drama`.
 *
 * SAFETY:
 * - Defaults to `--dry-run` (read-only SELECT + full diff output, zero writes).
 * - `--dry-run` ALWAYS wins even if combined with `--rollback` or `--apply` (never mutates DB).
 * - Requires explicit `--apply` (without `--dry-run`) to mutate Supabase, and ALWAYS snapshots
 *   the previous values to `scripts/migrations/rollback/phase5-drama-before.json` before writing.
 * - Supports `--rollback` and `--rollback --dry-run`.
 *
 * Usage:
 *   node scripts/migrations/phase5-drama-copy.mjs --dry-run
 *   node scripts/migrations/phase5-drama-copy.mjs --rollback --dry-run
 *   node scripts/migrations/phase5-drama-copy.mjs --apply
 *   node scripts/migrations/phase5-drama-copy.mjs --rollback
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
export const ROLLBACK_DIR = path.resolve(process.cwd(), 'scripts/migrations/rollback');
export const ROLLBACK_FILE = path.join(ROLLBACK_DIR, 'phase5-drama-before.json');

export const NEW_NAME = 'PUP PAP DRAMA — สตูดิโอสร้างละครสั้น AI';
export const NEW_LEAD = 'สร้างละครสั้นแนวตั้ง 9:16 จากไอเดียของคุณ หน้าตัวละครตรงกันทุกฉาก';
export const CONFIRMED_BULLETS = [
  'ล็อกหน้าตัวละครให้ตรงกันทุกฉากด้วยโมเดลชีต 3 ช่อง',
  'วาดสตอรี่บอร์ด 4 ช่อง ไม่เสียเครดิต',
  'คุมมุมกล้องและเสียงตัวละครให้สม่ำเสมออัตโนมัติ',
  'ทำตอนต่อไปได้ต่อเนื่องด้วยปุ่ม "ทำตอนต่อไป"',
];

// [รอยืนยันจากเจ้าของ — ห้ามเผยแพร่จนกว่าเจ้าของจะระบุความหมาย ก/ข]:
// บรรทัดเรื่อง "ส่งไม้ต่อข้ามอีเมล 50 เครดิต" ถูกกันออกจากการอัปเดตโดยตั้งใจจนกว่าจะได้รับการยืนยัน
export const PENDING_UNCONFIRMED_NOTE =
  '[รอยืนยัน] บรรทัดเรื่อง "ส่งไม้ต่อข้ามอีเมล 50 เครดิต" — ยังไม่รวมในข้อความใหม่จนกว่าเจ้าของจะยืนยัน ก/ข';

export const NEW_DESCRIPTION = [NEW_LEAD, ...CONFIRMED_BULLETS.map((b) => `- ${b}`)].join('\n');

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

function printDiff(label, beforeVal, afterVal) {
  const changed = beforeVal !== afterVal;
  console.log(`\n--- ${label} (${changed ? 'CHANGED' : 'UNCHANGED'}) ---`);
  console.log('BEFORE:');
  for (const line of String(beforeVal ?? '').split('\n')) {
    console.log(`  - ${line}`);
  }
  console.log('AFTER:');
  for (const line of String(afterVal ?? '').split('\n')) {
    console.log(`  + ${line}`);
  }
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
    .select('id, slug, name, description, updated_at')
    .eq('slug', TARGET_SLUG)
    .maybeSingle();

  if (error) throw error;
  if (!row) {
    throw new Error(`Tool with slug "${TARGET_SLUG}" not found in public.tools`);
  }

  console.log(`=== Phase 5 Migration (${modeLabel}) : ${TARGET_SLUG} ===`);
  console.log(`Target row id: ${row.id}`);
  console.log(`Note: ${PENDING_UNCONFIRMED_NOTE}`);

  if (isRollback) {
    if (fs.existsSync(ROLLBACK_FILE)) {
      const snapshot = JSON.parse(fs.readFileSync(ROLLBACK_FILE, 'utf8'));
      if (!snapshot?.before || typeof snapshot.before.name !== 'string') {
        throw new Error(`Invalid rollback snapshot format in ${ROLLBACK_FILE}`);
      }
      printDiff('tools.name (ROLLBACK)', row.name, snapshot.before.name);
      printDiff('tools.description (ROLLBACK)', row.description, snapshot.before.description);

      if (isDryRun) {
        console.log(`\nROLLBACK DRY-RUN COMPLETE (from snapshot ${ROLLBACK_FILE}): 0 rows modified in Supabase.`);
        return;
      }

      const { error: restoreErr } = await supabase
        .from('tools')
        .update({
          name: snapshot.before.name,
          description: snapshot.before.description,
        })
        .eq('id', row.id);

      if (restoreErr) throw restoreErr;
      console.log('\nROLLBACK COMPLETE: Restored original values in public.tools.');
      return;
    }

    if (isDryRun) {
      console.log(
        `\nSnapshot not yet created (${ROLLBACK_FILE}) because --apply has not been run. Simulating rollback from post-apply state back to current DB row:`
      );
      printDiff('tools.name (SIMULATED ROLLBACK)', NEW_NAME, row.name);
      printDiff('tools.description (SIMULATED ROLLBACK)', NEW_DESCRIPTION, row.description);
      console.log('\nROLLBACK DRY-RUN COMPLETE: 0 rows modified in Supabase.');
      return;
    }

    throw new Error(`Rollback snapshot not found at ${ROLLBACK_FILE}`);
  }

  if (isDryRun) {
    printDiff('tools.name', row.name, NEW_NAME);
    printDiff('tools.description', row.description, NEW_DESCRIPTION);
    console.log(`\nRollback snapshot path (created only on --apply): ${ROLLBACK_FILE}`);
    console.log('DRY-RUN COMPLETE: 0 rows modified in Supabase.');
    return;
  }

  // --apply (without --dry-run)
  fs.mkdirSync(ROLLBACK_DIR, { recursive: true });
  if (!fs.existsSync(ROLLBACK_FILE) || args.has('--force-backup')) {
    const snapshot = {
      capturedAt: new Date().toISOString(),
      migration: 'phase5-drama-copy',
      slug: row.slug,
      id: row.id,
      before: {
        name: row.name,
        description: row.description,
        updated_at: row.updated_at,
      },
    };
    fs.writeFileSync(ROLLBACK_FILE, JSON.stringify(snapshot, null, 2), 'utf8');
    console.log(`Saved rollback snapshot -> ${ROLLBACK_FILE}`);
  } else {
    console.log(`Preserving existing rollback snapshot at ${ROLLBACK_FILE} (pass --force-backup to overwrite)`);
  }

  const { error: updateErr } = await supabase
    .from('tools')
    .update({
      name: NEW_NAME,
      description: NEW_DESCRIPTION,
    })
    .eq('id', row.id);

  if (updateErr) throw updateErr;
  printDiff('tools.name', row.name, NEW_NAME);
  printDiff('tools.description', row.description, NEW_DESCRIPTION);
  console.log('\nAPPLY COMPLETE: Updated 1 row in public.tools.');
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
