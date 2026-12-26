import type { Metadata } from 'next'
import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import ToolGuideClient from './ToolGuideClient'
import {
  sanitizeToolForPublic,
  getToolFlowLink,
  getToolTrialFlowLink,
  getPublicTutorialVideoSummaries,
  type Tool,
} from '@/lib/sanitize-tool'
import { resolveUserToolAccess } from '@/lib/tool-access'
import { resolveMemberTutorialVideos } from '@/lib/member-tutorial-videos'
import {
  getLatestDolaRelease,
  getMemberDolaLicenseInfo,
  isDesktopLicenseTool,
} from '@/lib/dola-license'
import { getToolBySlug, getAllPublicToolsForShowcase } from '@/lib/tool-queries'
import { getSanitizedGuideSections } from '@/lib/guide-data'
import { summarizeToolMetaDescription } from '@/lib/tool-description'

export const dynamic = 'force-dynamic'

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const tool = await getToolBySlug(slug)

  if (!tool) {
    const title = 'เครื่องมือ AI | PUP PAP AI'
    const description = 'รายละเอียดและคู่มือการใช้งานเครื่องมือ AI จาก PUP PAP AI'
    return {
      title,
      description,
      openGraph: { title, description, type: 'website', url: `/tool/${slug}` },
    }
  }

  const title = `${tool.name} | PUP PAP AI`
  const description = summarizeToolMetaDescription(tool.description, tool.name, 155)

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      url: `/tool/${tool.slug}`,
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
    },
  }
}

export default async function ToolPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  if (slug === 'tiktok-ai-affiliate') {
    redirect('/course/tiktok-ai-affiliate')
  }
  if (slug === 'puppap-all-in-one') {
    redirect('/checkout/puppap-all-in-one')
  }

  const supabase = await createClient()
  const [{ data: { user } }, tool, initialAllTools] = await Promise.all([
    supabase.auth.getUser(),
    getToolBySlug(slug),
    getAllPublicToolsForShowcase(),
  ])

  if (!tool) {
    redirect('/store')
  }

  const loggedIn = !!user
  const { hasAccess, isTrial, hasFullAccess, isAdminBypass } = await resolveUserToolAccess(supabase, user, tool)

  // Block public/non-owners from viewing or buying disabled / coming-soon tools
  if ((!tool.is_active || tool.is_coming_soon) && !hasAccess) {
    redirect('/store')
  }

  const sanitizedTool = sanitizeToolForPublic(tool as unknown as Tool, {
    session: null,
    hasAccess: hasFullAccess,
    isTrial,
  })

  const isDesktopTool = isDesktopLicenseTool(tool as unknown as Tool)

  const [initialGuides, initialTutorialVideos, initialDolaLicense, initialDolaRelease] = await Promise.all([
    getSanitizedGuideSections(tool.id).catch(() => []),
    resolveMemberTutorialVideos(tool as unknown as Tool, hasFullAccess),
    hasFullAccess && isDesktopTool && user
      ? getMemberDolaLicenseInfo({
          userId: user.id,
          userEmail: user.email || '',
          toolId: tool.id,
          defaultPlan: (tool as any)?.features?.license_plan || 'lifetime',
        }).catch(() => null)
      : Promise.resolve(null),
    hasFullAccess && isDesktopTool
      ? getLatestDolaRelease().catch(() => null)
      : Promise.resolve(null),
  ])

  const lockedTutorialVideos = getPublicTutorialVideoSummaries(sanitizedTool)

  return (
    <ToolGuideClient
      slug={slug}
      hasAccess={hasAccess}
      loggedIn={loggedIn}
      userEmail={user?.email || ''}
      isTrial={isTrial}
      isAdminBypass={isAdminBypass}
      trialFlowUrl={getToolTrialFlowLink(sanitizedTool)}
      initialFlowUrl={getToolFlowLink(sanitizedTool)}
      initialTutorialVideoUrl={sanitizedTool.demo_video_url ? String(sanitizedTool.demo_video_url) : ''}
      initialTutorialVideos={initialTutorialVideos}
      lockedTutorialVideos={lockedTutorialVideos}
      initialDolaLicense={initialDolaLicense}
      initialDolaRelease={initialDolaRelease}
      initialTool={sanitizedTool}
      initialGuides={initialGuides}
      initialAllTools={initialAllTools}
    />
  )
}
