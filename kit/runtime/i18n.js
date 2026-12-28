'use strict';
// Local display translation only. Never use this on signal names, IDs or stored settings.
const locale = require('./locale.json');
let dict = locale.strings || {};
let language = locale.language || 'en';
let localizedValues = new Set(Object.values(dict));
const cache = new Map();
function getLanguage() { return language; }
function setHmiLanguage(value) {
    if (!locale.hmiStrings) return false;
    const mapped = locale.hmiLanguages[value];
    const next = Object.prototype.hasOwnProperty.call(locale.hmiStrings, mapped) ? mapped : 'en';
    if (next === language) return false;
    language = next;
    dict = locale.hmiStrings[next];
    localizedValues = new Set(Object.values(dict));
    index();
    cache.clear();
    return true;
}
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// What t() looks up besides dict, made from it: by any case, and the phrases inside a longer text. Made again whenever
// the language changes (#353: left as the start's empty English list, the pattern matched at every space and drew
// "undefined" there). No phrases: no pattern.
let folded = Object.create(null), pattern = null;
function index() {
    folded = Object.create(null);
    Object.keys(dict).forEach((key) => { folded[key.toLowerCase()] = dict[key]; });
    const phrases = Object.keys(dict).filter((s) => s.length >= 4 && s.indexOf('|') < 0).sort((a, b) => b.length - a.length);
    pattern = phrases.length ? new RegExp('(^|[^A-Za-z0-9_./])(' + phrases.map(escape).join('|') + ')(?=$|[^A-Za-z0-9_./])', 'gi') : null;
}
index();
// Spanish: a text found only through a key of another case takes the case the English draws it in:
// "HARDEST STOP" by "Hardest stop" stays uppercase, "Dial" by "dial" starts with a capital, "shifts" in
// a sentence by "Shifts" starts small (unless the translation starts with an acronym such as HUD).
// Other catalogs keep their own case. (No \p{..} in a pattern: the car's Node 8 doesn't know it.)
function caseLike(word, text) {
    if (language !== 'es' || !text) return text;
    if (/[A-Z]/.test(word) && word === word.toUpperCase()) return text.toUpperCase();
    if (/^[A-Z]/.test(word)) return text.charAt(0).toUpperCase() + text.slice(1);
    if (/^[a-z]/.test(word) && text.length > 1 && text[1] !== text[1].toUpperCase()) return text.charAt(0).toLowerCase() + text.slice(1);
    return text;
}
function t(value) {
    const s = String(value == null ? '' : value);
    if (language === 'en') return s;
    if (!/[A-Za-z]/.test(s)) return s; // numeric telemetry / already translated labels: hot path
    if (s.trim() === 'rpm') return s; // preserve the physical unit; uppercase RPM headings may translate
    if (cache.has(s)) return cache.get(s);
    const key = s.trim();
    if (localizedValues.has(key)) return s;
    let out;
    if (Object.prototype.hasOwnProperty.call(dict, key)) {
        out = s.slice(0, s.indexOf(key)) + dict[key] + s.slice(s.indexOf(key) + key.length);
    } else if (Object.prototype.hasOwnProperty.call(folded, key.toLowerCase())) {
        out = s.slice(0, s.indexOf(key)) + caseLike(key, folded[key.toLowerCase()]) + s.slice(s.indexOf(key) + key.length);
    } else {
        // Short words need context: "min 70" is a minimum, "12 min" is minutes.
        // Keep numeric battery capacity values/units while removing the English "of".
        out = language === 'ko' ? s.replace(/(\d+(?:\.\d+)?)\s+of\s+(\d+(?:\.\d+)?)\s+Ah\b/gi, '$1 / $2 Ah')
            .replace(/(\d) of (?=\d)/g, '$1 / ') : // "Page 2 of 5" -> "화면 2 / 5"
            (language === 'zh-CN' || language === 'zh-TW') ? s.replace(/\bmin(?=\s+-?\d)/g, '最小').replace(/\bmax(?=\s+-?\d)/g, '最大')
            .replace(/\bAVG(?=\s+[+-]?\d)/g, '平均').replace(/\bACC\b/g, '加速') :
            language === 'ru' ? s.replace(/\bmin(?=\s+-?\d)/g, 'мин.').replace(/\bmax(?=\s+-?\d)/g, 'макс.')
                .replace(/\bAVG(?=\s+[+-]?\d)/g, 'СРЕД.').replace(/\bACC\b/g, 'РАЗГОН') :
            language === 'es' ? s.replace(/\bmin(?=\s+-?\d)/g, 'mín.').replace(/\bmax(?=\s+-?\d)/g, 'máx.')
                .replace(/\bAVG(?=\s+[+-]?\d)/g, 'MED.').replace(/\bACC\b/g, 'ACEL.')
                // "2 of 3" -> "2 de 3"; "5 min ago" (or a number before a translated "min atrás") -> "hace 5 min"
                .replace(/(\d) of (?=[~\d])/g, '$1 de ')
                .replace(/(\d+) ?(s|m|min|h|days|días) (?:ago|atrás)\b/g, (_, n, u) => 'hace ' + n + ' ' + ({ m: 'min', days: 'días' }[u] || u)) : s;
        if (pattern) out = out.replace(pattern, (_, before, word) => before + (dict[word] || caseLike(word, folded[word.toLowerCase()])));
    }
    if (cache.size >= 2048) cache.clear();
    cache.set(s, out);
    return out;
}
module.exports = { t, get dict() { return dict; }, getLanguage, setHmiLanguage, followsHmi: !!locale.hmiStrings };
