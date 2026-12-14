'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';

export interface ToolDemoWalkthroughConfig {
  slug: string;
  embedUrl: string;
  posterUrl: string;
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
    posterUrl: '/images/poster-puppap-drama.webp',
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
  const [hasActivated, setHasActivated] = useState(false);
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
            {!hasActivated ? (
              /* Accessible Click-to-Play Facade: avoids eager Google Drive iframe JS/cookies until clicked */
              <button
                type="button"
                onClick={() => {
                  setIsLoading(true);
                  setHasActivated(true);
                }}
                aria-label={`เล่น${config.badgeText}: ${config.headline} (${config.durationLabel})`}
                data-testid="walkthrough-facade-play-btn"
                className="group relative w-full h-full flex flex-col items-center justify-center bg-stone-950 text-white cursor-pointer overflow-hidden text-center"
              >
                <img
                  src={config.posterUrl}
                  alt=""
                  width={1280}
                  height={720}
                  fetchPriority="high"
                  decoding="async"
                  className="absolute inset-0 w-full h-full object-cover opacity-55 group-hover:opacity-65 group-hover:scale-[1.02] transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/45 to-black/60" />

                <div className="relative z-10 flex flex-col items-center gap-3 px-4">
                  <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-amber-400 via-yellow-300 to-amber-500 text-stone-950 shadow-[0_0_32px_rgba(251,191,36,0.55)] flex items-center justify-center group-hover:scale-110 transition-transform">
                    <svg
                      className="w-8 h-8 sm:w-10 sm:h-10 ml-1 fill-current"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                  <span className="px-4 py-2 rounded-full bg-black/80 border border-amber-400/60 text-xs sm:text-sm font-black text-amber-200 shadow-lg">
                    ▶ แตะเพื่อเล่นคลิปสาธิตการใช้งานจริง ({config.durationLabel})
                  </span>
                </div>
              </button>
            ) : (
              <>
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

                {/* Smart Fullscreen Toggle (Inline SVG instead of Unicode ⛶) */}
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="absolute top-3 right-3 z-30 px-2.5 py-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white/90 hover:text-white text-xs font-bold flex items-center gap-1.5 border border-white/20 transition-colors shadow-md cursor-pointer"
                  title={isFullscreen ? 'ย่อหน้าจอ' : 'ขยายเต็มจอ'}
                >
                  {isFullscreen ? (
                    <>
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                        <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                      </svg>
                      <span>ย่อจอ</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                        <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                      </svg>
                      <span>เต็มจอ</span>
                    </>
                  )}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Connector Footer Bar */}
        <div className="px-4 py-3.5 sm:px-6 bg-[var(--bg-deep)] border-t border-[var(--border-light)] flex flex-col sm:flex-row items-center justify-between gap-3">
          <a
            href="#tool-output-showcase"
            className="text-xs sm:text-sm font-bold text-[var(--text-secondary)] hover:text-[var(--accent-text)] transition-colors inline-flex items-center gap-1.5"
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
