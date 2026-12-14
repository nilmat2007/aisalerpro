#!/usr/bin/env node
/**
 * 100% READ-ONLY DB-wide audit script: searches ALL public tables & text/jsonb columns
 * in Supabase for any remaining "22 บท" / "22 บทเรียน" references (tools, guide_sections,
 * guide_steps, announcements, site_settings, orders, license_keys, etc.).
 *
 * Zero writes — performs ONLY GET OpenAPI schema discovery + SELECT queries.
 *
 * Usage:
 *   node scripts/migrations/scan-db-lesson-22.mjs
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

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_KEY) {
  console.error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SERVICE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const LESSON_22_REGEX = /22\s*บท/g;
const VIDEO_22_REGEX = /22\s*วิ|0:22/g;

function scanValue(val, keyPath, matches, videoDurationHits) {
  if (typeof val === 'string') {
    if (LESSON_22_REGEX.test(val)) {
      LESSON_22_REGEX.lastIndex = 0;
      matches.push({ path: keyPath, value: val });
    }
    if (VIDEO_22_REGEX.test(val)) {
      VIDEO_22_REGEX.lastIndex = 0;
      videoDurationHits.push({ path: keyPath, value: val });
    }
    return;
  }
  if (Array.isArray(val)) {
    for (let i = 0; i < val.length; i++) {
      scanValue(val[i], `${keyPath}[${i}]`, matches, videoDurationHits);
    }
    return;
  }
  if (val && typeof val === 'object') {
    for (const [k, v] of Object.entries(val)) {
      scanValue(v, keyPath ? `${keyPath}.${k}` : k, matches, videoDurationHits);
    }
  }
}

async function discoverPublicTables() {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/`, {
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      Accept: 'application/openapi+json',
    },
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch PostgREST OpenAPI schema: HTTP ${res.status}`);
  }
  const spec = await res.json();
  const defs = spec.definitions || {};
  return Object.keys(defs).sort();
}

async function fetchAllRows(table) {
  const all = [];
  const pageSize = 1000;
  let from = 0;
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select('*')
      .range(from, from + pageSize - 1);
    if (error) {
      return { rows: all, error: error.message };
    }
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < pageSize) break;
    from += pageSize;
  }
  return { rows: all, error: null };
}

async function main() {
  const tables = await discoverPublicTables();
  console.log(`=== Read-Only DB Scan for "22 บท" across ${tables.length} public tables ===`);
  console.log(`Tables: ${tables.join(', ')}\n`);

  const report = {
    scannedAt: new Date().toISOString(),
    tableCount: tables.length,
    tablesScanned: [],
    lesson22Matches: [],
    videoDuration22Matches: [],
  };

  for (const table of tables) {
    const { rows, error } = await fetchAllRows(table);
    report.tablesScanned.push({ table, rowCount: rows.length, error });

    if (error) {
      console.log(`[SKIP] ${table}: ${error}`);
      continue;
    }

    for (const row of rows) {
      const rowMatches = [];
      const videoHits = [];
      for (const [col, val] of Object.entries(row)) {
        scanValue(val, col, rowMatches, videoHits);
      }
      for (const m of rowMatches) {
        report.lesson22Matches.push({
          table,
          rowId: row.id ?? null,
          slugOrTitle: row.slug || row.title || row.name || row.email || null,
          columnPath: m.path,
          value: m.value,
        });
      }
      for (const v of videoHits) {
        report.videoDuration22Matches.push({
          table,
          rowId: row.id ?? null,
          slugOrTitle: row.slug || row.title || row.name || null,
          columnPath: v.path,
          value: v.value,
        });
      }
    }
  }

  console.log('=== SUMMARY BY TABLE ===');
  for (const t of report.tablesScanned) {
    const count = report.lesson22Matches.filter((m) => m.table === t.table).length;
    console.log(`  - ${t.table}: ${t.rowCount} rows scanned -> ${count} match(es) for "22 บท"`);
  }

  console.log(`\n=== ALL MATCHES FOR "22 บท" (${report.lesson22Matches.length} total) ===`);
  for (const m of report.lesson22Matches) {
    console.log(
      `\n[${m.table}] id=${m.rowId} (${m.slugOrTitle || '-'}) -> ${m.columnPath}\n  FULL VALUE: ${m.value}`
    );
  }

  console.log(
    `\n=== SEPARATE CHECK: VIDEO DURATION "22 วิ / 0:22" (${report.videoDuration22Matches.length} total) ===`
  );
  for (const v of report.videoDuration22Matches) {
    console.log(`  [${v.table}] id=${v.rowId} -> ${v.columnPath}: ${v.value}`);
  }

  console.log('\nSCAN COMPLETE: 0 rows modified (read-only SELECT).');
}

main().catch((err) => {
  console.error('Scan failed:', err);
  process.exit(1);
});
