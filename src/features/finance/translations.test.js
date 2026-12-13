import test from 'node:test';
import assert from 'node:assert/strict';
import i18next from 'i18next';
import { heFinance, enFinance, elFinance } from './translations.js';
import { heTranslations, enTranslations, elTranslations } from '../language/resources.js';

test('finance labels, empty state and accessibility text translate in every required language', async () => {
  const i18n = i18next.createInstance();
  await i18n.init({
    fallbackLng: false,
    keySeparator: false,
    resources: {
      he: { translation: heTranslations },
      en: { translation: enTranslations },
      el: { translation: elTranslations },
    },
  });
  for (const [language, dictionary] of Object.entries({
    he: heFinance,
    en: enFinance,
    el: elFinance,
  })) {
    await i18n.changeLanguage(language);
    assert.equal(i18n.dir(), language === 'he' ? 'rtl' : 'ltr');
    for (const key of Object.keys(heFinance)) {
      assert.ok(dictionary[key], `${language}: ${key}`);
      assert.equal(i18n.t(key), dictionary[key]);
      if (language !== 'he') assert.doesNotMatch(i18n.t(key), /[\u0590-\u05ff]/);
    }
  }
});
