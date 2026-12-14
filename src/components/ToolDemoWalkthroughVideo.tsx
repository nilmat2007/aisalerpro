'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

export interface ToolDemoWalkthroughConfig {
  slug: string;
  embedUrl: string;
  durationLabel: string;
  badgeText: string;
  headline: string;
  subheadline: string;
  scrollHintText: string;
}

const TOOL_DEMO_WALKTHROUGHS: Record<string, ToolDemoWalkthroughConfig> = {
  'puppap-drama': {
    slug: 'puppap-drama',
    embedUrl: 'https://drive.google.com/file/d/1NB3C-7fcDTbXyJyGRGX5PdMGiRl6Ha8-/preview',
    durationLabel: '6:00 นาที · Full HD 16:9',
    badgeText: 'คลิปสาธิตการใช้งานจริง',
    headline: 'ก่อนตัดสินใจ ดูตัวอย่างการใช้งานให้จบก่อนได้เลย',
    subheadline:
      'พาทัวร์หน้าตาโปรแกรมและขั้นตอนการทำงานจริงของ PUP PAP DRAMA ตั้งแต่ปั้นตัวละคร ล็อกหน้า สตอรี่บอร์ด จนถึงเรนเดอร์ละครสั้น',
    scrollHintText: 'ดูวิธีใช้จบแล้ว? เลื่อนชมตัวอย่างละครจริง 8 แนวด้านล่าง',
  },
};

export function hasToolDemoWalkthrough(slug?: string | null): boolean {
  return Boolean(slug && TOOL_DEMO_WALKTHROUGHS[slug]);
}

export default function ToolDemoWalkthroughVideo({
  toolSlug,
  isUnlocked = false,
  priceFormatted,
  checkoutHref,
}: {
  toolSlug: string;
  isUnlocked?: boolean;
  priceFormatted?: string;
  checkoutHref?: string;
}) {
  const config = TOOL_DEMO_WALKTHROUGHS[toolSlug];
  const [isLoading, setIsLoading] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        if (document.fullscreenElement) {
          document.exitFullscreen?.().catch(() => {});
        }
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isFullscreen]);

  if (!config) return null;

  const toggleFullscreen = async () => {
    if (isFullscreen) {
      if (document.fullscreenElement) {
        await document.exitFullscreen?.().catch(() => {});
      }
      setIsFullscreen(false);
      return;
    }

    const el = playerContainerRef.current;
    if (el && typeof el.requestFullscreen === 'function') {
      try {
        await el.requestFullscreen();
        setIsFullscreen(true);
        return;
      } catch {
        // Fall back to CSS fixed fullscreen (e.g. iOS Safari)
      }
    }
    setIsFullscreen(true);
  };

  return (
    <section
      aria-label={config.headline}
      className="w-full max-w-5xl mx-auto text-left"
    >
      <div className="puppap-card rounded-3xl border-2 border-amber-500/45 overflow-hidden shadow-xl">
        {/* Editorial Header */}
        <div className="px-5 pt-5 pb-4 sm:px-7 sm:pt-6 sm:pb-5 text-center space-y-2 border-b border-[var(--border-light)]">
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-extrabold tracking-wide">
              <svg
                className="w-3.5 h-3.5 shrink-0 fill-current"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
              <span>{config.badgeText}</span>
            </span>
            <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--bg-deep)] border border-[var(--border-light)] text-[var(--text-secondary)] text-[11px] font-bold">
              {config.durationLabel}
            </span>
          </div>

          <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-[var(--text-primary)] tracking-tight leading-snug">
            {config.headline}
          </h2>

          <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-2xl mx-auto leading-relaxed">
            {config.subheadline}
          </p>
        </div>

        {/* 16:9 Widescreen Theater Frame */}
        <div className="p-3 sm:p-5 bg-stone-950/95">
          <div
            ref={playerContainerRef}
            className={`relative overflow-hidden bg-black flex items-center justify-center transition-all ${
              isFullscreen
                ? 'fixed inset-0 z-[9999] rounded-none border-0 w-screen h-screen'
                : 'w-full aspect-video rounded-2xl border border-amber-500/35 shadow-2xl'
            }`}
          >
            {isLoading && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-stone-950/95 text-white p-4 text-center pointer-events-none">
                <div className="w-10 h-10 rounded-full border-4 border-amber-400 border-t-transparent animate-spin mb-3" />
                <p className="text-xs sm:text-sm font-bold text-white">
                  กำลังโหลดวิดีโอตัวอย่างการใช้งาน ({config.durationLabel})
                </p>
                <p className="text-[11px] text-stone-400 mt-1">
                  แตะปุ่มเล่นตรงกลางเพื่อรับชมได้เลยครับ
                </p>
              </div>
            )}

            <iframe
              src={config.embedUrl}
              title={config.headline}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
              onLoad={() => setIsLoading(false)}
              className="w-full h-full border-0"
            />

            {/* Guard against accidental Google Drive pop-out button clicks in top-right */}
            <div
              className="absolute top-0 right-0 w-20 h-16 z-20 bg-transparent cursor-default"
              aria-hidden="true"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
              }}
            />

            {/* Smart Fullscreen Toggle */}
            <button
              type="button"
              onClick={toggleFullscreen}
              className="absolute top-3 right-3 z-30 px-2.5 py-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white/90 hover:text-white text-xs font-bold flex items-center gap-1.5 border border-white/20 transition-colors shadow-md"
              title={isFullscreen ? 'ย่อหน้าจอ' : 'ขยายเต็มจอ'}
            >
              <span>{isFullscreen ? '✕ ย่อจอ' : '⛶ เต็มจอ'}</span>
            </button>
          </div>
        </div>

        {/* Connector Footer Bar */}
        <div className="px-4 py-3.5 sm:px-6 bg-[var(--bg-deep)] border-t border-[var(--border-light)] flex flex-col sm:flex-row items-center justify-between gap-3">
          <a
            href="#tool-output-showcase"
            className="text-xs sm:text-sm font-bold text-[var(--text-secondary)] hover:text-[var(--accent)] transition-colors inline-flex items-center gap-1.5"
          >
            <span>↓</span>
            <span>{config.scrollHintText}</span>
          </a>

          {!isUnlocked && checkoutHref && (
            <Link
              href={checkoutHref}
              className="w-full sm:w-auto puppap-btn-primary px-5 py-2.5 text-xs sm:text-sm font-black rounded-xl shadow-sm inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <span>
                🛒 พร้อมใช้งานแล้ว? สั่งซื้อ{priceFormatted ? ` ฿${priceFormatted}` : ''} →
              </span>
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
