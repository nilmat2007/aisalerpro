import { ImageResponse } from 'next/og';
import { getOgBrandLogoDataUri, getOgPromptFonts } from '@/lib/og-fonts';
import { COURSE_LESSON_COUNT } from '@/lib/all-in-one-pricing';

export const runtime = 'nodejs';
export const alt = 'PUP PAP AI | คิดปุ๊บ คลิปปั๊บ ขายได้ทุกแพลตฟอร์ม';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function HomeOpenGraphImage() {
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
          background: 'linear-gradient(135deg, #0F0F12 0%, #1E1316 55%, #2D1114 100%)',
          color: '#F4F4F5',
          fontFamily: 'Prompt',
        }}
      >
        {/* Top brand bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '18px' }}>
            <img
              src={logoSrc}
              alt="PUP PAP AI"
              width={72}
              height={72}
              style={{
                borderRadius: '18px',
                border: '3px solid #F87171',
                background: '#FFFFFF',
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '32px', fontWeight: 700, color: '#FFFFFF' }}>
                PUP PAP AI
              </span>
              <span style={{ fontSize: '18px', fontWeight: 400, color: '#F87171' }}>
                puppapai.vercel.app
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              padding: '10px 22px',
              borderRadius: '9999px',
              background: 'rgba(248, 113, 113, 0.16)',
              border: '2px solid #F87171',
              color: '#FECACA',
              fontSize: '20px',
              fontWeight: 700,
            }}
          >
            สตูดิโอสร้างคลิป AI ครบวงจร
          </div>
        </div>

        {/* Center headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
          <div
            style={{
              fontSize: '58px',
              fontWeight: 700,
              lineHeight: 1.18,
              color: '#FFFFFF',
            }}
          >
            คิดปุ๊บ คลิปปั๊บ ขายได้ทุกแพลตฟอร์ม
          </div>
          <div
            style={{
              display: 'flex',
              fontSize: '26px',
              fontWeight: 400,
              lineHeight: 1.45,
              color: '#D4D4D8',
            }}
          >
            {`คอร์สนายหน้า TikTok AI ครบ ${COURSE_LESSON_COUNT} บทเรียน + คลังเครื่องมือ Google Flow พร้อมใช้`}
          </div>
        </div>

        {/* Bottom offer strip */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: '14px' }}>
            <div
              style={{
                display: 'flex',
                padding: '12px 24px',
                borderRadius: '16px',
                background: '#DC2626',
                color: '#FFFFFF',
                fontSize: '24px',
                fontWeight: 700,
              }}
            >
              คอร์ส AI ปักตะกร้า ฿159
            </div>
            <div
              style={{
                display: 'flex',
                padding: '12px 24px',
                borderRadius: '16px',
                background: 'rgba(250, 204, 21, 0.16)',
                border: '2px solid #FACC15',
                color: '#FDE047',
                fontSize: '22px',
                fontWeight: 700,
              }}
            >
              แถมฟรี 2 เครื่องมือ AI (฿598)
            </div>
          </div>

          <div style={{ fontSize: '20px', color: '#A1A1AA', fontWeight: 400 }}>
            TikTok • Reels • Shopee VDO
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
