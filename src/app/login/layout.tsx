import type { Metadata } from 'next';

const title = 'เข้าสู่ระบบสมาชิก | PUP PAP AI';
const description =
  'เข้าสู่ระบบด้วยบัญชี Google เพื่อเข้าเรียนคอร์ส AI ปักตะกร้าและเปิดใช้งานเครื่องมือ PUP PAP AI ของคุณ';

export const metadata: Metadata = {
  title,
  description,
  robots: {
    index: false,
    follow: true,
  },
  openGraph: {
    title,
    description,
    type: 'website',
    url: '/login',
  },
};

export default function LoginLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return children;
}
