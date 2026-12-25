/** The English a feed row already carries, with the Arabic taken out of it.
 *
 *  The site is English by the owner's instruction (11 December, "convert any Arabic left"), and two
 *  feeds carry rows whose own text is bilingual: three Jordanian postings come as
 *  "مسؤول قسم القسطره / Cath Lab Head Nurse" or
 *  "Registered Nurse (Emergency Department) - ممرض/ة قانوني (قسم الطوارئ)", and three Egyptian
 *  scholarships as "New Mansoura University scholarships (جامعة المنصورة الجديدة)". Every one of
 *  those strings carries its own English, so nothing is translated here and nothing is invented:
 *  the Arabic is removed and the English that sat beside it is what the reader gets.
 *
 *  Two shapes have to survive that. In the first the Arabic comes first and the English follows a
 *  separator; in the second the English comes first. So split on the separators, drop the parts
 *  that carry Arabic script, and clean up what a dropped part leaves behind: an empty bracket pair,
 *  a dangling separator, a doubled space.
 *
 *  marker 'parenthetical' turns a dropped native name that sat in brackets into " (Arabic)", which
 *  is the marker the document titles already use, for a name where the native form is worth
 *  signalling. A job title takes 'none': "(Arabic)" says nothing useful about a posting that is
 *  already written in English.
 */
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ARABIC_ALL = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;
const NATIVE_IN_BRACKETS = /\(\s*[^()]*[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF][^()]*\s*\)/g;
const SEPARATOR = /\s+[-\u2013\u2014/|]\s+/;

const tidy = (s: string) =>
  s
    .replace(/\(\s*\)/g, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([,.;:])/g, '$1')
    .replace(/^[\s\u2013\u2014\-/|]+|[\s\u2013\u2014\-/|]+$/g, '')
    .trim();

export function englishOnly(s: string | null | undefined, marker: 'parenthetical' | 'none' = 'none'): string {
  const text = s || '';
  if (!ARABIC.test(text)) return text;
  if (marker === 'parenthetical') {
    return tidy(text.replace(NATIVE_IN_BRACKETS, '(Arabic)').replace(ARABIC_ALL, ''));
  }
  const parts = text.split(SEPARATOR);
  const kept = parts.filter((p) => !ARABIC.test(p));
  return tidy((kept.length ? kept : [text.replace(ARABIC_ALL, '')]).join(' - '));
}
