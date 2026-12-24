import { getSession, saveSession } from '../../jellyfin/session.js';
import { applyTheme, getCurrentTheme } from '../theme.js';
import { getCurrentLanguageMode, setLanguage, getSupportedLanguages, getTranslation } from '../../i18n.js';

let currentOrderState = ['playlists', 'songs', 'artists', 'podcasts', 'albums'];

const CATEGORY_NAMES = {
  playlists: 'Playlists',
  songs: 'Recommended Songs',
  artists: 'Artists',
  podcasts: 'Podcasts',
  albums: 'Albums'
};

export function initSettingsModal() {
  const settingsModal = document.getElementById('settings-modal');
  const btnSettingsClose = document.getElementById('btn-settings-close');
  const btnSaveSettings = document.getElementById('btn-save-settings');

  btnSaveSettings?.addEventListener('click', () => saveSettingsFromModal());
  btnSettingsClose?.addEventListener('click', () => closeSettingsModal());
  settingsModal?.addEventListener('click', (e) => {
    if (e.target === settingsModal) closeSettingsModal();
  });

  // Language picker modal
  document.getElementById('btn-setting-language')?.addEventListener('click', openLanguageModal);
  document.getElementById('btn-language-close')?.addEventListener('click', closeLanguageModal);
  const languageModal = document.getElementById('language-modal');
  languageModal?.addEventListener('click', (e) => {
    if (e.target === languageModal) closeLanguageModal();
  });

  const langGroup = document.getElementById('setting-language');
  langGroup?.addEventListener('change', (e) => {
    const value = e.detail?.value || langGroup.value;
    setLanguage(value);
    updateLanguageButtonLabel();
    closeLanguageModal();
  });
}

function updateLanguageButtonLabel() {
  const labelEl = document.getElementById('setting-language-label');
  if (!labelEl) return;
  const mode = getCurrentLanguageMode();
  if (mode === 'auto') {
    labelEl.textContent = getTranslation('Auto (Browser Default)');
  } else {
    labelEl.textContent = getSupportedLanguages()[mode] || mode;
  }
}

export function openLanguageModal() {
  const languageModal = document.getElementById('language-modal');
  if (!languageModal) return;

  const langGroup = document.getElementById('setting-language');
  if (langGroup) langGroup.value = getCurrentLanguageMode();

  languageModal.style.display = 'flex';
}

export function closeLanguageModal() {
  const languageModal = document.getElementById('language-modal');
  if (languageModal) languageModal.style.display = 'none';
}

function renderSectionOrderListUI(container, orderArray) {
  if (!container) return;
  currentOrderState = [...orderArray];

  container.innerHTML = currentOrderState.map((catKey, idx) => `
    <div class="section-order-item" data-key="${catKey}">
      <span>${CATEGORY_NAMES[catKey] || catKey}</span>
      <div class="section-order-actions">
        <md-icon-button type="button" class="btn-order-move btn-move-up" data-idx="${idx}" ${idx === 0 ? 'disabled' : ''} variant="standard" icon="arrow_upward" aria-label="Move Up" tooltip-position="top" style="--md-icon-button-size: 32px; --md-icon-button-icon-size: 16px;"></md-icon-button>
        <md-icon-button type="button" class="btn-order-move btn-move-down" data-idx="${idx}" ${idx === currentOrderState.length - 1 ? 'disabled' : ''} variant="standard" icon="arrow_downward" aria-label="Move Down" tooltip-position="top" style="--md-icon-button-size: 32px; --md-icon-button-icon-size: 16px;"></md-icon-button>
      </div>
    </div>
  `).join('');

  container.querySelectorAll('.btn-move-up').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const idx = parseInt(btn.getAttribute('data-idx'), 10);
      if (idx > 0) {
        const temp = currentOrderState[idx];
        currentOrderState[idx] = currentOrderState[idx - 1];
        currentOrderState[idx - 1] = temp;
        renderSectionOrderListUI(container, currentOrderState);
      }
    });
  });

  container.querySelectorAll('.btn-move-down').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const idx = parseInt(btn.getAttribute('data-idx'), 10);
      if (idx < currentOrderState.length - 1) {
        const temp = currentOrderState[idx];
        currentOrderState[idx] = currentOrderState[idx + 1];
        currentOrderState[idx + 1] = temp;
        renderSectionOrderListUI(container, currentOrderState);
      }
    });
  });
}

