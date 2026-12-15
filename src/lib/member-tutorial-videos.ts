import type { SupabaseClient } from '@supabase/supabase-js';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type {
  RawTutorialVideo,
  ResolvedMemberTutorialVideo,
  Tool,
} from '@/lib/sanitize-tool';

export const MEMBER_TUTORIAL_BUCKET = 'member-tutorials';
export const MEMBER_TUTORIAL_SIGNED_URL_TTL_SECONDS = 3600; // 1 hour

/**
 * Server-only helper that mints short-lived Supabase Storage Signed URLs for
 * member-only tutorial videos stored in private buckets.
 *
 * Fail-closed: returns `[]` whenever `hasFullAccess` is false, no videos are
 * configured, or the service-role Storage client is unavailable.
 */
export async function resolveMemberTutorialVideos(
  tool: Pick<Tool, 'id' | 'slug' | 'features'> | null | undefined,
  hasFullAccess: boolean,
  options?: {
    adminClient?: Pick<SupabaseClient, 'storage'>;
    expiresInSeconds?: number;
  }
): Promise<ResolvedMemberTutorialVideo[]> {
  if (!hasFullAccess || !tool) {
    return [];
  }

  const rawList =
    tool.features &&
    typeof tool.features === 'object' &&
    !Array.isArray(tool.features) &&
    Array.isArray((tool.features as Record<string, any>).tutorial_videos)
      ? ((tool.features as Record<string, any>).tutorial_videos as RawTutorialVideo[])
      : [];

  const validVideos = rawList.filter(
    (item): item is RawTutorialVideo =>
      Boolean(item && typeof item === 'object' && typeof item.storage_path === 'string' && item.storage_path.trim())
  );

  if (validVideos.length === 0) {
    return [];
  }

  let storageClient: Pick<SupabaseClient, 'storage'> | null = options?.adminClient ?? null;
  if (!storageClient) {
    try {
      storageClient = getSupabaseAdmin();
    } catch (err: any) {
      console.warn('[member-tutorial-videos] Admin storage client unavailable:', err?.message);
      return [];
    }
  }

  if (!storageClient?.storage || typeof storageClient.storage.from !== 'function') {
    return [];
  }

  const ttl = options?.expiresInSeconds ?? MEMBER_TUTORIAL_SIGNED_URL_TTL_SECONDS;
  const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();

  // Group object paths by bucket so we sign everything in 1 roundtrip per bucket
  const bucketPaths = new Map<string, Set<string>>();
  for (const video of validVideos) {
    const bucket = (video.storage_bucket || MEMBER_TUTORIAL_BUCKET).trim() || MEMBER_TUTORIAL_BUCKET;
    if (!bucketPaths.has(bucket)) {
      bucketPaths.set(bucket, new Set<string>());
    }
    const set = bucketPaths.get(bucket)!;
    set.add(video.storage_path!.trim());
    if (typeof video.poster_path === 'string' && video.poster_path.trim()) {
      set.add(video.poster_path.trim());
    }
  }

  const signedUrlByBucketAndPath = new Map<string, string>();

  await Promise.all(
    Array.from(bucketPaths.entries()).map(async ([bucket, pathSet]) => {
      const paths = Array.from(pathSet);
      try {
        const { data, error } = await storageClient!.storage
          .from(bucket)
          .createSignedUrls(paths, ttl);

        if (error || !Array.isArray(data)) {
          console.error('[member-tutorial-videos] createSignedUrls failed:', {
            bucket,
            toolSlug: tool.slug,
            error: error?.message || 'Empty response',
          });
          return;
        }

        for (let i = 0; i < data.length; i += 1) {
          const entry = data[i] as any;
          const objectPath = entry?.path || paths[i];
          const signedUrl = entry?.signedUrl || entry?.signedURL;
          if (objectPath && signedUrl && !entry?.error) {
            signedUrlByBucketAndPath.set(`${bucket}:${objectPath}`, String(signedUrl));
          }
        }
      } catch (err: any) {
        console.error('[member-tutorial-videos] Unexpected storage signing error:', {
          bucket,
          toolSlug: tool.slug,
          message: err?.message,
        });
      }
    })
  );

  const resolved: ResolvedMemberTutorialVideo[] = [];

  for (let idx = 0; idx < validVideos.length; idx += 1) {
    const item = validVideos[idx];
    const bucket = (item.storage_bucket || MEMBER_TUTORIAL_BUCKET).trim() || MEMBER_TUTORIAL_BUCKET;
    const videoPath = item.storage_path!.trim();
    const videoUrl = signedUrlByBucketAndPath.get(`${bucket}:${videoPath}`);
    if (!videoUrl) continue;

    const posterPath = typeof item.poster_path === 'string' ? item.poster_path.trim() : '';
    const posterUrl = posterPath
      ? signedUrlByBucketAndPath.get(`${bucket}:${posterPath}`)
      : undefined;

    resolved.push({
      id: String(item.id || `tutorial-${idx + 1}`),
      title: String(item.title || `คลิปที่ ${idx + 1}`),
      ...(item.description ? { description: String(item.description) } : {}),
      ...(item.duration_label ? { durationLabel: String(item.duration_label) } : {}),
      videoUrl,
      ...(posterUrl ? { posterUrl } : {}),
      expiresAt,
    });
  }

  return resolved;
}
