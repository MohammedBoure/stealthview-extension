/**
 * StealthView MV3 Background Service Worker.
 * Initializes local defaults and routes keyboard shortcut commands to the active tab.
 * Zero network requests, zero telemetry.
 */

import { ensureDefaults } from './shared/storage.js';

const extApi = globalThis.browser ?? globalThis.chrome;

const COMMAND_TO_MESSAGE = Object.freeze({
  'toggle-stealth': 'SV_TOGGLE_TAB_STEALTH',
  'toggle-panic': 'SV_TOGGLE_PANIC',
});

extApi.runtime.onInstalled.addListener(() => {
  ensureDefaults().catch(() => {});
});

extApi.runtime.onStartup.addListener(() => {
  ensureDefaults().catch(() => {});
});

/**
 * Resolve the active tab and deliver a command message to its content scripts.
 * Silently ignores tabs where StealthView content scripts are not injected.
 * @param {string} command
 * @param {chrome.tabs.Tab | undefined} targetTab
 */
async function dispatchTabCommand(command, targetTab) {
  const messageType = COMMAND_TO_MESSAGE[command];
  if (!messageType) return;

  let tabId = targetTab?.id;
  if (typeof tabId !== 'number') {
    const tabs = await extApi.tabs.query({ active: true, currentWindow: true });
    tabId = tabs?.[0]?.id;
  }

  if (typeof tabId !== 'number') return;

  try {
    await extApi.tabs.sendMessage(tabId, { type: messageType });
  } catch {
    // Active tab is outside supported host_permissions or still loading; ignore safely.
  }
}

extApi.commands.onCommand.addListener((command, tab) => {
  dispatchTabCommand(command, tab);
});

extApi.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message?.type === 'SV_DISPATCH_ACTIVE_COMMAND' && typeof message.command === 'string') {
    dispatchTabCommand(message.command, undefined)
      .then(() => sendResponse({ ok: true }))
      .catch(() => sendResponse({ ok: false }));
    return true;
  }
  return false;
});
