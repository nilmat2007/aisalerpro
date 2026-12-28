'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';

export interface ToolDemoWalkthroughConfig {
  slug: string;
  videoUrl?: string;
  embedUrl?: string;
  posterUrl: string;
  durationLabel: string;
  badgeText: string;
  headline: string;
  subheadline: string;
  scrollHintText: string;
}

const WALKTHROUGH_PLAYER_ID = 'walkthrough-demo';
const PLAYBACK_RATES = [1, 1.25, 1.5] as const;
type PlaybackRate = (typeof PLAYBACK_RATES)[number];

const TOOL_DEMO_WALKTHROUGHS: Record<string, ToolDemoWalkthroughConfig> = {
  'puppap-dola': {
    slug: 'puppap-dola',
    videoUrl:
      'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/walkthroughs/puppap-dola-install-guide-1080p.mp4',
    posterUrl:
      'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/walkthroughs/puppap-dola-install-guide-poster.jpg',
    durationLabel: '1:25 นาที · Full HD 1080p',
    badgeText: 'วิดีโอแนะนำวิธีติดตั้งครบทุกขั้นตอน',
    headline: 'ดูวิธีดาวน์โหลด ติดตั้ง และนำคีย์ไปวางใน 1 นาที',
    subheadline:
      'พาทำทีละขั้นตอนตั้งแต่รับ License Key, ดาวน์โหลด Setup (.exe), ข้ามหน้าต่าง SmartScreen ไปจนถึงเปิดโปรแกรมใช้งานครั้งแรกบน Windows 10/11',
    scrollHintText: 'ดูวิธีติดตั้งจบแล้ว? ล็อกอินด้านล่างเพื่อรับคีย์และโหลดโปรแกรมได้เลย',
  },
  'puppap-drama': {
    slug: 'puppap-drama',
    videoUrl:
      'https://guhdweujxgsbflkvgryb.supabase.co/storage/v1/object/public/tool-images/walkthroughs/puppap-drama-demo-720p.mp4',
    posterUrl: '/images/walkthrough-puppap-drama-poster.webp',
    durationLabel: '5:59 นาที · HD 16:9',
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

export function getToolDemoWalkthroughConfig(
  slug?: string | null
): ToolDemoWalkthroughConfig | null {
  if (!slug) return null;
  return TOOL_DEMO_WALKTHROUGHS[slug] ?? null;
}

type WebkitVideoElement = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
};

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
  const [isLoading, setIsLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<WebkitVideoElement | null>(null);

  const isNativeVideo = Boolean(config?.videoUrl);

  const announceMediaActive = useCallback((action: 'play' | 'pause' = 'play') => {
    if (typeof window === 'undefined') return;
    const win = window as Window & { __puppapActiveVideoId?: string | null };
    if (action === 'play') {
      win.__puppapActiveVideoId = WALKTHROUGH_PLAYER_ID;
      window.dispatchEvent(
        new CustomEvent('puppap-media-active', {
          detail: {
            id: WALKTHROUGH_PLAYER_ID,
            playerId: WALKTHROUGH_PLAYER_ID,
            action: 'play',
          },
        })
      );
    } else if (win.__puppapActiveVideoId === WALKTHROUGH_PLAYER_ID) {
      win.__puppapActiveVideoId = null;
    }
  }, []);

  // Mutual exclusion: pause walkthrough video when another player on the page starts playing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOtherMediaActive = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const otherId = detail?.id || detail?.playerId;
      if (
        otherId &&
        otherId !== WALKTHROUGH_PLAYER_ID &&
        videoRef.current &&
        !videoRef.current.paused
      ) {
        videoRef.current.pause();
      }
    };
    window.addEventListener('puppap-media-active', handleOtherMediaActive);
    return () => {
      window.removeEventListener('puppap-media-active', handleOtherMediaActive);
    };
  }, []);

  // Start playback immediately once native <video> mounts after user tap
  useEffect(() => {
    if (!hasActivated || !isNativeVideo) return;
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Browser prevented autoplay with sound; clear spinner so native Play control is ready immediately
        setIsLoading(false);
      });
    }
  }, [hasActivated, isNativeVideo, playbackRate]);

  // Keep fallback iframe fullscreen state in sync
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

  const toggleContainerFullscreen = async () => {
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
        // Fall back to CSS fixed fullscreen
      }
    }
    setIsFullscreen(true);
  };

  const enterLandscapeFullscreen = async () => {
    const video = videoRef.current;
    if (!video) return;

    // 1. iPhone / iOS Safari & iOS WebKit in-app browsers (LINE / Facebook): native AVPlayer fullscreen
    if (typeof video.webkitEnterFullscreen === 'function') {
      try {
        video.webkitEnterFullscreen();
        return;
      } catch {
        // Fall through to standard Fullscreen API
      }
    }

    // 2. Android Chrome & Desktop: native <video> Fullscreen API + safe landscape lock
    if (typeof video.requestFullscreen === 'function') {
      try {
        await video.requestFullscreen();
        const orientation = screen?.orientation as LockableScreenOrientation | undefined;
        await orientation?.lock?.('landscape').catch(() => {});
        return;
      } catch {
        // Fall through to container fullscreen
      }
    }

    await toggleContainerFullscreen();
  };

  const seekBy = (deltaSeconds: number) => {
    const video = videoRef.current;
    if (!video) return;
    const duration = Number.isFinite(video.duration) ? video.duration : Infinity;
    const nextTime = Math.max(0, Math.min(duration, (video.currentTime || 0) + deltaSeconds));
    video.currentTime = nextTime;
  };

  const cyclePlaybackRate = () => {
    const idx = PLAYBACK_RATES.indexOf(playbackRate);
    const nextRate = PLAYBACK_RATES[(idx + 1) % PLAYBACK_RATES.length];
    setPlaybackRate(nextRate);
    if (videoRef.current) {
      videoRef.current.playbackRate = nextRate;
    }
  };

  const handleActivate = () => {
    announceMediaActive('play');
    setPlaybackError(false);
    setIsLoading(true);
    setHasActivated(true);
  };

  const handleRetry = () => {
    setPlaybackError(false);
    setIsLoading(true);
    const video = videoRef.current;
    if (video) {
      video.load();
      video.play().catch(() => setIsLoading(false));
    }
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
        <div className="p-3 sm:p-5 bg-stone-950/95 space-y-3">
          <div
            ref={playerContainerRef}
            className={`relative overflow-hidden bg-black flex items-center justify-center transition-colors ${
              isFullscreen
                ? 'fixed inset-0 z-[9999] rounded-none border-0 w-screen h-screen'
                : 'w-full aspect-video rounded-2xl border border-amber-500/35 shadow-2xl'
            }`}
          >
            {!hasActivated ? (
              /* Accessible Click-to-Play Facade: zero video bytes downloaded until tapped */
              <button
                type="button"
                onClick={handleActivate}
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
                  className="absolute inset-0 w-full h-full object-cover opacity-75 group-hover:opacity-85 group-hover:scale-[1.02] transition-transform duration-300"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/50" />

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
                  <span className="px-4 py-2 rounded-full bg-black/85 border border-amber-400/60 text-xs sm:text-sm font-black text-amber-200 shadow-lg">
                    ▶ แตะเพื่อเล่นคลิปสาธิตการใช้งานจริง ({config.durationLabel})
                  </span>
                </div>
              </button>
            ) : isNativeVideo ? (
              /* Native HTML5 Video Player: smooth iOS/Android playback, zero Drive iframe glitches */
              <>
                {isLoading && !playbackError && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-stone-950/80 text-white p-4 text-center pointer-events-none">
                    <div className="w-10 h-10 rounded-full border-4 border-amber-400 border-t-transparent animate-spin mb-2.5" />
                    <p className="text-xs sm:text-sm font-bold text-white">
                      กำลังเตรียมวิดีโอสาธิต ({config.durationLabel})
                    </p>
                  </div>
                )}

                {playbackError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-stone-950/95 text-white p-5 text-center gap-3">
                    <p className="text-sm font-bold text-amber-300">
                      ไม่สามารถโหลดวิดีโอได้ชั่วคราว
                    </p>
                    <p className="text-xs text-stone-300 max-w-xs">
                      กรุณาตรวจสอบอินเทอร์เน็ตแล้วแตะปุ่มด้านล่างเพื่อลองใหม่ครับ
                    </p>
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs sm:text-sm font-black cursor-pointer transition-colors"
                    >
                      โหลดวิดีโออีกครั้ง
                    </button>
                  </div>
                )}

                <video
                  ref={videoRef}
                  src={config.videoUrl}
                  poster={config.posterUrl}
                  controls
                  playsInline
                  autoPlay
                  preload="metadata"
                  controlsList="nodownload"
                  data-testid="walkthrough-native-video"
                  onLoadedMetadata={() => setIsLoading(false)}
                  onCanPlay={() => setIsLoading(false)}
                  onPlaying={() => {
                    setIsLoading(false);
                    setPlaybackError(false);
                  }}
                  onPlay={() => {
                    setIsLoading(false);
                    announceMediaActive('play');
                  }}
                  onPause={() => announceMediaActive('pause')}
                  onEnded={() => announceMediaActive('pause')}
                  onError={() => {
                    setIsLoading(false);
                    setPlaybackError(true);
                  }}
                  className="w-full h-full object-contain bg-black"
                />
              </>
            ) : (
              /* Legacy iframe fallback (only if embedUrl is configured without videoUrl) */
              <>
                {isLoading && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-stone-950/95 text-white p-4 text-center pointer-events-none">
                    <div className="w-10 h-10 rounded-full border-4 border-amber-400 border-t-transparent animate-spin mb-3" />
                    <p className="text-xs sm:text-sm font-bold text-white">
                      กำลังโหลดวิดีโอตัวอย่างการใช้งาน ({config.durationLabel})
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

                <button
                  type="button"
                  onClick={toggleContainerFullscreen}
                  className="absolute top-3 right-3 z-30 min-h-[40px] px-3 py-1.5 rounded-lg bg-black/75 hover:bg-black/90 text-white text-xs font-bold flex items-center gap-1.5 border border-white/20 transition-colors shadow-md cursor-pointer"
                  title={isFullscreen ? 'ย่อหน้าจอ' : 'ขยายเต็มจอ'}
                >
                  <span>{isFullscreen ? 'ย่อจอ' : 'เต็มจอ'}</span>
                </button>
              </>
            )}
          </div>

          {/* Mobile-First Action Bar BELOW Video (zero overlap over native controls) */}
          {hasActivated && isNativeVideo && (
            <div
              data-testid="walkthrough-mobile-controls"
              className="space-y-2.5 pt-0.5"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                {/* Primary Landscape Fullscreen CTA */}
                <button
                  type="button"
                  onClick={enterLandscapeFullscreen}
                  data-testid="walkthrough-fullscreen-btn"
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 active:scale-[0.99] text-stone-950 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
                >
                  <svg
                    className="w-4 h-4 shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    aria-hidden="true"
                  >
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                  </svg>
                  <span>ขยายเต็มจอแนวนอน</span>
                </button>

                {/* Seek -10s / +10s / Playback Speed */}
                <div className="grid grid-cols-3 sm:flex sm:items-center gap-2">
                  <button
                    type="button"
                    onClick={() => seekBy(-10)}
                    data-testid="walkthrough-seek-back-btn"
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    aria-label="ย้อนกลับ 10 วินาที"
                  >
                    <svg
                      className="w-3.5 h-3.5 shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      aria-hidden="true"
                    >
                      <path d="M11 17l-5-5 5-5M18 17l-5-5 5-5" />
                    </svg>
                    <span>-10 วิ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => seekBy(10)}
                    data-testid="walkthrough-seek-fwd-btn"
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-stone-700 text-stone-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    aria-label="กรอไปข้างหน้า 10 วินาที"
                  >
                    <span>+10 วิ</span>
                    <svg
                      className="w-3.5 h-3.5 shrink-0"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.4"
                      aria-hidden="true"
                    >
                      <path d="M13 17l5-5-5-5M6 17l5-5-5-5" />
                    </svg>
                  </button>

                  <button
                    type="button"
                    onClick={cyclePlaybackRate}
                    data-testid="walkthrough-speed-btn"
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 border border-amber-500/40 text-amber-200 text-xs font-extrabold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    aria-label={`เปลี่ยนความเร็วการเล่น ปัจจุบัน ${playbackRate} เท่า`}
                  >
                    <span>ความเร็ว {playbackRate}x</span>
                  </button>
                </div>
              </div>

              <p className="text-[11px] sm:text-xs text-stone-300 text-center sm:text-left leading-relaxed">
                แนะนำ: กดปุ่ม &ldquo;ขยายเต็มจอแนวนอน&rdquo; เพื่อดูหน้าจอโปรแกรมชัดเต็มตา
              </p>
            </div>
          )}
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
