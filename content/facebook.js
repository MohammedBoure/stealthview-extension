/**
 * StealthView Facebook & Messenger Content Script.
 * Uses ONLY semantic accessibility attributes and structural tags (no obfuscated classes).
 * Batches DOM tagging via requestAnimationFrame to handle infinite scroll at 60fps.
 */
(() => {
  'use strict';

  const pendingRoots = new Set();
  let rafScheduled = false;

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
   * Tag a floating Facebook chat popup dialog using semantic markers only.
   */
  function inspectChatContainer(container) {
    if (!(container instanceof Element)) return;
    if (container.closest('[role="main"], [role="navigation"], [role="banner"]')) return;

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
      // Fallback: find the top partner link/label within the upper 80px of the chat window
      const topLinks = container.querySelectorAll('a[role="link"], a[href]');
      for (const link of topLinks) {
        const r = link.getBoundingClientRect();
        if (r.height > 0 && r.top - containerRect.top < 80) {
          let bar = link.parentElement;
          while (bar && bar !== container && bar.parentElement !== container) {
            if (
              bar.offsetHeight <= 84 &&
              !bar.querySelector('[role="textbox"], [contenteditable="true"], [role="grid"]')
            ) {
              bar = bar.parentElement;
            } else {
              break;
            }
          }
          const targetHeader =
            bar && bar !== container && bar.offsetHeight <= 84 && !bar.querySelector('[role="textbox"], [contenteditable="true"]')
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
   * Locate floating chat windows by starting from non-main composers
   * (resilient even when Facebook wraps composers deeply without role="dialog").
   */
  function detectFloatingChatsFromTextboxes(root) {
    const textboxes = root.querySelectorAll('[role="textbox"], [contenteditable="true"]');
    for (const tb of textboxes) {
      if (tb.closest('[role="main"], [role="navigation"], [role="banner"]')) continue;

      const semanticDialog = tb.closest('[role="dialog"], [role="region"]');
      if (semanticDialog && !semanticDialog.closest('[role="main"]')) {
        const w = semanticDialog.offsetWidth;
        const hasChatSignals =
          Boolean(semanticDialog.querySelector('[role="grid"], [role="row"], a[href*="/messages/"], a[href*="/t/"]')) ||
          (w >= 240 && w <= 480);
        if (hasChatSignals) {
          inspectChatContainer(semanticDialog);
          continue;
        }
      }

      // Climb up past all React layout wrappers to the compact floating chat window box
      let candidate = tb.parentElement;
      let matched = null;
      let steps = 0;
      while (
        candidate &&
        candidate !== document.body &&
        candidate !== document.documentElement &&
        !candidate.matches('[role="main"], [role="navigation"], [role="banner"]') &&
        steps < 40
      ) {
        const w = candidate.offsetWidth;
        const h = candidate.offsetHeight;
        if (w >= 240 && w <= 480 && h >= 180 && h <= 760) {
          matched = candidate;
        } else if (matched && w > 500) {
          break;
        }
        candidate = candidate.parentElement;
        steps++;
      }

      if (matched) {
        inspectChatContainer(matched);
      }
    }
  }

  /**
   * Tag minimized floating chat-head avatars in the bottom dock (outside main & navigation).
   */
  function detectMinimizedChatHeads(root) {
    const buttons = root.querySelectorAll('[role="button"] svg image, [role="button"] img, a[href*="/messages/"] img, a[href*="/messages/"] svg image');
    for (const media of buttons) {
      if (media.closest('[role="main"], [role="navigation"], [role="banner"]')) continue;
      const btn = media.closest('[role="button"], a');
      if (!btn) continue;
      const rect = btn.getBoundingClientRect();
      // Minimized chat heads sit near the bottom edge of the viewport and are circular (~36-64px)
      if (rect.width >= 32 && rect.width <= 72 && rect.height >= 32 && rect.height <= 72 && rect.bottom >= window.innerHeight - 180) {
        btn.dataset.svFbRole = 'chat-head';
      }
    }
  }

  function inspectDialog(dialog) {
    if (!(dialog instanceof Element)) return;
    const isChatDialog =
      Boolean(dialog.querySelector('[role="textbox"]')) ||
      Boolean(dialog.querySelector('a[href*="/t/"], a[href*="/messages/"]')) ||
      Boolean(dialog.querySelector('[role="grid"] [role="row"]'));

    if (!isChatDialog) return;
    inspectChatContainer(dialog);
  }

  /**
   * Tag chat list rows, chat list contact names, main chat header, and message rows.
   */
  function tagSemanticSubtree(root) {
    if (!(root instanceof Element) && root !== document) return;

    // 1. Floating chat dialogs & non-dialog floating chat windows on facebook.com
    if (root instanceof Element && root.matches('[role="dialog"]')) {
      inspectDialog(root);
    }
    const dialogs = root.querySelectorAll('[role="dialog"]');
    for (const dialog of dialogs) {
      inspectDialog(dialog);
    }
    detectFloatingChatsFromTextboxes(document);
    detectMinimizedChatHeads(document);

    // 2. Chat list entries (links to /t/ or /messages/)
    const threadLinks = root.querySelectorAll('a[href*="/t/"], a[href*="/messages/"]');
    for (const link of threadLinks) {
      if (link.closest('[role="main"]')) continue;
      const row = link.closest('[role="row"], [role="listitem"], [role="option"]') || link;
      if (!row.dataset.svFbRole) {
        row.dataset.svFbRole = 'chatlist-row';
      }
      // First semantic text block inside thread link is typically the contact/group name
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
          !headerContainer.querySelector('[role="textbox"]') &&
          !headerContainer.querySelector('[role="grid"]')
        ) {
          headerContainer.dataset.svFbRole = 'chat-header';
        }
      }

      // 4. Message rows inside active conversation grid
      const msgRows = mainEl.querySelectorAll('[role="grid"] [role="row"]');
      for (const row of msgRows) {
        if (!row.querySelector('[role="textbox"]') && !row.dataset.svFbRole) {
          row.dataset.svFbRole = 'msg-row';
        }
      }
    }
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
      // Re-check once React hydrates/animates floating chat popups after initial paint
      setTimeout(() => isFbActive() && tagSemanticSubtree(document), 500);
      setTimeout(() => isFbActive() && tagSemanticSubtree(document), 1500);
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
