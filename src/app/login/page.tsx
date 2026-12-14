'use client'

import { createClient } from '@/lib/supabase/client'
import Image from 'next/image'
import Link from 'next/link'
import { useState, useEffect, Suspense } from 'react'
import { useSearchParams } from 'next/navigation'
import ThemeToggle from '@/components/ThemeToggle'
import InAppBrowserNotice from '@/components/InAppBrowserNotice'
import {
  buildLineExternalUrl,
  detectInAppBrowser,
  extractCheckoutSlug,
  sanitizeNextPath,
  type InAppDetection,
} from '@/lib/in-app-browser'
import { trackFunnelEvent } from '@/lib/meta-pixel'

function LoginContent() {
  const [isLoading, setIsLoading] = useState(false)
  const [settings, setSettings] = useState<any>(null)
  const [checkoutToolName, setCheckoutToolName] = useState<string | null>(null)
  const [inApp, setInApp] = useState<InAppDetection>({
    isInApp: false,
    app: null,
    os: 'other',
  })
  const supabase = createClient()
  const searchParams = useSearchParams()
  const next = sanitizeNextPath(searchParams.get('next'), '/')
  const checkoutSlug = extractCheckoutSlug(next)
  const isReturningToSlip = Boolean(checkoutSlug && next.includes('slip=1'))

  useEffect(() => {
    const detected = detectInAppBrowser(navigator.userAgent)
    setInApp(detected)

    if (detected.isInApp) {
      trackFunnelEvent('login_inapp_notice_shown', {
        utm_content: `inapp_${detected.app || 'webview'}`,
      })

      // On LINE, try official openExternalBrowser=1 redirect once to jump straight to Chrome/Safari
      if (detected.app === 'line') {
        const curUrl = new URL(window.location.href)
        if (curUrl.searchParams.get('openExternalBrowser') !== '1') {
          try {
            if (!sessionStorage.getItem('puppap_line_ext_tried')) {
              sessionStorage.setItem('puppap_line_ext_tried', '1')
              window.location.replace(buildLineExternalUrl(window.location.href))
              return
            }
          } catch {
            // Ignore storage errors
          }
        }
      }
    }

    supabase
      .from('site_settings')
      .select('*')
      .order('created_at', { ascending: true })
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        if (data) setSettings(data)
      })
  }, [])

  useEffect(() => {
    if (!checkoutSlug) {
      setCheckoutToolName(null)
      return
    }
    supabase
      .from('tools')
      .select('name')
      .eq('slug', checkoutSlug)
      .maybeSingle()
      .then(({ data }) => {
        if (data?.name) setCheckoutToolName(String(data.name))
      })
  }, [checkoutSlug])

  const handleLogin = async () => {
    setIsLoading(true)
    await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(next)}`,
      },
    })
  }

  return (
    <div className="min-h-screen text-[var(--text-primary)] flex flex-col items-center justify-center p-4 transition-colors duration-200">
      {/* Top right theme toggle */}
      <div className="fixed top-5 right-5 z-20">
        <ThemeToggle size="md" />
      </div>

      <div className="w-full max-w-md puppap-card p-6 sm:p-8 flex flex-col items-center text-center relative space-y-4">
        <div className="relative w-20 h-20">
          <Image
            src={settings?.logo_url || '/images/logo-puppap-ai.png'}
            alt="Logo"
            fill
            className="rounded-2xl border-[1.5px] border-[var(--border)] object-cover shadow-sm bg-white"
          />
        </div>

        <div className="space-y-1">
          <div className="puppap-badge-pro inline-block mb-1">
            PRO · LIFETIME · คิดปุ๊บ คลิปปั๊บ 🔄
          </div>
          <h1 className="text-2xl font-black text-[var(--text-primary)] tracking-tight">
            {settings?.site_name || 'PUP PAP AI'}
          </h1>
          <p className="text-[var(--text-secondary)] text-sm">
            {isReturningToSlip
              ? 'เข้าสู่ระบบด้วย Gmail เพื่อแนบสลิปและเปิดสิทธิ์เข้าบัญชีของคุณทันที'
              : 'เข้าสู่ระบบด้วย Google เพื่อเปิดใช้งานเครื่องมือของคุณทันที'}
          </p>
        </div>

        {/* Context card confirming the exact tool they will return to */}
        {checkoutSlug && (
          <div className="w-full rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-left text-xs sm:text-sm">
            <div className="font-bold text-emerald-700 dark:text-emerald-300">
              🎯 {isReturningToSlip ? 'อีก 1 ขั้นตอนเพื่อแนบสลิปและปลดล็อก:' : 'รายการที่คุณเลือกไว้:'}
            </div>
            <div className="font-black text-[var(--text-primary)] mt-0.5">
              {checkoutToolName || checkoutSlug}
            </div>
            <div className="text-[11px] text-[var(--text-secondary)] mt-0.5">
              หลังล็อกอินเสร็จ ระบบจะพากลับไปยังหน้าแนบสลิปของรายการนี้ให้อัตโนมัติ ไม่ต้องเลือกใหม่ครับ
            </div>
          </div>
        )}

        {/* In-App Browser Guidance (Messenger / Facebook / IG / LINE / TikTok) */}
        {inApp.isInApp && (
          <InAppBrowserNotice
            detection={inApp}
            onOpenExternalClick={(method) =>
              trackFunnelEvent('login_open_external_click', {
                utm_content: `ext_${method}_${inApp.app || 'webview'}`,
              })
            }
          />
        )}

        <button
          onClick={handleLogin}
          disabled={isLoading}
          className={`w-full font-bold py-3.5 px-6 rounded-xl flex items-center justify-center gap-3 transition-all active:scale-95 disabled:opacity-70 ${
            inApp.isInApp
              ? 'bg-transparent text-[var(--text-secondary)] border border-[var(--border-light)] text-xs sm:text-sm hover:bg-[var(--bg-hover)]'
              : 'bg-[var(--bg-card)] text-[var(--text-primary)] border-[1.5px] border-[var(--border)] shadow-sm hover:bg-[var(--bg-hover)]'
          }`}
        >
          <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          {isLoading
            ? 'กำลังเข้าสู่ระบบ...'
            : inApp.isInApp
              ? 'ลองเข้าสู่ระบบด้วย Google ต่อไป (อาจถูกบล็อกในแอปแชท)'
              : 'เข้าสู่ระบบด้วย Google (Gmail)'}
        </button>

        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          💡 <strong>สำหรับลูกค้าที่ซื้อแล้ว:</strong> ใช้บัญชี Gmail เดิมที่เคยปลดล็อก หรือเข้าสู่ระบบแล้วกรอกรหัสผ่าน/License Key ได้ที่หน้าแดชบอร์ด
        </p>

        <div className="w-full h-px bg-[var(--border-light)]"></div>

        <Link
          href={checkoutSlug ? `/checkout/${checkoutSlug}` : '/store'}
          className="text-[var(--accent-text)] hover:underline transition-colors text-sm font-bold"
        >
          {checkoutSlug ? '← กลับไปหน้าคิวอาร์โค้ดชำระเงิน' : 'ดูรายละเอียดเครื่องมือ →'}
        </Link>
      </div>
    </div>
  )
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col items-center justify-center p-4">
          <div className="w-8 h-8 border-4 border-[var(--accent)] border-t-transparent rounded-full animate-spin"></div>
        </div>
      }
    >
      <LoginContent />
    </Suspense>
  )
}
