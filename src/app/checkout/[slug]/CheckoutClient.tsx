'use client';

import React, { useState, useEffect, useRef } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import ThemeToggle from '@/components/ThemeToggle';
import CoursePosterLightbox from '@/components/CoursePosterLightbox';
import CourseBonusToolsShowcase from '@/components/CourseBonusToolsShowcase';
import { COURSE_LESSON_COUNT, getAllInOnePricing } from '@/lib/all-in-one-pricing';
import QRCode from 'qrcode';

const AllInOneUpsellBanner = dynamic(
  () => import('@/components/AllInOneUpsellBanner'),
  {
    ssr: false,
    loading: () => <div className="h-[420px] w-full rounded-3xl puppap-skeleton" />,
  }
);
import {
  generatePromptPayPayload,
  PROMPTPAY_ID,
  PROMPTPAY_DISPLAY,
  PROMPTPAY_RECEIVER_NAME,
} from '@/lib/promptpay';
import { getPriceInfo } from '@/lib/price-utils';
import { getToolFlowLink } from '@/lib/sanitize-tool';
import {
  captureUtmContent,
  fbInitiateCheckout,
  fbPurchase,
  trackFunnelEvent,
} from '@/lib/meta-pixel';
import { detectInAppBrowser, type InAppDetection } from '@/lib/in-app-browser';

// Multi-zone & high-contrast QR code scanner for Thai Bank Mini-QR codes on slips (lazy-loaded on slip upload)
async function decodeSlipQrCode(img: HTMLImageElement): Promise<string | null> {
  try {
    const { default: jsQR } = await import('jsqr');
    const zones = [
      // 1. Full image
      { sx: 0, sy: 0, sw: 1, sh: 1, scale: 1 },
      // 2. Bottom half (where most Thai banking apps place Mini-QR)
      { sx: 0, sy: 0.42, sw: 1, sh: 0.58, scale: 1.5 },
      // 3. Bottom-right quadrant (K PLUS, SCB, Krungsri, BBL)
      { sx: 0.35, sy: 0.45, sw: 0.65, sh: 0.55, scale: 2.0 },
      // 4. Bottom-left quadrant (Krungthai NEXT, TTB, GSB)
      { sx: 0, sy: 0.45, sw: 0.65, sh: 0.55, scale: 2.0 },
      // 5. Middle-right zone (short slips)
      { sx: 0.35, sy: 0.2, sw: 0.65, sh: 0.6, scale: 1.8 },
    ];

    const scanCanvas = document.createElement('canvas');
    const scanCtx = scanCanvas.getContext('2d', { willReadFrequently: true });
    if (!scanCtx) return null;

    for (const z of zones) {
      const cropX = Math.floor(img.width * z.sx);
      const cropY = Math.floor(img.height * z.sy);
      const cropW = Math.max(64, Math.floor(img.width * z.sw));
      const cropH = Math.max(64, Math.floor(img.height * z.sh));

      const targetW = Math.min(1600, Math.round(cropW * z.scale));
      const targetH = Math.min(1600, Math.round(cropH * z.scale));

      scanCanvas.width = targetW;
      scanCanvas.height = targetH;
      scanCtx.fillStyle = '#FFFFFF';
      scanCtx.fillRect(0, 0, targetW, targetH);
      scanCtx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);

      const imageData = scanCtx.getImageData(0, 0, targetW, targetH);
      const decoded = jsQR(imageData.data, targetW, targetH, {
        inversionAttempts: 'attemptBoth',
      });
      if (decoded?.data && decoded.data.trim().length >= 18) {
        return decoded.data.trim();
      }
    }
  } catch (e) {
    console.warn('QR scan warning:', e);
  }
  return null;
}

