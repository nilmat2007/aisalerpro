'use client';

import React, { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import type { ShowcaseToolSlug } from '@/components/DramaOutputShowcase';

const DynamicDramaOutputShowcase = dynamic(
  () => import('@/components/DramaOutputShowcase'),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="w-full min-h-[760px] rounded-[28px] puppap-skeleton border border-[var(--border-light)]"
      />
    ),
  }
);

const DynamicLesson21PreviewPlayer = dynamic(
  () => import('@/components/Lesson21PreviewPlayer'),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="w-full min-h-[460px] rounded-3xl puppap-skeleton border border-[var(--border-light)]"
      />
    ),
  }
);

const DynamicAllInOneUpsellBanner = dynamic(
  () => import('@/components/AllInOneUpsellBanner'),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden="true"
        className="w-full min-h-[540px] rounded-3xl puppap-skeleton border border-[var(--border-light)]"
      />
    ),
  }
);

function useMountNearViewport(rootMargin = '350px') {
  const ref = useRef<HTMLDivElement | null>(null);
  const [shouldMount, setShouldMount] = useState(false);

  useEffect(() => {
    if (shouldMount) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setShouldMount(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setShouldMount(true);
          obs.disconnect();
        }
      },
      { rootMargin }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [shouldMount, rootMargin]);

  return { ref, shouldMount };
}

export function DeferredDramaOutputShowcase(props: {
  toolSlug?: ShowcaseToolSlug;
  enableStudioTabs?: boolean;
  isUnlocked?: boolean;
  priceFormatted?: string;
  checkoutHref?: string;
  className?: string;
}) {
  const { ref, shouldMount } = useMountNearViewport('350px');
  return (
    <div ref={ref} className="w-full puppap-cv-section">
      {shouldMount ? (
        <DynamicDramaOutputShowcase {...props} />
      ) : (
        <div
          aria-hidden="true"
          className="w-full min-h-[760px] rounded-[28px] puppap-skeleton border border-[var(--border-light)]"
        />
      )}
    </div>
  );
}

export function DeferredLesson21PreviewPlayer(props: {
  hasAccess?: boolean;
  courseSlug?: string;
  priceFormatted?: string;
  promptCount?: number;
  curriculumHref?: string;
  onScrollToCurriculum?: () => void;
  externalPlayTrigger?: number;
  compact?: boolean;
}) {
  const { ref, shouldMount } = useMountNearViewport('350px');
  const forceMount = Boolean(props.externalPlayTrigger && props.externalPlayTrigger > 0);
  return (
    <div ref={ref} className="w-full puppap-cv-section">
      {shouldMount || forceMount ? (
        <DynamicLesson21PreviewPlayer {...props} />
      ) : (
        <div
          aria-hidden="true"
          className="w-full min-h-[460px] rounded-3xl puppap-skeleton border border-[var(--border-light)]"
        />
      )}
    </div>
  );
}

export function DeferredAllInOneUpsellBanner(props: {
  variant?: 'hero' | 'compact' | 'modal';
  tools?: any[] | null;
  currentToolSlug?: string | null;
  ownsAllInOne?: boolean;
  dismissPersistence?: 'day' | 'tab' | 'none';
  source?: any;
  className?: string;
}) {
  const { ref, shouldMount } = useMountNearViewport('350px');
  return (
    <div ref={ref} className="w-full puppap-cv-section">
      {shouldMount ? (
        <DynamicAllInOneUpsellBanner {...props} />
      ) : (
        <div
          aria-hidden="true"
          className="w-full min-h-[540px] rounded-3xl puppap-skeleton border border-[var(--border-light)]"
        />
      )}
    </div>
  );
}
