import type { Entry } from './model';

const vowels = 'аеёиоуыэюя';
const hardConsonants = 'жшц';
const voiceless = 'кпстфхцчшщ';
const consonants: Record<string, string> = {
  б: 'b', в: 'v', г: 'g', д: 'd', ж: 'zh', з: 'z', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n',
  п: 'p', р: 'r', с: 's', т: 't', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ъ: '', ь: '',
};
const devoiced: Record<string, string> = { б: 'p', в: 'f', г: 'k', д: 't', ж: 'sh', з: 's' };
const vowelSound: Record<string, string> = { а: 'ah', е: 'yeh', ё: 'yoh', и: 'ee', о: 'oh', у: 'oo', ы: 'ih', э: 'eh', ю: 'yoo', я: 'yah' };
const marks = /[\u0300\u0301]/gu;
const withoutStress = (text: string) => text.normalize('NFC').replace(marks, '').toLowerCase().trim();

function wordGuide(word: string) {
  const letters: string[] = [];
  let marked = -1;
  for (const char of word.toLowerCase()) {
    if (char === '\u0301') {
      if (vowels.includes(letters.at(-1) ?? ' ')) marked = letters.length - 1;
    } else if (char !== '\u0300') letters.push(char);
  }
  const nuclei = letters.flatMap((letter, index) => vowels.includes(letter) ? [index] : []);
  if (!nuclei.length) return letters.map((letter) => consonants[letter] ?? letter).join('');
  const yo = nuclei.filter((index) => letters[index] === 'ё');
  const stress = marked !== -1 ? marked : yo.length === 1 ? yo[0] : nuclei.length === 1 ? nuclei[0] : -1;
  const stressSyllable = nuclei.indexOf(stress);

  function sound(letter: string, index: number, syllable: number) {
    if (!vowels.includes(letter)) {
      const following = letters[index + 1] === 'ь' ? letters[index + 2] : letters[index + 1];
      if (devoiced[letter] && (!following || voiceless.includes(following))) return devoiced[letter];
      return consonants[letter] ?? letter;
    }
    const previous = letters[index - 1] ?? ' ';
    if (stress !== -1 && stress !== index) {
      if ('ао'.includes(letter)) return syllable + 1 === stressSyllable ? 'ah' : 'uh';
      if ('ея'.includes(letter) && !hardConsonants.includes(previous)) {
        return index === 0 || 'ъь'.includes(previous) || vowels.includes(previous) ? 'yee' : 'ih';
      }
    }
    if (hardConsonants.includes(previous)) {
      if (letter === 'и') return 'ih';
      if ('еёюя'.includes(letter)) return vowelSound[letter].slice(1);
    }
    return vowelSound[letter];
  }

  let start = 0;
  return nuclei.map((nucleus, syllable) => {
    const next = nuclei[syllable + 1];
    const end = next === undefined ? letters.length
      : Math.max(nucleus + 1, next - ('ьъ'.includes(letters[next - 1]) ? 2 : 1));
    const text = letters.slice(start, end).map((letter, index) => sound(letter, start + index, syllable)).join('');
    start = end;
    return nucleus === stress ? text.toUpperCase() : text;
  }).join('-');
}

type PronunciationEntry = Pick<Entry, 'spelling' | 'stressed' | 'phonetic' | 'language'>;

export function phoneticsFor(entry: PronunciationEntry): { text: string; approximate: boolean } | undefined {
  const provided = entry.phonetic.trim();
  if (provided) return { text: provided, approximate: false };
  if (entry.language.split('-')[0] !== 'ru' || !/[а-яё]/iu.test(entry.spelling)) return;
  const stressed = entry.stressed && withoutStress(entry.stressed) === withoutStress(entry.spelling)
    ? entry.stressed : entry.spelling;
  return {
    text: stressed.trim().normalize('NFC').replace(/(?:[а-яё][\u0300\u0301]*)+/giu, wordGuide),
    approximate: true,
  };
}
