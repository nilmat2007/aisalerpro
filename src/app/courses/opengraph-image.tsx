import { ImageResponse } from 'next/og';
import { getOgBrandLogoDataUri, getOgPromptFonts } from '@/lib/og-fonts';
import { COURSE_LESSON_COUNT } from '@/lib/all-in-one-pricing';

export const runtime = 'nodejs';
export const alt = `คอร์สนายหน้า TikTok ด้วย AI ปักตะกร้า ครบ ${COURSE_LESSON_COUNT} บทเรียน | PUP PAP AI`;
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

export default async function CoursesOpenGraphImage() {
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
          padding: '52px 64px',
          background: 'linear-gradient(135deg, #EDE6D6 0%, #F7F2E7 55%, #FCE8E6 100%)',
          color: '#1C1917',
          fontFamily: 'Prompt',
        }}
      >
        {/* Top bar */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
            <img
              src={logoSrc}
              alt="PUP PAP AI"
              width={64}
              height={64}
              style={{
                borderRadius: '16px',
                border: '2.5px solid #1C1917',
                background: '#FFFFFF',
              }}
            />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <span style={{ fontSize: '28px', fontWeight: 700, color: '#1C1917' }}>
                PUP PAP AI
              </span>
              <span style={{ fontSize: '18px', fontWeight: 700, color: '#A82D24' }}>
                คอร์สเรียนวิดีโอแนวนอน 16:9
              </span>
            </div>
          </div>

          <div
            style={{
              display: 'flex',
              padding: '10px 24px',
              borderRadius: '9999px',
              background: '#A82D24',
              color: '#FFFFFF',
              fontSize: '24px',
              fontWeight: 700,
            }}
          >
            {`ครบ ${COURSE_LESSON_COUNT} บทเรียนเต็ม`}
          </div>
        </div>

        {/* Main course headline */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div
            style={{
              fontSize: '56px',
              fontWeight: 700,
              lineHeight: 1.18,
              color: '#1C1917',
            }}
          >
            ปั้นนายหน้า TikTok ด้วย AI ปักตะกร้า
          </div>
          <div
            style={{
              fontSize: '26px',
              fontWeight: 400,
              lineHeight: 1.45,
              color: '#44403C',
            }}
          >
            สอนจับมือทำตั้งแต่เริ่มต้นบนมือถือเครื่องเดียว เจาะลึก Google Flow ตัวใหม่ ดูซ้ำได้ตลอดชีพ
          </div>
        </div>

        {/* Bottom pricing & bonus card */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '22px 30px',
            borderRadius: '24px',
            background: '#FFFFFF',
            border: '3px solid #1C1917',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'baseline', gap: '16px' }}>
            <span style={{ fontSize: '22px', fontWeight: 700, color: '#57534E' }}>
              ราคาเปิดตัว
            </span>
            <span style={{ fontSize: '54px', fontWeight: 700, color: '#A82D24' }}>
              ฿159
            </span>
            <span
              style={{
                fontSize: '22px',
                fontWeight: 400,
                color: '#78716C',
                textDecoration: 'line-through',
              }}
            >
              ฿799
            </span>
          </div>

          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-end',
              gap: '4px',
            }}
          >
            <span style={{ fontSize: '22px', fontWeight: 700, color: '#15803D' }}>
              แถมฟรี 2 เครื่องมือ AI มูลค่า ฿598
            </span>
            <span style={{ fontSize: '18px', fontWeight: 400, color: '#57534E' }}>
              จ่ายครั้งเดียวจบ • ไม่มีค่ารายเดือน
            </span>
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
