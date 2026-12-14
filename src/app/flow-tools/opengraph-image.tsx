import { ImageResponse } from 'next/og';
import { getOgBrandLogoDataUri, getOgPromptFonts } from '@/lib/og-fonts';

export const runtime = 'nodejs';
export const alt = 'แคตตาล็อกเครื่องมือ Flow พร้อมใช้ | PUP PAP AI';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function FlowToolsOpenGraphImage() {
  const [fonts, logoSrc] = await Promise.all([
    getOgPromptFonts(),
    getOgBrandLogoDataUri(),
  ]);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '54px 64px',
          background: 'linear-gradient(135deg, #111318 0%, #1B1D26 55%, #27151A 100%)',
          color: '#F4F4F5',
          fontFamily: 'Prompt',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <img
              src={logoSrc}
              alt="PUP PAP AI"
              width={66}
              height={66}
              style={{
                borderRadius: '16px',
                border: '2.5px solid #F87171',
                background: '#FFFFFF',
              }}
            />
            <span style={{ fontSize: '30px', fontWeight: 700, color: '#FFFFFF' }}>
              PUP PAP AI
            </span>
          </div>
          <div
            style={{
              display: 'flex',
              padding: '10px 22px',
              borderRadius: '9999px',
              background: 'rgba(248, 113, 113, 0.18)',
              border: '2px solid #F87171',
              color: '#FECACA',
              fontSize: '20px',
              fontWeight: 700,
            }}
          >
            GOOGLE FLOW STUDIO
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div style={{ fontSize: '58px', fontWeight: 700, lineHeight: 1.16, color: '#FFFFFF' }}>
            แคตตาล็อกเครื่องมือ Flow พร้อมใช้
          </div>
          <div style={{ fontSize: '26px', fontWeight: 400, lineHeight: 1.45, color: '#D4D4D8' }}>
            รวมเครื่องมือ AI สร้างคลิปรีวิว ละครสั้น แฟชั่น แอนิเมชัน และสายพานผลิตคลิปขายของครบจบในที่เดียว
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <div
            style={{
              display: 'flex',
              padding: '12px 24px',
              borderRadius: '14px',
              background: '#DC2626',
              color: '#FFFFFF',
              fontSize: '22px',
              fontWeight: 700,
            }}
          >
            สิทธิ์ใช้งานตลอดชีพ ไม่มีรายเดือน
          </div>
          <div
            style={{
              display: 'flex',
              padding: '12px 24px',
              borderRadius: '14px',
              background: 'rgba(255,255,255,0.08)',
              border: '1.5px solid rgba(255,255,255,0.2)',
              color: '#E4E4E7',
              fontSize: '22px',
              fontWeight: 400,
            }}
          >
            puppapai.vercel.app/flow-tools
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
