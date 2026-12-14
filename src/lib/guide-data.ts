import { supabase } from '@/lib/supabase';

export const GUIDE_SECTION_COLUMNS =
  'id, tool_id, title, icon, description, sort_order, style_variant, created_at, updated_at';

export const GUIDE_STEP_COLUMNS =
  'id, section_id, step_number, label, title, content, sub_items, image_urls, image_caption, highlight_style, code_block, sort_order, created_at, updated_at';

export function sanitizeGuideStep<T extends { code_block?: string | null }>(step: T): T {
  if (
    typeof step.code_block === 'string' &&
    (step.code_block.includes('flow.google.com') || step.code_block.includes('labs.google'))
  ) {
    return { ...step, code_block: 'LOCKED_FLOW_LINK' };
  }
  return step;
}

export async function getSanitizedGuideSections(toolId: string) {
  const { data: sections, error: sectionsError } = await supabase
    .from('guide_sections')
    .select(GUIDE_SECTION_COLUMNS)
    .eq('tool_id', toolId)
    .order('sort_order', { ascending: true });

  if (sectionsError) {
    throw new Error(sectionsError.message);
  }

  if (!sections || sections.length === 0) {
    return [];
  }

  const sectionIds = sections.map((s) => s.id);
  const { data: steps, error: stepsError } = await supabase
    .from('guide_steps')
    .select(GUIDE_STEP_COLUMNS)
    .in('section_id', sectionIds)
    .order('sort_order', { ascending: true });

  if (stepsError) {
    throw new Error(stepsError.message);
  }

  return sections.map((section) => ({
    ...section,
    steps: (steps?.filter((step) => step.section_id === section.id) || []).map((step) =>
      sanitizeGuideStep(step)
    ),
  }));
}
