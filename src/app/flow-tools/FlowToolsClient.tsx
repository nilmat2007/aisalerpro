'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import FlowToolCard from '@/components/FlowToolCard';
import ThemeToggle from '@/components/ThemeToggle';
import AllInOneUpsellBanner from '@/components/AllInOneUpsellBanner';

interface FlowToolsClientProps {
  tools: any[];
  user: any | null;
  userTools: any[];
  userTrials: any[];
}

export default function FlowToolsClient({
  tools = [],
  user,
  userTools = [],
  userTrials = [],
}: FlowToolsClientProps) {
  const router = useRouter();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [trialToolIds, setTrialToolIds] = useState<Set<string>>(
    new Set(userTrials?.map((t: any) => t.tool_id) || [])
  );
  const [startingTrialId, setStartingTrialId] = useState<string | null>(null);

  const ownedToolIds = useMemo(
    () => new Set(userTools?.map((ut: any) => ut.tool_id) || []),
    [userTools]
  );

  const handleStartTrial = async (toolId: string) => {
    if (!user) {
      router.push('/login?next=/flow-tools');
      return;
    }
    setStartingTrialId(toolId);
    try {
      const res = await fetch('/api/trial', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tool_id: toolId }),
      });
      const data = await res.json();
      if (data.success || data.alreadyTried) {
        setTrialToolIds((prev) => new Set([...prev, toolId]));
        router.refresh();
      }
    } catch (err) {
      console.error(err);
    } finally {
      setStartingTrialId(null);
    }
  };

  const categories = [
    { id: 'all', label: 'ทั้งหมด', icon: '❖' },
    { id: 'desktop_app', label: '💻 โปรแกรม Windows', icon: '💻' },
    { id: 'hardsell', label: '📢 คลิปขายสินค้า / Ads', icon: '📢' },
    { id: 'film', label: '🎬 ละครสั้น / ซีรีส์', icon: '🎬' },
    { id: 'podcast', label: '🎙️ พอดแคสต์ AI', icon: '🎙️' },
    { id: 'showhow', label: '🧼 ทำให้ดู / โชว์สินค้า', icon: '🧼' },
    { id: 'trial', label: '🎁 ทดลองฟรี 3 คลิป', icon: '🎁' },
  ];

  const activeFlowTools = useMemo(
    () =>
      tools.filter(
        (tool) =>
          tool.category !== 'course' &&
          tool.slug !== 'tiktok-ai-affiliate' &&
          tool.slug !== 'puppap-all-in-one' &&
          (tool.is_active || ownedToolIds.has(tool.id))
      ),
    [tools, ownedToolIds]
  );

  const allInOneTool = useMemo(
    () => tools.find((tool) => tool.slug === 'puppap-all-in-one'),
    [tools]
  );
  const hasAllInOneAccess = Boolean(allInOneTool && ownedToolIds.has(allInOneTool.id));

  const filteredTools = useMemo(() => {
    return activeFlowTools
      .filter((tool) => {
        // Category filter
        const feat =
          typeof tool.features === 'object' && tool.features !== null && !Array.isArray(tool.features)
            ? tool.features
            : {};

        if (selectedCategory === 'trial') {
          if (!tool.trial_enabled || !tool.is_active || tool.is_coming_soon) return false;
        } else if (selectedCategory !== 'all') {
          const catMatch = (feat.category || '').toLowerCase() === selectedCategory.toLowerCase();
          const tagMatch =
            Array.isArray(feat.tags) &&
            feat.tags.some((t: string) => t.toLowerCase().includes(selectedCategory.toLowerCase()));
          if (!catMatch && !tagMatch) return false;
        }

        // Search filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase().trim();
          const nameMatch = (tool.name || '').toLowerCase().includes(q);
          const descMatch = (tool.description || '').toLowerCase().includes(q);
          const tagsMatch =
            Array.isArray(feat.tags) && feat.tags.some((t: string) => t.toLowerCase().includes(q));
          if (!nameMatch && !descMatch && !tagsMatch) return false;
        }

        return true;
      })
      .sort((a, b) => {
        const aOwned = ownedToolIds.has(a.id) ? 1 : 0;
        const bOwned = ownedToolIds.has(b.id) ? 1 : 0;
        if (aOwned !== bOwned) return bOwned - aOwned;
        return (a.sort_order ?? 99) - (b.sort_order ?? 99);
      });
  }, [activeFlowTools, selectedCategory, searchQuery, ownedToolIds]);

  return (
    <div className="min-h-screen text-[var(--text-primary)] transition-colors duration-200">
      {/* Top Navbar (Sticky 1-Row Top Bar; Mobile Shortcut Row scrolls away below) */}
      <header className="sticky top-0 z-40 w-full bg-[var(--bg-card)]/92 backdrop-blur-md border-b border-[var(--border-light)] shadow-xs">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-2 sm:py-2.5 flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2 sm:gap-3 group shrink-0 min-w-0">
            <img
              src="/images/logo-puppap-ai.png"
              alt="PUP PAP AI"
              width={36}
              height={36}
              className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-cover border-[1.5px] border-[var(--border)] bg-white shadow-xs group-hover:scale-105 transition-transform shrink-0"
            />
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-extrabold text-sm sm:text-lg tracking-tight text-[var(--text-primary)] whitespace-nowrap">
                PUP PAP <span className="text-[var(--accent-text)]">AI</span>
              </span>
              <span className="hidden lg:inline-block px-2.5 py-0.5 rounded-full text-xs font-bold bg-[var(--accent-dim)] text-[var(--accent-text)] border border-[var(--border-accent)] whitespace-nowrap">
                FLOW TOOLS
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
            <Link
              href="/"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--accent-text)] bg-[var(--bg-deep)] border border-[var(--border-light)] transition-colors whitespace-nowrap"
            >
              <span>🏠 หน้าหลัก</span>
            </Link>
            <Link
              href="/courses"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--accent-text)] bg-[var(--bg-deep)] border border-[var(--border-light)] transition-colors whitespace-nowrap"
            >
              <span>🎓 คอร์สเรียน</span>
            </Link>

            <ThemeToggle variant="segmented" size="sm" />

            {user ? (
              <Link
                href="/"
                className="puppap-btn-primary min-h-[38px] px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1 shadow-sm whitespace-nowrap shrink-0"
              >
                <span>แดชบอร์ด</span>
                <span aria-hidden="true">→</span>
              </Link>
            ) : (
              <Link
                href="/login"
                className="puppap-btn-primary min-h-[38px] px-3 sm:px-4 py-1.5 rounded-full text-xs sm:text-sm font-bold flex items-center gap-1 shadow-sm whitespace-nowrap shrink-0"
              >
                <span>เข้าสู่ระบบ</span>
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Shortcut Row (Non-Sticky — scrolls away cleanly to maximize reading area) */}
      <nav
        aria-label="ทางลัดเมนูลัดบนมือถือ"
        className="md:hidden w-full bg-[var(--bg-card)]/95 border-b border-[var(--border-light)] px-3 py-2"
      >
        <div className="max-w-6xl mx-auto grid grid-cols-2 gap-2">
          <Link
            href="/"
            className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-extrabold text-[var(--text-primary)] bg-[var(--bg-deep)] border border-[var(--border)] shadow-2xs active:scale-95 transition-transform whitespace-nowrap"
          >
            <span>🏠 หน้าหลัก</span>
          </Link>
          <Link
            href="/courses"
            className="min-h-[38px] flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-extrabold text-[var(--accent-text)] bg-[var(--accent-dim)] border border-[var(--border-accent)] shadow-2xs active:scale-95 transition-transform whitespace-nowrap"
          >
            <span>🎓 คอร์สเรียน</span>
          </Link>
        </div>
      </nav>

      {/* Hero Header Section */}
      <section className="relative py-12 sm:py-16 px-4 sm:px-6 overflow-hidden border-b border-[var(--border-light)] bg-gradient-to-b from-[var(--bg-secondary)]/50 to-[var(--bg-primary)]">
        <div className="max-w-4xl mx-auto text-center relative z-10">
          <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--accent-text)] mb-2">
            ✨ เครื่องมือ Google Flow · คิดปุ๊บ คลิปปั๊บ
          </p>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight text-[var(--text-primary)] leading-tight mb-4">
            เครื่องมือ Flow พร้อมใช้ <span className="text-[var(--accent-text)]">{activeFlowTools.length}</span> ตัว
          </h1>

          <p className="text-sm sm:text-base text-[var(--text-secondary)] max-w-2xl mx-auto mb-6 leading-relaxed">
            แอปที่รันบนเว็บ Google Flow — เปิดจากลิงก์ได้ทันที ไม่ต้องติดตั้งโปรแกรม
            พร้อมโมเดล AI ล่าสุด (Omni 1.1 Flash, Veo 3.1, Imagen 4) อัปเดตตลอดชีพ
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 text-xs sm:text-sm">
            {user ? (
              <Link
                href="/"
                className="puppap-btn-primary px-6 py-2.5 font-bold shadow-md flex items-center gap-2"
              >
                <span>🚀 เข้าใช้งานแดชบอร์ดของคุณ</span>
              </Link>
            ) : (
              <Link
                href="/login?next=/flow-tools"
                className="puppap-btn-primary px-6 py-2.5 font-bold shadow-md flex items-center gap-2"
              >
                <span>🔑 เข้าสู่ระบบสำหรับผู้ที่ซื้อแล้ว / สมัครใช้งาน</span>
              </Link>
            )}
            <a
              href="#how-it-works"
              className="puppap-btn-secondary px-5 py-2.5 font-medium flex items-center gap-1.5"
            >
              <span>วิธีใช้งานใน 3 ขั้นตอน →</span>
            </a>
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        {/* All-in-One 999 Package Flagship Psychological Banner */}
        {!hasAllInOneAccess && (
          <AllInOneUpsellBanner variant="hero" tools={tools} source="flow_tools_banner" />
        )}

        {/* Search & Category Filter Tabs */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
            {/* Category Tabs */}
            <div className="flex items-center gap-1.5 overflow-x-auto w-full pb-2 sm:pb-0 scrollbar-none">
              {categories.map((cat) => {
                const isActive = selectedCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setSelectedCategory(cat.id)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-bold transition-all whitespace-nowrap border ${
                      isActive
                        ? 'bg-[var(--accent)] text-white border-[var(--border)] shadow-sm'
                        : 'bg-[var(--bg-card)] text-[var(--text-secondary)] border-[var(--border-light)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="mr-1">{cat.icon}</span>
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {/* Search Input */}
            <div className="relative w-full sm:w-64 shrink-0">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="🔍 ค้นหาเครื่องมือ..."
                className="w-full bg-[var(--bg-card)] border border-[var(--border-light)] rounded-full px-4 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent)] outline-none shadow-xs"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tools Grid */}
        {filteredTools.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredTools.map((tool) => (
              <FlowToolCard
                key={tool.id}
                tool={tool}
                hasAccess={ownedToolIds.has(tool.id)}
                isLoggedIn={Boolean(user)}
                hasTrial={trialToolIds.has(tool.id)}
                onStartTrial={handleStartTrial}
                isStartingTrial={startingTrialId === tool.id}
              />
            ))}
          </div>
        ) : (
          <div className="puppap-card p-12 text-center space-y-3">
            <span className="text-4xl">🔍</span>
            <h3 className="text-base font-bold text-[var(--text-primary)]">ไม่พบเครื่องมือที่ตรงกับเงื่อนไข</h3>
            <p className="text-sm text-[var(--text-muted)]">ลองเลือกหมวดหมู่อื่น หรือพิมพ์คำค้นหาใหม่อีกครั้ง</p>
            <button
              onClick={() => { setSelectedCategory('all'); setSearchQuery(''); }}
              className="puppap-btn-secondary px-4 py-1.5 text-xs mt-2"
            >
              ล้างตัวกรอง
            </button>
          </div>
        )}

        {/* How It Works Section (Flattened dividers instead of nested cards) */}
        <section id="how-it-works" className="puppap-card p-6 sm:p-8 mt-12 border-[var(--border-light)]">
          <div className="text-center max-w-xl mx-auto mb-8">
            <h2 className="text-xl sm:text-2xl font-black text-[var(--text-primary)] mb-2">
              วิธีใช้งาน Flow Tools ง่ายๆ ใน 3 ขั้นตอน
            </h2>
            <p className="text-sm text-[var(--text-secondary)]">
              ทำงานร่วมกับ Google Flow อัจฉริยะ คิดปุ๊บ คลิปปั๊บ ใช้งานได้ทันที
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 divide-y md:divide-y-0 md:divide-x divide-[var(--border-light)]">
            <div className="pt-4 md:pt-0 space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent)] text-white font-black text-sm flex items-center justify-center shadow-sm">
                1
              </div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">เลือกเครื่องมือ & กดเปิดแอป</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                เลือกลักษณะคอนเทนต์ที่ต้องการทำ เช่น คลิปขายของดุ, ละครสั้น, พอดแคสต์ แล้วกดปุ่ม &quot;เปิดใช้ Flow Tool&quot;
              </p>
            </div>

            <div className="pt-4 md:pt-0 md:pl-6 space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent)] text-white font-black text-sm flex items-center justify-center shadow-sm">
                2
              </div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">วางหัวข้อสินค้าหรือพล็อตเรื่อง</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                ใส่รายละเอียดสินค้า ลิงก์สินค้า หรือไอเดียเรื่องสั้นลงในช่องคำสั่งที่เตรียมไว้ให้
              </p>
            </div>

            <div className="pt-4 md:pt-0 md:pl-6 space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-[var(--accent)] text-white font-black text-sm flex items-center justify-center shadow-sm">
                3
              </div>
              <h3 className="font-bold text-base text-[var(--text-primary)]">ได้คลิปพร้อมขายทันที</h3>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                AI จะเรนเดอร์ภาพและวิดีโอพร้อมสคริปต์อัตโนมัติ นำไปโพสต์ Shopee, TikTok, Reels ได้ทันที
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="mt-16 border-t border-[var(--border-light)] py-8 text-center text-xs text-[var(--text-muted)]">
        <p>© 2026 PUP PAP AI — คิดปุ๊บ คลิปปั๊บ ขายได้ทุกแพลตฟอร์ม</p>
      </footer>
    </div>
  );
}
