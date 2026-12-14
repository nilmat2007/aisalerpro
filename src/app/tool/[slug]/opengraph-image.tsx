import { ImageResponse } from 'next/og';
import { getToolBySlug } from '@/lib/tool-queries';
import { getPriceInfo } from '@/lib/price-utils';
import { getOgBrandLogoDataUri, getOgPromptFonts } from '@/lib/og-fonts';

export const runtime = 'nodejs';
export const alt = 'เครื่องมือ AI พร้อมใช้ | PUP PAP AI';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

function extractLeadLine(description?: string | null): string {
  const raw = String(description || '').trim();
  if (!raw) return 'เครื่องมือ AI สร้างวิดีโออัตโนมัติ พร้อมคู่มือใช้งานทีละขั้นตอน';
  const firstLine = raw.split(/\r?\n/)[0].replace(/^[-•✓✔*]\s*/, '').trim();
  const compact = firstLine.split(/\s+[+•|]\s+/)[0].trim() || firstLine;
  return compact.length > 120 ? `${compact.slice(0, 117)}...` : compact;
}

export default async function ToolOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const [tool, fonts, logoSrc] = await Promise.all([
    getToolBySlug(slug),
    getOgPromptFonts(),
    getOgBrandLogoDataUri(),
  ]);

  const title = tool?.name || 'เครื่องมือ AI | PUP PAP AI';
  const lead = extractLeadLine(tool?.description);
  const priceInfo = tool ? getPriceInfo(tool.price, tool.features) : null;
  const versionLabel = tool?.version ? `เวอร์ชัน ${tool.version}` : 'Google Flow Tool';

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '52px 64px',
          background: 'linear-gradient(135deg, #0F0F12 0%, #1B1620 55%, #2B1317 100%)',
          color: '#F4F4F5',
          fontFamily: 'Prompt',
        }}
      >
        {/* Top brand + version */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <img
              src={logoSrc}
              alt="PUP PAP AI"
              width={64}
              height={64}
              style={{
                borderRadius: '16px',
                border: '2.5px solid #F87171',
                background: '#FFFFFF',
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '26px', fontWeight: 700, color: '#FFFFFF' }}>
                PUP PAP AI
              </span>
              <span style={{ fontSize: '17px', fontWeight: 400, color: '#A1A1AA' }}>
                เครื่องมือ AI พร้อมใช้งานและคู่มือครบขั้นตอน
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '9px 22px',
              borderRadius: '9999px',
              background: 'rgba(248, 113, 113, 0.18)',
              border: '2px solid #F87171',
              color: '#FECACA',
              fontSize: '20px',
              fontWeight: 700,
            }}
          >
            {versionLabel}
          </div>
        </div>

        {/* Center title & summary */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div
            style={{
              fontSize: title.length > 36 ? '44px' : '54px',
              fontWeight: 700,
              lineHeight: 1.18,
              color: '#FFFFFF',
            }}
          >
            {title}
          </div>
          <div
            style={{
              fontSize: '25px',
              fontWeight: 400,
              lineHeight: 1.45,
              color: '#D4D4D8',
            }}
          >
            {lead}
          </div>
        </div>

        {/* Bottom price & guarantee bar */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '20px 28px',
            borderRadius: '20px',
            background: 'rgba(255,255,255,0.06)',
            border: '2px solid rgba(248, 113, 113, 0.45)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '14px' }}>
            {priceInfo?.hasPrice ? (
              <>
                <span style={{ fontSize: '20px', fontWeight: 400, color: '#A1A1AA' }}>
                  ซื้อขาดครั้งเดียว
                </span>
                <span style={{ fontSize: '46px', fontWeight: 700, color: '#F87171' }}>
                  {`฿${priceInfo.formattedPrice}`}
                </span>
              </>
            ) : (
              <span style={{ fontSize: '34px', fontWeight: 700, color: '#F87171' }}>
                ใช้งานได้ทันทีบน Google Flow
              </span>
            )}
          </div>

          <div style={{ fontSize: '20px', fontWeight: 700, color: '#FDE047' }}>
            อัปเดตฟรีตลอดชีพ • ไม่มีรายเดือน
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts,
    }
  );
}
