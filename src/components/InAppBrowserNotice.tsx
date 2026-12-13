'use client';

import { useEffect, useState } from 'react';
import {
  IN_APP_LABELS,
  buildAndroidChromeIntent,
  type InAppDetection,
} from '@/lib/in-app-browser';

/**
 * Guidance shown on /login when the page is opened inside Messenger / Facebook / IG / LINE / TikTok.
 * Google refuses OAuth in embedded webviews, so we walk the customer to Chrome / Safari
 * while keeping the exact URL (including ?next=/checkout/<slug>) so they return to the same tool.
 */
export default function InAppBrowserNotice({
  detection,
  onOpenExternalClick,
}: {
  detection: InAppDetection;
  onOpenExternalClick?: (method: 'copy' | 'chrome_intent') => void;
}) {
  const [href, setHref] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setHref(window.location.href);
  }, []);

  if (!detection.isInApp || !detection.app) return null;

  const appLabel = IN_APP_LABELS[detection.app];
  const isIos = detection.os === 'ios';
  const isAndroid = detection.os === 'android';
  const browserName = isIos ? 'Safari' : 'Chrome';

  const handleCopy = async () => {
    const target = href || window.location.href;
    try {
      await navigator.clipboard.writeText(target);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = target;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
    }
    setCopied(true);
    onOpenExternalClick?.('copy');
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      role="alert"
      className="w-full text-left rounded-2xl border-2 border-amber-500/60 bg-amber-500/10 p-4 sm:p-5 space-y-3"
    >
      <div className="space-y-1">
        <p className="text-sm sm:text-base font-black text-[var(--text-primary)]">
          คุณกำลังเปิดหน้านี้ในแอป {appLabel}
        </p>
        <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
          Google ไม่อนุญาตให้เข้าสู่ระบบภายในแอปแชท เพื่อความปลอดภัยของบัญชี กรุณาเปิดหน้านี้ใน{' '}
          <strong className="text-[var(--text-primary)]">{browserName}</strong> ก่อนครับ
          (ระบบจะพากลับมาที่รายการเดิมของคุณอัตโนมัติ)
        </p>
      </div>

      <ol className="space-y-2 text-sm text-[var(--text-primary)]">
        {detection.app === 'line' ? (
          <>
            <li className="flex gap-2">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center">1</span>
              <span>
                แตะปุ่ม <strong>⋮</strong> หรือ <strong>···</strong> มุมขวาบน
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center">2</span>
              <span>
                เลือก <strong>&quot;เปิดในเบราว์เซอร์&quot;</strong> (Open in browser)
              </span>
            </li>
          </>
        ) : isIos ? (
          <>
            <li className="flex gap-2">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center">1</span>
              <span>
                แตะปุ่ม <strong>···</strong> (มุมขวาบน หรือมุมขวาล่างของจอ)
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center">2</span>
              <span>
                เลือก <strong>&quot;เปิดใน Safari&quot;</strong> หรือ <strong>&quot;เปิดในเบราว์เซอร์&quot;</strong>
              </span>
            </li>
          </>
        ) : (
          <>
            <li className="flex gap-2">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center">1</span>
              <span>
                แตะปุ่มเมนู <strong>⋮</strong> มุมขวาบน
              </span>
            </li>
            <li className="flex gap-2">
              <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center">2</span>
              <span>
                เลือก <strong>&quot;เปิดในเบราว์เซอร์&quot;</strong> หรือ <strong>&quot;เปิดใน Chrome&quot;</strong>
              </span>
            </li>
          </>
        )}
        <li className="flex gap-2">
          <span className="shrink-0 w-6 h-6 rounded-full bg-amber-500 text-slate-950 text-xs font-black flex items-center justify-center">3</span>
          <span>กด &quot;เข้าสู่ระบบด้วย Google&quot; ในหน้าที่เปิดขึ้นมาใหม่</span>
        </li>
      </ol>

      <div className="flex flex-col sm:flex-row gap-2 pt-1">
        {isAndroid && href && (
          <a
            href={buildAndroidChromeIntent(href)}
            onClick={() => onOpenExternalClick?.('chrome_intent')}
            className="flex-1 text-center px-4 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-black transition-colors"
          >
            เปิดใน Chrome ทันที
          </a>
        )}
        <button
          type="button"
          onClick={handleCopy}
          className="flex-1 px-4 py-3 rounded-xl border-2 border-amber-500/60 bg-[var(--bg-card)] text-[var(--text-primary)] text-sm font-bold hover:bg-[var(--bg-hover)] transition-colors"
        >
          {copied ? '✅ คัดลอกลิงก์แล้ว — วางใน ' + browserName : '📋 คัดลอกลิงก์ไปวางใน ' + browserName}
        </button>
      </div>
    </div>
  );
}
