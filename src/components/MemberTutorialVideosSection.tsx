'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import type {
  PublicTutorialVideoSummary,
  ResolvedMemberTutorialVideo,
} from '@/lib/sanitize-tool';

const PLAYBACK_RATES = [1, 1.25, 1.5] as const;
type PlaybackRate = (typeof PLAYBACK_RATES)[number];

type WebkitVideoElement = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
};

type LockableScreenOrientation = ScreenOrientation & {
  lock?: (orientation: 'landscape' | 'portrait' | 'any') => Promise<void>;
};

export interface MemberTutorialVideosSectionProps {
  toolId: string;
  toolName: string;
  slug: string;
  isUnlocked: boolean;
  isTrial?: boolean;
  userEmail?: string;
  priceFormatted?: string;
  videos: ResolvedMemberTutorialVideo[];
  lockedSummaries: PublicTutorialVideoSummary[];
  onVideosRefreshed?: (videos: ResolvedMemberTutorialVideo[]) => void;
}

export default function MemberTutorialVideosSection({
  toolId,
  toolName,
  slug,
  isUnlocked,
  isTrial = false,
  userEmail = '',
  priceFormatted,
  videos,
  lockedSummaries,
  onVideosRefreshed,
}: MemberTutorialVideosSectionProps) {
  const canWatch = Boolean(isUnlocked && !isTrial && videos.length > 0);
  const [activeIndex, setActiveIndex] = useState(0);
  const [hasActivated, setHasActivated] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [playbackError, setPlaybackError] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [isRefreshingUrl, setIsRefreshingUrl] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const playerContainerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<WebkitVideoElement | null>(null);
  const refreshedVideoIdsRef = useRef<Set<string>>(new Set());

  const safeIndex = videos.length > 0 ? Math.min(activeIndex, videos.length - 1) : 0;
  const activeVideo = canWatch ? videos[safeIndex] : null;
  const playerId = activeVideo ? `member-tutorial-${activeVideo.id}` : 'member-tutorial';
  const hasNextClip = canWatch && safeIndex < videos.length - 1;

  const announceMediaActive = useCallback(
    (action: 'play' | 'pause' = 'play') => {
      if (typeof window === 'undefined') return;
      const win = window as Window & { __puppapActiveVideoId?: string | null };
      if (action === 'play') {
        win.__puppapActiveVideoId = playerId;
        window.dispatchEvent(
          new CustomEvent('puppap-media-active', {
            detail: {
              id: playerId,
              playerId,
              action: 'play',
            },
          })
        );
      } else if (win.__puppapActiveVideoId === playerId) {
        win.__puppapActiveVideoId = null;
      }
    },
    [playerId]
  );

  // Mutual exclusion: pause this player when any other player on the page starts playing
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOtherMediaActive = (e: Event) => {
      const detail = (e as CustomEvent)?.detail;
      const otherId = detail?.id || detail?.playerId;
      if (otherId && otherId !== playerId && videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
    };
    window.addEventListener('puppap-media-active', handleOtherMediaActive);
    return () => {
      window.removeEventListener('puppap-media-active', handleOtherMediaActive);
    };
  }, [playerId]);

  // Start playback once native <video> mounts after user tap or episode switch
  useEffect(() => {
    if (!hasActivated || !activeVideo) return;
    const video = videoRef.current;
    if (!video) return;
    video.playbackRate = playbackRate;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        setIsLoading(false);
      });
    }
  }, [hasActivated, activeVideo?.id, activeVideo?.videoUrl, playbackRate]);

  // Keep container fullscreen state synced with ESC / browser exit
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
        // Fall back to fixed CSS fullscreen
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

  const handleSelectEpisode = (index: number, autoPlay = false) => {
    if (videoRef.current && !videoRef.current.paused) {
      videoRef.current.pause();
    }
    announceMediaActive('pause');
    setActiveIndex(index);
    setPlaybackError(false);
    setHasEnded(false);
    if (autoPlay) {
      setIsLoading(true);
      setHasActivated(true);
      announceMediaActive('play');
    } else {
      setHasActivated(false);
      setIsLoading(false);
    }
  };

  const handleActivate = () => {
    announceMediaActive('play');
    setPlaybackError(false);
    setHasEnded(false);
    setIsLoading(true);
    setHasActivated(true);
  };

  const refreshSignedUrls = async (): Promise<boolean> => {
    if (!toolId || isRefreshingUrl) return false;
    setIsRefreshingUrl(true);
    try {
      const res = await fetch(`/api/tools/${encodeURIComponent(toolId)}/tutorial-videos/refresh`, {
        method: 'POST',
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const data = await res.json();
      if (data?.success && Array.isArray(data.tutorial_videos) && data.tutorial_videos.length > 0) {
        onVideosRefreshed?.(data.tutorial_videos);
        return true;
      }
      return false;
    } catch {
      return false;
    } finally {
      setIsRefreshingUrl(false);
    }
  };

  const handleVideoError = async () => {
    if (activeVideo && !refreshedVideoIdsRef.current.has(activeVideo.id)) {
      refreshedVideoIdsRef.current.add(activeVideo.id);
      const refreshed = await refreshSignedUrls();
      if (refreshed) {
        setPlaybackError(false);
        setIsLoading(true);
        return;
      }
    }
    setIsLoading(false);
    setPlaybackError(true);
  };

  const handleRetry = async () => {
    setPlaybackError(false);
    setIsLoading(true);
    const refreshed = await refreshSignedUrls();
    if (!refreshed && videoRef.current) {
      videoRef.current.load();
      videoRef.current.play().catch(() => setIsLoading(false));
    }
  };

  // =========================================================================
  // LOCKED STATE (Guest / Non-Owner / Trial) — ZERO video URLs or storage paths
  // =========================================================================
  if (!canWatch) {
    if (lockedSummaries.length === 0) return null;

    return (
      <section
        aria-label={`คลิปสอนใช้งาน ${toolName} สำหรับสมาชิก`}
        data-testid="member-tutorials-locked-card"
        className="bg-slate-900 border-2 border-amber-500/40 rounded-3xl p-5 sm:p-6 md:p-8 neon-border relative overflow-hidden text-white shadow-xl"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 mb-3">
          <h2
            className="text-xl sm:text-2xl font-black flex items-center gap-2.5 !text-white"
            style={{ color: '#ffffff' }}
          >
            <span className="text-2xl sm:text-3xl" aria-hidden="true">
              🔒
            </span>
            <span>
              คลิปสอนใช้งานเจาะลึก {lockedSummaries.length} คลิป (เฉพาะสมาชิก)
            </span>
          </h2>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/40 self-start sm:self-auto shrink-0">
            <span>ปลดล็อกเพื่อรับชม</span>
          </span>
        </div>

        <p className="text-slate-300 text-xs sm:text-sm leading-relaxed mb-5">
          รับชมคลิปสอนใช้งาน {toolName} แบบจับมือทำครบทั้ง {lockedSummaries.length} ตอน พร้อมตัวเล่นวิดีโอเต็มจอแนวนอนบนมือถือทันทีหลังปลดล็อกสิทธิ์ครับ
        </p>

        {/* Safe Locked Episode List (titles & duration metadata only — never any URL) */}
        <div className="space-y-2.5 mb-6">
          {lockedSummaries.map((item, idx) => (
            <div
              key={item.id || idx}
              data-testid={`locked-tutorial-item-${idx + 1}`}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-2xl bg-stone-950/90 border border-slate-800 px-4 py-3.5"
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-8 h-8 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300 font-black text-xs flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-bold text-white leading-snug">{item.title}</p>
                  {item.description && (
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">
                      {item.description}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 pl-11 sm:pl-0">
                {item.duration_label && (
                  <span className="px-2.5 py-1 rounded-full bg-slate-800 text-slate-300 text-[11px] font-semibold">
                    {item.duration_label}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/35 text-amber-300 text-[11px] font-bold">
                  <span>🔒</span>
                  <span>ล็อกอยู่</span>
                </span>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-4 border-t border-slate-800">
          <p className="text-xs text-slate-400 text-center sm:text-left">
            ลูกค้าที่ซื้อแล้วสามารถล็อกอินด้วย Gmail หรือกรอกรหัสปลดล็อกด้านบนเพื่อเปิดดูได้ทันที
          </p>
          <Link
            href={`/checkout/${slug}`}
            className="w-full sm:w-auto puppap-btn-primary inline-flex items-center justify-center gap-2 px-6 py-3 text-xs sm:text-sm font-black shadow-lg shrink-0"
          >
            <span>
              🛒 สั่งซื้อและเปิดสิทธิ์ทันที
              {priceFormatted ? ` ฿${priceFormatted}` : ''}
            </span>
          </Link>
        </div>
      </section>
    );
  }

  // =========================================================================
  // UNLOCKED MEMBER STATE — Native HTML5 MP4 Player with Short-Lived Signed URL
  // =========================================================================
  return (
    <section
      aria-label={`คลิปวิดีโอสอนใช้งาน ${toolName}`}
      data-testid="member-tutorials-player-section"
      className="bg-slate-900 border-2 border-emerald-500/40 rounded-3xl p-4 sm:p-6 md:p-7 neon-border relative overflow-hidden text-white shadow-xl space-y-5"
    >
      {/* Header */}
      <div className="space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2
            className="text-xl sm:text-2xl font-black flex items-center gap-2.5 !text-white"
            style={{ color: '#ffffff' }}
          >
            <span className="text-2xl sm:text-3xl" aria-hidden="true">
              🎬
            </span>
            <span>คลิปวิดีโอสอนใช้งาน {toolName} แบบจับมือทำ</span>
          </h2>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/35 self-start sm:self-auto shrink-0">
            <span>▶</span>
            <span>พร้อมรับชม · {videos.length} คลิป</span>
          </span>
        </div>
        <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
          คลิปสอนเฉพาะสมาชิกที่ปลดล็อกแล้ว แนะนำให้ดูเรียงตั้งแต่คลิปที่ 1 → คลิปที่ {videos.length} ควบคู่กับขั้นตอนด้านล่างครับ
        </p>
      </div>

      {/* Episode Selector Tabs (min-h 44px touch targets) */}
      {videos.length > 1 && (
        <div
          role="tablist"
          aria-label="เลือกตอนคลิปสอนใช้งาน"
          className={
            videos.length >= 3
              ? 'flex flex-col gap-2.5'
              : 'grid grid-cols-1 sm:grid-cols-2 gap-2.5'
          }
        >
          {videos.map((video, idx) => {
            const isActive = idx === safeIndex;
            const isVerticalList = videos.length >= 3;
            return (
              <button
                key={video.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                data-testid={`member-tutorial-tab-${idx + 1}`}
                onClick={() => handleSelectEpisode(idx, hasActivated)}
                className={`min-h-[56px] w-full text-left rounded-2xl px-4 py-3 border transition-all cursor-pointer flex items-start sm:items-center gap-3 ${
                  isActive
                    ? 'bg-emerald-500/15 border-emerald-400 text-white shadow-md'
                    : 'bg-stone-950/80 border-slate-700/80 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span
                  className={`w-7 h-7 rounded-xl text-xs font-black flex items-center justify-center shrink-0 mt-0.5 sm:mt-0 ${
                    isActive
                      ? 'bg-emerald-400 text-stone-950'
                      : 'bg-slate-800 text-slate-300'
                  }`}
                >
                  {idx + 1}
                </span>
                <span
                  className={`min-w-0 flex-1 ${
                    isVerticalList
                      ? 'flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3'
                      : ''
                  }`}
                >
                  <span className="block text-xs sm:text-sm font-bold leading-snug">
                    {video.title}
                  </span>
                  <span
                    className={`flex items-center gap-2 flex-wrap text-[11px] shrink-0 ${
                      isVerticalList ? '' : 'mt-1'
                    }`}
                  >
                    {video.durationLabel && (
                      <span className="text-slate-400 font-medium">{video.durationLabel}</span>
                    )}
                    {isActive && (
                      <span className="text-emerald-300 font-bold">● กำลังเลือก</span>
                    )}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Active Episode Info + 16:9 Native Theater Frame */}
      {activeVideo && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-1">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white leading-snug">
                {activeVideo.title}
              </h3>
              {activeVideo.description && (
                <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                  {activeVideo.description}
                </p>
              )}
            </div>
            {activeVideo.durationLabel && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-slate-200 text-[11px] font-bold self-start sm:self-center shrink-0">
                {activeVideo.durationLabel}
              </span>
            )}
          </div>

          <div
            ref={playerContainerRef}
            className={`relative overflow-hidden bg-black flex items-center justify-center transition-colors ${
              isFullscreen
                ? 'fixed inset-0 z-[9999] rounded-none border-0 w-screen h-screen'
                : 'w-full aspect-video rounded-2xl border-2 border-emerald-500/35 shadow-2xl'
            }`}
          >
            {!hasActivated ? (
              /* Accessible Click-to-Play Facade: 0 bytes downloaded until tapped */
              <button
                type="button"
                onClick={handleActivate}
                aria-label={`เล่น ${activeVideo.title}`}
                data-testid="member-tutorial-facade-play-btn"
                className="group relative w-full h-full flex flex-col items-center justify-center bg-stone-950 text-white cursor-pointer overflow-hidden text-center"
              >
                {activeVideo.posterUrl ? (
                  <img
                    src={activeVideo.posterUrl}
                    alt=""
                    width={1280}
                    height={720}
                    decoding="async"
                    className="absolute inset-0 w-full h-full object-cover opacity-75 group-hover:opacity-85 group-hover:scale-[1.02] transition-transform duration-300"
                  />
                ) : (
                  <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-stone-950 to-emerald-950/60" />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/55" />

                <div className="relative z-10 flex flex-col items-center gap-3 px-4">
                  <span className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-emerald-400 via-teal-300 to-emerald-500 text-stone-950 shadow-[0_0_32px_rgba(52,211,153,0.5)] flex items-center justify-center group-hover:scale-110 transition-transform">
                    <svg
                      className="w-8 h-8 sm:w-10 sm:h-10 ml-1 fill-current"
                      viewBox="0 0 24 24"
                      aria-hidden="true"
                    >
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                  <span className="px-4 py-2 rounded-full bg-black/85 border border-emerald-400/60 text-xs sm:text-sm font-black text-emerald-200 shadow-lg">
                    ▶ แตะเพื่อเล่นคลิปที่ {safeIndex + 1}
                    {activeVideo.durationLabel ? ` (${activeVideo.durationLabel})` : ''}
                  </span>
                </div>
              </button>
            ) : (
              <>
                {(isLoading || isRefreshingUrl) && !playbackError && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-stone-950/80 text-white p-4 text-center pointer-events-none">
                    <div className="w-10 h-10 rounded-full border-4 border-emerald-400 border-t-transparent animate-spin mb-2.5" />
                    <p className="text-xs sm:text-sm font-bold text-white">
                      {isRefreshingUrl
                        ? 'กำลังต่ออายุลิงก์วิดีโอให้อัตโนมัติ...'
                        : `กำลังเตรียม ${activeVideo.title}`}
                    </p>
                  </div>
                )}

                {playbackError && (
                  <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-stone-950/95 text-white p-5 text-center gap-3">
                    <p className="text-sm font-bold text-amber-300">
                      ไม่สามารถโหลดวิดีโอได้ชั่วคราว
                    </p>
                    <p className="text-xs text-stone-300 max-w-xs">
                      ลิงก์วิดีโออาจหมดอายุหรือสัญญาณอินเทอร์เน็ตสะดุด แตะปุ่มด้านล่างเพื่อโหลดใหม่ครับ
                    </p>
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="min-h-[44px] px-5 py-2 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-stone-950 text-xs sm:text-sm font-black cursor-pointer transition-colors"
                    >
                      โหลดวิดีโออีกครั้ง
                    </button>
                  </div>
                )}

                <video
                  key={`${activeVideo.id}:${activeVideo.videoUrl}`}
                  ref={videoRef}
                  src={activeVideo.videoUrl}
                  poster={activeVideo.posterUrl}
                  controls
                  playsInline
                  autoPlay
                  preload="metadata"
                  controlsList="nodownload"
                  data-testid="member-tutorial-native-video"
                  onLoadedMetadata={() => setIsLoading(false)}
                  onCanPlay={() => setIsLoading(false)}
                  onPlaying={() => {
                    setIsLoading(false);
                    setPlaybackError(false);
                    setHasEnded(false);
                  }}
                  onPlay={() => {
                    setIsLoading(false);
                    setHasEnded(false);
                    announceMediaActive('play');
                  }}
                  onPause={() => announceMediaActive('pause')}
                  onEnded={() => {
                    announceMediaActive('pause');
                    setHasEnded(true);
                  }}
                  onError={handleVideoError}
                  className="w-full h-full object-contain bg-black"
                />

                {/* Server Session Email Watermark (Deterrent, non-interactive) */}
                <div className="absolute top-3 left-3 z-20 pointer-events-none select-none flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/75 border border-white/15 text-[11px] font-mono text-white/80 tracking-wide shadow-xs">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                  <span>{userEmail || 'สมาชิก PUP PAP AI'}</span>
                </div>
              </>
            )}
          </div>

          {/* Mobile-First Action Bar BELOW Video (zero overlap with native controls) */}
          {hasActivated && (
            <div data-testid="member-tutorial-mobile-controls" className="space-y-2.5 pt-0.5">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <button
                  type="button"
                  onClick={enterLandscapeFullscreen}
                  data-testid="member-tutorial-fullscreen-btn"
                  className="w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 active:scale-[0.99] text-stone-950 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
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

                <div className="grid grid-cols-3 sm:flex sm:items-center gap-2">
                  <button
                    type="button"
                    onClick={() => seekBy(-10)}
                    data-testid="member-tutorial-seek-back-btn"
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-slate-700 text-stone-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    aria-label="ย้อนกลับ 10 วินาที"
                  >
                    <span>-10 วิ</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => seekBy(10)}
                    data-testid="member-tutorial-seek-fwd-btn"
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-slate-700 text-stone-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    aria-label="กรอไปข้างหน้า 10 วินาที"
                  >
                    <span>+10 วิ</span>
                  </button>

                  <button
                    type="button"
                    onClick={cyclePlaybackRate}
                    data-testid="member-tutorial-speed-btn"
                    className="min-h-[44px] px-3 py-2 rounded-xl bg-stone-950 hover:bg-stone-800 border border-emerald-500/40 text-emerald-200 text-xs font-extrabold inline-flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    aria-label={`เปลี่ยนความเร็วการเล่น ปัจจุบัน ${playbackRate} เท่า`}
                  >
                    <span>ความเร็ว {playbackRate}x</span>
                  </button>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <p className="text-[11px] sm:text-xs text-slate-300 text-center sm:text-left leading-relaxed">
                  แนะนำ: กดปุ่ม &ldquo;ขยายเต็มจอแนวนอน&rdquo; เพื่อดูหน้าจอตั้งค่าและตัวหนังสือชัดเต็มตา
                </p>
                {hasNextClip && (
                  <button
                    type="button"
                    onClick={() => handleSelectEpisode(safeIndex + 1, true)}
                    data-testid="member-tutorial-next-btn"
                    className={`min-h-[40px] px-4 py-2 rounded-xl text-xs font-black inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                      hasEnded
                        ? 'bg-amber-400 hover:bg-amber-300 text-stone-950 shadow-md'
                        : 'bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-emerald-500/35'
                    }`}
                  >
                    <span>ดูคลิปถัดไป (คลิปที่ {safeIndex + 2}) →</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
