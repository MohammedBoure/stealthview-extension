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
  function inspectDialog(dialog) {
    if (!(dialog instanceof Element)) return;
    const isChatDialog =
      Boolean(dialog.querySelector('[role="textbox"]')) ||
      Boolean(dialog.querySelector('a[href*="/t/"], a[href*="/messages/"]')) ||
      Boolean(dialog.querySelector('[role="grid"] [role="row"]'));

    if (!isChatDialog) return;
    dialog.dataset.svFbChatDialog = 'true';

    // Tag the chat popup header (heading + active status container)
    const heading = dialog.querySelector('h2, h3, [role="heading"]');
    if (heading) {
      const headerBar = heading.closest('header') || heading.parentElement?.parentElement || heading;
      if (headerBar && !headerBar.querySelector('[role="textbox"]') && !headerBar.querySelector('[role="grid"]')) {
        headerBar.dataset.svFbRole = 'chat-header';
      }
    }

    // Tag message rows inside floating chat dialog
    const rows = dialog.querySelectorAll('[role="row"]');
    for (const row of rows) {
      if (!row.querySelector('[role="textbox"]') && !row.dataset.svFbRole) {
        row.dataset.svFbRole = 'msg-row';
      }
    }
  }

  /**
   * Tag chat list rows, chat list contact names, main chat header, and message rows.
   */
  function tagSemanticSubtree(root) {
    if (!(root instanceof Element) && root !== document) return;

    // 1. Floating chat dialogs on facebook.com
    if (root instanceof Element && root.matches('[role="dialog"]')) {
      inspectDialog(root);
    }
    const dialogs = root.querySelectorAll('[role="dialog"]');
    for (const dialog of dialogs) {
      inspectDialog(dialog);
    }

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
    }
  }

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
