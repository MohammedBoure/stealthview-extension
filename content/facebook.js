/**
 * StealthView Facebook & Messenger Content Script.
 * Uses ONLY semantic accessibility attributes and structural tags (no obfuscated classes).
 * Batches DOM tagging via requestAnimationFrame to handle infinite scroll at 60fps.
 */
(() => {
  'use strict';

  const pendingRoots = new Set();
  let rafScheduled = false;
  let settleTimer1 = null;
  let settleTimer2 = null;

  function isFbActive() {
    return document.documentElement?.dataset?.svFb === 'active';
  }

  function setAltDown(isDown) {
    const root = document.documentElement;
    if (!root) return;
    if (isDown && isFbActive()) {
      root.dataset.svAltDown = 'true';
    } else {
      delete root.dataset.svAltDown;
    }
  }

  // Track Alt key state cleanly for "alt-hover" Smart Reveal Mode
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Alt' || e.altKey) {
        setAltDown(true);
      }
    },
    true
  );

  window.addEventListener(
    'keyup',
    (e) => {
      if (e.key === 'Alt' || !e.altKey) {
        setAltDown(false);
      }
    },
    true
  );

  window.addEventListener('blur', () => setAltDown(false));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) setAltDown(false);
  });

  /**
   * Tag a floating Facebook chat popup container using semantic markers only.
   */
  function inspectChatContainer(container) {
    if (!(container instanceof Element)) return;
    if (container.id === 'sv-panic-host') return;
    if (container.closest('[role="main"]')) return;

    container.dataset.svFbChatDialog = 'true';

    // Tag the chat popup header (heading, link, or top bar containing partner identity)
    const containerRect = container.getBoundingClientRect();
    const heading = container.querySelector('h2, h3, [role="heading"]');
    if (heading) {
      const headerBar = heading.closest('header') || heading.parentElement?.parentElement || heading;
      if (
        headerBar &&
        headerBar !== container &&
        !headerBar.querySelector('[role="textbox"], [contenteditable="true"], [role="grid"]')
      ) {
        headerBar.dataset.svFbRole = 'chat-header';
      }
    } else {
      const topLinks = container.querySelectorAll('a[role="link"], a[href]');
      for (const link of topLinks) {
        const r = link.getBoundingClientRect();
        if (r.height > 0 && r.top - containerRect.top < 84) {
          let bar = link.parentElement;
          while (bar && bar !== container && bar.parentElement !== container) {
            if (
              bar.offsetHeight <= 88 &&
              !bar.querySelector('[role="textbox"], [contenteditable="true"], [role="grid"]')
            ) {
              bar = bar.parentElement;
            } else {
              break;
            }
          }
          const targetHeader =
            bar &&
            bar !== container &&
            bar.offsetHeight <= 88 &&
            !bar.querySelector('[role="textbox"], [contenteditable="true"]')
              ? bar
              : link;
          targetHeader.dataset.svFbRole = 'chat-header';
          break;
        }
      }
    }

    // Tag message rows inside floating chat popup
    const rows = container.querySelectorAll('[role="row"]');
    for (const row of rows) {
      if (!row.querySelector('[role="textbox"], [contenteditable="true"]') && !row.dataset.svFbRole) {
        row.dataset.svFbRole = 'msg-row';
      }
    }
  }

  /**
   * Locate floating chat windows from non-main composers AND fixed bottom chat docks.
   */
  function detectFloatingChats(root) {
    // Strategy A: Climb from any non-main composer ([role="textbox"] / [contenteditable="true"])
    const textboxes = root.querySelectorAll('[role="textbox"], [contenteditable="true"]');
    for (const tb of textboxes) {
      if (tb.closest('[role="main"]')) continue;

      const semanticDialog = tb.closest('[role="dialog"], [role="region"]');
      if (semanticDialog && !semanticDialog.closest('[role="main"]')) {
        const w = semanticDialog.offsetWidth;
        const h = semanticDialog.offsetHeight;
        if (w >= 220 && w <= 500 && h >= 150 && h <= 780) {
          inspectChatContainer(semanticDialog);
          continue;
        }
      }

      let candidate = tb.parentElement;
      let matched = null;
      let steps = 0;
      while (
        candidate &&
        candidate !== document.body &&
        candidate !== document.documentElement &&
        !candidate.matches('[role="main"], [role="navigation"], [role="banner"]') &&
        steps < 45
      ) {
        const rect = candidate.getBoundingClientRect();
        if (rect.width >= 220 && rect.width <= 500 && rect.height >= 150 && rect.height <= 780) {
          matched = candidate;
        } else if (matched && rect.width > 520) {
          break;
        }
        candidate = candidate.parentElement;
        steps++;
      }

      if (matched) {
        inspectChatContainer(matched);
      }
    }

    // Strategy B: Ultra-fast probe of bottom corners via elementsFromPoint (zero DOM-wide div scan)
    const vh = window.innerHeight;
    const vw = window.innerWidth;
    const hasFixedAncestor = (node) => {
      let cur = node;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        if (getComputedStyle(cur).position === 'fixed') return true;
        cur = cur.parentElement;
      }
      return false;
    };

    if (vh > 260 && vw > 300) {
      const probePoints = [
        [160, vh - 180],
        [460, vh - 180],
        [vw - 160, vh - 180],
        [vw - 460, vh - 180],
      ];
      for (const [px, py] of probePoints) {
        if (px < 0 || px > vw || py < 0 || py > vh) continue;
        const stack = document.elementsFromPoint(px, py);
        for (const el of stack) {
          if (!(el instanceof Element)) continue;
          if (el.dataset.svFbChatDialog === 'true') break;
          if (el.closest('[role="main"], [role="navigation"], [role="banner"]')) continue;
          const w = el.offsetWidth;
          const h = el.offsetHeight;
          if (w < 240 || w > 480 || h < 220 || h > 760) continue;
          const rect = el.getBoundingClientRect();
          if (rect.bottom < vh - 50 || rect.bottom > vh + 20) continue;
          if (!hasFixedAncestor(el)) continue;

          const btnCount = el.querySelectorAll('[role="button"]').length;
          const hasComposer = Boolean(el.querySelector('[role="textbox"], [contenteditable="true"]'));
          const hasChatLinks = Boolean(el.querySelector('a[href*="/messages/"], a[href*="/t/"]'));
          if ((hasComposer || hasChatLinks || btnCount >= 3) && el.querySelector('img, svg image, [dir="auto"]')) {
            inspectChatContainer(el);
            break;
          }
        }
      }
    }
  }

  /**
   * Tag minimized floating chat-head avatars in the bottom dock (outside main & navigation).
   */
  function detectMinimizedChatHeads(root) {
    const mediaEls = root.querySelectorAll(
      '[role="button"] svg image, [role="button"] img, a[href*="/messages/"] img, a[href*="/messages/"] svg image'
    );
    const vh = window.innerHeight;
    for (const media of mediaEls) {
      if (media.closest('[role="main"], [role="navigation"], [role="banner"], [data-sv-fb-chat-dialog="true"]')) {
        continue;
      }
      const btn = media.closest('[role="button"], a');
      if (!btn) continue;
      const rect = btn.getBoundingClientRect();
      if (rect.width >= 32 && rect.width <= 76 && rect.height >= 32 && rect.height <= 76 && rect.bottom >= vh - 220) {
        btn.dataset.svFbRole = 'chat-head';
      }
    }
  }

  function inspectDialog(dialog) {
    if (!(dialog instanceof Element)) return;
    const isChatWindow =
      Boolean(dialog.querySelector('[role="textbox"], [contenteditable="true"]')) ||
      Boolean(dialog.querySelector('a[href*="/t/"], a[href*="/messages/"]')) ||
      Boolean(dialog.querySelector('[role="grid"] [role="row"]'));

    if (!isChatWindow) return;

    // Messenger dropdown list from top bar (no composer, lists chat rows)
    const hasComposer = Boolean(dialog.querySelector('[role="textbox"], [contenteditable="true"]'));
    if (!hasComposer) {
      const rows = dialog.querySelectorAll('[role="row"], [role="listitem"], [role="option"], a[role="link"]');
      for (const row of rows) {
        if (row.querySelector('img, svg image') && !row.dataset.svFbRole) {
          row.dataset.svFbRole = 'chatlist-row';
        }
      }
      return;
    }

    inspectChatContainer(dialog);
  }

  /**
   * Tag chat list rows, chat list contact names, main chat header, and message rows.
   */
  function tagSemanticSubtree(root) {
    if (!(root instanceof Element) && root !== document) return;

    // 1. Floating chat dialogs & Messenger dropdowns
    if (root instanceof Element && root.matches('[role="dialog"]')) {
      inspectDialog(root);
    }
    const dialogs = root.querySelectorAll('[role="dialog"]');
    for (const dialog of dialogs) {
      inspectDialog(dialog);
    }
    detectFloatingChats(document);
    detectMinimizedChatHeads(document);

    // 2. Chat list entries (links to /t/ or /messages/)
    const threadLinks = root.querySelectorAll('a[href*="/t/"], a[href*="/messages/"]');
    for (const link of threadLinks) {
      if (link.closest('[role="main"]')) continue;
      const row = link.closest('[role="row"], [role="listitem"], [role="option"]') || link;
      if (!row.dataset.svFbRole) {
        row.dataset.svFbRole = 'chatlist-row';
      }
      const firstTextEl = link.querySelector('span[dir="auto"], span');
      if (firstTextEl && !firstTextEl.dataset.svFbRole) {
        firstTextEl.dataset.svFbRole = 'chatlist-name';
      }
    }

    // 3. Active conversation header inside [role="main"] (name, avatar, active status)
    const mainEl =
      root instanceof Element && root.matches('[role="main"]')
        ? root
        : root.querySelector('[role="main"]') || (root instanceof Element ? root.closest('[role="main"]') : null);

    if (mainEl) {
      const mainHeading = mainEl.querySelector('h1, h2, [role="heading"]');
      if (mainHeading) {
        const headerContainer =
          mainHeading.closest('header') ||
          mainHeading.parentElement?.parentElement ||
          mainHeading;
        if (
          headerContainer &&
          !headerContainer.querySelector('[role="textbox"], [contenteditable="true"]') &&
          !headerContainer.querySelector('[role="grid"]')
        ) {
          headerContainer.dataset.svFbRole = 'chat-header';
        }
      }

      // 4. Message rows inside active conversation grid
      const msgRows = mainEl.querySelectorAll('[role="grid"] [role="row"]');
      for (const row of msgRows) {
        if (!row.querySelector('[role="textbox"], [contenteditable="true"]') && !row.dataset.svFbRole) {
          row.dataset.svFbRole = 'msg-row';
        }
      }
    }
  }

  function scheduleSettleScan() {
    clearTimeout(settleTimer1);
    clearTimeout(settleTimer2);
    settleTimer1 = setTimeout(() => {
      if (isFbActive()) {
        detectFloatingChats(document);
        detectMinimizedChatHeads(document);
      }
    }, 250);
    settleTimer2 = setTimeout(() => {
      if (isFbActive()) {
        detectFloatingChats(document);
        detectMinimizedChatHeads(document);
      }
    }, 900);
  }

  function flushPendingTags() {
    rafScheduled = false;
    if (!isFbActive()) {
      pendingRoots.clear();
      return;
    }

    for (const node of pendingRoots) {
      if (node.isConnected) {
        tagSemanticSubtree(node);
      }
    }
    pendingRoots.clear();
    scheduleSettleScan();
  }

  function scheduleTagging(node) {
    pendingRoots.add(node);
    if (!rafScheduled) {
      rafScheduled = true;
      requestAnimationFrame(flushPendingTags);
    }
  }

  const observer = new MutationObserver((mutations) => {
    if (!isFbActive()) return;
    for (const mut of mutations) {
      for (const added of mut.addedNodes) {
        if (added instanceof Element) {
          scheduleTagging(added);
        }
      }
    }
  });

  function startObserver() {
    const target = document.body || document.documentElement;
    if (!target) return;
    observer.observe(target, { childList: true, subtree: true });
    if (isFbActive()) {
      tagSemanticSubtree(document);
      scheduleSettleScan();
    }
  }

  document.addEventListener(
    'focusin',
    (e) => {
      if (!isFbActive()) return;
      if (e.target instanceof Element && e.target.matches('[role="textbox"], [contenteditable="true"]')) {
        scheduleTagging(e.target);
      }
    },
    true
  );

  // Lazy safety check when moving pointer into any newly animated floating chat
  let lastPointerScan = 0;
  document.addEventListener(
    'pointerover',
    () => {
      if (!isFbActive()) return;
      const now = Date.now();
      if (now - lastPointerScan > 1200) {
        lastPointerScan = now;
        detectFloatingChats(document);
      }
    },
    { passive: true, capture: true }
  );

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', startObserver, { once: true });
  } else {
    startObserver();
  }

  if (globalThis.__SV_BUS__) {
    globalThis.__SV_BUS__.subscribe((state) => {
      if (!state.effectiveEnabled || !state.settings.fbEnabled) {
        setAltDown(false);
        return;
      }
      scheduleTagging(document.body || document.documentElement);
    });
  }
})();
