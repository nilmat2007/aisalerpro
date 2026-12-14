import { NextResponse } from 'next/server';
import { supabase } from '@/lib/supabase';
import { requireAdmin } from '@/lib/auth/require-admin';
import {
  GUIDE_SECTION_COLUMNS,
  getSanitizedGuideSections,
} from '@/lib/guide-data';

export async function GET(request: Request, { params }: { params: Promise<{ toolId: string }> }) {
  const resolvedParams = await params;

  try {
    const result = await getSanitizedGuideSections(resolvedParams.toolId);
    return NextResponse.json(result);
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Failed to load guides' }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: { params: Promise<{ toolId: string }> }) {
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const resolvedParams = await params;
    const body = await request.json();
    
    const { data, error } = await supabase
      .from('guide_sections')
      .insert({ ...body, tool_id: resolvedParams.toolId })
      .select(GUIDE_SECTION_COLUMNS)
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
