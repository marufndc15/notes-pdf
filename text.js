// How the page writes numbers, sizes, dates and names.

const DIGITS = '০১২৩৪৫৬৭৮৯';
export const bn = (value) => String(value).replace(/[0-9]/g, (digit) => DIGITS[digit]);

const MB = 1024 * 1024;
export function size(bytes) {
  if (bytes < MB) return `${bn(Math.max(1, Math.round(bytes / 1024)))} KB`;
  return `${bn((bytes / MB).toFixed(bytes < 10 * MB ? 1 : 0))} MB`;
}
export const gigabytes = (bytes) => bn((bytes / (1024 * MB)).toFixed(1));

/** "আজ", "গতকাল", or the day. */
export function day(iso, now = new Date()) {
  const date = new Date(iso ?? NaN);
  if (Number.isNaN(date.getTime())) return '';
  if (now - date < 2 * 60_000) return 'এইমাত্র';
  const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (days <= 0) return 'আজ';
  if (days === 1) return 'গতকাল';
  const sameYear = date.getFullYear() === now.getFullYear();
  return new Intl.DateTimeFormat('bn-BD', { day: 'numeric', month: 'long', year: sameYear ? undefined : 'numeric' })
    .format(date);
}

/** A title from the name of a file, the way the app makes one. */
export function titleOf(fileName) {
  const name = fileName.replace(/\.n?pdf$/i, '');
  const words = /\s/.test(name) ? name : name.replace(/(?<=\P{Nd})-(?=.)|(?<=.)-(?=\P{Nd})/gu, ' ');
  return words.replaceAll('_', ' ').trim().replace(/\s+/g, ' ').normalize('NFC') || fileName;
}

/** Bengali letters such as য় can be typed in two ways, and digits in two scripts. */
const digit = (text) => text.replace(/[০-৯]/g, (c) => DIGITS.indexOf(c));
const plain = (text) => digit(text.normalize('NFC')).toLowerCase();

export function matches(query, text) {
  const searched = plain(text);
  return plain(query).split(/\s+/).every((word) => searched.includes(word));
}

/** The first letter with its vowel sign: "জী" for "জীবন", but "বা" for "বাংলা". */
export const firstLetter = (text) => text.match(/^.[\p{M}--[\u0981-\u0983]]*/v)?.[0] ?? '';

const LATIN = {
  অ: 'o', আ: 'a', ই: 'i', ঈ: 'i', উ: 'u', ঊ: 'u', ঋ: 'ri', এ: 'e', ঐ: 'oi', ও: 'o', ঔ: 'ou',
  ক: 'k', খ: 'kh', গ: 'g', ঘ: 'gh', ঙ: 'ng', চ: 'ch', ছ: 'chh', জ: 'j', ঝ: 'jh', ঞ: 'n',
  ট: 't', ঠ: 'th', ড: 'd', ঢ: 'dh', ণ: 'n', ত: 't', থ: 'th', দ: 'd', ধ: 'dh', ন: 'n',
  প: 'p', ফ: 'f', ব: 'b', ভ: 'bh', ম: 'm', য: 'j', র: 'r', ল: 'l', শ: 'sh', ষ: 'sh', স: 's', হ: 'h',
  ৎ: 't', 'ং': 'ng', 'া': 'a', 'ি': 'i', 'ী': 'i', 'ু': 'u', 'ূ': 'u', 'ৃ': 'ri',
  'ে': 'e', 'ৈ': 'oi', 'ো': 'o', 'ৌ': 'ou',
};

/** A folder name in Latin letters: "Praimari-Shikshk" for "প্রাইমারি শিক্ষক". Nobody sees it in the app. */
export function folderName(name, taken) {
  const latin = Array.from(name.normalize('NFC'), (c) => LATIN[c] ?? digit(c)).join('')
    .normalize('NFD').replace(/\p{M}/gu, '').replace(/[^a-z0-9]+/gi, ' ').trim()
    .split(' ').map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join('-').slice(0, 40);
  const base = latin || 'Folder';
  const used = new Set(taken.map((id) => id.toLowerCase()));
  let id = base;
  for (let i = 2; used.has(id.toLowerCase()); i++) id = `${base}-${i}`;
  return id;
}
