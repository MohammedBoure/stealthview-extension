/**
 * StealthView Common Cloak Content Script (document_start).
 * Handles:
 *  - Immediate root dataset synchronization (Anti-FOUC)
 *  - Per-tab stealth toggle (Alt+Shift+S)
 *  - Tab title cloaking via MutationObserver
 *  - Neutral local favicon cloaking
 *  - Instant Panic Mode overlay & optional media muting (Alt+Shift+P)
 */
(() => {
  'use strict';

  const extApi = globalThis.browser ?? globalThis.chrome;
  const HINT_KEY = '__sv_hint_v1';
  const TAB_OVERRIDE_KEY = '__sv_tab_stealth_override';

  const FALLBACK_DEFAULTS = {
    enabled: true,
    ytEnabled: true,
    ytBlurTitles: false,
    ytCloakMediaSession: true,
    fbEnabled: true,
    fbBlurAmount: 10,
    fbRevealMode: 'hover',
    fbBlurNamesAndAvatars: true,
    fbBlurMessages: true,
    fbBlurChatList: true,
    fbBlurInputOnUnfocus: true,
    cloakEnabled: true,
    cloakTitle: 'Documentation',
    cloakFavicon: true,
    panicMuteAudio: true,
  };

  function detectSite() {
    const host = location.hostname.toLowerCase();
    if (host === 'youtube.com' || host.endsWith('.youtube.com')) return 'youtube';
    if (
      host === 'facebook.com' ||
      host.endsWith('.facebook.com') ||
      host === 'messenger.com' ||
      host.endsWith('.messenger.com')
    ) {
      return 'facebook';
    }
    return 'other';
  }

  const SITE = detectSite();
  const NEUTRAL_FAVICON_URL = extApi.runtime.getURL('assets/neutral-favicon.png');

  let currentSettings = { ...FALLBACK_DEFAULTS };
  let panicActive = false;
  let lastRealTitle = '';
  let titleObserver = null;
  let headObserver = null;
  let panicMediaObserver = null;
  let panicHost = null;

  const origFaviconHrefs = new WeakMap();
  const origMediaMuted = new WeakMap();
  const stateListeners = new Set();

  function getTabOverride() {
    try {
      const val = sessionStorage.getItem(TAB_OVERRIDE_KEY);
      return val === 'on' || val === 'off' ? val : null;
    } catch {
      return null;
    }
  }

  function setTabOverride(val) {
    try {
      if (val === 'on' || val === 'off') {
        sessionStorage.setItem(TAB_OVERRIDE_KEY, val);
      } else {
        sessionStorage.removeItem(TAB_OVERRIDE_KEY);
      }
    } catch {
      // Ignore storage access errors in restricted frames
    }
  }

  function isEffectiveEnabled(settings) {
    const override = getTabOverride();
    if (override === 'on') return true;
    if (override === 'off') return false;
    return Boolean(settings.enabled);
  }

  function saveHint(settings) {
    try {
      sessionStorage.setItem(HINT_KEY, JSON.stringify(settings));
    } catch {
      // Ignore quota/sandbox restrictions
    }
  }

  function readHint() {
    try {
      const raw = sessionStorage.getItem(HINT_KEY);
      if (!raw) return null;
      return { ...FALLBACK_DEFAULTS, ...JSON.parse(raw) };
    } catch {
      return null;
    }
  }

  /**
   * Synchronize root <html> data-* attributes and CSS variables cleanly.
   */
  function applyRootAttributes(settings) {
    const root = document.documentElement;
    if (!root) return;

    const active = isEffectiveEnabled(settings);
    root.dataset.svSite = SITE;
    root.dataset.svActive = active ? 'true' : 'false';

    if (SITE === 'youtube') {
      const ytOn = active && Boolean(settings.ytEnabled);
      if (ytOn) {
        root.dataset.svYt = 'active';
      } else {
        delete root.dataset.svYt;
      }

      if (ytOn && settings.ytBlurTitles) {
        root.dataset.svYtBlurTitles = 'true';
      } else {
        delete root.dataset.svYtBlurTitles;
      }

      if (ytOn && settings.ytCloakMediaSession) {
        root.dataset.svYtMediasession = 'active';
      } else {
        root.dataset.svYtMediasession = 'off';
      }

      try {
        document.dispatchEvent(new CustomEvent('sv:mediasession-sync'));
      } catch {
        // Ignore if document is not ready
      }
    } else if (SITE === 'facebook') {
      const fbOn = active && Boolean(settings.fbEnabled);
      if (fbOn) {
        root.dataset.svFb = 'active';
        root.dataset.svFbReveal = settings.fbRevealMode || 'hover';
        root.style.setProperty('--sv-fb-blur', `${Number(settings.fbBlurAmount) || 10}px`);

        if (settings.fbBlurNamesAndAvatars) {
          root.dataset.svFbNames = 'true';
        } else {
          delete root.dataset.svFbNames;
        }

        if (settings.fbBlurMessages) {
          root.dataset.svFbMessages = 'true';
        } else {
          delete root.dataset.svFbMessages;
        }

        if (settings.fbBlurChatList) {
          root.dataset.svFbChatlist = 'true';
        } else {
          delete root.dataset.svFbChatlist;
        }

        if (settings.fbBlurInputOnUnfocus) {
          root.dataset.svFbInputBlur = 'true';
        } else {
          delete root.dataset.svFbInputBlur;
        }
      } else {
        delete root.dataset.svFb;
        delete root.dataset.svFbReveal;
        delete root.dataset.svFbNames;
        delete root.dataset.svFbMessages;
        delete root.dataset.svFbChatlist;
        delete root.dataset.svFbInputBlur;
        delete root.dataset.svAltDown;
        root.style.removeProperty('--sv-fb-blur');
      }
    }
  }

  // -------------------- Title & Favicon Cloaking --------------------

  function shouldCloakTitle(settings) {
    return panicActive || (isEffectiveEnabled(settings) && Boolean(settings.cloakEnabled));
  }

  function shouldCloakFavicon(settings) {
    return (
      panicActive ||
      (isEffectiveEnabled(settings) && Boolean(settings.cloakEnabled) && Boolean(settings.cloakFavicon))
    );
  }

  function getTargetTitle(settings) {
    const t = typeof settings.cloakTitle === 'string' ? settings.cloakTitle.trim() : '';
    return t || 'Documentation';
  }

  function syncTitle() {
    const cloak = shouldCloakTitle(currentSettings);
    const target = getTargetTitle(currentSettings);

    if (cloak) {
      if (document.title && document.title !== target) {
        lastRealTitle = document.title;
      }
      if (document.title !== target) {
        document.title = target;
      }
    } else if (lastRealTitle && document.title === target) {
      document.title = lastRealTitle;
    }
  }

  function syncFavicons() {
    const cloak = shouldCloakFavicon(currentSettings);
    const head = document.head;
    if (!head) return;

    const iconLinks = head.querySelectorAll(
      'link[rel~="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
    );

    if (cloak) {
      let hasAnyIcon = false;
      for (const link of iconLinks) {
        hasAnyIcon = true;
        if (!origFaviconHrefs.has(link) && !link.dataset.svInjected) {
          origFaviconHrefs.set(link, link.getAttribute('href'));
        }
        if (link.href !== NEUTRAL_FAVICON_URL) {
          link.href = NEUTRAL_FAVICON_URL;
        }
      }

      if (!hasAnyIcon) {
        const injected = document.createElement('link');
        injected.rel = 'icon';
        injected.type = 'image/png';
        injected.href = NEUTRAL_FAVICON_URL;
        injected.dataset.svInjected = 'true';
        head.appendChild(injected);
      }
    } else {
      for (const link of iconLinks) {
        if (link.dataset.svInjected === 'true') {
          link.remove();
          continue;
        }
        if (origFaviconHrefs.has(link)) {
          const orig = origFaviconHrefs.get(link);
          if (orig === null) {
            link.removeAttribute('href');
          } else if (link.getAttribute('href') !== orig) {
            link.setAttribute('href', orig);
          }
          origFaviconHrefs.delete(link);
        }
      }
    }
  }

  function attachTitleObserver(titleEl) {
    if (!titleEl || titleObserver) return;
    titleObserver = new MutationObserver(() => {
      if (shouldCloakTitle(currentSettings)) {
        syncTitle();
      } else if (document.title !== getTargetTitle(currentSettings)) {
        lastRealTitle = document.title;
      }
    });
    titleObserver.observe(titleEl, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  function ensureHeadObservers() {
    const head = document.head;
    if (!head) {
      // Wait for <head> to be created during document_start parsing
      const docObs = new MutationObserver(() => {
        if (document.head) {
          docObs.disconnect();
          ensureHeadObservers();
          syncTitle();
          syncFavicons();
        }
      });
      if (document.documentElement) {
        docObs.observe(document.documentElement, { childList: true });
      }
      return;
    }

    const titleEl = head.querySelector('title');
    if (titleEl) {
      attachTitleObserver(titleEl);
    }

    if (!headObserver) {
      headObserver = new MutationObserver((mutations) => {
        let needsFaviconSync = false;
        for (const mut of mutations) {
          if (mut.type === 'attributes' && mut.target instanceof HTMLLinkElement) {
            if (/icon/i.test(mut.target.rel || '')) {
              needsFaviconSync = true;
            }
          }
          for (const node of mut.addedNodes) {
            if (!(node instanceof Element)) continue;
            if (node.tagName === 'TITLE') {
              attachTitleObserver(node);
              syncTitle();
            } else if (node.tagName === 'LINK' && /icon/i.test(node.getAttribute('rel') || '')) {
              needsFaviconSync = true;
            }
          }
        }
        if (needsFaviconSync) {
          syncFavicons();
        }
      });

      headObserver.observe(head, {
        childList: true,
        subtree: false,
        attributes: true,
        attributeFilter: ['href', 'rel'],
      });
    }
  }

  // -------------------- Instant Panic Mode --------------------

  function muteAllMedia() {
    const mediaEls = document.querySelectorAll('video, audio');
    for (const el of mediaEls) {
      if (!origMediaMuted.has(el)) {
        origMediaMuted.set(el, el.muted);
      }
      if (!el.muted) {
        el.muted = true;
      }
    }
  }

  function restoreMutedMedia() {
    const mediaEls = document.querySelectorAll('video, audio');
    for (const el of mediaEls) {
      if (origMediaMuted.has(el)) {
        el.muted = Boolean(origMediaMuted.get(el));
        origMediaMuted.delete(el);
      }
    }
  }

  function createPanicOverlay() {
    if (panicHost && panicHost.isConnected) return;

    panicHost = document.createElement('div');
    panicHost.id = 'sv-panic-host';
    panicHost.style.cssText =
      'all:initial;position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;display:block;pointer-events:auto;';

    const shadow = panicHost.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      :host {
        all: initial;
      }
      .screen {
        position: fixed;
        inset: 0;
        background: #0f141c;
        color: #94a3b8;
        font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
        display: flex;
        flex-direction: column;
        justify-content: center;
        align-items: center;
        padding: 32px;
        user-select: none;
      }
      .card {
        max-width: 520px;
        width: 100%;
        background: #151b24;
        border: 1px solid #242e3d;
        border-radius: 12px;
        padding: 28px 32px;
        box-shadow: 0 18px 40px rgba(0, 0, 0, 0.35);
      }
      .title {
        margin: 0 0 10px 0;
        font-size: 16px;
        font-weight: 600;
        color: #cbd5e1;
      }
      .line {
        height: 10px;
        border-radius: 6px;
        background: #1f2937;
        margin: 10px 0;
      }
      .line.short { width: 65%; }
      .line.mid { width: 84%; }
      .hint {
        margin-top: 20px;
        font-size: 12px;
        color: #64748b;
      }
    `;

    const screen = document.createElement('div');
    screen.className = 'screen';
    const card = document.createElement('div');
    card.className = 'card';

    const title = document.createElement('h1');
    title.className = 'title';
    title.textContent = getTargetTitle(currentSettings);

    const l1 = document.createElement('div');
    l1.className = 'line';
    const l2 = document.createElement('div');
    l2.className = 'line mid';
    const l3 = document.createElement('div');
    l3.className = 'line short';

    const hint = document.createElement('div');
    hint.className = 'hint';
    hint.textContent = 'Alt + Shift + P';

    card.append(title, l1, l2, l3, hint);
    screen.appendChild(card);
    shadow.append(style, screen);

    (document.documentElement || document.body).appendChild(panicHost);
  }

  function setPanicMode(active) {
    panicActive = Boolean(active);
    const root = document.documentElement;

    if (panicActive) {
      if (root) root.dataset.svPanic = 'active';
      createPanicOverlay();
      if (currentSettings.panicMuteAudio) {
        muteAllMedia();
        if (!panicMediaObserver && root) {
          panicMediaObserver = new MutationObserver(() => {
            if (panicActive && currentSettings.panicMuteAudio) {
              muteAllMedia();
            }
          });
          panicMediaObserver.observe(root, { childList: true, subtree: true });
        }
      }
    } else {
      if (root) delete root.dataset.svPanic;
      if (panicHost) {
        panicHost.remove();
        panicHost = null;
      }
      if (panicMediaObserver) {
        panicMediaObserver.disconnect();
        panicMediaObserver = null;
      }
      restoreMutedMedia();
    }

    syncTitle();
    syncFavicons();
  }

  // -------------------- State Synchronization --------------------

  function notifyListeners() {
    const stateSnapshot = {
      site: SITE,
      settings: currentSettings,
      effectiveEnabled: isEffectiveEnabled(currentSettings),
      panicActive,
    };
    globalThis.__SV_STATE__ = stateSnapshot;
    for (const fn of stateListeners) {
      try {
        fn(stateSnapshot);
      } catch {
        // Isolate module listener errors
      }
    }
  }

  function updateState(nextSettings, changedKeys = []) {
    if (changedKeys.includes('enabled')) {
      setTabOverride(null);
    }

    currentSettings = { ...FALLBACK_DEFAULTS, ...nextSettings };
    saveHint(currentSettings);
    applyRootAttributes(currentSettings);
    syncTitle();
    syncFavicons();

    if (panicActive) {
      if (currentSettings.panicMuteAudio) {
        muteAllMedia();
      } else {
        restoreMutedMedia();
      }
    }

    notifyListeners();
  }

  globalThis.__SV_BUS__ = {
    getState: () => ({
      site: SITE,
      settings: currentSettings,
      effectiveEnabled: isEffectiveEnabled(currentSettings),
      panicActive,
    }),
    subscribe(fn) {
      stateListeners.add(fn);
      return () => stateListeners.delete(fn);
    },
    syncCloak() {
      applyRootAttributes(currentSettings);
      syncTitle();
      syncFavicons();
    },
  };

  // Synchronous Anti-FOUC pass before async storage returns
  const hint = readHint();
  if (hint) {
    currentSettings = hint;
    applyRootAttributes(hint);
  } else {
    document.documentElement.dataset.svSite = SITE;
  }

  ensureHeadObservers();
  syncTitle();
  syncFavicons();

  // Authoritative load from storage.local
  extApi.storage.local
    .get(FALLBACK_DEFAULTS)
    .then((stored) => {
      updateState(stored);
    })
    .catch(() => {});

  // Real-time sync across tabs when Popup settings change
  extApi.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    const changedKeys = Object.keys(changes);
    if (changedKeys.length === 0) return;

    const updated = { ...currentSettings };
    for (const key of changedKeys) {
      updated[key] = changes[key].newValue;
    }
    updateState(updated, changedKeys);
  });

  // Listen for keyboard shortcut commands routed from background.js
  extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== 'string') return false;

    if (message.type === 'SV_TOGGLE_TAB_STEALTH') {
      const nextActive = !isEffectiveEnabled(currentSettings);
      setTabOverride(nextActive ? 'on' : 'off');
      applyRootAttributes(currentSettings);
      syncTitle();
      syncFavicons();
      notifyListeners();
      sendResponse({ ok: true, effectiveEnabled: nextActive });
      return false;
    }

    if (message.type === 'SV_TOGGLE_PANIC') {
      setPanicMode(!panicActive);
      sendResponse({ ok: true, panicActive });
      return false;
    }

    if (message.type === 'SV_GET_TAB_STATUS') {
      sendResponse({
        site: SITE,
        effectiveEnabled: isEffectiveEnabled(currentSettings),
        tabOverride: getTabOverride(),
        panicActive,
      });
      return false;
    }

    return false;
  });
})();