// Compress and resize mobile slip images (up to 1280px JPEG @ 0.85 quality) + extract Bank Mini-QR
async function prepareSlipImage(file: File): Promise<{
  blob: Blob;
  base64: string;
  mimeType: string;
  qrPayload: string | null;
}> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์รูปภาพได้'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const img = new Image();
      img.onerror = () => {
        resolve({
          blob: file,
          base64: dataUrl,
          mimeType: file.type || 'image/jpeg',
          qrPayload: null,
        });
      };
      img.onload = async () => {
        try {
          const qrPayload = await decodeSlipQrCode(img);

          const maxDim = 1280;
          let width = img.width;
          let height = img.height;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve({
              blob: file,
              base64: dataUrl,
              mimeType: file.type || 'image/jpeg',
              qrPayload,
            });
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const compressedBase64 = canvas.toDataURL('image/jpeg', 0.85);
          canvas.toBlob(
            (blob) => {
              resolve({
                blob: blob || file,
                base64: compressedBase64,
                mimeType: 'image/jpeg',
                qrPayload,
              });
            },
            'image/jpeg',
            0.85
          );
        } catch (err) {
          resolve({
            blob: file,
            base64: dataUrl,
            mimeType: file.type || 'image/jpeg',
            qrPayload: null,
          });
        }
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function CheckoutClient({
  tool,
  userEmail,
  userId,
  isGuest = false,
  alreadyOwned = false,
  initialOrder = null,
  allTools = null,
}: {
  tool: any;
  userEmail: string;
  userId: string;
  isGuest?: boolean;
  alreadyOwned?: boolean;
  initialOrder?: any;
  allTools?: any[] | null;
}) {
  const hasInitialPending = initialOrder?.status === 'pending';
  const [step, setStep] = useState(hasInitialPending ? 3 : 2);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(initialOrder?.slip_url || null);
  const [isUploading, setIsUploading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [qrServerFailed, setQrServerFailed] = useState(false);
  const [downloadingQr, setDownloadingQr] = useState(false);
  const [returnedForSlip, setReturnedForSlip] = useState(false);
  const [inApp, setInApp] = useState<InAppDetection>({
    isInApp: false,
    app: null,
    os: 'other',
  });
  const slipSectionRef = useRef<HTMLDivElement | null>(null);
  const [orderStatus, setOrderStatus] = useState<'idle' | 'pending' | 'approved' | 'rejected'>(
    initialOrder?.status === 'pending'
      ? 'pending'
      : initialOrder?.status === 'rejected'
      ? 'rejected'
      : 'idle'
  );
  const cleanInitialNote = initialOrder?.admin_note
    ? String(initialOrder.admin_note).replace(/\[[A-Z0-9_-]+[^\]]*\]/g, '').trim()
    : '';
  const [rejectionNote, setRejectionNote] = useState<string>(cleanInitialNote);
  const [sharedKeyNotice, setSharedKeyNotice] = useState<string | null>(null);
  const [pollExhausted, setPollExhausted] = useState(false);
  const [manualChecking, setManualChecking] = useState(false);
  const [upsellExpanded, setUpsellExpanded] = useState(false);
  const router = useRouter();
  const upsellPricing = getAllInOnePricing(allTools, tool?.slug || null);

  const posterImage = tool.poster_url || null;
  const isAllInOne =
    tool.slug === 'puppap-all-in-one' ||
    tool.id === '422e791a-a8f5-4821-9ae2-097adfcfa4d5' ||
    tool.features?.category === 'bundle';
  const isCourse = tool.slug === 'tiktok-ai-affiliate' || tool.category === 'course';
  const isBundleItem =
    isCourse ||
    tool.slug === 'puppap-fashion-studio' ||
    tool.slug === 'puppap-ugc-product';
  const destinationUrl = isAllInOne
    ? '/'
    : isCourse
    ? `/course/${tool.slug}`
    : `/tool/${tool.slug}`;

  // Clean price display without duplicate 'บาท'
  const rawPrice = String(tool.price || '0').replace(/[^0-9.]/g, '');
  const numericPrice = parseFloat(rawPrice) || 0;
  const displayPrice = numericPrice > 0 ? numericPrice.toLocaleString() : String(tool.price || '0').replace(/บาท/g, '').trim();
  const priceInfo = getPriceInfo(tool.price, tool.features);

  useEffect(() => {
    setInApp(detectInAppBrowser(navigator.userAgent));
    captureUtmContent();
    if (isGuest) {
      trackFunnelEvent('checkout_guest_view', {
        utm_content: `guest_${tool?.slug || 'checkout'}`,
      });
    }
    if (!alreadyOwned && initialOrder?.status !== 'approved') {
      fbInitiateCheckout({
        contentName: tool?.slug || 'tiktok-ai-affiliate',
        contentId: tool?.slug || 'tiktok-ai-affiliate',
        value: numericPrice || 159,
        currency: 'THB',
      });
    }
  }, [alreadyOwned, initialOrder?.status, isGuest, numericPrice, tool?.slug]);

  useEffect(() => {
    if (isGuest || alreadyOwned || hasInitialPending) return;
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('slip') === '1') {
        setReturnedForSlip(true);
        setTimeout(() => {
          slipSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 250);
      }
    } catch {
      // ignore
    }
  }, [isGuest, alreadyOwned, hasInitialPending]);

  const checkOrderStatusNow = React.useCallback(async () => {
    if (!tool?.id) return false;
    try {
      const res = await fetch(`/api/orders?toolId=${encodeURIComponent(tool.id)}`, {
        cache: 'no-store',
      });
      if (!res.ok) return false;
      const data = await res.json();

      if (data.sharedKeyNotice) {
        setSharedKeyNotice(data.sharedKeyNotice);
      }

      if (data.hasAccess || data.latestOrder?.status === 'approved') {
        if (data.latestOrder?.id) {
          fbPurchase({
            orderId: String(data.latestOrder.id),
            value: numericPrice || 159,
            contentId: tool?.slug || 'tiktok-ai-affiliate',
          });
        }
        setOrderStatus('approved');
        router.refresh();
        return true;
      } else if (data.latestOrder?.status === 'rejected') {
        setOrderStatus('rejected');
        setRejectionNote(
          data.latestOrder.admin_note ||
            'ภาพหลักฐานการโอนเงิน (สลิป) ไม่ถูกต้อง หรือยอดเงินไม่ตรงกับรายการสั่งซื้อ'
        );
        return true;
      }
    } catch (err) {
      // Ignore transient network errors during polling
    }
    return false;
  }, [tool?.id, tool?.slug, numericPrice, router]);

  // Exponential backoff auto-polling while waiting on Step 3 ([2s, 3s, 5s, 8s, 13s, 20s], max 36 attempts)
  useEffect(() => {
    if (step !== 3 || orderStatus !== 'pending' || !tool?.id) return;

    const BACKOFF_SCHEDULE_MS = [2000, 3000, 5000, 8000, 13000, 20000];
    const MAX_POLL_ATTEMPTS = 36;
    let attempt = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    setPollExhausted(false);

    const scheduleNext = () => {
      if (cancelled) return;
      if (attempt >= MAX_POLL_ATTEMPTS) {
        setPollExhausted(true);
        return;
      }
      const delay = BACKOFF_SCHEDULE_MS[Math.min(attempt, BACKOFF_SCHEDULE_MS.length - 1)];
      timerId = setTimeout(async () => {
        if (cancelled) return;
        attempt += 1;
        const settled = await checkOrderStatusNow();
        if (!settled && !cancelled) {
          scheduleNext();
        }
      }, delay);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (timerId) clearTimeout(timerId);
    };
  }, [step, orderStatus, tool?.id, checkOrderStatusNow]);

  const handleCopyAccount = () => {
    navigator.clipboard.writeText(PROMPTPAY_ID);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  // Generate Dynamic PromptPay QR Code that locks the exact price
  useEffect(() => {
    let active = true;
    const payload = generatePromptPayPayload(PROMPTPAY_ID, numericPrice > 0 ? numericPrice : undefined);
    QRCode.toDataURL(payload, {
      width: 520,
      margin: 2,
      errorCorrectionLevel: 'M',
      color: {
        dark: '#0A2246',
        light: '#FFFFFF',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch((err) => console.error('Failed to generate PromptPay QR:', err));
    return () => {
      active = false;
    };
  }, [numericPrice]);

  // Download a complete Thai QR Payment Card PNG for mobile banking apps ("Scan from Gallery")
  const handleDownloadQrCard = async () => {
    if (!qrDataUrl) return;
    setDownloadingQr(true);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 720;
      canvas.height = 980;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // White card background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Navy Thai QR Payment top header bar
      ctx.fillStyle = '#113566';
      ctx.fillRect(0, 0, canvas.width, 130);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 34px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('THAI QR PAYMENT · พร้อมเพย์', canvas.width / 2, 65);

      ctx.fillStyle = '#93C5FD';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText('สแกนจ่ายได้ทุกแอปธนาคาร (ล็อกยอดโอนอัตโนมัติ)', canvas.width / 2, 105);

      // Draw QR Code in the center
      const qrImg = new Image();
      await new Promise<void>((resolve, reject) => {
        qrImg.onload = () => resolve();
        qrImg.onerror = () => reject(new Error('QR load failed'));
        qrImg.src = qrDataUrl;
      });

      const qrSize = 480;
      const qrX = (canvas.width - qrSize) / 2;
      const qrY = 165;

      // Subtle border around QR
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = 4;
      ctx.strokeRect(qrX - 12, qrY - 12, qrSize + 24, qrSize + 24);
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

      // Receiver Name & PromptPay Info
      ctx.fillStyle = '#0F172A';
      ctx.font = 'bold 32px sans-serif';
      ctx.fillText(`ชื่อบัญชี: ${PROMPTPAY_RECEIVER_NAME}`, canvas.width / 2, 715);

      ctx.fillStyle = '#334155';
      ctx.font = 'bold 26px monospace';
      ctx.fillText(`พร้อมเพย์: ${PROMPTPAY_DISPLAY}`, canvas.width / 2, 760);

      // Amount Pill
      ctx.fillStyle = '#FEF3C7';
      ctx.fillRect(90, 800, canvas.width - 180, 96);
      ctx.strokeStyle = '#F59E0B';
      ctx.lineWidth = 3;
      ctx.strokeRect(90, 800, canvas.width - 180, 96);

      ctx.fillStyle = '#B45309';
      ctx.font = 'bold 38px sans-serif';
      ctx.fillText(`ยอดโอน: ฿${displayPrice}.00 บาท`, canvas.width / 2, 862);

      ctx.fillStyle = '#64748B';
      ctx.font = '20px sans-serif';
      ctx.fillText('PUP PAP AI — หลังโอนเสร็จ กรุณาแนบสลิปที่หน้าเว็บไซต์เพื่อรับสิทธิ์ทันที', canvas.width / 2, 945);

      const dataUrl = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `PromptPay_${numericPrice || displayPrice}THB_PUPPAP_AI.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
    } catch (e) {
      console.error('Failed to download QR card:', e);
    } finally {
      setDownloadingQr(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setPreview(URL.createObjectURL(selectedFile));
    }
  };

  const handleUpload = async () => {
    if (isGuest || !userId) {
      router.push(`/login?next=${encodeURIComponent(`/checkout/${tool.slug}?slip=1`)}`);
      return;
    }
    if (!file) return;
    setIsUploading(true);
    try {
      // 1. Compress & sanitize slip image on client
      const prepared = await prepareSlipImage(file);
      const supabase = createClient();
      const safeFileName = `${userId}_${Date.now()}.jpg`;

      let slipUrl = '';

      // 2. Try direct upload to Supabase Storage
      const { error: uploadError } = await supabase.storage
        .from('slips')
        .upload(safeFileName, prepared.blob, {
          contentType: prepared.mimeType,
          upsert: true,
        });

      if (!uploadError) {
        const { data: { publicUrl } } = supabase.storage.from('slips').getPublicUrl(safeFileName);
        slipUrl = publicUrl;
      } else {
        console.warn('Direct client storage upload failed, using server fallback:', uploadError.message);
      }

      // 3. Submit order (includes base64 + QR payload for 7-Layer AI Anti-Fraud Verification)
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          toolId: tool.id,
          amount: numericPrice,
          slipUrl,
          slipBase64: prepared.base64,
          slipMimeType: prepared.mimeType,
          qrPayload: prepared.qrPayload,
        }),
      });

      const result = await res.json();
      if (!res.ok) {
        if (result.alreadyOwned) {
          setOrderStatus('approved');
          setStep(3);
          return;
        }
        throw new Error(result.error || 'ไม่สามารถส่งข้อมูลสลิปได้ กรุณาลองใหม่อีกครั้ง');
      }

      if (result.slip_url) {
        setPreview(result.slip_url);
      }

      // Handle instant AI verification decision
      if (result.status === 'approved') {
        captureUtmContent();
        fbPurchase({
          orderId: String(result.id || Date.now()),
          value: numericPrice || 159,
          contentId: tool?.slug || 'tiktok-ai-affiliate',
        });
        setOrderStatus('approved');
        setRejectionNote('');
        setStep(3);
        router.refresh();
        return;
      }

      if (result.status === 'rejected') {
        setOrderStatus('rejected');
        setRejectionNote(
          result.rejection_reason ||
            'สลิปไม่ผ่านการตรวจสอบอัตโนมัติ กรุณาแนบรูปสลิปที่โอนสำเร็จและชัดเจนอีกครั้งครับ'
        );
        setFile(null);
        setStep(2);
        if (typeof window !== 'undefined') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
        return;
      }

      setOrderStatus('pending');
      setRejectionNote('');
      setStep(3);
    } catch (error: any) {
      console.error('Checkout error:', error);
      alert(`เกิดข้อผิดพลาด: ${error.message || 'กรุณาลองใหม่อีกครั้ง'}`);
    } finally {
      setIsUploading(false);
    }
  };

  if (alreadyOwned) {
    return (
      <div className="min-h-screen text-[var(--text-primary)] p-4 sm:p-6 py-10 sm:py-16 transition-colors duration-200">
        <div className="max-w-xl mx-auto">
          <div className="flex justify-between items-center mb-6">
            <Link href="/" className="puppap-btn-secondary px-3.5 py-1.5 text-xs font-semibold flex items-center gap-1.5">
              <span>← กลับหน้าแดชบอร์ด</span>
            </Link>
            <ThemeToggle size="sm" />
          </div>

          <div className="puppap-card p-6 sm:p-10 text-center space-y-5 border-2 border-emerald-500/50 shadow-xl">
            <div className="w-16 h-16 rounded-full bg-emerald-500/15 border-2 border-emerald-600 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-3xl font-black mx-auto">
              ✓
            </div>

            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border border-emerald-500/30">
                ✅ ปลดล็อกแล้ว · สิทธิ์ใช้งานตลอดชีพ
              </span>
              <h1 className="text-2xl sm:text-3xl font-black text-[var(--text-primary)]">
                คุณมีสิทธิ์ใช้งาน &quot;{tool.name}&quot; อยู่แล้ว!
              </h1>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                บัญชีอีเมล <strong className="text-[var(--text-primary)]">{userEmail}</strong> ได้รับสิทธิ์ใช้งานรายการนี้เรียบร้อยแล้ว ไม่จำเป็นต้องชำระเงินหรือสั่งซื้อซ้ำครับ
              </p>
            </div>

            <div className="pt-2 flex flex-col sm:flex-row gap-3 justify-center">
              {getToolFlowLink(tool) && (
                <a
                  href={getToolFlowLink(tool)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="puppap-btn-primary px-6 py-3.5 text-sm font-black shadow-md flex items-center justify-center gap-2"
                >
                  <span>🚀 เปิดใช้ Flow Tool ทันที</span>
                </a>
              )}
              <Link
                href={destinationUrl}
                className={`${getToolFlowLink(tool) ? 'puppap-btn-secondary' : 'puppap-btn-primary'} px-6 py-3.5 text-sm font-bold flex items-center justify-center gap-2`}
              >
                <span>📖 {isCourse ? 'เข้าสู่ห้องเรียน' : 'เปิดดูคู่มือ & ลิงก์ใช้งาน'}</span>
              </Link>
            </div>

            <div className="pt-2 border-t border-[var(--border-light)]">
              <Link href="/" className="text-xs font-bold text-[var(--accent-text)] hover:underline">
                ← กลับไปยังหน้าแดชบอร์ดหลักของคุณ
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen text-[var(--text-primary)] px-3 sm:px-6 py-3 sm:py-8 transition-colors duration-200">
      <div className="max-w-2xl mx-auto">
        {/* Top Bar with Brand Logo (builds payment trust) + Back + Theme Toggle */}
        <div className="flex justify-between items-center gap-2 mb-2.5 sm:mb-4">
          <Link
            href="/"
            className="puppap-btn-secondary min-h-[38px] px-2.5 sm:px-3.5 py-1.5 text-xs font-semibold inline-flex items-center gap-1 shrink-0 whitespace-nowrap"
          >
            <span>← กลับ</span>
            <span className="hidden sm:inline">หน้าหลัก</span>
          </Link>

          <Link href="/" className="flex items-center gap-2 min-w-0">
            <img
              src="/images/logo-puppap-ai.png"
              alt="PUP PAP AI"
              width={28}
              height={28}
              className="w-7 h-7 rounded-lg object-cover border border-[var(--border)] bg-white shadow-2xs shrink-0"
            />
            <span className="font-black text-sm sm:text-base tracking-tight text-[var(--text-primary)] whitespace-nowrap">
              PUP PAP <span className="text-[var(--accent-text)]">AI</span>
            </span>
          </Link>

          <ThemeToggle size="sm" />
        </div>

        {/* Compact 1-Line Returning Customer Notice */}
        {isGuest ? (
          <div className="mb-2.5 sm:mb-4 px-3 py-1.5 sm:py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 truncate">
              💡 เคยซื้อรายการนี้แล้ว?
            </span>
            <Link
              href={`/login?next=${encodeURIComponent(`/checkout/${tool.slug}`)}`}
              className="puppap-btn-secondary px-2.5 py-1 text-[11px] sm:text-xs font-bold shrink-0 whitespace-nowrap"
            >
              🔐 ล็อกอินเช็กสิทธิ์
            </Link>
          </div>
        ) : (
          <div className="mb-2.5 sm:mb-4 px-3 py-1.5 sm:py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-800 dark:text-amber-300 truncate">
              💡 มีรหัสเดิมแล้ว? ({userEmail})
            </span>
            <Link
              href={isCourse ? '/#unlock-box' : `/tool/${tool.slug}`}
              className="puppap-btn-secondary px-2.5 py-1 text-[11px] sm:text-xs font-bold shrink-0 whitespace-nowrap"
            >
              🔑 กรอกรหัสปลดล็อก
            </Link>
          </div>
        )}

        {/* Compact Progress Steps (Clean 2-Step QR-First Flow) */}
        <div className="flex justify-center mb-3 sm:mb-5">
          <div className="flex items-center gap-2 sm:gap-4 text-[11px] sm:text-sm font-bold">
            <div className="flex items-center gap-1.5">
              <span
                className={`flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full border text-xs ${
                  step >= 2
                    ? 'bg-[var(--accent)] text-white border-[var(--border)] shadow-xs'
                    : 'bg-[var(--bg-secondary-btn)] text-[var(--text-muted)] border-[var(--border-light)]'
                }`}
              >
                1
              </span>
              <span className="text-[var(--text-primary)] whitespace-nowrap">สแกนจ่าย & แนบสลิป</span>
            </div>
            <div className={`h-1 w-6 sm:w-10 rounded-full ${step >= 3 ? 'bg-emerald-500' : 'bg-[var(--border-light)]'}`}></div>
            <div className="flex items-center gap-1.5">
              <span
                className={`flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-full border text-xs ${
                  step >= 3
                    ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                    : 'bg-[var(--bg-secondary-btn)] text-[var(--text-muted)] border-[var(--border-light)]'
                }`}
              >
                2
              </span>
              <span className={`whitespace-nowrap ${step >= 3 ? 'text-emerald-600 dark:text-emerald-400' : 'text-[var(--text-muted)]'}`}>
                AI ตรวจสลิป & เปิดสิทธิ์
              </span>
            </div>
          </div>
        </div>

        <div className="puppap-card p-3.5 sm:p-8 shadow-xl border-2 border-[var(--border)]">
          {/* STEP 1: สรุปคำสั่งซื้อ */}
          {step === 1 && (
            <div className="space-y-6">
              <h2 className="text-xl sm:text-2xl font-black border-b border-[var(--border-light)] pb-4 text-[var(--text-primary)]">
                สรุปคำสั่งซื้อ
              </h2>

              <div className="flex flex-col sm:flex-row gap-6">
                {isCourse ? (
                  <div className="w-full sm:w-2/5">
                    <CoursePosterLightbox
                      src={posterImage || '/images/poster-course-tiktok-ai.jpg'}
                      hideEnrollCta={true}
                    />
                  </div>
                ) : posterImage ? (
                  <div className="w-full sm:w-1/3 aspect-[16/10] sm:aspect-[3/4] rounded-2xl overflow-hidden relative border border-[var(--border)] bg-black/10">
                    <img src={posterImage} alt={tool.name} className="w-full h-full object-cover" />
                  </div>
                ) : (
                  <div className="w-full sm:w-1/3 aspect-[3/4] bg-[var(--bg-deep)] border border-[var(--border)] rounded-2xl flex items-center justify-center text-5xl">
                    {tool.icon || '🛠️'}
                  </div>
                )}

                <div className="flex-1 flex flex-col justify-between space-y-4">
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold text-[var(--text-primary)] mb-1">
                      {tool.name}
                    </h3>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
                      {tool.description}
                    </p>
                  </div>

                  {isAllInOne ? (
                    <div className="p-3.5 rounded-xl bg-amber-500/15 border border-amber-500/50 space-y-2 text-left">
                      <div className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <span>👑</span>
                        <span>ชำระ ฿{displayPrice} ครั้งเดียว ปลดล็อกครบทุกอย่างในระบบทันที:</span>
                      </div>
                      <ul className="space-y-1 text-xs text-[var(--text-primary)] font-semibold">
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>🎓 คอร์สเรียนนายหน้า TikTok ด้วย AI ครบ {COURSE_LESSON_COUNT} บทเรียน (มูลค่า ฿799)</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>🔥 Ai SALER PRO - UGC Batch สร้างคลิปรีวิวขายดุ (มูลค่า ฿699)</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>🎬 AI Content Factory + StoryPro V7.0 DECK (มูลค่ารวม ฿598)</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>👗 PUP PAP Fashion Studio + AI UGC Product (มูลค่ารวม ฿598)</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>🚀 เครื่องมือ AI ทุกตัวในปัจจุบัน + อัปเดตเครื่องมือใหม่ในอนาคตที่เข้าร่วมรายการฟรี!</span>
                        </li>
                      </ul>
                    </div>
                  ) : isBundleItem && (
                    <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40 space-y-2 text-left">
                      <div className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                        <span>🎁</span>
                        <span>ชำระ ฿{displayPrice} ครั้งเดียว รับสิทธิ์ครบทั้ง 3 รายการทันที:</span>
                      </div>
                      <ul className="space-y-1 text-xs text-[var(--text-primary)] font-semibold">
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>🎓 คอร์สเรียน ปั้นนายหน้า TikTok ด้วย AI ปักตะกร้า ({COURSE_LESSON_COUNT} บทเรียนเต็ม)</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>👗 เครื่องมือ AI: PUP PAP Fashion Studio (สตูดิโอเสื้อผ้า & นายแบบ AI)</span>
                        </li>
                        <li className="flex items-start gap-1.5">
                          <span className="text-emerald-600 dark:text-emerald-400 font-black">✓</span>
                          <span>📦 เครื่องมือ AI: PUPPAP AI UGC Product (สร้างคลิปรีวิวสินค้าปักตะกร้า)</span>
                        </li>
                      </ul>
                      <CourseBonusToolsShowcase compact />
                    </div>
                  )}

                  <div className="flex justify-between items-end border-t border-[var(--border-light)] pt-4">
                    <span className="text-sm font-semibold text-[var(--text-secondary)]">ยอดชำระ</span>
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-2">
                        <span className="text-xs text-[var(--text-muted)] line-through">
                          ฿{priceInfo.formattedOriginal}
                        </span>
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black">
                          ประหยัด ฿{priceInfo.savingsFormatted}
                        </span>
                      </div>
                      <span className="text-3xl sm:text-4xl font-black text-[var(--accent-text)]">
                        ฿{displayPrice}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <button
                onClick={() => setStep(2)}
                className="puppap-btn-primary puppap-cta-animated w-full py-4 text-base sm:text-lg font-black shadow-lg flex items-center justify-center gap-2 rounded-xl"
              >
                <span>ดำเนินการชำระเงิน</span>
                <span className="puppap-arrow-nudge">→</span>
              </button>
            </div>
          )}

          {/* STEP 2: โอนเงิน & อัปโหลดสลิป (QR-First Above-the-Fold Layout) */}
          {step === 2 && (
            <div className="space-y-3 sm:space-y-5">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border-light)] pb-2.5">
                <h1 className="text-base sm:text-2xl font-black text-[var(--text-primary)] flex items-center gap-1.5">
                  <span>ชำระเงินด้วยพร้อมเพย์ QR</span>
                </h1>
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="text-xs font-bold text-[var(--accent-text)] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  ดูรายละเอียด
                </button>
              </div>

              {/* Compact 1-Row Product Summary Strip (56px thumb + title + price) */}
              <div className="p-2.5 sm:p-3 rounded-xl bg-[var(--bg-deep)] border border-[var(--border-accent)]/60 flex items-center gap-3 shadow-2xs">
                <div className="w-14 h-14 rounded-xl overflow-hidden border border-[var(--border)] shrink-0 bg-stone-950 flex items-center justify-center">
                  {posterImage || tool.slug ? (
                    <img
                      src={isAllInOne ? (posterImage || '/images/logo-puppap-ai.png') : `/images/thumbs/${tool.slug}.webp`}
                      onError={(e) => {
                        const el = e.currentTarget;
                        const fallback = posterImage || '/images/logo-puppap-ai.png';
                        if (el.src !== fallback) el.src = fallback;
                      }}
                      alt={tool.name}
                      width={56}
                      height={56}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span className="text-2xl">{tool.icon || '🎓'}</span>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="text-xs sm:text-sm font-black text-[var(--text-primary)] truncate">
                    {tool.name}
                  </div>
                  <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 truncate mt-0.5">
                    {isAllInOne
                      ? '👑 เหมาครบทุกคอร์ส + เครื่องมือ AI ตลอดชีพ'
                      : isBundleItem
                        ? '🎁 แถมครบ 3 รายการ · สิทธิ์ตลอดชีพ'
                        : '✅ สิทธิ์ใช้งานตลอดชีพ ไม่มีรายเดือน'}
                  </div>
                </div>

                <div className="text-right shrink-0">
                  <div className="text-xl sm:text-2xl font-black text-[var(--accent-text)] leading-none" data-testid="checkout-summary-price">
                    ฿{displayPrice}
                  </div>
                  {priceInfo.hasPrice && priceInfo.discountPercent > 0 && (
                    <div className="text-[10px] text-[var(--text-muted)] line-through font-semibold mt-0.5">
                      ฿{priceInfo.formattedOriginal}
                    </div>
                  )}
                </div>
              </div>

              {orderStatus === 'rejected' && (
                <div className="p-3.5 rounded-xl bg-red-500/15 border-2 border-red-500/40 text-left space-y-1">
                  <div className="text-xs sm:text-sm font-black text-red-600 dark:text-red-400 flex items-center gap-1.5">
                    <span>⚠️</span>
                    <span>สลิปก่อนหน้านี้ไม่ผ่านการตรวจสอบ กรุณาแนบรูปสลิปใหม่อีกครั้งครับ</span>
                  </div>
                  {rejectionNote && (
                    <p className="text-xs text-[var(--text-secondary)] pl-6">
                      เหตุผลจากแอดมิน: <strong>{rejectionNote}</strong>
                    </p>
                  )}
                </div>
              )}

              {/* Dynamic Thai PromptPay QR Code Card - Positioned Above the Fold on Mobile */}
              <div className="p-3 sm:p-5 rounded-2xl bg-[var(--bg-deep)] border-2 border-[var(--border)] space-y-3 shadow-sm text-center" data-testid="checkout-qr-card">
                {/* Official Thai QR Payment Header Banner */}
                <div className="max-w-[268px] sm:max-w-xs mx-auto rounded-2xl overflow-hidden border-2 border-[#113566]/30 bg-white shadow-lg">
                  <div className="bg-[#113566] text-white py-2 px-3.5 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="text-base">🇹🇭</span>
                      <span className="font-black tracking-wide text-xs sm:text-sm">
                        THAI QR PAYMENT
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-white/15 text-[10px] font-bold tracking-wider">
                      PromptPay
                    </span>
                  </div>

                  {/* QR Code Image Container (Server PNG for reliable long-press Save in Messenger/LINE/Safari) */}
                  <div className="p-3 sm:p-4 flex flex-col items-center bg-white">
                    {!qrServerFailed ? (
                      <img
                        src={`/api/checkout/qr/${encodeURIComponent(tool.slug)}`}
                        alt={`PromptPay QR ${displayPrice} THB`}
                        width={208}
                        height={208}
                        fetchPriority="high"
                        decoding="async"
                        onError={() => setQrServerFailed(true)}
                        data-testid="checkout-qr-img"
                        className="w-44 h-44 sm:w-52 sm:h-52 object-contain"
                      />
                    ) : qrDataUrl ? (
                      <img
                        src={qrDataUrl}
                        alt={`PromptPay QR ${displayPrice} THB`}
                        width={208}
                        height={208}
                        data-testid="checkout-qr-img"
                        className="w-44 h-44 sm:w-52 sm:h-52 object-contain select-all"
                      />
                    ) : (
                      <div className="w-44 h-44 sm:w-52 sm:h-52 flex items-center justify-center text-slate-400 text-xs font-semibold">
                        กำลังสร้าง QR Code...
                      </div>
                    )}

                    <div className="mt-1.5 pt-1.5 border-t border-slate-200 w-full text-center space-y-0.5">
                      <div className="text-[11px] font-bold text-slate-500">
                        สแกนจ่ายได้ทุกแอปธนาคาร · ล็อกยอด ฿{displayPrice}.00
                      </div>
                      <div className="text-sm sm:text-base font-black text-slate-900">
                        {PROMPTPAY_RECEIVER_NAME}
                      </div>
                      <div className="text-[11px] font-mono font-bold text-slate-600">
                        พร้อมเพย์: {PROMPTPAY_DISPLAY}
                      </div>
                    </div>
                  </div>
                </div>

                {inApp.isInApp && (
                  <div className="max-w-md mx-auto px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-500/35 text-xs text-[var(--text-primary)] leading-relaxed">
                    📱 <strong>ทิปสำหรับมือถือในแอปแชท:</strong> แตะค้างที่รูป QR ด้านบนแล้วเลือก{' '}
                    <strong>&quot;บันทึกรูปภาพ&quot;</strong> (หรือแคปหน้าจอ) จากนั้นเปิดแอปธนาคารสแกนจากคลังรูปได้เลยครับ
                  </div>
                )}

                {/* Locked Amount Highlight Banner */}
                <div className="flex flex-col items-center gap-1">
                  <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-[11px] sm:text-xs font-bold">
                    <span>🔒</span>
                    <span>ล็อกยอดโอน ฿{displayPrice}.00 อัตโนมัติ (สแกนแล้วกดโอนได้ทันที)</span>
                  </div>
                </div>

                {/* Action Buttons: Save QR Image (for mobile users) + Copy PromptPay Number */}
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={handleDownloadQrCard}
                    disabled={!qrDataUrl || downloadingQr}
                    className="w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm bg-[#113566] hover:bg-[#1a498b] text-white shadow-md transition-transform flex items-center justify-center gap-2 active:scale-95 disabled:opacity-50 cursor-pointer"
                  >
                    <span>💾</span>
                    <span>{downloadingQr ? 'กำลังบันทึกรูป...' : 'บันทึกรูป QR ลงมือถือ'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyAccount}
                    className={`w-full sm:w-auto px-4 py-2.5 rounded-xl font-bold text-xs sm:text-sm transition-transform flex items-center justify-center gap-1.5 border cursor-pointer ${
                      copied
                        ? 'bg-emerald-500 text-white border-emerald-500'
                        : 'bg-[var(--bg-primary)] hover:border-[var(--accent)] text-[var(--text-primary)] border-[var(--border)]'
                    }`}
                  >
                    <span>{copied ? '✅' : '📋'}</span>
                    <span>
                      {copied ? 'คัดลอกเบอร์พร้อมเพย์แล้ว!' : `คัดลอกพร้อมเพย์ (${PROMPTPAY_DISPLAY})`}
                    </span>
                  </button>
                </div>
              </div>

              {/* Below-QR Collapsible 1-Line All-in-One ฿999 Upsell Teaser (hidden for standalone excluded products like PUP PAP DOLA) */}
              {!isAllInOne && !upsellPricing.isEmpty && upsellPricing.isCurrentToolEligible && (
                <div className="rounded-2xl border-2 border-amber-400/70 bg-amber-500/10 overflow-hidden" data-testid="checkout-below-qr-upsell">
                  <button
                    type="button"
                    onClick={() => setUpsellExpanded((prev) => !prev)}
                    aria-expanded={upsellExpanded}
                    data-testid="checkout-upsell-toggle"
                    className="w-full px-3.5 py-3 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-amber-500/15 transition-colors"
                  >
                    <span className="text-xs sm:text-sm font-black text-amber-900 dark:text-amber-300 leading-snug">
                      👑 หรืออัปเกรดเหมา ฿{upsellPricing.packagePriceFormatted} ได้ครบ {upsellPricing.itemCount} รายการ (ประหยัด ฿{upsellPricing.savingsFormatted})
                    </span>
                    <span className="text-xs font-extrabold text-[var(--accent-text)] shrink-0 whitespace-nowrap">
                      {upsellExpanded ? 'ซ่อน ▴' : 'ดูความคุ้ม ▾'}
                    </span>
                  </button>

                  {upsellExpanded && (
                    <div className="p-3 pt-1 border-t border-amber-400/40 space-y-2">
                      <AllInOneUpsellBanner
                        variant="compact"
                        tools={allTools}
                        currentToolSlug={tool.slug}
                        dismissPersistence="none"
                        source="checkout_page"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Slip Upload Area (Guest CTA -> Gmail Login | Logged-In -> Direct Upload) */}
              <div ref={slipSectionRef} id="slip-upload-section" className="space-y-3">
                {isGuest ? (
                  <div className="rounded-2xl border-2 border-emerald-500/50 bg-emerald-500/10 p-5 sm:p-6 space-y-4 text-center">
                    <div className="space-y-1.5">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs font-black">
                        <span>📤</span>
                        <span>ขั้นตอนถัดไปหลังโอนเงิน</span>
                      </div>
                      <h3 className="text-lg sm:text-xl font-black text-[var(--text-primary)]">
                        โอนเงินแล้ว? กดแนบสลิปเพื่อเปิดสิทธิ์ทันที
                      </h3>
                      <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-md mx-auto">
                        เมื่อกดปุ่มด้านล่าง ระบบจะให้ <strong className="text-[var(--text-primary)]">เข้าสู่ระบบด้วย Gmail</strong> เพื่อผูกสิทธิ์{' '}
                        <strong className="text-[var(--text-primary)]">{tool.name}</strong> เข้ากับบัญชีของคุณทันทีหลังตรวจสลิป{' '}
                        <span className="text-emerald-700 dark:text-emerald-300 font-bold">
                          (พอล็อกอินเสร็จจะเด้งกลับมาหน้าแนบสลิปของเครื่องมือนี้ทันที ไม่ต้องเลือกใหม่ครับ)
                        </span>
                      </p>
                    </div>

                    <Link
                      href={`/login?next=${encodeURIComponent(`/checkout/${tool.slug}?slip=1`)}`}
                      onClick={() =>
                        trackFunnelEvent('checkout_slip_login_click', {
                          utm_content: `slip_login_${tool.slug}`,
                        })
                      }
                      className="puppap-btn-primary puppap-cta-animated w-full py-4 px-5 text-base sm:text-lg font-black shadow-lg flex items-center justify-center gap-2 rounded-xl"
                    >
                      <span>📤 โอนแล้ว — แนบสลิป (เข้าสู่ระบบด้วย Gmail)</span>
                      <span className="puppap-arrow-nudge">→</span>
                    </Link>

                    <p className="text-[11px] text-[var(--text-muted)]">
                      🔒 ยังไม่โอนก็กดเข้าไปดูหน้าล็อกอินก่อนได้ครับ • ระบบจะจำรายการนี้ไว้ให้ตลอดขั้นตอน
                    </p>
                  </div>
                ) : (
                  <>
                    {returnedForSlip && (
                      <div className="p-3.5 rounded-xl bg-emerald-500/15 border-2 border-emerald-500/50 text-xs sm:text-sm text-[var(--text-primary)] font-semibold">
                        ✅ เข้าสู่ระบบด้วย <strong>{userEmail}</strong> เรียบร้อยแล้ว — กดแนบรูปสลิปโอนเงินด้านล่างเพื่อเปิดสิทธิ์{' '}
                        <strong>{tool.name}</strong> ทันทีครับ
                      </div>
                    )}

                    <label className="block text-sm sm:text-base font-bold text-[var(--text-primary)]">
                      📤 อัปโหลดสลิปโอนเงิน
                    </label>

                    <div
                      className={`relative border-2 border-dashed bg-[var(--bg-deep)] rounded-2xl p-6 sm:p-8 text-center transition-all cursor-pointer group ${
                        returnedForSlip && !file
                          ? 'border-emerald-500 ring-2 ring-emerald-500/30'
                          : 'border-[var(--border)] hover:border-[var(--accent)]'
                      }`}
                    >
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                      />

                      {preview ? (
                        <div className="flex flex-col items-center gap-2">
                          <div className="max-h-56 rounded-xl overflow-hidden border border-[var(--border)] shadow-md bg-white">
                            <img src={preview} alt="Slip preview" className="max-h-56 object-contain" />
                          </div>
                          <span className="text-xs sm:text-sm font-bold text-[var(--accent-text)] hover:underline pt-2">
                            🔄 คลิกเพื่อเปลี่ยนรูปสลิป
                          </span>
                        </div>
                      ) : (
                        <div className="flex flex-col items-center gap-2 text-[var(--text-secondary)]">
                          <span className="text-4xl group-hover:scale-110 transition-transform">📸</span>
                          <span className="text-sm sm:text-base font-bold text-[var(--text-primary)]">
                            คลิกเพื่อเลือกไฟล์ หรือ ลากสลิปมาวางที่นี่
                          </span>
                          <span className="text-xs text-[var(--text-muted)]">
                            รองรับไฟล์รูปภาพ JPG, PNG, WEBP (ไม่เกิน 10MB)
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Submit Button */}
                    <button
                      onClick={handleUpload}
                      disabled={!file || isUploading}
                      className="puppap-btn-primary w-full py-4 text-base font-bold shadow-lg flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {isUploading ? (
                        <>
                          <span className="animate-spin text-xl">↻</span>
                          <span>🤖 AI กำลังตรวจสอบสลิปและเปิดสิทธิ์อัตโนมัติ (3–5 วินาที)...</span>
                        </>
                      ) : !file ? (
                        <span>⚠️ กรุณาแนบสลิปก่อนกดยืนยัน</span>
                      ) : (
                        <>
                          <span>📤 ส่งสลิปเพื่อตรวจสอบและเปิดสิทธิ์ทันที</span>
                          <span className="text-lg">→</span>
                        </>
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* STEP 3: รอตรวจสอบแบบ Real-time / อนุมัติแล้ว / ปฏิเสธ */}
          {step === 3 && (
            <div className="text-center space-y-6 py-4 sm:py-6">
              {orderStatus === 'approved' ? (
                /* 🎉 สถานะ: อนุมัติเรียบร้อยแล้ว (Real-time Auto-Unlock) */
                <div className="space-y-6 animate-fade-in">
                  <div className="w-20 h-20 bg-emerald-500/20 border-2 border-emerald-500 text-emerald-500 rounded-full flex items-center justify-center text-4xl mx-auto shadow-lg">
                    🎉
                  </div>
                  <div className="space-y-2">
                    <span className="inline-block px-3.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                      ✅ อนุมัติสำเร็จ · ปลดล็อกสิทธิ์ตลอดชีพแล้ว!
                    </span>
                    <h2 className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                      ยินดีต้อนรับ! เริ่มเข้าเรียนได้ทันที
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-md mx-auto leading-relaxed">
                      แอดมินตรวจสอบสลิปและเปิดสิทธิ์ <strong className="text-[var(--text-primary)]">{tool.name}</strong> ให้บัญชี <strong>{userEmail}</strong> เรียบร้อยแล้วครับ
                    </p>
                  </div>

                  {isAllInOne ? (
                    <div className="max-w-md mx-auto p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-left space-y-2">
                      <div className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-300">
                        👑 ปลดล็อกแพ็กเกจเหมาๆ ปุ๊บ ปั๊บ (฿{displayPrice}) ครบทุกรายการเรียบร้อยแล้ว:
                      </div>
                      <ul className="space-y-1.5 text-xs text-[var(--text-primary)] font-semibold">
                        <li className="flex items-center justify-between gap-2">
                          <span>1. 🎓 คอร์สเรียน ปั้นนายหน้า TikTok ({COURSE_LESSON_COUNT} บทเรียน)</span>
                          <Link href="/course/tiktok-ai-affiliate" className="text-[var(--accent-text)] hover:underline font-black shrink-0">
                            เข้าเรียน →
                          </Link>
                        </li>
                        <li className="flex items-center justify-between gap-2">
                          <span>2. ❖ คลังเครื่องมือ AI Flow Tools ทั้งหมดทุกตัว</span>
                          <Link href="/flow-tools" className="text-[var(--accent-text)] hover:underline font-black shrink-0">
                            เปิดคลังเครื่องมือ →
                          </Link>
                        </li>
                        <li className="flex items-center justify-between gap-2">
                          <span>3. 🚀 รับสิทธิ์อัปเดตเครื่องมือใหม่ในอนาคตอัตโนมัติ</span>
                          <span className="text-emerald-600 dark:text-emerald-400 font-black shrink-0">✓ เปิดใช้งาน</span>
                        </li>
                      </ul>
                    </div>
                  ) : isBundleItem && (
                    <div className="max-w-md mx-auto p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-left space-y-2">
                      <div className="text-xs sm:text-sm font-black text-emerald-700 dark:text-emerald-300">
                        🎁 รายการที่ปลดล็อกให้คุณเรียบร้อยแล้ว (ครบทั้ง 3 รายการ):
                      </div>
                      <ul className="space-y-1.5 text-xs text-[var(--text-primary)] font-semibold">
                        <li className="flex items-center justify-between gap-2">
                          <span>1. 🎓 คอร์สเรียน ปั้นนายหน้า TikTok ({COURSE_LESSON_COUNT} บท)</span>
                          <Link href="/course/tiktok-ai-affiliate" className="text-[var(--accent-text)] hover:underline font-black shrink-0">
                            เข้าเรียน →
                          </Link>
                        </li>
                        <li className="flex items-center justify-between gap-2">
                          <span>2. 👗 PUP PAP Fashion Studio</span>
                          <Link href="/tool/puppap-fashion-studio" className="text-[var(--accent-text)] hover:underline font-black shrink-0">
                            เปิดใช้ →
                          </Link>
                        </li>
                        <li className="flex items-center justify-between gap-2">
                          <span>3. 📦 PUPPAP AI UGC Product</span>
                          <Link href="/tool/puppap-ugc-product" className="text-[var(--accent-text)] hover:underline font-black shrink-0">
                            เปิดใช้ →
                          </Link>
                        </li>
                      </ul>
                    </div>
                  )}

                  {sharedKeyNotice && (
                    <div className="max-w-md mx-auto p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 text-left">
                      {sharedKeyNotice}
                    </div>
                  )}

                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Link
                      href={destinationUrl}
                      className="puppap-btn-primary px-8 py-4 text-base font-black shadow-xl w-full sm:w-auto text-center flex items-center justify-center gap-2 hover:scale-105 transition-transform"
                    >
                      <span>🚀 {isCourse ? 'กดตรงนี้เพื่อเข้าสู่ห้องเรียนทันที' : 'กดตรงนี้เพื่อเข้าใช้งานเครื่องมือทันที'}</span>
                      <span>→</span>
                    </Link>
                  </div>
                </div>
              ) : orderStatus === 'rejected' ? (
                /* ⚠️ สถานะ: สลิปถูกปฏิเสธ (ให้แนบสลิปใหม่ได้ทันทีโดยไม่หลุดจากหน้าซื้อ) */
                <div className="space-y-5">
                  <div className="w-20 h-20 bg-red-500/15 border-2 border-red-500 text-red-500 rounded-full flex items-center justify-center text-4xl mx-auto shadow-md">
                    ⚠️
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-2xl sm:text-3xl font-black text-red-600 dark:text-red-400">
                      สลิปไม่ผ่านการตรวจสอบ
                    </h2>
                    <p className="text-xs sm:text-sm text-[var(--text-secondary)]">
                      ไม่ต้องกังวลใจครับ คุณสามารถกดปุ่มด้านล่างเพื่อแนบรูปสลิปที่ถูกต้องใหม่อีกครั้งได้ทันที
                    </p>
                  </div>

                  <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-left max-w-md mx-auto space-y-1">
                    <div className="text-xs font-bold text-red-600 dark:text-red-400">
                      📝 เหตุผลจากเจ้าหน้าที่:
                    </div>
                    <p className="text-xs sm:text-sm text-[var(--text-primary)] font-medium">
                      {rejectionNote || 'ภาพหลักฐานการโอนเงิน (สลิป) ไม่ชัดเจน หรือยอดเงินไม่ตรงกับรายการสั่งซื้อ'}
                    </p>
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setFile(null);
                        setPreview(null);
                        setStep(2);
                      }}
                      className="puppap-btn-primary px-8 py-3.5 text-sm sm:text-base font-black shadow-lg w-full sm:w-auto text-center"
                    >
                      🔄 กดเพื่อแนบสลิปใหม่อีกครั้ง
                    </button>
                    <a
                      href="https://m.me/100083126689322"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="puppap-btn-secondary px-6 py-3.5 text-xs sm:text-sm font-bold w-full sm:w-auto text-center"
                    >
                      💬 ทักแชทติดต่อแอดมิน
                    </a>
                  </div>
                </div>
              ) : (
                /* ⏳ สถานะ: กำลังรอตรวจสอบ (เช็กสถานะอัตโนมัติทุก 5 วินาที) */
                <div className="space-y-5">
                  <div className="w-20 h-20 bg-emerald-500/15 border-2 border-emerald-500 text-emerald-500 rounded-full flex items-center justify-center text-4xl mx-auto shadow-md">
                    ✓
                  </div>
                  <div className="space-y-1.5">
                    <h2 className="text-2xl sm:text-3xl font-black text-emerald-600 dark:text-emerald-400">
                      ส่งสลิปเรียบร้อยแล้ว!
                    </h2>
                    <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold">
                      <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                      <span>
                        {pollExhausted
                          ? 'กำลังรอแอดมินตรวจสอบเพิ่มเติม (กดปุ่มเช็กสถานะด้านล่างได้ตลอดเวลา)'
                          : 'กำลังตรวจสอบสลิปอัตโนมัติ... (หน้านี้จะเปลี่ยนเป็นปุ่มเข้าเรียนทันทีเมื่ออนุมัติ)'}
                      </span>
                    </div>
                  </div>

                  {pollExhausted && (
                    <div>
                      <button
                        type="button"
                        disabled={manualChecking}
                        onClick={async () => {
                          setManualChecking(true);
                          await checkOrderStatusNow();
                          setManualChecking(false);
                        }}
                        className="puppap-btn-secondary px-5 py-2 text-xs font-black inline-flex items-center gap-1.5"
                      >
                        <span>{manualChecking ? '⏳ กำลังเช็กสถานะ...' : '🔄 เช็กสถานะการอนุมัติอีกครั้ง'}</span>
                      </button>
                    </div>
                  )}

                  {preview && (
                    <div className="flex flex-col items-center gap-1.5">
                      <div className="max-h-40 rounded-xl overflow-hidden border border-[var(--border)] shadow-sm bg-white">
                        <img src={preview} alt="Uploaded slip" className="max-h-40 object-contain" />
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setFile(null);
                          setStep(2);
                        }}
                        className="text-xs text-[var(--accent-text)] hover:underline font-bold"
                      >
                        🔄 แนบสลิปผิดรูป? กดตรงนี้เพื่อเปลี่ยนรูปสลิปใหม่
                      </button>
                    </div>
                  )}

                  <div className="space-y-2.5 text-xs sm:text-sm text-[var(--text-secondary)] bg-[var(--bg-deep)] border border-[var(--border-light)] p-5 sm:p-6 rounded-2xl inline-block text-left shadow-xs">
                    <p className="flex items-center gap-2">
                      <span>⏳</span>
                      <span>ทีมงานได้รับรูปสลิปแล้ว ใช้เวลาตรวจสอบเพียง 1–5 นาที</span>
                    </p>
                    <p className="flex items-center gap-2 font-semibold text-[var(--text-primary)]">
                      <span>⚡</span>
                      <span>เปิดหน้านี้ค้างไว้ได้เลย ทันทีที่อนุมัติ ปุ่ม <strong>&quot;เข้าสู่ห้องเรียน&quot;</strong> จะเด้งขึ้นมาอัตโนมัติ</span>
                    </p>
                    <p className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-bold">
                      <span>📧</span>
                      <span>และมีอีเมลยืนยันส่งไปที่ {userEmail} อีกหนึ่งช่องทางครับ</span>
                    </p>
                  </div>

                  <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
                    <Link
                      href="/"
                      className="puppap-btn-primary px-8 py-3 text-sm font-bold shadow-md w-full sm:w-auto text-center"
                    >
                      กลับหน้าแดชบอร์ด →
                    </Link>
                    <a
                      href="https://m.me/100083126689322"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="puppap-btn-secondary px-6 py-3 text-sm font-semibold w-full sm:w-auto text-center"
                    >
                      💬 ทักแชทแจ้งแอดมิน
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
