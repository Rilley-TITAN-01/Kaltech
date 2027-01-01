(() => {
  'use strict';

  const storageKey = 'kaltech-theme';
  const root = document.documentElement;
  const normalize = value => ['dark', 'light', 'auto'].includes(value) ? value : 'auto';
  let preference = 'auto';
  let storage = null;
  let systemTheme = null;
  let select = null;

  try {
    storage = window.localStorage;
    preference = normalize(storage.getItem(storageKey));
  } catch {
    preference = 'auto';
  }

  try {
    systemTheme = window.matchMedia('(prefers-color-scheme: dark)');
  } catch {
    systemTheme = null;
  }

  function applyTheme() {
    root.dataset.theme = preference === 'auto'
      ? (systemTheme ? (systemTheme.matches ? 'dark' : 'light') : 'dark')
      : preference;
    root.dataset.themePreference = preference;
    if (select) select.value = preference;
  }

  applyTheme();

  if (systemTheme) {
    const handleSystemChange = () => {
      if (preference === 'auto') applyTheme();
    };
    if (typeof systemTheme.addEventListener === 'function') {
      systemTheme.addEventListener('change', handleSystemChange);
    } else if (typeof systemTheme.addListener === 'function') {
      systemTheme.addListener(handleSystemChange);
    }
  }

  window.addEventListener('storage', event => {
    if (event.key !== storageKey && event.key !== null) return;
    if (storage && event.storageArea !== storage) return;
    preference = normalize(event.newValue);
    applyTheme();
  });

  function bindControl() {
    select = document.getElementById('theme-select');
    if (!select) return;
    select.value = preference;
    select.disabled = false;
    select.addEventListener('change', () => {
      preference = normalize(select.value);
      applyTheme();
      try {
        window.localStorage.setItem(storageKey, preference);
      } catch {
        // Keep the selected theme for this page when browser storage is unavailable.
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindControl, { once: true });
  } else {
    bindControl();
  }
})();
