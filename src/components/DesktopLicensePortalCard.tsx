'use client';

import React, { useState } from 'react';
import type { MemberDolaLicenseInfo } from '@/lib/dola-product';

interface DesktopLicensePortalCardProps {
  licenseInfo: MemberDolaLicenseInfo | null;
  toolName?: string;
  unlockNotice?: string;
  hasTutorialVideos?: boolean;
  tutorialVideoCount?: number;
}

export default function DesktopLicensePortalCard({
  licenseInfo,
  toolName = 'PUP PAP DOLA',
  unlockNotice,
  hasTutorialVideos = false,
  tutorialVideoCount = 0,
}: DesktopLicensePortalCardProps) {
  const [copiedKey, setCopiedKey] = useState(false);
  const [copiedSha, setCopiedSha] = useState(false);

  const handleCopyKey = async () => {
    if (!licenseInfo?.licenseKey) return;
    try {
      await navigator.clipboard.writeText(licenseInfo.licenseKey);
      setCopiedKey(true);
      setTimeout(() => setCopiedKey(false), 2500);
    } catch {
      // Fallback for restricted clipboard
    }
  };

  const handleCopySha = async () => {
    if (!licenseInfo?.latestRelease?.sha256) return;
    try {
      await navigator.clipboard.writeText(licenseInfo.latestRelease.sha256);
      setCopiedSha(true);
      setTimeout(() => setCopiedSha(false), 2500);
    } catch {
      // Ignore
    }
  };

  if (!licenseInfo) {
    return (
      <div
        data-testid="desktop-license-portal-pending"
        className="mt-6 w-full max-w-2xl puppap-card p-5 sm:p-6 border-2 border-emerald-500/50 text-center space-y-3"
      >
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-700 text-white">
          <span>✓</span>
          <span>ปลดล็อกสิทธิ์แล้ว</span>
        </div>
        <h2 className="text-base sm:text-lg font-black text-[var(--text-primary)]">
          บัญชีของคุณมีสิทธิ์ใช้งาน {toolName} แล้ว
        </h2>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
          หากยังไม่พบ License Key (`PPD-...`) แสดงในหน้านี้ กรุณารีเฟรชหน้าจออีกครั้ง หรือทักแชทแจ้งอีเมลให้แอดมินออกคีย์ผูกกับบัญชีของคุณได้ทันทีครับ
        </p>
        <div className="pt-1 flex flex-wrap justify-center gap-2.5">
          <a
            href="https://m.me/100083126689322"
            target="_blank"
            rel="noopener noreferrer"
            className="puppap-btn-primary px-5 py-2.5 text-xs sm:text-sm font-black inline-flex items-center gap-1.5"
          >
            <span>💬 แจ้งแอดมินรับ License Key</span>
          </a>
        </div>
      </div>
    );
  }

  const isBanned = licenseInfo.status !== 'active';
  const isExpired = !licenseInfo.isLifetime && (licenseInfo.daysLeft ?? 0) <= 0;
  const isHealthy = !isBanned && !isExpired;
  const quotaPct = Math.min(
    100,
    Math.round(
      (licenseInfo.aiUsage.usedToday / Math.max(1, licenseInfo.aiUsage.dailyLimit)) * 100
    )
  );
  const release = licenseInfo.latestRelease;

  return (
    <section
      aria-label="พอร์ทัล License Key และดาวน์โหลดโปรแกรม PUP PAP DOLA"
      data-testid="desktop-license-portal"
      className={`mt-6 w-full max-w-2xl puppap-card p-5 sm:p-6 border-2 text-left space-y-5 shadow-lg ${
        isHealthy ? 'border-emerald-500/55' : 'border-rose-500/60'
      }`}
    >
      {/* Status Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold text-white ${
            isHealthy ? 'bg-emerald-700' : 'bg-rose-700'
          }`}
        >
          <span>{isHealthy ? '✓' : '⛔'}</span>
          <span>
            {isBanned
              ? 'License Key ถูกระงับการใช้งาน'
              : isExpired
                ? 'License Key หมดอายุแล้ว'
                : 'ปลดล็อกแล้ว · พร้อมติดตั้งบน Windows'}
          </span>
        </span>
        <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--bg-deep)] border border-[var(--border-light)] text-[var(--text-secondary)]">
          💻 {licenseInfo.planLabel}
        </span>
      </div>

      {unlockNotice && (
        <p className="text-xs sm:text-sm font-semibold text-emerald-800 dark:text-emerald-300">
          {unlockNotice}
        </p>
      )}

      {/* Prominent License Key Box */}
      <div className="p-4 rounded-2xl bg-[var(--bg-deep)] border border-[var(--border-accent)] space-y-2.5">
        <div className="text-xs font-bold text-[var(--text-secondary)]">
          🔑 License Key ส่วนตัวของคุณ (นำไปกรอกในโปรแกรม Windows)
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <code
            data-testid="dola-member-license-key"
            className="text-base sm:text-xl font-black font-mono tracking-wider text-[var(--accent-text)] select-all break-all"
          >
            {licenseInfo.licenseKey}
          </code>
          <button
            type="button"
            onClick={handleCopyKey}
            data-testid="dola-copy-key-btn"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[var(--accent)] hover:opacity-90 text-white text-xs sm:text-sm font-black inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-opacity shadow-sm"
          >
            <span>{copiedKey ? '✓ คัดลอกคีย์แล้ว!' : '📋 คัดลอก License Key'}</span>
          </button>
        </div>
      </div>

      {/* Live Status Grid: HWID + Managed AI Quota */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {/* HWID Machine Lock Card */}
        <div className="p-3.5 rounded-xl bg-[var(--bg-deep)] border border-[var(--border-light)] space-y-1.5">
          <div className="text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wide">
            สถานะการผูกเครื่อง (HWID Lock)
          </div>
          {licenseInfo.isMachineBound ? (
            <>
              <div className="text-xs sm:text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                🔒 ผูกเครื่องแล้ว
              </div>
              <div className="font-mono text-[11px] text-[var(--text-secondary)] break-all">
                {licenseInfo.hwid}
              </div>
              {licenseInfo.appVersion && (
                <div className="text-[11px] text-[var(--text-muted)]">
                  เวอร์ชันล่าสุดที่เปิด: v{licenseInfo.appVersion}
                </div>
              )}
            </>
          ) : (
            <>
              <div className="text-xs sm:text-sm font-extrabold text-amber-700 dark:text-amber-300">
                ✨ ยังไม่ผูกเครื่อง (พร้อมเปิดใช้งาน)
              </div>
              <p className="text-[11px] text-[var(--text-secondary)]">
                กรอกคีย์ในโปรแกรมเพื่อผูกสิทธิ์กับคอมพิวเตอร์ของคุณโดยอัตโนมัติ
              </p>
            </>
          )}
          <p className="text-[11px] text-[var(--text-muted)] pt-0.5 leading-snug">
            เปลี่ยนคอม/ลง Windows ใหม่? แจ้งแอดมินกด Reset HWID ให้ได้ฟรีทาง Messenger
          </p>
        </div>

        {/* Managed AI Proxy Daily Quota Card */}
        <div className="p-3.5 rounded-xl bg-[var(--bg-deep)] border border-[var(--border-light)] space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[var(--text-muted)] uppercase tracking-wide">
              โควต้า AI กลางวันนี้
            </span>
            <span className="text-xs font-black text-[var(--text-primary)]">
              {licenseInfo.aiUsage.usedToday} / {licenseInfo.aiUsage.dailyLimit} ครั้ง
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-stone-300 dark:bg-stone-800 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                quotaPct >= 90 ? 'bg-rose-500' : 'bg-emerald-500'
              }`}
              style={{ width: `${quotaPct}%` }}
            />
          </div>
          <p className="text-[11px] text-[var(--text-secondary)] leading-snug">
            เหลือวันนี้{' '}
            <b className="text-[var(--text-primary)]">{licenseInfo.aiUsage.remainingToday} ครั้ง</b>{' '}
            (รีเซ็ตทุกเที่ยงคืนเวลาไทย) · โหมดฟรี Chrome CDP และ API Key ส่วนตัวใช้ได้ไม่จำกัด
          </p>
        </div>
      </div>

      {/* Download Installer CTA */}
      <div className="p-4 rounded-2xl bg-[var(--bg-deep)] border border-[var(--border-light)] space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="text-xs sm:text-sm font-black text-[var(--text-primary)]">
              ⬇️ ดาวน์โหลดตัวติดตั้งสำหรับ Windows 10/11
            </div>
            <div className="text-[11px] text-[var(--text-secondary)]">
              เวอร์ชันล่าสุด: <b>v{release?.version || '1.0.0'}</b> · รองรับ Auto-Update ภายในโปรแกรม
            </div>
          </div>

          {release?.downloadUrl ? (
            <a
              href={release.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="dola-download-installer-btn"
              className="min-h-[44px] puppap-btn-primary px-5 py-2.5 text-xs sm:text-sm font-black inline-flex items-center justify-center gap-2 shadow-md shrink-0"
            >
              <span>⬇️ ดาวน์โหลด Setup (.exe)</span>
            </a>
          ) : (
            <a
              href="https://m.me/100083126689322"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] puppap-btn-secondary px-4 py-2.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 shrink-0"
            >
              <span>💬 รับลิงก์ดาวน์โหลดจากแอดมิน</span>
            </a>
          )}
        </div>

        {release?.changelog && (
          <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] bg-[var(--bg-card)] border border-[var(--border-light)] rounded-xl px-3 py-2 leading-relaxed">
            📝 {release.changelog}
          </p>
        )}

        {release?.sha256 && (
          <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
            <span className="font-mono truncate">SHA256: {release.sha256}</span>
            <button
              type="button"
              onClick={handleCopySha}
              className="text-[var(--accent-text)] font-bold shrink-0 cursor-pointer hover:underline"
            >
              {copiedSha ? 'คัดลอกแล้ว' : 'คัดลอก SHA256'}
            </button>
          </div>
        )}
      </div>

      {/* 3-Step Quick Start + Tutorial Jump */}
      <div className="space-y-2">
        <div className="text-xs font-extrabold text-[var(--text-primary)]">
          ขั้นตอนเริ่มใช้งานใน 30 วินาที:
        </div>
        <ol className="text-xs text-[var(--text-secondary)] space-y-1 list-decimal list-inside leading-relaxed">
          <li>ดาวน์โหลดและติดตั้งไฟล์ <code className="font-mono">PUP_PAP_DOLA_Setup.exe</code> บนเครื่อง Windows</li>
          <li>เปิดไอคอน <b>PUP PAP DOLA</b> บนหน้าจอ Desktop</li>
          <li>วาง License Key <code className="font-mono font-bold text-[var(--accent-text)]">{licenseInfo.licenseKey}</code> แล้วกดยืนยันสิทธิ์เพื่อเริ่มสร้างคลิปได้เลย</li>
        </ol>

        <div className="pt-2 flex flex-wrap items-center gap-2.5">
          {hasTutorialVideos && (
            <a
              href="#tutorial-video-section"
              className="min-h-[44px] puppap-btn-secondary px-4 py-2 text-xs sm:text-sm font-black inline-flex items-center gap-1.5 border-2 border-amber-500/50 text-amber-800 dark:text-amber-300"
            >
              <span>
                {tutorialVideoCount > 1
                  ? `🎬 ดูคลิปสอนใช้งาน (${tutorialVideoCount} คลิป) ↓`
                  : '🎬 ดูคลิปสอนใช้งานด้านล่าง ↓'}
              </span>
            </a>
          )}
          <a
            href="https://m.me/100083126689322"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] puppap-btn-secondary px-4 py-2 text-xs font-bold inline-flex items-center gap-1.5"
          >
            <span>💬 ขอ Reset HWID / ติดต่อซัพพอร์ต</span>
          </a>
        </div>
      </div>
    </section>
  );
}
