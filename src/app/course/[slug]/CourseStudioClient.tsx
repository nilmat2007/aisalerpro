'use client';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import Link from 'next/link';
import ThemeToggle from '@/components/ThemeToggle';
import { getPriceInfo } from '@/lib/price-utils';
import { getLessonEmbedUrl, getLessonExampleEmbedUrl, type LessonPromptStep, type PublicLesson } from '@/lib/sanitize-tool';

type Lesson = Omit<PublicLesson, 'prompts'> & {
  prompts?: LessonPromptStep[] | null;
};

interface CourseStudioClientProps {
  tool: any;
  hasAccess: boolean;
  user: any | null;
  activeToolSlugs?: string[];
}

export default function CourseStudioClient({
  tool,
  hasAccess = false,
  user,
  activeToolSlugs,
}: CourseStudioClientProps) {
  const feat = (typeof tool?.features === 'object' && tool?.features !== null) ? tool.features : {};
  const lessons: Lesson[] = useMemo(() => Array.isArray(feat.lessons) ? feat.lessons : [], [feat.lessons]);

  const [activeLessonId, setActiveLessonId] = useState<number>(1);
  const [completedIds, setCompletedIds] = useState<number[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [customVars, setCustomVars] = useState<Record<string, string>>({});
  const [customPrompts, setCustomPrompts] = useState<Record<string, string>>({});
  const [isVideoLoading, setIsVideoLoading] = useState<boolean>(true);
  const [videoMode, setVideoMode] = useState<'main' | 'example'>('main');

  const selectLesson = (lessonId: number) => {
    setSidebarOpen(false);
    if (lessonId !== activeLessonId) {
      setIsVideoLoading(true);
      setVideoMode('main');
      setActiveLessonId(lessonId);
    }
    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleCopyPrompt = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => {
        setCopiedKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch (err) {
      console.error('Copy failed:', err);
    }
  };

  const getStepStorageKey = (lessonId: number, idx: number) => {
    const lessonTitle = lessons.find((l) => l.id === lessonId)?.title || '';
    return `${lessonId}_${lessonTitle}-${idx}`;
  };

  const getEffectivePrompt = (lessonId: number, idx: number, item: LessonPromptStep): string => {
    const key = getStepStorageKey(lessonId, idx);
    if (customPrompts[key] !== undefined) {
      return customPrompts[key];
    }
    if (item.default_variable && customVars[key] !== undefined) {
      return item.prompt.replace(item.default_variable, customVars[key]);
    }
    return item.prompt;
  };

  const getEffectiveVar = (lessonId: number, idx: number, item: LessonPromptStep): string => {
    const key = getStepStorageKey(lessonId, idx);
    if (customVars[key] !== undefined) {
      return customVars[key];
    }
    return item.default_variable || '';
  };

  const persistCustomState = (
    nextVars: Record<string, string>,
    nextPrompts: Record<string, string>
  ) => {
    if (typeof window !== 'undefined' && tool?.slug) {
      try {
        localStorage.setItem(
          `puppap_course_${tool.slug}_custom_prompts_v2`,
          JSON.stringify({ vars: nextVars, prompts: nextPrompts })
        );
      } catch (e) {}
    }
  };

  const handleVarChange = (
    lessonId: number,
    idx: number,
    item: LessonPromptStep,
    newValue: string
  ) => {
    const key = getStepStorageKey(lessonId, idx);
    const nextVars = { ...customVars, [key]: newValue };
    const updatedFullPrompt = item.default_variable
      ? item.prompt.replace(item.default_variable, newValue)
      : item.prompt;
    const nextPrompts = { ...customPrompts, [key]: updatedFullPrompt };
    setCustomVars(nextVars);
    setCustomPrompts(nextPrompts);
    persistCustomState(nextVars, nextPrompts);
  };

  const handleFullPromptChange = (lessonId: number, idx: number, newFullPrompt: string) => {
    const key = getStepStorageKey(lessonId, idx);
    const nextPrompts = { ...customPrompts, [key]: newFullPrompt };
    setCustomPrompts(nextPrompts);
    persistCustomState(customVars, nextPrompts);
  };

  const handleResetStepPrompt = (lessonId: number, idx: number) => {
    const key = getStepStorageKey(lessonId, idx);
    const nextVars = { ...customVars };
    const nextPrompts = { ...customPrompts };
    delete nextVars[key];
    delete nextPrompts[key];
    setCustomVars(nextVars);
    setCustomPrompts(nextPrompts);
    persistCustomState(nextVars, nextPrompts);
  };

  // Group lessons by module
  const modules = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    lessons.forEach(lesson => {
      const key = lesson.module_title || 'บทเรียนทั่วไป';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(lesson);
    });
    return Array.from(map.entries()).map(([title, items]) => ({ title, items }));
  }, [lessons]);

  // Load completed lessons & last viewed lesson (URL ?lesson=X takes priority over Auto-Resume)
  useEffect(() => {
    if (typeof window !== 'undefined' && tool?.slug) {
      try {
        const saved = localStorage.getItem(`puppap_course_${tool.slug}_completed`);
        if (saved) {
          setCompletedIds(JSON.parse(saved));
        }

        const params = new URLSearchParams(window.location.search);
        const queryLesson = params.get('lesson');
        const queryLessonId = queryLesson ? parseInt(queryLesson, 10) : NaN;

        if (queryLessonId && lessons.some(l => l.id === queryLessonId)) {
          setActiveLessonId(queryLessonId);
        } else {
          const lastLesson = localStorage.getItem(`puppap_course_${tool.slug}_last_lesson`);
          if (lastLesson) {
            const parsedId = parseInt(lastLesson, 10);
            if (parsedId && lessons.some(l => l.id === parsedId)) {
              setActiveLessonId(parsedId);
            }
          }
        }

        // Remove legacy v1 cache that was keyed only by numeric lessonId (which collided after inserting new lessons)
        localStorage.removeItem(`puppap_course_${tool.slug}_custom_prompts_v1`);

        const savedCustom = localStorage.getItem(`puppap_course_${tool.slug}_custom_prompts_v2`);
        if (savedCustom) {
          const parsedCustom = JSON.parse(savedCustom);
          if (parsedCustom && typeof parsedCustom === 'object') {
            if (parsedCustom.vars) setCustomVars(parsedCustom.vars);
            if (parsedCustom.prompts) setCustomPrompts(parsedCustom.prompts);
          }
        }
      } catch (e) {
        console.error(e);
      }
    }
  }, [tool?.slug, lessons]);

  // Save last active lesson for Auto-Resume + safety fallback for video loading spinner
  useEffect(() => {
    if (typeof window !== 'undefined' && tool?.slug && activeLessonId) {
      try {
        localStorage.setItem(`puppap_course_${tool.slug}_last_lesson`, String(activeLessonId));
      } catch (e) {}
    }
    const timer = setTimeout(() => {
      setIsVideoLoading(false);
    }, 3200);
    return () => clearTimeout(timer);
  }, [tool?.slug, activeLessonId]);

  // Toggle completion
  const toggleComplete = (id: number) => {
    setCompletedIds(prev => {
      const next = prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id];
      if (typeof window !== 'undefined' && tool?.slug) {
        localStorage.setItem(`puppap_course_${tool.slug}_completed`, JSON.stringify(next));
      }
      return next;
    });
  };

  const activeLesson = lessons.find(l => l.id === activeLessonId) || lessons[0];
  const activeIndex = lessons.findIndex(l => l.id === activeLessonId);
  const prevLesson = activeIndex > 0 ? lessons[activeIndex - 1] : null;
  const nextLesson = activeIndex < lessons.length - 1 ? lessons[activeIndex + 1] : null;

  const effectiveHasAccess = hasAccess;
  const canViewActiveLesson = effectiveHasAccess || activeLesson?.is_free_preview;
  const progressPercent = lessons.length > 0 ? Math.round((completedIds.length / lessons.length) * 100) : 0;
  const priceInfo = getPriceInfo(tool?.price || '159', {
    original_price: '799',
    ...(tool?.features || {}),
  });

  const embedUrl = activeLesson ? getLessonEmbedUrl(activeLesson) : '';
  const exampleEmbedUrl = activeLesson ? getLessonExampleEmbedUrl(activeLesson) : '';
  const currentEmbedUrl = videoMode === 'example' && exampleEmbedUrl ? exampleEmbedUrl : embedUrl;
  const isVideoReady = Boolean(currentEmbedUrl) && activeLesson?.status === 'ready';

  const playerContainerRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        }
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', handleFsChange);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen]);

  const toggleFullscreen = () => {
    if (!playerContainerRef.current) return;
    if (!document.fullscreenElement && !isFullscreen) {
      if (playerContainerRef.current.requestFullscreen) {
        playerContainerRef.current.requestFullscreen().catch(() => {
          setIsFullscreen(true);
        });
      } else {
        setIsFullscreen(true);
      }
    } else {
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  };

  return (
    <div className="min-h-screen text-[var(--text-primary)] flex flex-col transition-colors duration-200">
      {/* Studio Header */}
      <header className="sticky top-0 z-50 bg-[var(--bg-card)]/95 backdrop-blur-md border-b border-[var(--border-light)] shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Link href="/courses" className="shrink-0 group flex items-center gap-2">
              <img
                src="/images/logo-puppap-ai.png"
                alt="PUP PAP AI"
                className="w-10 h-10 rounded-2xl object-cover border-[1.5px] border-[var(--border)] bg-white shadow-xs group-hover:scale-105 transition-transform"
              />
            </Link>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-[var(--accent-text)] hidden sm:inline">คอร์สเรียน</span>
                <span className="text-xs text-[var(--text-muted)] hidden sm:inline">•</span>
                <h1 className="text-sm sm:text-base font-bold text-[var(--text-primary)] truncate">
                  {tool?.name || 'ปั้นนายหน้า TikTok ด้วย AI ปักตะกร้า'}
                </h1>
                {effectiveHasAccess ? (
                  <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                    ✓ สิทธิ์เรียนตลอดชีพ
                  </span>
                ) : (
                  <span className="hidden md:inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                    🔒 สำหรับสมาชิกคอร์ส
                  </span>
                )}
              </div>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {activeLesson ? `บทที่ ${activeLesson.id}: ${activeLesson.title}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {!effectiveHasAccess && (
              <>
                <Link
                  href={`/checkout/${tool?.slug || 'tiktok-ai-affiliate'}`}
                  className="puppap-btn-primary px-3.5 py-1.5 text-xs font-black flex items-center gap-1.5 shadow-sm"
                >
                  <span>🛒 สมัครเรียนโปรพิเศษ ฿{priceInfo.formattedPrice}</span>
                </Link>
                <Link
                  href="/checkout/puppap-all-in-one"
                  className="hidden xl:inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs font-black shadow-xs transition-all"
                >
                  <span>👑 เหมาทุกอย่าง ฿999</span>
                </Link>
              </>
            )}

            {/* Progress Pill on Desktop */}
            <div className="hidden md:flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--bg-deep)] border border-[var(--border-light)] text-xs font-medium">
              <span className="text-[var(--accent-text)] font-bold">{progressPercent}%</span>
              <span>เรียนแล้ว ({completedIds.length}/{lessons.length})</span>
            </div>

            <ThemeToggle size="sm" />

            {/* Mobile Sidebar Toggle */}
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="lg:hidden puppap-btn-secondary px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
            >
              <span>📑 สารบัญ</span>
              <span className="px-1.5 py-0.2 bg-[var(--accent)] text-white rounded-full text-xs">
                {activeLesson?.id}
              </span>
            </button>

            <Link
              href="/"
              className="puppap-btn-secondary hidden sm:inline-flex px-3 py-1.5 text-xs"
            >
              แดชบอร์ด
            </Link>
          </div>
        </div>
      </header>

      {/* Main Studio Body */}
      <div className="flex-1 flex max-w-7xl w-full mx-auto p-4 sm:p-6 gap-6 relative">
        {/* Left Column: 16:9 Video Player & Lesson Content */}
        <main className="flex-1 min-w-0 space-y-6">
          {/* Optional Dual Video Switcher (Main Tutorial vs Example Master Video) */}
          {canViewActiveLesson && exampleEmbedUrl && (
            <div className="p-2 rounded-2xl bg-[var(--bg-card)] border border-[var(--border-accent)] flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2 shadow-xs">
              <div className="flex items-center gap-1.5 px-2 text-xs font-extrabold text-[var(--accent-text)]">
                <span>🎬</span>
                <span>เลือกสลับโหมดวิดีโอในบทเรียนนี้:</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (videoMode !== 'main') {
                      setIsVideoLoading(true);
                      setVideoMode('main');
                    }
                  }}
                  className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                    videoMode === 'main'
                      ? 'puppap-btn-primary shadow-sm'
                      : 'bg-[var(--bg-deep)] hover:bg-[var(--accent-dim)] text-[var(--text-secondary)] border border-[var(--border-light)]'
                  }`}
                >
                  <span>🎓 คลิปสอนบทเรียนหลัก</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (videoMode !== 'example') {
                      setIsVideoLoading(true);
                      setVideoMode('example');
                    }
                  }}
                  className={`flex-1 sm:flex-initial px-3.5 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all ${
                    videoMode === 'example'
                      ? 'bg-emerald-600 text-white border border-emerald-700 shadow-sm'
                      : 'bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30'
                  }`}
                >
                  <span>🍿 ดูคลิปตัวอย่างผลงานจริง ({activeLesson?.example_video_title || 'ตัวอย่างจากบทเรียน'})</span>
                </button>
              </div>
            </div>
          )}

          {/* 16:9 Landscape Video Container with Protection Suite */}
          <div
            ref={playerContainerRef}
            onContextMenu={(e) => e.preventDefault()}
            className={`overflow-hidden relative flex items-center justify-center select-none transition-all ${
              isFullscreen
                ? 'fixed inset-0 z-[9999] rounded-none border-0 w-screen h-screen bg-black'
                : 'w-full aspect-video rounded-2xl border-2 border-[var(--border)] bg-black shadow-xl'
            }`}
          >
            {canViewActiveLesson ? (
              isVideoReady ? (
                <div className="relative w-full h-full flex items-center justify-center bg-black">
                  {/* Video Loading Spinner Overlay when switching lessons */}
                  {isVideoLoading && (
                    <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-stone-950/90 text-white p-4 text-center pointer-events-none">
                      <div className="w-11 h-11 rounded-full border-4 border-[var(--accent)] border-t-transparent animate-spin mb-3" />
                      <p className="text-xs sm:text-sm font-bold text-white">
                        🎬 กำลังโหลด{videoMode === 'example' ? `คลิปตัวอย่าง (${activeLesson?.example_video_title || 'ผลงานจริง'})` : `วิดีโอบทที่ ${activeLesson?.id}: ${activeLesson?.title}`}
                      </p>
                      <p className="text-[11px] text-stone-400 mt-1">
                        กรุณารอสักครู่...
                      </p>
                    </div>
                  )}

                  <iframe
                    key={currentEmbedUrl}
                    src={currentEmbedUrl}
                    title={videoMode === 'example' ? (activeLesson.example_video_title || activeLesson.title) : activeLesson.title}
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    onLoad={() => setIsVideoLoading(false)}
                    className="w-full h-full border-0"
                  />

                  {/* 🛡️ Invisible Click Trap: Top Bar & Google Drive Pop-out Shield */}
                  {/* ป้องกันการคลิกปุ่ม Pop-out ของ Google Drive และลิงก์ออกนอกเว็บ */}
                  <div
                    className="absolute top-0 left-0 right-0 h-16 z-20 cursor-default bg-transparent"
                    title="PUP PAP AI Protected Player"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                  />
                  <div
                    className="absolute top-0 right-0 w-24 h-20 z-20 cursor-default bg-transparent"
                    title="PUP PAP AI Protected Player"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                  />

                  {/* 🛡️ Invisible Click Trap: Bottom-Right YouTube External Link */}
                  {/* ป้องกันการคลิกโลโก้ YouTube ด้านล่างขวาเพื่อเปิดหน้าใหม่ */}
                  <div
                    className="absolute bottom-0 right-0 w-20 h-10 z-20 cursor-default bg-transparent"
                    title="PUP PAP AI Protected Player"
                    onClick={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                  />

                  {/* 🔒 Fixed Corner Watermark (Anti-Screen Recording) */}
                  <div className="absolute top-3 left-3 z-30 pointer-events-none select-none flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/65 backdrop-blur-xs border border-white/15 text-xs font-mono text-white/75 tracking-wide shadow-xs">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                    <span>{user?.email || 'นักเรียน PUP PAP AI'}</span>
                  </div>

                  {/* Smart Fullscreen Button (Inline SVG) */}
                  <button
                    type="button"
                    onClick={toggleFullscreen}
                    className="absolute top-3 right-3 z-30 px-2.5 py-1 rounded-lg bg-black/65 hover:bg-black/85 backdrop-blur-xs text-white/85 hover:text-white text-xs font-semibold flex items-center gap-1.5 border border-white/20 transition-all shadow-md active:scale-95 cursor-pointer"
                    title={isFullscreen ? 'ย่อหน้าจอ' : 'ขยายเต็มจอ (Smart Fullscreen)'}
                  >
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                      {isFullscreen ? (
                        <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                      ) : (
                        <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                      )}
                    </svg>
                    <span>{isFullscreen ? 'ย่อจอ' : 'เต็มจอ'}</span>
                  </button>
                </div>
              ) : (
                /* Graceful Coming Soon / In Production Placeholder */
                <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-gradient-to-br from-stone-900 via-stone-950 to-neutral-900 text-white relative overflow-hidden">
                  {/* Subtle Background Pattern */}
                  <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#fff_1px,transparent_1px)] [background-size:16px_16px]"></div>
                  
                  <div className="relative z-10 max-w-md space-y-4">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-3xl bg-[var(--accent)] text-white flex items-center justify-center text-3xl sm:text-4xl mx-auto shadow-lg">
                      🎬
                    </div>
                    <div className="space-y-1.5">
                      <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        ⏳ อยู่ระหว่างผลิตเนื้อหาวิดีโอ
                      </span>
                      <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white">
                        บทที่ {activeLesson?.id}: {activeLesson?.title}
                      </h3>
                      <p className="text-sm text-stone-300 leading-relaxed">
                        เนื้อหาวิดีโอความยาวประมาณ 10-15 นาที กำลังบันทึกและตัดต่อ
                        ท่านสามารถอ่านสรุปหัวข้อและเนื้อหาสำคัญด้านล่างได้ทันทีครับ
                      </p>
                    </div>

                    {activeLesson?.is_free_preview && (
                      <span className="inline-block text-xs text-emerald-300 font-semibold bg-emerald-950/70 border border-emerald-500/30 px-3 py-0.5 rounded-full">
                        🎁 บทนี้เปิดให้ดูฟรีเมื่อคลิปพร้อมใช้งาน
                      </span>
                    )}
                  </div>
                </div>
              )
            ) : (
              /* Locked State for non-purchasers */
              <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-stone-950 text-white relative">
                <div className="max-w-md space-y-4">
                  <div className="w-16 h-16 rounded-3xl bg-stone-800 text-amber-400 flex items-center justify-center text-3xl mx-auto shadow-md">
                    🔒
                  </div>
                  <h3 className="text-lg sm:text-xl font-bold">
                    บทเรียนนี้สำหรับสมาชิกที่สมัครคอร์ส
                  </h3>
                  <p className="text-sm text-stone-300">
                    ปลดล็อกทั้ง {lessons.length || 22} บทเรียนพร้อมเครื่องมือ AI และเทคนิคปักตะกร้าครบสูตร เรียนซ้ำได้ตลอดชีพ
                  </p>
                  <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-stone-900 border border-amber-500/40 flex-wrap justify-center">
                    <span className="text-xs text-stone-400 line-through">ปกติ ฿{priceInfo.formattedOriginal}</span>
                    <span className="text-base sm:text-lg font-black text-amber-300">
                      โปรพิเศษ ฿{priceInfo.formattedPrice} บาท
                    </span>
                    <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black">
                      แถมฟรี 2 เครื่องมือ AI มูลค่า ฿598
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                    {!user && (
                      <Link
                        href={`/login?next=${encodeURIComponent(`/course/${tool?.slug || 'tiktok-ai-affiliate'}`)}`}
                        className="px-5 py-2.5 rounded-full bg-white text-stone-950 hover:bg-stone-100 text-xs sm:text-sm font-bold shadow-md transition-all"
                      >
                        🔑 เข้าสู่ระบบ (สำหรับผู้ที่ซื้อแล้ว)
                      </Link>
                    )}
                    <Link
                      href={`/checkout/${tool?.slug || 'tiktok-ai-affiliate'}`}
                      className="puppap-btn-primary inline-flex items-center gap-2 px-6 py-2.5 text-xs sm:text-sm font-black shadow-lg"
                    >
                      <span>🛒 สมัครเรียนโปรพิเศษ ฿{priceInfo.formattedPrice} บาท</span>
                    </Link>
                    <Link
                      href="/checkout/puppap-all-in-one"
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-full bg-amber-400 hover:bg-amber-300 text-stone-950 text-xs sm:text-sm font-black shadow-lg transition-all"
                    >
                      <span>👑 เหมาครบทุกอย่าง ฿999</span>
                    </Link>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Lesson Controls & Progress Bar */}
          <div className="puppap-card p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-2.5 w-full sm:w-auto justify-between sm:justify-start flex-wrap">
              <button
                onClick={() => prevLesson && selectLesson(prevLesson.id)}
                disabled={!prevLesson}
                className="puppap-btn-secondary px-4 py-2.5 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 shadow-xs"
              >
                <span>◀ บทก่อนหน้า</span>
                {prevLesson && <span className="opacity-70 hidden md:inline">({prevLesson.id})</span>}
              </button>

              <button
                onClick={() => nextLesson && selectLesson(nextLesson.id)}
                disabled={!nextLesson}
                className={`px-5 py-2.5 text-xs font-black disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1.5 rounded-full transition-transform ${
                  nextLesson
                    ? 'puppap-btn-primary shadow-md hover:scale-105 active:scale-95'
                    : 'puppap-btn-secondary'
                }`}
              >
                <span>บทถัดไป ▶</span>
                {nextLesson && <span className="text-xs font-bold">({nextLesson.id})</span>}
              </button>

              {isVideoReady && (
                <button
                  type="button"
                  onClick={toggleFullscreen}
                  className="puppap-btn-secondary px-3.5 py-2.5 text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer"
                  title="ขยายเครื่องเล่นวิดีโอเต็มหน้าจอ (Smart Fullscreen)"
                >
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    {isFullscreen ? (
                      <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3" />
                    ) : (
                      <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3" />
                    )}
                  </svg>
                  <span>{isFullscreen ? 'ย่อหน้าจอ' : 'ขยายเต็มจอ'}</span>
                </button>
              )}
            </div>

            {/* Mark as Completed Button */}
            <button
              onClick={() => activeLesson && toggleComplete(activeLesson.id)}
              className={`w-full sm:w-auto px-5 py-2.5 rounded-full text-xs font-bold transition-all flex items-center justify-center gap-2 border shadow-xs ${
                completedIds.includes(activeLesson?.id || 0)
                  ? 'bg-emerald-700 text-white border-emerald-800 shadow-sm'
                  : 'bg-[var(--bg-deep)] text-[var(--text-secondary)] border-[var(--border-light)] hover:border-emerald-600'
              }`}
            >
              <span className="text-sm">{completedIds.includes(activeLesson?.id || 0) ? '✅' : '⚪'}</span>
              <span>
                {completedIds.includes(activeLesson?.id || 0)
                  ? 'เรียนบทนี้จบแล้ว'
                  : 'ทำเครื่องหมายว่าเรียนจบแล้ว'}
              </span>
            </button>
          </div>

          {/* Lesson Details Card */}
          <div className="puppap-card p-6 space-y-5">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-text)] mb-1">
                <span>{activeLesson?.module_title}</span>
                <span>•</span>
                <span>บทที่ {activeLesson?.id} จาก {lessons.length}</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-[var(--text-primary)]">
                {activeLesson?.title}
              </h2>
            </div>

            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              {activeLesson?.description}
            </p>

            {/* Key Takeaways / Points */}
            {activeLesson?.key_points && activeLesson.key_points.length > 0 && (
              <div className="p-4 rounded-xl bg-[var(--bg-deep)] border border-[var(--border-light)] space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--text-primary)] flex items-center gap-1.5">
                  <span>📌</span> สิ่งที่คุณจะได้เรียนรู้ในบทนี้
                </h4>
                <ul className="space-y-1.5 text-sm text-[var(--text-secondary)]">
                  {activeLesson.key_points.map((pt: string, i: number) => (
                    <li key={i} className="flex items-start gap-2">
                      <span className="text-[var(--accent-text)] font-bold">•</span>
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Step-by-Step Prompts Section */}
            {(activeLesson?.promptStepCount ?? activeLesson?.prompts?.length ?? 0) > 0 && (
              canViewActiveLesson && Array.isArray(activeLesson?.prompts) && activeLesson.prompts.length > 0 ? (
                <div className="p-4 sm:p-5 rounded-2xl bg-[var(--bg-deep)] border-2 border-[var(--border-accent)] space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-[var(--border-light)]">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="text-sm sm:text-base font-black text-[var(--text-primary)] flex items-center gap-1.5">
                          <span>📋</span>
                          <span>คำสั่ง Prompt ประจำบทเรียน (กดคัดลอกไปใช้ตามคลิปได้ทันที)</span>
                        </h3>
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--accent-dim)] text-[var(--accent-text)] border border-[var(--border-accent)]">
                          ครบ {activeLesson.prompts.length} ขั้นตอน
                        </span>
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        คัดลอกคำสั่งด้านล่างไปวางในแอปตามสเต็ปที่สอนในวิดีโอ และเปลี่ยนชื่อสินค้า/เนื้อเรื่องเป็นของคุณได้เลย
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        const allText = activeLesson.prompts!
                          .map(
                            (p, idx) =>
                              `=== ${p.step} ${p.app ? `(${p.app})` : ''} ===\n${p.instruction ? `วิธีใช้: ${p.instruction}\n` : ''}\n${getEffectivePrompt(activeLesson.id, idx, p)}`
                          )
                          .join('\n\n----------------------------------------\n\n');
                        handleCopyPrompt(allText, `all-${activeLesson.id}`);
                      }}
                      className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 border transition-all shadow-xs ${
                        copiedKey === `all-${activeLesson.id}`
                          ? 'bg-emerald-600 text-white border-emerald-700'
                          : 'bg-[var(--bg-card)] hover:bg-[var(--accent-dim)] text-[var(--text-primary)] border-[var(--border)]'
                      }`}
                    >
                      <span>{copiedKey === `all-${activeLesson.id}` ? '✅ คัดลอกครบทุกขั้นตอนแล้ว!' : '📑 คัดลอกทั้งหมดทุกสเต็ป'}</span>
                    </button>
                  </div>

                  <div className="space-y-4">
                    {activeLesson.prompts.map((item, idx) => {
                      const stepKey = `prompt-${activeLesson.id}-${idx}`;
                      const isCopied = copiedKey === stepKey;
                      const effectivePrompt = getEffectivePrompt(activeLesson.id, idx, item);
                      const effectiveVar = getEffectiveVar(activeLesson.id, idx, item);
                      const isModified = effectivePrompt !== item.prompt;
                      const promptLineCount = Math.max(3, Math.min(10, effectivePrompt.split('\n').length + 1));

                      return (
                        <div
                          key={idx}
                          className="rounded-xl bg-[var(--bg-card)] border border-[var(--border-light)] overflow-hidden shadow-xs"
                        >
                          {/* Step Top Bar */}
                          <div className="px-4 py-3 bg-[var(--bg-secondary)]/60 border-b border-[var(--border-light)] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="w-6 h-6 rounded-full bg-[var(--accent)] text-white text-xs font-black flex items-center justify-center shrink-0">
                                  {idx + 1}
                                </span>
                                <h4 className="font-bold text-xs sm:text-sm text-[var(--text-primary)]">
                                  {item.step}
                                </h4>
                                {isModified && (
                                  <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                                    ✨ ปรับแต่งเนื้อเรื่องแล้ว
                                  </span>
                                )}
                              </div>
                              {item.app && (
                                <div className="pl-8">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30">
                                    <span>🤖 แอปที่ใช้:</span>
                                    <span>{item.app}</span>
                                  </span>
                                </div>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {isModified && (
                                <button
                                  type="button"
                                  onClick={() => handleResetStepPrompt(activeLesson.id, idx)}
                                  className="px-2.5 py-2 rounded-lg text-xs font-bold bg-[var(--bg-deep)] hover:bg-[var(--bg-primary)] text-[var(--text-secondary)] border border-[var(--border-light)] transition-all"
                                  title="คืนค่าคำสั่งต้นฉบับตามคลิปสอน"
                                >
                                  ↺ คืนค่าตามคลิป
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleCopyPrompt(effectivePrompt, stepKey)}
                                className={`px-4 py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all shadow-xs active:scale-95 ${
                                  isCopied
                                    ? 'bg-emerald-600 text-white'
                                    : 'puppap-btn-primary'
                                }`}
                              >
                                <span>{isCopied ? '✅ คัดลอกคำสั่งแล้ว!' : '📋 คัดลอกคำสั่งนี้'}</span>
                              </button>
                            </div>
                          </div>

                          {/* Step Body */}
                          <div className="p-4 space-y-3">
                            {item.instruction && (
                              <div className="text-xs text-[var(--text-secondary)] bg-[var(--bg-deep)] px-3 py-2 rounded-lg border border-[var(--border-light)] flex items-start gap-2">
                                <span className="shrink-0">📌</span>
                                <span>
                                  <strong className="text-[var(--text-primary)]">วิธีทำตามคลิป: </strong>
                                  {item.instruction}
                                </span>
                              </div>
                            )}

                            {/* Editable Dark Prompt Box */}
                            <div className="space-y-1.5">
                              <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] px-1">
                                <span className="font-semibold flex items-center gap-1">
                                  <span>⌨️</span>
                                  <span>กล่องคำสั่ง Prompt (จิ้มแก้ไขข้อความในกล่องสีดำนี้ได้โดยตรง)</span>
                                </span>
                                {isModified && (
                                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                                    ● บันทึกคำสั่งที่คุณแก้ไขไว้แล้ว
                                  </span>
                                )}
                              </div>
                              <textarea
                                value={effectivePrompt}
                                onChange={(e) => handleFullPromptChange(activeLesson.id, idx, e.target.value)}
                                rows={promptLineCount}
                                className="w-full p-3.5 rounded-xl bg-stone-950 text-stone-100 font-mono text-xs sm:text-sm leading-relaxed border border-stone-800 focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20 outline-none resize-y transition-all"
                              />
                            </div>

                            {/* Interactive Customizer Box (Green Tip + Presets + Variable Input) */}
                            {(item.tip || item.default_variable) && (
                              <div className="text-xs text-emerald-900 dark:text-emerald-200 bg-emerald-500/10 p-3.5 rounded-xl border border-emerald-500/30 space-y-3">
                                {item.tip && (
                                  <div className="flex items-start gap-2">
                                    <span className="shrink-0 text-sm">💡</span>
                                    <span>
                                      <strong className="text-emerald-800 dark:text-emerald-300">จุดที่ปรับเปลี่ยนได้: </strong>
                                      {item.tip}
                                    </span>
                                  </div>
                                )}

                                {item.default_variable && (
                                  <div className="pt-2.5 border-t border-emerald-500/20 space-y-2.5">
                                    {/* Preset Chips */}
                                    {item.presets && item.presets.length > 0 && (
                                      <div className="space-y-1.5">
                                        <div className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                                          <span>✨</span>
                                          <span>ตัวอย่างไอเดียสำเร็จรูป (กดเลือกสลับเนื้อเรื่องได้ใน 1 คลิก):</span>
                                        </div>
                                        <div className="flex flex-wrap gap-1.5">
                                          {item.presets.map((preset, pIdx) => {
                                            const isSelectedPreset = effectiveVar === preset.value;
                                            return (
                                              <button
                                                key={pIdx}
                                                type="button"
                                                onClick={() => handleVarChange(activeLesson.id, idx, item, preset.value)}
                                                className={`px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                                                  isSelectedPreset
                                                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                                    : 'bg-[var(--bg-card)] hover:bg-emerald-500/20 text-[var(--text-primary)] border-emerald-500/30'
                                                }`}
                                              >
                                                {preset.label}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </div>
                                    )}

                                    {/* Dedicated Custom Story / Product Input */}
                                    <div className="space-y-1.5">
                                      <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <label className="text-xs font-extrabold text-emerald-800 dark:text-emerald-300">
                                          {item.editable_label || '✏️ พิมพ์เนื้อเรื่อง / สินค้าที่คุณต้องการปรับเปลี่ยนตรงนี้:'}
                                        </label>
                                        <div className="flex items-center gap-1.5">
                                          <button
                                            type="button"
                                            onClick={() => handleVarChange(activeLesson.id, idx, item, '')}
                                            className="px-2 py-0.5 rounded bg-[var(--bg-card)] hover:bg-red-500/15 text-[var(--text-secondary)] hover:text-red-600 dark:hover:text-red-300 border border-[var(--border-light)] text-[11px] font-semibold transition-colors"
                                          >
                                            🧹 ล้างช่องนี้เพื่อพิมพ์ใหม่
                                          </button>
                                          {isModified && (
                                            <button
                                              type="button"
                                              onClick={() => handleResetStepPrompt(activeLesson.id, idx)}
                                              className="px-2 py-0.5 rounded bg-[var(--bg-card)] hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[11px] font-semibold transition-colors"
                                            >
                                              ↺ คืนค่าตามคลิป
                                            </button>
                                          )}
                                        </div>
                                      </div>

                                      <textarea
                                        value={effectiveVar}
                                        onChange={(e) => handleVarChange(activeLesson.id, idx, item, e.target.value)}
                                        rows={2}
                                        placeholder={
                                          item.editable_placeholder ||
                                          'พิมพ์เนื้อเรื่อง พล็อตละครสั้น หรือชื่อสินค้าของคุณที่นี่ ข้อความจะเข้าไปแทนที่ในกล่องคำสั่งสีดำด้านบนให้อัตโนมัติ...'
                                        }
                                        className="w-full p-2.5 rounded-lg bg-[var(--bg-card)] text-[var(--text-primary)] border border-emerald-500/40 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20 outline-none text-xs sm:text-sm leading-relaxed transition-all"
                                      />
                                      <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80">
                                        ⚡ เมื่อพิมพ์หรือเลือกไอเดียด้านบน ข้อความจะอัปเดตเข้ากล่องคำสั่งสีดำอัตโนมัติ แล้วกดปุ่ม <strong>&quot;📋 คัดลอกคำสั่งนี้&quot;</strong> ไปวางในแอปได้เลยครับ
                                      </p>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                      <span>🔒</span>
                      <span>บทเรียนนี้มีชุดคำสั่ง Prompt แจกฟรี {activeLesson?.promptStepCount ?? activeLesson?.prompts?.length ?? 0} ขั้นตอน</span>
                    </div>
                    <p className="text-xs text-[var(--text-secondary)]">
                      สำหรับสมาชิกคอร์ส สามารถกดคัดลอกคำสั่ง Prompt ทีละสเต็ปไปวางใช้งานตามคลิปได้ทันที
                    </p>
                  </div>
                  <Link
                    href={`/checkout/${tool?.slug || 'tiktok-ai-affiliate'}`}
                    className="puppap-btn-primary px-4 py-2 text-xs font-bold shrink-0 text-center"
                  >
                    🛒 สมัครเรียนเพื่อปลดล็อก
                  </Link>
                </div>
              )
            )}

            {/* Related Flow Tool Box (Only shown if the linked Flow tool is currently active & not coming soon) */}
            {activeLesson?.flow_tool_slug &&
              (!activeToolSlugs || activeToolSlugs.includes(activeLesson.flow_tool_slug)) && (
              <div className="p-4 rounded-xl border border-[var(--border-accent)] bg-[var(--accent-dim)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--accent-text)]">
                    <span>⚡</span> เครื่องมือ Flow แนะนำสำหรับบทนี้
                  </div>
                  <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                    กดเปิดเครื่องมือ Google Flow เพื่อลงมือทำตามบทเรียนได้ทันที
                  </p>
                </div>
                <div className="flex flex-col sm:items-end gap-1 shrink-0">
                  <Link
                    href={`/tool/${activeLesson.flow_tool_slug}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="puppap-btn-primary px-4 py-2 text-xs font-bold text-center flex items-center justify-center gap-1.5 shadow-sm hover:scale-105 transition-transform"
                  >
                    <span>🚀 เปิดเครื่องมือ Flow (แท็บใหม่)</span>
                    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M5 12h14" />
                      <path d="m12 5 7 7-7 7" />
                    </svg>
                  </Link>
                  <span className="text-xs text-[var(--text-muted)] italic">
                    💡 คลิปยังคงเปิดอยู่ที่แท็บนี้ ไม่ต้องกลัวหาย
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* FAQ & Beginner Guide Accordion / Help Center for Low-Tech Learners */}
          <div className="puppap-card p-5 sm:p-6 space-y-4 border-[var(--border-light)]">
            <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-[var(--border-light)]">
              <h3 className="font-bold text-sm sm:text-base text-[var(--text-primary)] flex items-center gap-2">
                <span className="text-[var(--accent-text)]">❓</span> คำถามที่พบบ่อย & ศูนย์ช่วยเหลือ (สำหรับผู้เริ่มต้น)
              </h3>
              <a
                href="https://m.me/100083126689322"
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-[var(--accent-text)] hover:underline font-bold flex items-center gap-1"
              >
                <span>💬 ทักแชทสอบถามแอดมิน</span>
                <span>→</span>
              </a>
            </div>

            <div className="divide-y divide-[var(--border-light)] text-sm">
              <div className="py-3 first:pt-0 space-y-1">
                <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <span className="text-[var(--accent-text)]">Q:</span> เข้าเรียนในครั้งต่อไปอย่างไร? ต้องจำรหัสผ่านไหม?
                </h4>
                <p className="text-[var(--text-secondary)] pl-5 leading-relaxed">
                  ไม่ต้องจำรหัสผ่านครับ เพียงเปิดเว็บนี้ แล้วกด &quot;เข้าสู่ระบบด้วย Google&quot; ด้วยบัญชี Gmail เดิม ระบบจะจำสิทธิ์และเปิดห้องเรียนให้ทันทีตลอดชีพครับ
                </p>
              </div>

              <div className="py-3 space-y-1">
                <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <span className="text-[var(--accent-text)]">Q:</span> ดูผ่านโทรศัพท์มือถือ หรือแท็บเล็ตได้ไหม?
                </h4>
                <p className="text-[var(--text-secondary)] pl-5 leading-relaxed">
                  ดูได้ 100% ครับ ทั้งมือถือ Android, iPhone, iPad และคอมพิวเตอร์ โดยภาพวิดีโอ 16:9 จะปรับขนาดให้พอดีหน้าจออัตโนมัติ (แนะนำให้หมุนมือถือเป็นแนวนอนเพื่อความคมชัดเต็มตา)
                </p>
              </div>

              <div className="py-3 space-y-1">
                <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <span className="text-[var(--accent-text)]">Q:</span> ซื้อครั้งเดียวเรียนได้ทุกบทจริงไหม มีค่าใช้จ่ายรายเดือนไหม?
                </h4>
                <p className="text-[var(--text-secondary)] pl-5 leading-relaxed">
                  จริงครับ ชำระราคาเปิดตัว ฿{priceInfo.formattedPrice} บาทครั้งเดียว เรียนได้ครบทั้ง {lessons.length || 22} บทเรียนตลอดชีพ แถมฟรี 2 เครื่องมือ AI มูลค่ารวม ฿598 (แยกซื้อชิ้นละ ฿299) ไม่มีค่าธรรมเนียมรายเดือน และหากมีบทเรียนอัปเดตใหม่ในอนาคต ท่านจะได้รับสิทธิ์เข้าดูฟรีทันทีครับ
                </p>
              </div>

              <div className="py-3 last:pb-0 space-y-1">
                <h4 className="font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                  <span className="text-[var(--accent-text)]">Q:</span> ถ้าคลิปไม่เล่น หรือดูบน iPhone ไม่ขึ้นภาพต้องทำอย่างไร?
                </h4>
                <p className="text-[var(--text-secondary)] pl-5 leading-relaxed">
                  แนะนำให้เปิดเว็บผ่านแอป <strong>Google Chrome</strong> หรือ <strong>Safari ปกติ</strong> (หลีกเลี่ยงการเปิดผ่านหน้าต่างแชท LINE/Facebook โดยตรง) หากบน iPhone ขึ้นจอดำ สามารถไปที่ <em>การตั้งค่า iPhone &gt; Safari &gt; ปิด &quot;ป้องกันการติดตามข้ามไซต์&quot;</em> หรือเปิดผ่านแอป Chrome จะดูได้ลื่นไหลทันทีครับ
                </p>
              </div>
            </div>
          </div>
        </main>

        {/* Mobile Backdrop for Drawer */}
        {sidebarOpen && (
          <div
            onClick={() => setSidebarOpen(false)}
            className="fixed inset-0 top-16 bg-black/60 backdrop-blur-xs z-40 lg:hidden transition-opacity"
            aria-hidden="true"
          />
        )}

        {/* Right Column: Curriculum Playlist Sidebar (Desktop & Mobile Drawer) */}
        <aside
          className={`fixed top-16 bottom-0 right-0 z-40 w-80 sm:w-88 bg-[var(--bg-card)] border-l border-[var(--border)] p-4 sm:p-5 overflow-y-auto transform transition-transform duration-300 lg:static lg:top-auto lg:bottom-auto lg:w-88 lg:translate-x-0 lg:rounded-2xl lg:border lg:p-5 lg:h-fit lg:max-h-[calc(100vh-6rem)] lg:sticky lg:top-20 lg:z-10 ${
            sidebarOpen ? 'translate-x-0 shadow-2xl' : 'translate-x-full lg:translate-x-0'
          }`}
        >
          {/* Sidebar Header */}
          <div className="sticky -top-4 sm:-top-5 -mt-4 sm:-mt-5 pt-4 sm:pt-5 bg-[var(--bg-card)] z-10 pb-4 mb-4 border-b border-[var(--border-light)] flex items-center justify-between">
            <div>
              <h3 className="font-bold text-sm text-[var(--text-primary)]">สารบัญ {lessons.length} บทเรียน</h3>
              <p className="text-xs text-[var(--text-muted)]">
                ความคืบหน้า: {progressPercent}% ({completedIds.length}/{lessons.length})
              </p>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="lg:hidden puppap-btn-secondary px-2.5 py-1 text-xs font-bold flex items-center gap-1"
            >
              <span>✕</span>
              <span>ปิด</span>
            </button>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-[var(--bg-deep)] h-2 rounded-full overflow-hidden mb-5 border border-[var(--border-light)]">
            <div
              className="bg-emerald-600 h-full transition-all duration-300 rounded-full"
              style={{ width: `${progressPercent}%` }}
            ></div>
          </div>

          {/* Modules List */}
          <div className="space-y-5">
            {modules.map((mod, modIdx) => (
              <div key={modIdx} className="space-y-2">
                <h4 className="text-xs font-bold text-[var(--accent-text)] tracking-tight px-1">
                  {mod.title}
                </h4>

                <div className="space-y-1.5">
                  {mod.items.map((lesson) => {
                    const isActive = lesson.id === activeLessonId;
                    const isDone = completedIds.includes(lesson.id);
                    const isLocked = !effectiveHasAccess && !lesson.is_free_preview;

                    return (
                      <button
                        key={lesson.id}
                        onClick={() => selectLesson(lesson.id)}
                        className={`w-full text-left p-2.5 rounded-xl text-xs transition-all flex items-start gap-2.5 border ${
                          isActive
                            ? 'bg-[var(--accent-dim)] border-[var(--border-accent)] text-[var(--accent-text)] font-bold shadow-xs'
                            : 'bg-[var(--bg-primary)] border-transparent hover:border-[var(--border-light)] text-[var(--text-secondary)]'
                        }`}
                      >
                        {/* Status Icon */}
                        <span className="shrink-0 mt-0.5 text-xs">
                          {isDone ? (
                            <span className="text-emerald-700 dark:text-emerald-400 font-bold">✓</span>
                          ) : isActive ? (
                            <span className="text-[var(--accent-text)]">▶</span>
                          ) : isLocked ? (
                            <span className="text-[var(--text-muted)]">🔒</span>
                          ) : (
                            <span className="text-[var(--text-muted)]">○</span>
                          )}
                        </span>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate">
                              {lesson.id}. {lesson.title}
                            </span>
                            {lesson.is_free_preview && !effectiveHasAccess && (
                              <span className="text-xs px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30 shrink-0 font-bold">
                                ฟรี
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] mt-0.5">
                            {lesson.status === 'coming_soon' ? (
                              <span className="text-amber-800 dark:text-amber-300 font-semibold">
                                ⏳ เร็วๆ นี้
                              </span>
                            ) : (
                              <span>{lesson.duration || 'พร้อมดู'}</span>
                            )}
                            {lesson.flow_tool_slug && (
                              <span className="text-[var(--accent-text)] font-mono font-bold">• Flow</span>
                            )}
                            {lesson.prompts && lesson.prompts.length > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-400 font-bold">• 📋 Prompt</span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Footer CTA for non-members */}
          {!effectiveHasAccess && (
            <div className="mt-6 pt-4 border-t border-[var(--border-light)] text-center space-y-2.5">
              <div className="p-3 rounded-xl bg-[var(--bg-deep)] border border-[var(--border-accent)]">
                <div className="flex items-center justify-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-black">
                    🎁 แถมฟรี 2 เครื่องมือ AI มูลค่ารวม ฿598
                  </span>
                </div>
                <div className="text-2xl font-black text-[var(--accent-text)] mt-0.5">
                  <span className="text-xs font-bold text-[var(--text-muted)] line-through mr-1.5">฿{priceInfo.formattedOriginal}</span>
                  ฿{priceInfo.formattedPrice} <span className="text-xs font-bold text-[var(--text-secondary)]">บาท</span>
                </div>
                <p className="text-[11px] text-[var(--text-muted)]">ปลดล็อกครบทั้ง {lessons.length || 22} บท ตลอดชีพ</p>
              </div>
              <Link
                href={`/checkout/${tool?.slug || 'tiktok-ai-affiliate'}`}
                className="puppap-btn-primary w-full py-2.5 text-xs sm:text-sm font-black block shadow-md"
              >
                🛒 สมัครเรียนโปรพิเศษ ฿{priceInfo.formattedPrice} บาท
              </Link>
              <Link
                href="/checkout/puppap-all-in-one"
                className="w-full py-2 px-3 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-800 dark:text-amber-300 text-xs font-black block transition-all"
              >
                👑 หรือเหมาครบทุกอย่าง (คอร์ส + ทุก Tools) ฿999 →
              </Link>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