// On mobile, hide the icons of the theme segmented buttons (icon lives in shadow DOM, so we toggle the attribute)
const MOBILE_QUERY = window.matchMedia('(max-width: 768px)');

function applyThemeButtonIcons() {
  const themeSet = document.getElementById('setting-theme');
  if (!themeSet) return;
  const hideIcons = MOBILE_QUERY.matches;
  themeSet.querySelectorAll('md-segmented-button').forEach((btn) => {
    if (hideIcons) {
      btn.removeAttribute('icon');
    } else if (!btn.hasAttribute('icon') && btn.dataset.themeIcon) {
      btn.setAttribute('icon', btn.dataset.themeIcon);
    }
  });
}

MOBILE_QUERY.addEventListener('change', applyThemeButtonIcons);

export function openSettingsModal() {
  const session = getSession();
  const settingsModal = document.getElementById('settings-modal');
  if (!settingsModal) return;

  const langGroup = document.getElementById('setting-language');
  const wifiGroup = document.getElementById('setting-quality-wifi');
  const mobileGroup = document.getElementById('setting-quality-mobile');
  const forceSwitch = document.getElementById('setting-force-transcode');
  const searchPodcastsSwitch = document.getElementById('setting-search-podcasts');
  const themeSet = document.getElementById('setting-theme');
  const orderListContainer = document.getElementById('home-section-order-list');

  if (langGroup) langGroup.value = getCurrentLanguageMode();
  updateLanguageButtonLabel();
  if (wifiGroup) wifiGroup.value = session.qualityWifi || 'Direct';
  if (mobileGroup) mobileGroup.value = session.qualityMobile || '128000';
  if (forceSwitch) forceSwitch.selected = !!session.forceTranscode;
  if (searchPodcastsSwitch) searchPodcastsSwitch.selected = session.searchPodcasts !== false;
  if (themeSet) {
    const currentTheme = getCurrentTheme();
    themeSet.querySelectorAll('md-segmented-button').forEach((btn) => {
      btn.selected = btn.value === currentTheme;
      if (!btn.dataset.themeIcon && btn.hasAttribute('icon')) {
        btn.dataset.themeIcon = btn.getAttribute('icon');
      }
    });
  }
  applyThemeButtonIcons();

  const savedOrder = session.homeSectionOrder || ['playlists', 'songs', 'artists', 'podcasts', 'albums'];
  renderSectionOrderListUI(orderListContainer, savedOrder);

  document.getElementById('btn-settings-open')?.classList.add('active');
  settingsModal.style.display = 'flex';
}

export function saveSettingsFromModal() {
  const wifiGroup = document.getElementById('setting-quality-wifi');
  const mobileGroup = document.getElementById('setting-quality-mobile');
  const forceSwitch = document.getElementById('setting-force-transcode');
  const searchPodcastsSwitch = document.getElementById('setting-search-podcasts');
  const themeSet = document.getElementById('setting-theme');

  saveSession({
    qualityWifi: wifiGroup ? wifiGroup.value : 'Direct',
    qualityMobile: mobileGroup ? mobileGroup.value : '128000',
    forceTranscode: forceSwitch ? forceSwitch.selected : false,
    searchPodcasts: searchPodcastsSwitch ? searchPodcastsSwitch.selected : true,
    homeSectionOrder: currentOrderState
  });

  const selectedThemeButton = themeSet?.querySelector('md-segmented-button[selected]');
  if (selectedThemeButton) {
    applyTheme(selectedThemeButton.value);
  }

  closeSettingsModal();
}

export function closeSettingsModal() {
  const settingsModal = document.getElementById('settings-modal');
  if (settingsModal) settingsModal.style.display = 'none';
  document.getElementById('btn-settings-open')?.classList.remove('active');
}