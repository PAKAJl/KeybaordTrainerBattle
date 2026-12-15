// Tiny i18n layer: t(key, params), locale switching, ru/en dictionaries.
// New UI strings must be added to every dictionary (parity is checked by tests).

export const DICTS = {
  ru: {
    'common.ok': 'ОК',
    'common.cancel': 'Отмена',
    'common.confirm': 'Подтвердить',
    'common.error': 'Ошибка',
    'admin.deleteText.title': 'Удаление текста',
    'admin.deleteText.message': 'Удалить текст «{title}»?',
    'admin.deleteText.confirm': 'Удалить',
    'trainer.layoutHint.toRu':
      'Похоже, включена английская раскладка. Переключите на русскую: Alt+Shift или Win+Space',
    'trainer.layoutHint.toEn':
      'Похоже, включена русская раскладка. Переключите на английскую: Alt+Shift или Win+Space',
    'trainer.finish.title': 'Завершить попытку?',
    'trainer.finish.message': 'Результат будет записан в статистику. Можно продолжить печатать с того же места.',
    'trainer.finish.confirm': 'Завершить',
    'trainer.finish.cancel': 'Продолжить печатать',
    'trainer.leave.title': 'Выйти к выбору текста?',
    'trainer.leave.message': 'Текущая попытка не попадёт в результаты.',
    'trainer.leave.confirm': 'Выйти',
    'trainer.leave.cancel': 'Продолжить печатать'
  },
  en: {
    'common.ok': 'OK',
    'common.cancel': 'Cancel',
    'common.confirm': 'Confirm',
    'common.error': 'Error',
    'admin.deleteText.title': 'Delete text',
    'admin.deleteText.message': 'Delete the text “{title}”?',
    'admin.deleteText.confirm': 'Delete',
    'trainer.layoutHint.toRu':
      'Looks like the English layout is on. Switch to Russian: Alt+Shift or Win+Space',
    'trainer.layoutHint.toEn':
      'Looks like the Russian layout is on. Switch to English: Alt+Shift or Win+Space',
    'trainer.finish.title': 'Finish this attempt?',
    'trainer.finish.message': 'The result will be saved. You can also keep typing from the same place.',
    'trainer.finish.confirm': 'Finish',
    'trainer.finish.cancel': 'Keep typing',
    'trainer.leave.title': 'Leave to text selection?',
    'trainer.leave.message': 'The current attempt will not be saved to results.',
    'trainer.leave.confirm': 'Leave',
    'trainer.leave.cancel': 'Keep typing'
  }
};

export const SUPPORTED_LOCALES = Object.keys(DICTS);
export const DEFAULT_LOCALE = 'ru';
const STORAGE_KEY = 'kt_locale';

let currentLocale = DEFAULT_LOCALE;

export function getLocale() {
  return currentLocale;
}

// Switches the active locale, persists it and updates <html lang>.
export function setLocale(locale) {
  if (!DICTS[locale]) return currentLocale;
  currentLocale = locale;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    /* storage may be unavailable (private mode) */
  }
  if (typeof document !== 'undefined') document.documentElement.lang = locale;
  return currentLocale;
}

// Restores the saved locale on boot and syncs <html lang>.
export function initLocale() {
  let saved = null;
  try {
    if (typeof localStorage !== 'undefined') saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    saved = null;
  }
  if (saved && DICTS[saved]) currentLocale = saved;
  else currentLocale = DEFAULT_LOCALE;
  if (typeof document !== 'undefined') document.documentElement.lang = currentLocale;
  return currentLocale;
}

// Looks up a key in the active dictionary, falls back to ru, then to the key itself.
export function t(key, params = {}) {
  const dict = DICTS[currentLocale] || DICTS[DEFAULT_LOCALE];
  let template = dict[key];
  if (template === undefined) template = DICTS[DEFAULT_LOCALE][key];
  if (template === undefined) return key;
  return template.replace(/\{(\w+)\}/g, (match, name) =>
    params[name] !== undefined && params[name] !== null ? String(params[name]) : match
  );
}
