/**
 * Upload transcoded 720p Fast-Start MP4 member tutorials and 16:9 WebP posters
 * into the PRIVATE Supabase Storage bucket (`member-tutorials`), then verify:
 *   1. Public URL access is DENIED (HTTP 400/404)
 *   2. Service-role Signed URL supports HTTP 206 Partial Content Range streaming
 *
 * SAFETY:
 * - Defaults to `--dry-run` (zero writes to Supabase Storage).
 * - Requires explicit `--apply` and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`.
 * - Never embeds Google Drive URLs or secrets in source code.
 *
 * Usage:
 *   node scripts/migrations/upload-member-tutorials.mjs --dir "<local-folder>" --dry-run
 *   node scripts/migrations/upload-member-tutorials.mjs --dir "<local-folder>" --apply
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

export const PRIVATE_BUCKET = 'member-tutorials';
export const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB (Supabase standard limit)

export const DEFAULT_UPLOAD_MANIFEST = [
  {
    localFile: 'tutorial-1-720p.mp4',
    storagePath: 'puppap-drama/tutorial-1-720p.mp4',
    contentType: 'video/mp4',
    kind: 'video',
  },
  {
    localFile: 'tutorial-1-poster.webp',
    storagePath: 'puppap-drama/tutorial-1-poster.webp',
    contentType: 'image/webp',
    kind: 'poster',
  },
  {
    localFile: 'tutorial-2-720p.mp4',
    storagePath: 'puppap-drama/tutorial-2-720p.mp4',
    contentType: 'video/mp4',
    kind: 'video',
  },
  {
    localFile: 'tutorial-2-poster.webp',
    storagePath: 'puppap-drama/tutorial-2-poster.webp',
    contentType: 'image/webp',
    kind: 'poster',
  },
  {
    localFile: 'tutorial-3-720p.mp4',
    storagePath: 'puppap-drama/tutorial-3-720p.mp4',
    contentType: 'video/mp4',
    kind: 'video',
  },
  {
    localFile: 'tutorial-3-poster.webp',
    storagePath: 'puppap-drama/tutorial-3-poster.webp',
    contentType: 'image/webp',
    kind: 'poster',
  },
];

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

function getArgValue(argv, flag) {
  const idx = argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= argv.length) return '';
  return argv[idx + 1];
}

function getSupabaseAdmin() {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error('Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  }
  return {
    url,
    client: createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
  };
}

async function ensurePrivateBucket(supabase) {
  const { data: buckets, error: listErr } = await supabase.storage.listBuckets();
  if (listErr) throw listErr;

  const existing = (buckets || []).find((b) => b.id === PRIVATE_BUCKET || b.name === PRIVATE_BUCKET);
  if (!existing) {
    const { error: createErr } = await supabase.storage.createBucket(PRIVATE_BUCKET, {
      public: false,
      fileSizeLimit: MAX_FILE_SIZE_BYTES,
      allowedMimeTypes: ['video/mp4', 'image/webp'],
    });
    if (createErr) throw createErr;
    console.log(`Created private bucket "${PRIVATE_BUCKET}" (public: false).`);
    return;
  }

  if (existing.public) {
    const { error: updateErr } = await supabase.storage.updateBucket(PRIVATE_BUCKET, {
      public: false,
      fileSizeLimit: MAX_FILE_SIZE_BYTES,
      allowedMimeTypes: ['video/mp4', 'image/webp'],
    });
    if (updateErr) throw updateErr;
    console.log(`Updated bucket "${PRIVATE_BUCKET}" to public: false.`);
  } else {
    console.log(`Verified private bucket "${PRIVATE_BUCKET}" already exists (public: false).`);
  }
}

async function verifyUploadedVideo(supabaseUrl, supabase, storagePath) {
  // 1. Public URL MUST fail (private bucket)
  const publicUrl = `${supabaseUrl.replace(/\/$/, '')}/storage/v1/object/public/${PRIVATE_BUCKET}/${storagePath}`;
  const publicRes = await fetch(publicUrl, { method: 'GET' });
  if (publicRes.ok) {
    throw new Error(`SECURITY FAILURE: Public URL unexpectedly returned ${publicRes.status} for ${storagePath}`);
  }
  console.log(`  [OK] Public URL blocked with HTTP ${publicRes.status}`);

  // 2. Signed URL MUST support HTTP 206 Range streaming
  const { data: signed, error: signErr } = await supabase.storage
    .from(PRIVATE_BUCKET)
    .createSignedUrl(storagePath, 300);
  if (signErr || !signed?.signedUrl) {
    throw new Error(`Failed to create verification signed URL for ${storagePath}: ${signErr?.message}`);
  }

  const rangeRes = await fetch(signed.signedUrl, {
    method: 'GET',
    headers: { Range: 'bytes=0-1023' },
  });
  if (rangeRes.status !== 206) {
    throw new Error(`Expected HTTP 206 Partial Content for ${storagePath}, got ${rangeRes.status}`);
  }
  const contentType = rangeRes.headers.get('content-type') || '';
  console.log(`  [OK] Signed URL Range stream returned HTTP 206 (${contentType})`);
}

async function main() {
  const argv = process.argv.slice(2);
  const args = new Set(argv);
  const isDryRun = args.has('--dry-run') || !args.has('--apply');
  const dir = getArgValue(argv, '--dir');
  const onlyPrefix = getArgValue(argv, '--only');

  if (!dir) {
    throw new Error('Missing required --dir "<folder-with-transcoded-files>" argument');
  }

  const resolvedDir = path.resolve(dir);
  console.log(`=== Upload Member Tutorials (${isDryRun ? 'DRY-RUN' : 'APPLY'}) ===`);
  console.log(`Bucket: ${PRIVATE_BUCKET} (public: false)`);
  console.log(`Source Dir: ${resolvedDir}`);
  if (onlyPrefix) {
    console.log(`Filter (--only): ${onlyPrefix}`);
  }

  const manifest = onlyPrefix
    ? DEFAULT_UPLOAD_MANIFEST.filter((entry) => entry.localFile.startsWith(onlyPrefix))
    : DEFAULT_UPLOAD_MANIFEST;

  if (manifest.length === 0) {
    throw new Error(`No upload manifest entries matched --only "${onlyPrefix}"`);
  }

  const items = manifest.map((entry) => {
    const fullPath = path.join(resolvedDir, entry.localFile);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Expected file not found: ${fullPath}`);
    }
    const stat = fs.statSync(fullPath);
    if (stat.size > MAX_FILE_SIZE_BYTES) {
      throw new Error(
        `File ${entry.localFile} is ${(stat.size / (1024 * 1024)).toFixed(2)} MB which exceeds 50 MB limit`
      );
    }
    return { ...entry, fullPath, sizeBytes: stat.size };
  });

  for (const item of items) {
    console.log(
      `  - ${item.localFile} (${(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB) -> ${PRIVATE_BUCKET}/${item.storagePath}`
    );
  }

  if (isDryRun) {
    console.log('\nDRY-RUN COMPLETE: 0 files uploaded to Supabase Storage.');
    return;
  }

  const { url, client } = getSupabaseAdmin();
  await ensurePrivateBucket(client);

  for (const item of items) {
    console.log(`\nUploading ${item.localFile} -> ${PRIVATE_BUCKET}/${item.storagePath} ...`);
    const buffer = fs.readFileSync(item.fullPath);
    const { error: uploadErr } = await client.storage.from(PRIVATE_BUCKET).upload(item.storagePath, buffer, {
      contentType: item.contentType,
      upsert: true,
      cacheControl: '3600',
    });
    if (uploadErr) throw uploadErr;
    console.log(`  [OK] Uploaded ${(item.sizeBytes / (1024 * 1024)).toFixed(2)} MB`);

    if (item.kind === 'video') {
      await verifyUploadedVideo(url, client, item.storagePath);
    }
  }

  console.log('\nUPLOAD & VERIFICATION COMPLETE.');
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isCli) {
  main().catch((err) => {
    console.error('Upload error:', err);
    process.exit(1);
  });
}
