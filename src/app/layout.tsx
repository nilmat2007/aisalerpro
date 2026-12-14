import type { Metadata } from "next";
import { Prompt } from "next/font/google";
import "./globals.css";
import { createClient } from '@supabase/supabase-js'
import NavigationProgress from '@/components/NavigationProgress'
import MetaPixel from '@/components/MetaPixel'
import FloatingPromoWidgetLoader from '@/components/FloatingPromoWidgetLoader'
import ViewportAnimationController from '@/components/ViewportAnimationController'

const promptFont = Prompt({
  subsets: ["thai", "latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-prompt",
  display: "swap",
});

async function getSettings() {
  try {
    const supabase = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL || '',
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || ''
    )
    const { data } = await supabase.from('site_settings').select('*').limit(1).maybeSingle()
    return data
  } catch {
    return null
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getSettings()
  
  const icons: Metadata['icons'] = {
    icon: settings?.favicon_url || '/images/icon128.png'
  }

  const title = settings?.site_name 
    ? `${settings.site_name} | ${settings.tagline || 'คิดปุ๊บ คลิปปั๊บ ขายได้ทุกแพลตฟอร์ม'}`
    : "PUP PAP AI | คิดปุ๊บ คลิปปั๊บ ขายได้ทุกแพลตฟอร์ม"
  const description = settings?.description || "PUP PAP AI — คิดปุ๊บ คลิปปั๊บ สร้างและโพสต์วิดีโอ AI อัตโนมัติ Shopee, TikTok, Reels"

  return {
    metadataBase: new URL('https://puppapai.vercel.app'),
    title,
    description,
    icons,
    openGraph: {
      title,
      description,
      type: "website",
      siteName: settings?.site_name || "PUP PAP AI",
      url: "/",
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  }
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="th" className={promptFont.variable} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var saved = localStorage.getItem('puppap_theme');
                  var theme = saved || 'cream';
                  document.documentElement.setAttribute('data-theme', theme);
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className={`${promptFont.className} min-h-screen antialiased pb-24 sm:pb-20`}>
        <NavigationProgress />
        {children}
        <ViewportAnimationController />
        <FloatingPromoWidgetLoader />
        <MetaPixel />
      </body>
    </html>
  );
}
