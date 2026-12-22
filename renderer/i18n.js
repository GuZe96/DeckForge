'use strict';
// Interface language. The code is written in English; it.js maps every English text to the Italian one.
// Shared by both sides: main.js requires it, the pages load it as a script and read the language from the address (?lang=it).
const LANGS = { en: 'English', it: 'Italiano' };
let dict = null;

// "it-IT" → "it"; a language without a dictionary becomes English
const pickLang = (locale) => { const l = String(locale || '').slice(0, 2).toLowerCase(); return l in LANGS ? l : 'en'; };

// tr('Key {0} of {1}', 3, 8); a text without a translation (e.g. from a user plugin) stays as it is
function tr(text, ...args) {
  const s = dict && Object.hasOwn(dict, text) ? dict[text] : String(text);
  return args.length ? s.replace(/\{(\d)\}/g, (all, i) => (i in args ? args[i] : all)) : s;
}

if (typeof module !== 'undefined') module.exports = { tr, pickLang, LANGS, setLang: (l) => { dict = l === 'it' ? require('./it') : null; } };
else {
  const lang = pickLang(new URLSearchParams(location.search).get('lang'));
  if (lang === 'it') dict = IT;
  document.documentElement.lang = lang;
}
// dates and times: Italian, or the English variant Windows uses (12 or 24 hours)
const LOCALE = dict ? 'it-IT' : typeof navigator !== 'undefined' && /^en/i.test(navigator.language) ? navigator.language : 'en-GB';
