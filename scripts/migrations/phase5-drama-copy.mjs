#!/usr/bin/env node
/**
 * Reversible DB Migration: Phase 5 — Customer-friendly name & structured description for `puppap-drama`.
 *
 * SAFETY:
 * - Defaults to `--dry-run` (read-only SELECT + diff output, zero writes).
 * - Requires explicit `--apply` to mutate Supabase, and ALWAYS snapshots the previous values
 *   to `scripts/migrations/rollback/phase5-drama-before.json` before writing.
 * - Supports `--rollback` to restore the exact original values from the rollback JSON.
 *
 * Usage:
 *   node scripts/migrations/phase5-drama-copy.mjs --dry-run
 *   node scripts/migrations/phase5-drama-copy.mjs --apply
 *   node scripts/migrations/phase5-drama-copy.mjs --rollback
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

const TARGET_SLUG = 'puppap-drama';
const ROLLBACK_DIR = path.resolve(process.cwd(), 'scripts/migrations/rollback');
const ROLLBACK_FILE = path.join(ROLLBACK_DIR, 'phase5-drama-before.json');

const NEW_NAME = 'PUP PAP DRAMA — สตูดิโอสร้างละครสั้น AI';
const NEW_LEAD = 'สร้างละครสั้นแนวตั้ง 9:16 จากไอเดียของคุณ หน้าตัวละครตรงกันทุกฉาก';
const CONFIRMED_BULLETS = [
  'ล็อกหน้าตัวละครให้ตรงกันทุกฉากด้วยโมเดลชีต 3 ช่อง',
  'วาดสตอรี่บอร์ด 4 ช่อง ไม่เสียเครดิต',
  'คุมมุมกล้องและเสียงตัวละครให้สม่ำเสมออัตโนมัติ',
  'ทำตอนต่อไปได้ต่อเนื่องด้วยปุ่ม "ทำตอนต่อไป"',
];

// [รอยืนยันจากเจ้าของ — ห้ามเผยแพร่จนกว่าเจ้าของจะระบุความหมาย ก/ข]:
// บรรทัดเรื่อง "ส่งไม้ต่อข้ามอีเมล 50 เครดิต" ถูกกันออกจากการอัปเดตโดยตั้งใจจนกว่าจะได้รับการยืนยัน
const PENDING_UNCONFIRMED_NOTE =
  '[รอยืนยัน] บรรทัดเรื่อง "ส่งไม้ต่อข้ามอีเมล 50 เครดิต" — ยังไม่รวมในข้อความใหม่จนกว่าเจ้าของจะยืนยัน ก/ข';

const NEW_DESCRIPTION = [NEW_LEAD, ...CONFIRMED_BULLETS.map((b) => `- ${b}`)].join('\n');

const args = new Set(process.argv.slice(2));
const mode = args.has('--rollback')
  ? 'rollback'
  : args.has('--apply')
    ? 'apply'
    : 'dry-run';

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

function printDiff(label, beforeVal, afterVal) {
  console.log(`\n--- ${label} ---`);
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

  console.log(`=== Phase 5 Migration (${mode.toUpperCase()}) : ${TARGET_SLUG} ===`);
  console.log(`Target row id: ${row.id}`);
  console.log(`Note: ${PENDING_UNCONFIRMED_NOTE}`);

  if (mode === 'dry-run') {
    printDiff('tools.name', row.name, NEW_NAME);
    printDiff('tools.description', row.description, NEW_DESCRIPTION);
    console.log(`\nRollback snapshot path (created only on --apply): ${ROLLBACK_FILE}`);
    console.log('DRY-RUN COMPLETE: 0 rows modified in Supabase.');
    return;
  }

  if (mode === 'apply') {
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
    return;
  }

  if (mode === 'rollback') {
    if (!fs.existsSync(ROLLBACK_FILE)) {
      throw new Error(`Rollback snapshot not found at ${ROLLBACK_FILE}`);
    }
    const snapshot = JSON.parse(fs.readFileSync(ROLLBACK_FILE, 'utf8'));
    if (!snapshot?.before || typeof snapshot.before.name !== 'string') {
      throw new Error(`Invalid rollback snapshot format in ${ROLLBACK_FILE}`);
    }

    const { error: restoreErr } = await supabase
      .from('tools')
      .update({
        name: snapshot.before.name,
        description: snapshot.before.description,
      })
      .eq('id', row.id);

    if (restoreErr) throw restoreErr;
    printDiff('tools.name (ROLLBACK)', row.name, snapshot.before.name);
    printDiff('tools.description (ROLLBACK)', row.description, snapshot.before.description);
    console.log('\nROLLBACK COMPLETE: Restored original values in public.tools.');
  }
}

main().catch((err) => {
  console.error('Migration error:', err);
  process.exit(1);
});
