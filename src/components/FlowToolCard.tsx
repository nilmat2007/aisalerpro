'use client';

import React from 'react';
import Link from 'next/link';
import { getPriceInfo } from '@/lib/price-utils';
import { getShowcaseBadgeLabel } from '@/components/DramaOutputShowcase';

interface FlowToolCardProps {
  tool: any;
  hasAccess?: boolean;
  hasTrial?: boolean;
  isLoggedIn?: boolean;
  onStartTrial?: (toolId: string) => void;
  isStartingTrial?: boolean;
}

export default function FlowToolCard({
  tool,
  hasAccess = false,
  hasTrial = false,
  isLoggedIn = true,
  onStartTrial,
  isStartingTrial = false,
}: FlowToolCardProps) {
  // Parse features metadata
  const feat = (typeof tool.features === 'object' && tool.features !== null && !Array.isArray(tool.features))
    ? tool.features
    : {};

  const modelsUsed = Array.isArray(feat.models_used) ? feat.models_used : [];
  const tags = Array.isArray(feat.tags) ? feat.tags : [];
  const tierRequired = feat.tier_required || 'pro';
  const category = feat.category || 'video';

  const posterImg = tool.poster_url || null;
  const logoImg = tool.logo_url || null;
  const version = tool.version || 'v1.0.0';
  const badgeText = tool.badge_text || null;
  const trialAvailable = tool.trial_enabled && Boolean(tool.trial_flow_url);
  const isCourseBonusTool =
    feat.included_in_course_slug === 'tiktok-ai-affiliate' ||
    tool.slug === 'puppap-fashion-studio' ||
    tool.slug === 'puppap-ugc-product';
  const guideDriveUrl = feat.guide_drive_url || null;

  // Helper for tier badge text
  const getTierLabel = (tier: string) => {
    switch (tier.toLowerCase()) {
      case 'vip':
        return { label: 'PUP VIP', color: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30' };
      case 'starter':
        return { label: 'PUP Starter', color: 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30' };
      case 'pro':
      default:
        return { label: 'PUP Pro', color: 'bg-[var(--accent-dim)] text-[var(--accent-text)] border-[var(--border-accent)]' };
    }
  };

  const tierInfo = getTierLabel(tierRequired);
  const priceInfo = getPriceInfo(tool.price, feat);
  const isComingSoon =
    tool.slug === 'coming-soon' ||
    !tool.is_active ||
    (Boolean(tool.is_coming_soon) && tool.slug !== 'tiktok-ai-affiliate') ||
    !priceInfo.hasPrice;

  return (
    <div className={`puppap-card puppap-cv-card overflow-hidden flex flex-col h-full transition-transform duration-200 hover:-translate-y-1 hover:shadow-xl ${
      hasAccess ? 'border-emerald-500/50' : ''
    }`}>
      {/* 16:10 Aspect Ratio Cover Poster */}
      <div className="relative aspect-[16/10] w-full overflow-hidden bg-stone-900 border-b border-[var(--border-light)] group">
        {posterImg ? (
          <img
            src={posterImg}
            alt={tool.name}
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-[var(--bg-secondary)] to-[var(--bg-deep)]">
            <span className="text-4xl">{tool.icon || '🎬'}</span>
          </div>
        )}

        {/* Top Badges */}
        <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 z-10 flex-wrap">
          {badgeText && (
            <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-[var(--accent)] text-white shadow-md flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
              {badgeText}
            </span>
          )}
          {!hasAccess && isCourseBonusTool && (
            <span className="px-2.5 py-1 text-xs font-black rounded-full bg-amber-500 text-stone-950 shadow-md flex items-center gap-1">
              <span>🎁 แถมฟรีในคอร์ส ฿159 / แพ็กเหมา ฿999</span>
            </span>
          )}
          {hasAccess && (
            <span className="px-2.5 py-1 text-xs font-bold rounded-full bg-emerald-700 text-white shadow-md flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-white"></span>
              ปลดล็อกแล้ว
            </span>
          )}
        </div>

        {/* Top Right Tier Badge (solid translucent bg on mobile instead of expensive backdrop-blur) */}
        <div className="absolute top-2.5 right-2.5 z-10">
          <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold border ${tierInfo.color} shadow-sm bg-white/95 dark:bg-stone-950/92`}>
            {hasAccess ? (
              <svg className="w-3 h-3 text-emerald-600 dark:text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <polyline points="20 6 9 17 4 12" />
              </svg>
            ) : (
              <svg className="w-3 h-3 text-[var(--accent-text)]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
            )}
            {tierInfo.label}
          </span>
        </div>

        {/* Bottom Left Showcase Badge for tools with real output showcase */}
        {getShowcaseBadgeLabel(tool.slug) && (
          <Link
            href={`/tool/${tool.slug}`}
            className="absolute bottom-2.5 left-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-400 text-stone-950 text-[11px] font-bold shadow-lg hover:scale-105 transition-transform"
          >
            <span>🎬</span>
            <span>{getShowcaseBadgeLabel(tool.slug)}</span>
          </Link>
        )}

        {/* Bottom Right Prominent Price Tag on Poster */}
        {!hasAccess && priceInfo.hasPrice && (
          <div className="absolute bottom-2.5 right-2.5 z-10 flex items-center gap-1.5 px-3 py-1 rounded-xl bg-stone-950/92 border border-amber-400/60 shadow-lg">
            <span className="text-[11px] text-stone-400 line-through font-mono">
              ฿{priceInfo.formattedOriginal}
            </span>
            <span className="text-sm sm:text-base font-black text-amber-300 tracking-tight">
              ฿{priceInfo.formattedPrice}
            </span>
          </div>
        )}
      </div>

      {/* Card Body */}
      <div className="p-4 sm:p-5 flex flex-col flex-1">
        {/* App Logo & Title Row */}
        <div className="flex items-start gap-3.5 mb-3">
          <div className="relative w-14 h-14 rounded-2xl overflow-hidden shrink-0 border border-[var(--border)] bg-white shadow-sm flex items-center justify-center">
            {logoImg ? (
              <img
                src={logoImg}
                alt=""
                width={56}
                height={56}
                loading="lazy"
                decoding="async"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-2xl">{tool.icon || '⚡'}</span>
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-base font-bold text-[var(--text-primary)] truncate" title={tool.name}>
                {tool.name}
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-[var(--bg-deep)] border border-[var(--border-light)] text-xs font-mono font-bold text-[var(--accent-text)] shrink-0">
                {version}
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)] mt-1 line-clamp-1">
              หมวด: <span className="font-semibold text-[var(--text-secondary)] uppercase">{category}</span>
            </p>
          </div>
        </div>

        {/* Short Description */}
        <p className="text-sm text-[var(--text-secondary)] line-clamp-2 mb-3 leading-relaxed flex-grow">
          {tool.description || 'เครื่องมือสร้างสรรค์วิดีโอ AI อัตโนมัติ คิดปุ๊บ คลิปปั๊บ'}
        </p>

        {/* AI Model Badges (airefills style) */}
        {modelsUsed.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-3" aria-label="โมเดล AI ที่ใช้">
            {modelsUsed.map((m: any, idx: number) => {
              const isVideo = m.type === 'video';
              return (
                <span
                  key={idx}
                  title={`${isVideo ? 'โมเดลวิดีโอ' : 'โมเดลภาพ'}: ${m.name}`}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                    isVideo
                      ? 'bg-indigo-950/90 text-indigo-100 border-indigo-700/50 dark:bg-indigo-950 dark:text-indigo-200'
                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30'
                  }`}
                >
                  {isVideo ? (
                    <svg className="w-3 h-3 text-indigo-300 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z" />
                      <path d="m6.2 5.3 3.1 3.9" />
                      <path d="m12.4 3.4 3.1 4" />
                      <path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                    </svg>
                  ) : (
                    <svg className="w-3 h-3 text-amber-700 dark:text-amber-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
                      <circle cx="9" cy="9" r="2" />
                      <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
                    </svg>
                  )}
                  <span className="truncate max-w-[140px] sm:max-w-[170px]">{m.name}</span>
                  {m.customizable && (
                    <svg className="w-2.5 h-2.5 opacity-60 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <line x1="21" x2="14" y1="4" y2="4" />
                      <line x1="10" x2="3" y1="4" y2="4" />
                      <line x1="21" x2="12" y1="12" y2="12" />
                      <line x1="8" x2="3" y1="12" y2="12" />
                      <line x1="21" x2="16" y1="20" y2="20" />
                      <line x1="12" x2="3" y1="20" y2="20" />
                    </svg>
                  )}
                </span>
              );
            })}
          </div>
        )}

        {/* Feature Tags (Chips) */}
        {tags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-4">
            {tags.slice(0, 4).map((tag: string, i: number) => (
              <span
                key={i}
                className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--bg-deep)] border border-[var(--border-light)] text-xs font-medium text-[var(--text-secondary)]"
              >
                <span className="text-[var(--accent-text)] font-bold">#</span>
                {tag}
              </span>
            ))}
          </div>
        )}

        {/* Prominent Pricing Box (Before Action Buttons) */}
        <div className="mt-auto pt-3 border-t border-[var(--border-light)] space-y-3">
          {hasAccess ? (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/30">
              <span className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                ✅ ปลดล็อกสิทธิ์แล้ว
              </span>
              <span className="text-xs font-semibold text-[var(--text-secondary)]">
                ใช้งานได้ตลอดชีพ
              </span>
            </div>
          ) : priceInfo.hasPrice ? (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-[var(--bg-deep)] border border-[var(--border-accent)]">
              <div className="flex flex-col">
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-[var(--text-muted)] line-through font-medium">
                    ปกติ ฿{priceInfo.formattedOriginal}
                  </span>
                  <span className="px-1.5 py-0.2 rounded bg-rose-600 text-white text-[10px] font-black">
                    ลด {priceInfo.discountPercent}%
                  </span>
                </div>
                <span className="text-[11px] text-[var(--text-secondary)] font-semibold">
                  {isCourseBonusTool ? '🎁 แถมฟรีในคอร์ส ฿159 หรือเหมาทุกตัว ฿999' : 'ซื้อขาดตลอดชีพ · หรือเหมาทุกตัว ฿999'}
                </span>
              </div>

              <div className="text-right">
                <div className="text-xl sm:text-2xl font-black text-[var(--accent-text)] leading-none">
                  ฿{priceInfo.formattedPrice}
                </div>
                <span className="text-[10px] font-bold text-[var(--text-muted)]">
                  บาท (ครั้งเดียวจบ)
                </span>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--bg-deep)] border border-[var(--border-light)]">
              <span className="text-xs font-bold text-[var(--text-muted)]">⏳ เร็วๆ นี้</span>
              <span className="text-xs text-[var(--text-muted)]">กำลังพัฒนา</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            {/* Guide / Unlock Info Button */}
            <Link
              href={`/tool/${tool.slug}`}
              title="ดูคู่มือการใช้งานและลิงก์เครื่องมือ"
              className="puppap-btn-secondary h-10 px-3 flex items-center justify-center gap-1 text-xs font-bold shrink-0 hover:scale-105 transition-transform"
            >
              <span>{hasAccess ? '📖 คู่มือ' : isLoggedIn ? '🔑 มีรหัส?' : '📖 ดูข้อมูล'}</span>
            </Link>

            {/* Primary Action Button */}
            {hasAccess ? (
              tool.flow_url ? (
                <a
                  href={tool.flow_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="puppap-btn-primary flex-1 h-10 px-4 text-xs sm:text-sm flex items-center justify-center gap-1.5 shadow-md"
                >
                  <span>🚀 เปิดใช้ Flow Tool</span>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" y1="14" x2="21" y2="3" />
                  </svg>
                </a>
              ) : (
                <Link
                  href={`/tool/${tool.slug}`}
                  className="puppap-btn-primary flex-1 h-10 px-4 text-xs sm:text-sm flex items-center justify-center gap-1.5"
                >
                  <span>🚀 เข้าใช้งาน</span>
                  <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </Link>
              )
            ) : isComingSoon ? (
              <button
                disabled
                className="puppap-btn-secondary flex-1 h-10 px-4 text-xs sm:text-sm font-bold opacity-60 cursor-not-allowed"
              >
                ⏳ เปิดตัวเร็วๆ นี้
              </button>
            ) : hasTrial ? (
              <div className="flex-1 flex gap-2">
                <Link
                  href={`/tool/${tool.slug}?trial=1`}
                  className="flex-1 h-10 px-3 rounded-full bg-amber-500 hover:bg-amber-400 text-stone-950 font-bold text-xs sm:text-sm flex items-center justify-center gap-1 shadow-sm transition-colors text-center"
                >
                  <span>▶️ ทดลอง</span>
                </Link>
                <Link
                  href={`/checkout/${tool.slug}`}
                  className="puppap-btn-primary px-3.5 h-10 text-xs sm:text-sm font-black flex items-center justify-center shadow-sm"
                >
                  <span>🛒 ซื้อ ฿{priceInfo.formattedPrice}</span>
                </Link>
              </div>
            ) : trialAvailable && onStartTrial ? (
              <div className="flex-1 flex gap-1.5">
                <button
                  onClick={() => onStartTrial(tool.id)}
                  disabled={isStartingTrial}
                  className="h-10 px-3 rounded-full bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs flex items-center justify-center gap-1 border border-emerald-800 shadow-md transition-colors disabled:opacity-50"
                >
                  <span>{isStartingTrial ? '⏳...' : '🎁 ทดลองฟรี'}</span>
                </button>
                <Link
                  href={`/checkout/${tool.slug}`}
                  className="puppap-btn-primary flex-1 h-10 px-3 text-xs sm:text-sm font-black flex items-center justify-center gap-1 shadow-md"
                >
                  <span>🛒 ซื้อ ฿{priceInfo.formattedPrice}</span>
                </Link>
              </div>
            ) : (
              <Link
                href={`/checkout/${tool.slug}`}
                className="puppap-btn-primary flex-1 h-10 px-4 text-xs sm:text-sm font-black flex items-center justify-center gap-1.5 shadow-md"
              >
                <span>🛒 สั่งซื้อทันที ฿{priceInfo.formattedPrice}</span>
              </Link>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
