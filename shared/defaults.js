/**
 * Default configuration and validation rules for StealthView.
 * Shared across the background service worker and popup UI via ES Modules.
 */

export const REVEAL_MODES = Object.freeze(['hover', 'alt-hover', 'locked']);

export const BLUR_MIN_PX = 4;
export const BLUR_MAX_PX = 20;

export const DEFAULT_SETTINGS = Object.freeze({
  // Master switch
  enabled: true,

  // YouTube Audio-First Stealth
  ytEnabled: true,
  ytBlurTitles: false,
  ytCloakMediaSession: true,

  // Facebook & Messenger Chat Privacy Shield
  fbEnabled: true,
  fbBlurAmount: 10,
  fbRevealMode: 'hover',
  fbBlurNamesAndAvatars: true,
  fbBlurMessages: true,
  fbBlurChatList: true,
  fbBlurInputOnUnfocus: true,

  // Global Tab & Notification Cloak
  cloakEnabled: true,
  cloakTitle: 'Documentation',
  cloakFavicon: true,
  panicMuteAudio: true,
});

/**
 * Clamp and validate a partial or full settings object against defaults.
 * @param {Record<string, unknown>} raw
 * @returns {typeof DEFAULT_SETTINGS}
 */
export function sanitizeSettings(raw = {}) {
  const merged = { ...DEFAULT_SETTINGS, ...(raw || {}) };

  const blurNum = Number(merged.fbBlurAmount);
  const clampedBlur = Number.isFinite(blurNum)
    ? Math.min(BLUR_MAX_PX, Math.max(BLUR_MIN_PX, Math.round(blurNum)))
    : DEFAULT_SETTINGS.fbBlurAmount;

  const fbRevealMode = REVEAL_MODES.includes(merged.fbRevealMode)
    ? merged.fbRevealMode
    : DEFAULT_SETTINGS.fbRevealMode;

  const rawTitle = typeof merged.cloakTitle === 'string' ? merged.cloakTitle.trim() : '';
  const cloakTitle = rawTitle.length > 0 ? rawTitle.slice(0, 80) : DEFAULT_SETTINGS.cloakTitle;

  return {
    enabled: Boolean(merged.enabled),
    ytEnabled: Boolean(merged.ytEnabled),
    ytBlurTitles: Boolean(merged.ytBlurTitles),
    ytCloakMediaSession: Boolean(merged.ytCloakMediaSession),
    fbEnabled: Boolean(merged.fbEnabled),
    fbBlurAmount: clampedBlur,
    fbRevealMode,
    fbBlurNamesAndAvatars: Boolean(merged.fbBlurNamesAndAvatars),
    fbBlurMessages: Boolean(merged.fbBlurMessages),
    fbBlurChatList: Boolean(merged.fbBlurChatList),
    fbBlurInputOnUnfocus: Boolean(merged.fbBlurInputOnUnfocus),
    cloakEnabled: Boolean(merged.cloakEnabled),
    cloakTitle,
    cloakFavicon: Boolean(merged.cloakFavicon),
    panicMuteAudio: Boolean(merged.panicMuteAudio),
  };
}
