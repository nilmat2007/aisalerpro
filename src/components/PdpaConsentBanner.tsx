'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { getConsentStatus, setMarketingConsent } from '@/lib/meta-pixel';

export default function PdpaConsentBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const status = getConsentStatus();
    if (status === null) {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  const handleChoice = (accepted: boolean) => {
    setMarketingConsent(accepted);
    setVisible(false);
  };

  return (
    <div
      role="region"
      aria-label="การตั้งค่าคุกกี้และความเป็นส่วนตัว (PDPA)"
      data-testid="pdpa-consent-banner"
      className="pointer-events-auto w-full sm:max-w-xl sm:mr-auto puppap-card px-3 py-2.5 sm:px-4 sm:py-3 border-2 border-[var(--border)] bg-[var(--bg-card)]/96 backdrop-blur-md shadow-xl animate-fade-in"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-start gap-2 min-w-0">
          <span className="text-base shrink-0 leading-snug" aria-hidden="true">
            🍪
          </span>
          <p className="text-[11px] sm:text-xs text-[var(--text-secondary)] leading-snug">
            เว็บใช้คุกกี้เพื่อพัฒนาประสบการณ์และวัดผลตาม PDPA{' '}
            <Link
              href="/privacy"
              className="text-[var(--accent-text)] font-bold underline hover:opacity-80 whitespace-nowrap"
            >
              นโยบายความเป็นส่วนตัว
            </Link>
          </p>
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => handleChoice(false)}
            className="puppap-btn-secondary min-h-[34px] px-2.5 py-1 text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            เฉพาะจำเป็น
          </button>
          <button
            type="button"
            onClick={() => handleChoice(true)}
            className="puppap-btn-primary min-h-[34px] px-3 py-1 text-[11px] sm:text-xs font-bold cursor-pointer shadow-xs whitespace-nowrap"
          >
            ยอมรับทั้งหมด
          </button>
        </div>
      </div>
    </div>
  );
}
