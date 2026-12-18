/**
 * StealthView YouTube Content Script (Isolated World).
 * Handles SPA navigation (yt-navigate-finish), dynamic playlist transitions,
 * and ensures visual shielding & MediaSession sync stay active.
 */
(() => {
  'use strict';

  let syncScheduled = false;

  function triggerSync() {
    if (syncScheduled) return;
    syncScheduled = true;
    queueMicrotask(() => {
      syncScheduled = false;
      if (globalThis.__SV_BUS__) {
        globalThis.__SV_BUS__.syncCloak();
      }
      try {
        document.dispatchEvent(new CustomEvent('sv:mediasession-sync'));
      } catch {
        // Ignore if document is unavailable
      }
    });
  }

  function isStealthYtActive() {
    return document.documentElement?.dataset?.svYt === 'active';
  }

  /**
   * Ensure the HTML5 video container exists cleanly without breaking audio.
   */
  function enforcePlayerVisualShield() {
    if (!isStealthYtActive()) return;
    const videos = document.querySelectorAll('.html5-video-player video, video.html5-main-video');
    for (const vid of videos) {
      if (vid.hasAttribute('poster')) {
        vid.removeAttribute('poster');
      }
    }
  }

  // Listen for YouTube SPA navigation & metadata update events
  window.addEventListener('yt-navigate-finish', () => {
    triggerSync();
    enforcePlayerVisualShield();
  });

  window.addEventListener('yt-page-data-updated', () => {
    triggerSync();
  });

  // Watch for newly mounted player/video nodes (e.g., playlist auto-advance or miniplayer)
  let pendingMutation = false;
  const observer = new MutationObserver((mutations) => {
    if (!isStealthYtActive() || pendingMutation) return;
    for (const mut of mutations) {
      for (const node of mut.addedNodes) {
        if (!(node instanceof Element)) continue;
        if (
          node.tagName === 'VIDEO' ||
          node.classList?.contains('html5-video-player') ||
          node.tagName === 'YTD-MINIPLAYER'
        ) {
          pendingMutation = true;
          requestAnimationFrame(() => {
            pendingMutation = false;
            enforcePlayerVisualShield();
            triggerSync();
          });
          return;
        }
      }
    }
  });

  if (document.documentElement) {
    observer.observe(document.documentElement, { childList: true, subtree: true });
  }

  if (globalThis.__SV_BUS__) {
    globalThis.__SV_BUS__.subscribe(() => {
      enforcePlayerVisualShield();
      triggerSync();
    });
  }
})();
