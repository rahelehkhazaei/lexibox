import type { Entry, Evaluation, Mode, Settings } from './model';

export function normalize(value: string, strictYo = false): string {
  const normalized = value.toLowerCase().normalize('NFD')
    .replace(/[\u0300\u0301\u0340\u0341]/gu, '').normalize('NFC')
    .replace(/[’‘ʼ]/gu, "'").replace(/[‐‑–—−]/gu, '-')
    .replace(/[^\p{L}\p{M}\p{N}'\s-]/gu, ' ')
    .replace(/(^|\s)'+|'+(?=\s|$)/gu, '$1')
    .replace(/\s+/gu, ' ').trim();
  return strictYo ? normalized : normalized.replaceAll('ё', 'е');
}

export function isTargetAnswer(mode: Mode): boolean {
  return mode === 'production' || mode === 'spelling' || mode === 'context';
}

export function acceptedAnswers(entry: Entry, mode: Mode, contextIndex = 0) {
  if (mode === 'context') return { exact: entry.contexts[contextIndex]?.answers ?? [], synonyms: [], alternatives: [] };
  if (isTargetAnswer(mode)) return { exact: [entry.spelling, entry.stressed], synonyms: [], alternatives: entry.alternatives };
  return { exact: entry.meanings, synonyms: entry.synonyms, alternatives: entry.englishAlternatives };
}

function oneEdit(a: string, b: string): boolean {
  const left = Array.from(a);
  const right = Array.from(b);
  if (Math.abs(left.length - right.length) > 1 || Math.min(left.length, right.length) < 3) return false;
  const index = left.findIndex((letter, i) => letter !== right[i]);
  if (index < 0) return left.length !== right.length;
  const tail = (chars: string[], skip: number) => chars.slice(index + skip).join('');
  if (left.length !== right.length) {
    return tail(left, left.length > right.length ? 1 : 0) === tail(right, right.length > left.length ? 1 : 0);
  }
  return tail(left, 1) === tail(right, 1)
    || (left[index] === right[index + 1] && left[index + 1] === right[index] && tail(left, 2) === tail(right, 2));
}

const russianEndings = /^(?:а|у|е|ы|и|о|ю|я|ь|й|ом|ем|ой|ей|ам|ям|ах|ях|ов|ев|ок|ою|ая|аяся|яя|ое|ее|ые|ие|ого|ему|ому|ыми|ими|ую|юю|ть|ться|тся|шь|ет|ит|ут|ют|ат|ят|ем|им|ете|ите|л|ла|ли|ло|ся)$/u;

function likelyRussianEnding(typed: string, expected: string): boolean {
  const words = typed.split(' ');
  const targets = expected.split(' ');
  if (words.length !== targets.length) return false;
  const differences = words.flatMap((word, i) => word === targets[i] ? [] : [[word, targets[i]]]);
  if (differences.length !== 1) return false;
  const [a, b] = differences[0];
  let shared = 0;
  while (shared < a.length && shared < b.length && a[shared] === b[shared]) shared++;
  const left = a.slice(shared);
  const right = b.slice(shared);
  return shared >= 3 && /^[а-яё]+$/u.test(a) && /^[а-яё]+$/u.test(b)
    && (!left || russianEndings.test(left)) && (!right || russianEndings.test(right));
}

export function evaluate(entry: Entry, mode: Mode, answer: string, settings: Pick<Settings, 'strictYo'>, forgotten = false, contextIndex = 0): Evaluation {
  const input = normalize(answer, settings.strictYo);
  const answers = acceptedAnswers(entry, mode, contextIndex);
  const matches = (choices: string[]) => choices.some((choice) => normalize(choice, settings.strictYo) === input);
  if (forgotten || !input) return { verdict: 'forgotten', correct: false, explanation: 'No answer recalled. Review the answer, then try it again later.' };
  if (matches(answers.exact)) return { verdict: 'exact', correct: true, explanation: 'Correct.' };
  if (matches(answers.synonyms)) return { verdict: 'synonym', correct: true, explanation: 'Accepted English synonym.' };
  if (matches(answers.alternatives)) return { verdict: 'alternative', correct: true, explanation: 'Accepted alternative wording.' };
  const expected = [...answers.exact, ...answers.synonyms, ...answers.alternatives]
    .map((value) => normalize(value, settings.strictYo)).filter(Boolean);
  if (settings.strictYo && expected.some((value) => normalize(value) === normalize(input))) {
    return { verdict: 'spelling', correct: false, explanation: 'Check the distinction between е and ё.' };
  }
  if (entry.language === 'ru' && isTargetAnswer(mode) && expected.some((value) => likelyRussianEnding(input, value))) {
    return { verdict: 'grammar', correct: false, explanation: 'The stem looks familiar. Check the grammatical ending against the expected form.' };
  }
  if (expected.some((value) => oneEdit(input, value))) {
    return { verdict: 'spelling', correct: false, explanation: 'The answer is close. Compare the spelling with the expected form.' };
  }
  return { verdict: 'incorrect', correct: false, explanation: 'This answer differs from the accepted answers for this question.' };
}
