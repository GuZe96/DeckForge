'use strict';
// Interface language. The code is written in English; de.js, es.js, fr.js, it.js and pt.js map every English text to theirs.
// Shared by both sides: main.js requires it, the pages load it as a script and read the language from the address (?lang=it).
const LANGS = { de: 'Deutsch', en: 'English', es: 'Español', fr: 'Français', it: 'Italiano', pt: 'Português (Brasil)' };
let dict = null, LOCALE; // LOCALE: how pages write dates and times

// "it-IT" → "it"; a language without a dictionary becomes English
const pickLang = (locale) => { const l = String(locale || '').slice(0, 2).toLowerCase(); return l in LANGS ? l : 'en'; };

// tr('Key {0} of {1}', 3, 8); a text without a translation (e.g. from a user plugin) stays as it is
function tr(text, ...args) {
  const s = dict && Object.hasOwn(dict, text) ? dict[text] : String(text);
  return args.length ? s.replace(/\{(\d)\}/g, (all, i) => (i in args ? args[i] : all)) : s;
}

if (typeof module !== 'undefined') module.exports = { tr, pickLang, LANGS, setLang: (l) => { dict = l === 'en' ? null : require('./' + l); } };
else {
  const lang = pickLang(new URLSearchParams(location.search).get('lang'));
  dict = { de: DE, es: ES, fr: FR, it: IT, pt: PT }[lang] || null;
  document.documentElement.lang = lang;
  // the variant Windows uses (12 or 24 hours, de-AT…) if the language is the same
  LOCALE = navigator.language.toLowerCase().startsWith(lang) ? navigator.language : lang === 'en' ? 'en-GB' : lang;
}
