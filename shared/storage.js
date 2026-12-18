/**
 * Local-only storage abstraction built over chrome.storage.local / browser.storage.local.
 * Performs zero network requests and synchronizes changes across tabs in real time.
 */

import { DEFAULT_SETTINGS, sanitizeSettings } from './defaults.js';

const extApi = globalThis.browser ?? globalThis.chrome;

/**
 * Retrieve the full sanitized settings object from local storage.
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function getSettings() {
  const stored = await extApi.storage.local.get(DEFAULT_SETTINGS);
  return sanitizeSettings(stored);
}

/**
 * Persist a partial update to local storage after sanitizing against current state.
 * @param {Partial<typeof DEFAULT_SETTINGS>} patch
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function saveSettings(patch) {
  const current = await getSettings();
  const next = sanitizeSettings({ ...current, ...patch });
  await extApi.storage.local.set(next);
  return next;
}

/**
 * Restore all settings back to factory defaults.
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function resetSettings() {
  const next = { ...DEFAULT_SETTINGS };
  await extApi.storage.local.set(next);
  return next;
}

/**
 * Initialize missing default keys on install/startup without overwriting user choices.
 * @returns {Promise<typeof DEFAULT_SETTINGS>}
 */
export async function ensureDefaults() {
  const existing = await extApi.storage.local.get(null);
  const next = sanitizeSettings(existing);
  const missingPatch = {};
  let hasMissing = false;

  for (const [key, value] of Object.entries(next)) {
    if (!(key in existing)) {
      missingPatch[key] = value;
      hasMissing = true;
    }
  }

  if (hasMissing) {
    await extApi.storage.local.set(missingPatch);
  }
  return next;
}

/**
 * Subscribe to real-time setting changes in storage.local.
 * @param {(settings: typeof DEFAULT_SETTINGS, changedKeys: string[]) => void} listener
 * @returns {() => void} Unsubscribe callback
 */
export function onSettingsChanged(listener) {
  const handler = async (changes, areaName) => {
    if (areaName !== 'local') return;
    const changedKeys = Object.keys(changes);
    if (changedKeys.length === 0) return;
    const latest = await getSettings();
    listener(latest, changedKeys);
  };

  extApi.storage.onChanged.addListener(handler);
  return () => extApi.storage.onChanged.removeListener(handler);
}
