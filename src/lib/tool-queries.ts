import { cache } from 'react';
import { supabase as supabaseAdmin } from '@/lib/supabase';
import {
  PUBLIC_TOOL_SELECT_COLUMNS,
  sanitizeToolForPublic,
  type PublicTool,
  type Tool,
} from '@/lib/sanitize-tool';

/**
 * Request-scoped React.cache() wrapper so generateMetadata() and Page Server Components
 * share a single Supabase query per HTTP request (never cached across different requests/users).
 */
export const getToolBySlug = cache(async (slug: string): Promise<Tool | null> => {
  const { data } = await supabaseAdmin
    .from('tools')
    .select(PUBLIC_TOOL_SELECT_COLUMNS)
    .eq('slug', slug)
    .maybeSingle();

  return (data as unknown as Tool) || null;
});

/**
 * Request-scoped list of all tools sanitized strictly for guest/public showcase display
 * (zero secret flow_url, password, demo_video_url, or admin-only fields).
 */
export const getAllPublicToolsForShowcase = cache(async (): Promise<PublicTool[]> => {
  const { data } = await supabaseAdmin
    .from('tools')
    .select(PUBLIC_TOOL_SELECT_COLUMNS)
    .order('sort_order', { ascending: true });

  return ((data || []) as unknown as Tool[]).map((t) =>
    sanitizeToolForPublic(t, { session: null, hasAccess: false, isTrial: false })
  );
});
