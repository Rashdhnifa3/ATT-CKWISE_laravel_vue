import { reactive } from 'vue';
import { referenceLabels } from '~/utils/reference-labels';

export type Lang = 'ar' | 'en';
export type Theme = 'indigo' | 'ember';

const read = (key: string) => {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};
const store = (key: string, value: string) => {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* Preference applies to this session only. */
  }
};

const ui = reactive({
  lang: (read('attackwise-language') === 'en' ? 'en' : 'ar') as Lang,
  theme: (read('attackwise-theme') === 'ember' ? 'ember' : 'indigo') as Theme,
  /** Technique search, shared by the header and the attack step. */
  search: '',

  tr(en: string, ar: string): string {
    return ui.lang === 'ar' ? ar : en;
  },
  /** Arabic display label when one exists; the dataset's English name otherwise. */
  name(item: { name: string; attackID: string }): string {
    return ui.lang === 'ar' ? referenceLabels[item.attackID] || item.name : item.name;
  },
  toggle() {
    ui.lang = ui.lang === 'ar' ? 'en' : 'ar';
    store('attackwise-language', ui.lang);
    apply();
  },
  setTheme(theme: Theme) {
    ui.theme = theme;
    store('attackwise-theme', theme);
    apply();
  },
});

function apply() {
  const root = document.documentElement;
  root.lang = ui.lang;
  root.dir = ui.lang === 'ar' ? 'rtl' : 'ltr';
  root.dataset.attackwiseTheme = ui.theme;
}

let applied = false;

/** Language, theme and shared search. One instance for the whole app. */
export function useUi() {
  if (!applied && typeof document !== 'undefined') {
    applied = true;
    apply();
  }
  return ui;
}
