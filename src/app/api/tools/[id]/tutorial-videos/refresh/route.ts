import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { supabase as supabasePublic } from '@/lib/supabase';
import { PUBLIC_TOOL_SELECT_COLUMNS, type Tool } from '@/lib/sanitize-tool';
import { resolveUserToolAccess } from '@/lib/tool-access';
import { resolveMemberTutorialVideos } from '@/lib/member-tutorial-videos';

export const dynamic = 'force-dynamic';

const NO_STORE_HEADERS = {
  'Cache-Control': 'no-store, no-cache, must-revalidate',
};

/**
 * Re-mints short-lived Signed URLs for member-only tutorial videos when a member's
 * page session stays open past the initial 1-hour Signed URL TTL.
 */
export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json(
        { success: false, error: 'กรุณาเข้าสู่ระบบก่อนรับชมคลิปสอนใช้งาน' },
        { status: 401, headers: NO_STORE_HEADERS }
      );
    }

    const { data: tool, error: toolError } = await supabasePublic
      .from('tools')
      .select(PUBLIC_TOOL_SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle();

    if (toolError || !tool) {
      return NextResponse.json(
        { success: false, error: 'ไม่พบข้อมูลเครื่องมือนี้' },
        { status: 404, headers: NO_STORE_HEADERS }
      );
    }

    const access = await resolveUserToolAccess(supabase, user, tool as unknown as Tool);
    if (!access.hasFullAccess) {
      return NextResponse.json(
        { success: false, error: 'คุณยังไม่มีสิทธิ์รับชมคลิปสอนใช้งานของเครื่องมือนี้' },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }

    const tutorialVideos = await resolveMemberTutorialVideos(tool as unknown as Tool, true);

    return NextResponse.json(
      {
        success: true,
        tutorial_videos: tutorialVideos,
      },
      { status: 200, headers: NO_STORE_HEADERS }
    );
  } catch (err: any) {
    console.error('[tutorial-videos/refresh] Unexpected error:', err?.message);
    return NextResponse.json(
      { success: false, error: 'ไม่สามารถรีเฟรชลิงก์วิดีโอได้ชั่วคราว' },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
