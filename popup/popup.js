/**
 * StealthView Popup Controller (ES Module).
 * Reads/writes chrome.storage.local directly for instant, zero-reload updates across all tabs.
 */

import { getSettings, onSettingsChanged, resetSettings, saveSettings } from '../shared/storage.js';

const extApi = globalThis.browser ?? globalThis.chrome;

const CHECKBOX_IDS = [
  'enabled',
  'ytEnabled',
  'ytBlurTitles',
  'ytCloakMediaSession',
  'fbEnabled',
  'fbBlurNamesAndAvatars',
  'fbBlurMessages',
  'fbBlurChatList',
  'fbBlurInputOnUnfocus',
  'cloakEnabled',
  'cloakFavicon',
  'panicMuteAudio',
];

const elements = {
  statusBadge: document.getElementById('statusBadge'),
  controlsContainer: document.getElementById('controlsContainer'),
  ytSubControls: document.getElementById('ytSubControls'),
  fbSubControls: document.getElementById('fbSubControls'),
  cloakSubControls: document.getElementById('cloakSubControls'),
  fbBlurAmount: document.getElementById('fbBlurAmount'),
  fbBlurValue: document.getElementById('fbBlurValue'),
  cloakTitle: document.getElementById('cloakTitle'),
  revealButtons: Array.from(document.querySelectorAll('.seg-btn[data-reveal]')),
  btnToggleTab: document.getElementById('btnToggleTab'),
  btnTogglePanic: document.getElementById('btnTogglePanic'),
  btnReset: document.getElementById('btnReset'),
};

function renderSettings(settings) {
  for (const id of CHECKBOX_IDS) {
    const input = document.getElementById(id);
    if (input) {
      input.checked = Boolean(settings[id]);
    }
  }

  elements.fbBlurAmount.value = String(settings.fbBlurAmount);
  elements.fbBlurValue.textContent = `${settings.fbBlurAmount}px`;

  if (document.activeElement !== elements.cloakTitle) {
    elements.cloakTitle.value = settings.cloakTitle;
  }

  for (const btn of elements.revealButtons) {
    btn.classList.toggle('is-active', btn.dataset.reveal === settings.fbRevealMode);
  }

  // Visual state indicators
  const masterOn = Boolean(settings.enabled);
  elements.statusBadge.textContent = masterOn ? 'محلي بالكامل • نشط' : 'محلي بالكامل • متوقف';
  elements.statusBadge.classList.toggle('is-paused', !masterOn);
  elements.controlsContainer.classList.toggle('is-disabled', !masterOn);

  elements.ytSubControls.classList.toggle('is-dimmed', !settings.ytEnabled);
  elements.fbSubControls.classList.toggle('is-dimmed', !settings.fbEnabled);
  elements.cloakSubControls.classList.toggle('is-dimmed', !settings.cloakEnabled);
}

function bindEvents() {
  for (const id of CHECKBOX_IDS) {
    const input = document.getElementById(id);
    if (!input) continue;
    input.addEventListener('change', () => {
      saveSettings({ [id]: input.checked });
    });
  }

  elements.fbBlurAmount.addEventListener('input', () => {
    const val = Number(elements.fbBlurAmount.value);
    elements.fbBlurValue.textContent = `${val}px`;
    saveSettings({ fbBlurAmount: val });
  });

  for (const btn of elements.revealButtons) {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.reveal;
      if (mode) {
        saveSettings({ fbRevealMode: mode });
      }
    });
  }

  let titleTimer = null;
  elements.cloakTitle.addEventListener('input', () => {
    clearTimeout(titleTimer);
    titleTimer = setTimeout(() => {
      saveSettings({ cloakTitle: elements.cloakTitle.value });
    }, 150);
  });

  elements.cloakTitle.addEventListener('blur', () => {
    clearTimeout(titleTimer);
    saveSettings({ cloakTitle: elements.cloakTitle.value }).then(renderSettings);
  });

  elements.btnToggleTab.addEventListener('click', () => {
    extApi.runtime.sendMessage({ type: 'SV_DISPATCH_ACTIVE_COMMAND', command: 'toggle-stealth' });
  });

  elements.btnTogglePanic.addEventListener('click', () => {
    extApi.runtime.sendMessage({ type: 'SV_DISPATCH_ACTIVE_COMMAND', command: 'toggle-panic' });
  });

  elements.btnReset.addEventListener('click', async () => {
    const defaults = await resetSettings();
    renderSettings(defaults);
  });
}

async function init() {
  const initial = await getSettings();
  renderSettings(initial);
  bindEvents();

  onSettingsChanged((updated) => {
    renderSettings(updated);
  });
}

init();
