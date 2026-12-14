'use client';

import { useEffect } from 'react';

const ANIMATED_SELECTOR =
  '.puppap-cta-animated, .puppap-gold-cta-animated, .puppap-badge-flash, .puppap-arrow-nudge, .animate-pulse';
const MAX_CONCURRENT_ANIMATIONS = 3;

/**
 * Keeps mobile main-thread & compositor light by:
 * 1. Pausing infinite CSS animations whenever an element is outside the viewport.
 * 2. Capping concurrently running infinite animations inside the viewport to at most 3.
 */
export default function ViewportAnimationController() {
  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return;

    const visibleElements = new Set<Element>();

    const reconcile = () => {
      const all = document.querySelectorAll(ANIMATED_SELECTOR);
      let activeCount = 0;
      all.forEach((el) => {
        if (visibleElements.has(el) && activeCount < MAX_CONCURRENT_ANIMATIONS) {
          el.classList.remove('puppap-anim-paused');
          activeCount += 1;
        } else {
          el.classList.add('puppap-anim-paused');
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            visibleElements.add(entry.target);
          } else {
            visibleElements.delete(entry.target);
          }
        }
        reconcile();
      },
      { threshold: 0.05 }
    );

    const observeAll = () => {
      document.querySelectorAll(ANIMATED_SELECTOR).forEach((el) => {
        el.classList.add('puppap-anim-paused');
        observer.observe(el);
      });
    };

    observeAll();

    // Re-observe newly mounted dynamic below-the-fold sections
    const mut = new MutationObserver(() => {
      document.querySelectorAll(ANIMATED_SELECTOR).forEach((el) => {
        if (!el.hasAttribute('data-puppap-anim-obs')) {
          el.setAttribute('data-puppap-anim-obs', '1');
          el.classList.add('puppap-anim-paused');
          observer.observe(el);
        }
      });
    });
    mut.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mut.disconnect();
    };
  }, []);

  return null;
}
