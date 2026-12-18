/**
 * StealthView YouTube MediaSession Cloak (Injected in world: "MAIN").
 * Intercepts navigator.mediaSession.metadata so OS media controls (Windows/Linux/macOS)
 * display a neutral title ("Audio Stream") and empty artwork instead of video info.
 */
(() => {
  'use strict';

  if (!('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') {
    return;
  }

  const NEUTRAL_TITLE = 'Audio Stream';
  const NEUTRAL_ARTIST = 'Local Playback';

  const proto = typeof MediaSession !== 'undefined' ? MediaSession.prototype : null;
  const protoDesc = proto ? Object.getOwnPropertyDescriptor(proto, 'metadata') : null;
  const instDesc = Object.getOwnPropertyDescriptor(navigator.mediaSession, 'metadata');
  const activeDesc = protoDesc?.set ? protoDesc : instDesc?.set ? instDesc : null;

  let realMetadata = null;
  let internalWrite = false;

  function isCloakActive() {
    return document.documentElement?.dataset?.svYtMediasession === 'active';
  }

  function isNeutralMetadata(meta) {
    if (!meta) return false;
    const noArtwork = !Array.isArray(meta.artwork) || meta.artwork.length === 0;
    return meta.title === NEUTRAL_TITLE && meta.artist === NEUTRAL_ARTIST && noArtwork;
  }

  function makeNeutralMetadata() {
    return new MediaMetadata({
      title: NEUTRAL_TITLE,
      artist: NEUTRAL_ARTIST,
      album: '',
      artwork: [],
    });
  }

  function writeNativeMetadata(meta) {
    if (!activeDesc?.set) return;
    internalWrite = true;
    try {
      activeDesc.set.call(navigator.mediaSession, meta);
    } finally {
      internalWrite = false;
    }
  }

  function syncMetadata() {
    if (!activeDesc?.get || !activeDesc?.set) return;

    const current = activeDesc.get.call(navigator.mediaSession);
    if (isCloakActive()) {
      if (current && !isNeutralMetadata(current)) {
        realMetadata = current;
      }
      if (!isNeutralMetadata(current)) {
        writeNativeMetadata(makeNeutralMetadata());
      }
    } else if (realMetadata && isNeutralMetadata(current)) {
      writeNativeMetadata(realMetadata);
    }
  }

  // Intercept future assignments to navigator.mediaSession.metadata
  if (activeDesc && activeDesc.configurable) {
    const targetObj = protoDesc?.set ? proto : navigator.mediaSession;
    Object.defineProperty(targetObj, 'metadata', {
      configurable: true,
      enumerable: activeDesc.enumerable ?? true,
      get() {
        return activeDesc.get.call(this);
      },
      set(val) {
        if (internalWrite) {
          activeDesc.set.call(this, val);
          return;
        }
        realMetadata = val;
        if (isCloakActive()) {
          activeDesc.set.call(this, makeNeutralMetadata());
        } else {
          activeDesc.set.call(this, val);
        }
      },
    });
  }

  // Watch root dataset attribute changes from the isolated content script
  const attrObserver = new MutationObserver(() => {
    syncMetadata();
  });

  if (document.documentElement) {
    attrObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-sv-yt-mediasession'],
    });
  }

  document.addEventListener('sv:mediasession-sync', syncMetadata);
  window.addEventListener('yt-navigate-finish', () => setTimeout(syncMetadata, 0));
  document.addEventListener('play', syncMetadata, true);
  document.addEventListener('loadedmetadata', syncMetadata, true);

  syncMetadata();
})();
