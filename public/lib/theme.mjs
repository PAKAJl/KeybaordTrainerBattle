// Theme manager: dark (default) / light, persisted in localStorage.
// Applies the theme on <html data-theme="..."> and binds any .js-theme-toggle buttons.

export const THEME_KEY = 'kt_theme';
export const THEMES = ['dark', 'light'];
export const DEFAULT_THEME = 'dark';

const SUN_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8z"/></svg>';

let currentTheme = DEFAULT_THEME;

export function getTheme() {
  return currentTheme;
}

function readStoredTheme() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const saved = localStorage.getItem(THEME_KEY);
    return THEMES.includes(saved) ? saved : null;
  } catch {
    return null;
  }
}

function updateToggleButtons() {
  if (typeof document === 'undefined') return;
  const nextIsLight = currentTheme === 'dark';
  for (const btn of document.querySelectorAll('.js-theme-toggle')) {
    btn.innerHTML = nextIsLight ? SUN_ICON : MOON_ICON;
    btn.setAttribute(
      'aria-label',
      nextIsLight ? 'Включить светлую тему' : 'Включить тёмную тему'
    );
    btn.setAttribute('title', nextIsLight ? 'Светлая тема' : 'Тёмная тема');
    btn.setAttribute('aria-pressed', String(!nextIsLight));
  }
}

export function applyTheme(theme) {
  currentTheme = THEMES.includes(theme) ? theme : DEFAULT_THEME;
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = currentTheme;
  }
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_KEY, currentTheme);
  } catch {
    /* storage may be unavailable (private mode) */
  }
  updateToggleButtons();
  return currentTheme;
}

export function toggleTheme() {
  return applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
}

// Restores the saved theme on boot and wires every .js-theme-toggle button.
export function initTheme() {
  applyTheme(readStoredTheme() || DEFAULT_THEME);
  if (typeof document !== 'undefined') {
    document.querySelectorAll('.js-theme-toggle').forEach((btn) => {
      if (btn.dataset.themeBound) return;
      btn.dataset.themeBound = '1';
      btn.addEventListener('click', toggleTheme);
    });
  }
  return currentTheme;
}
