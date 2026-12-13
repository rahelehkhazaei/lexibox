import type { Data, Example } from './model';

import { normalize } from './answers';
import { russianKey } from './dictionary';
import type { Lexicon, DictionaryWord } from './dictionary';
import { localDay } from './dates';

type Pair = [text: string, translation: string, russianId: number, russianAuthor: string, englishId: number, englishAuthor: string];
export type AttributedExample = Example & { sense?: string; credit?: {
  russianId: number; russianAuthor: string; englishId: number; englishAuthor: string;
} };

const beginnerExamples: Record<string, Example> = {
  'книга': { text: 'Эта книга на столе.', translation: 'This book is on the table.' },
  'вода': { text: 'В стакане есть вода.', translation: 'There is water in the glass.' },
  'привет': { text: 'Привет, как твои дела?', translation: 'Hi, how are you?' },
  'спасибо': { text: 'Спасибо за помощь!', translation: 'Thank you for your help!' },
  'сок': { text: 'Я пью яблочный сок.', translation: 'I drink apple juice.' },
  'дом': { text: 'Наш дом рядом с парком.', translation: 'Our house is near the park.' },
  'хорошо': { text: 'Она хорошо говорит по-русски.', translation: 'She speaks Russian well.' },
  'до свидания': { text: 'До свидания, Анна!', translation: 'Goodbye, Anna!' },
  'здравствуйте': { text: 'Здравствуйте, вы здесь работаете?', translation: 'Hello, do you work here?' },
  'меня зовут': { text: 'Привет! Меня зовут Нина.', translation: 'Hi! My name is Nina.' },
  'как вас зовут': { text: 'Извините, как вас зовут?', translation: 'Excuse me, what is your name?' },
  'очень приятно': { text: 'Очень приятно с вами познакомиться.', translation: 'It’s a pleasure to meet you.' },
  'я из ирана': { text: 'Я из Ирана, а сейчас живу в Берлине.', translation: 'I’m from Iran, and now I live in Berlin.' },
  'я живу в тегеране': { text: 'Я живу в Тегеране и работаю в школе.', translation: 'I live in Tehran and work at a school.' },
  'вы живёте': { text: 'Вы живёте в Тегеране?', translation: 'Do you live in Tehran?' },
};

const editorialExamples: Record<string, AttributedExample[]> = {
  'интересный': [
    { text: 'Я люблю́ чита́ть интере́сные кни́ги.', translation: 'I love reading interesting books.', sense: 'interesting' },
    { text: 'Это интере́сный вопро́с.', translation: 'That is an interesting question.', sense: 'interesting' },
  ],
  'род': [
    { text: 'У меня́ есть предложе́ние тако́го ро́да.', translation: 'I have a proposal of that kind.', sense: 'kind' },
    { text: 'Её род давно́ живёт в э́том го́роде.', translation: 'Her family has lived in this town for a long time.', sense: 'family' },
    { text: 'Како́го ро́да сло́во «о́зеро»?', translation: 'What gender is the word “lake”?', sense: 'gender' },
    { text: 'Э́та лиса́ отно́сится к ро́ду Vulpes.', translation: 'This fox belongs to the genus Vulpes.', sense: 'genus' },
  ],
};

let index: Promise<Partial<Record<string, Pair[]>>> | undefined;

export function exampleKey(language: string, spelling: string): string {
  if (language.split('-')[0] !== 'ru') return '';
  return spelling.toLowerCase().normalize('NFC').replace(/[\u0300\u0301]/gu, '')
    .replace(/[‐‑]/gu, '-').match(/[а-яё]+(?:-[а-яё]+)*/gu)?.join(' ') ?? '';
}

function authored(key: string) {
  return editorialExamples[key] ?? (Object.hasOwn(beginnerExamples, key) ? [beginnerExamples[key]] : []);
}

export async function offlineExamples(key: string): Promise<AttributedExample[]> {
  if (!key) return [];
  const original = authored(key);
  index ??= fetch(`${import.meta.env.BASE_URL}dictionary/tatoeba-examples.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error('The offline examples could not be opened.');
      return await response.json() as Partial<Record<string, Pair[]>>;
    }).catch((error: unknown) => { index = undefined; throw error; });
  try {
    return [...original, ...((await index)[key] ?? []).map(([text, translation, russianId, russianAuthor, englishId, englishAuthor]) =>
      ({ text, translation, credit: { russianId, russianAuthor, englishId, englishAuthor } }))];
  } catch (error) {
    if (original.length) return original;
    throw error;
  }
}

export async function offlineExample(key: string): Promise<AttributedExample | undefined> {
  const local = authored(key)[0];
  return local ?? (await offlineExamples(key))[0];
}

export const sentenceWords = /(?:[а-яё][\u0300\u0301]*)+(?:-(?:[а-яё][\u0300\u0301]*)+)*/giu;
const basics = new Set('я ты мы вы он она они оно в на из у с за и а но не ни это вот там тут где как кто что мой твой быть есть эта этот то так всё очень'.split(' '));
const levels = ['A0','A1','A2','B1','B2','C1','C2'] as const;
type Familiarity = { status: 'mastered' | 'learned' | 'studying' | 'recent' | 'forgotten' | 'due' | 'saved'; weight: number };

export function learningProfile(data: Data, today = localDay()) {
  const profile = new Map<string, Familiarity>();
  const evidence = new Map<string, { box: number; overdue: boolean; lapses: number }>();
  for (const review of data.reviews) {
    const current = evidence.get(review.entryId);
    evidence.set(review.entryId, { box: Math.max(review.box, current?.box ?? 0),
      overdue: review.dueDay <= today || Boolean(current?.overdue), lapses: Math.max(review.lapses, current?.lapses ?? 0) });
  }
  const attempted = new Set(data.history.filter((event) => event.kind === 'attempt').map((event) => event.entryId));
  for (const entry of data.entries) {
    if (entry.archived || entry.language !== 'ru') continue;
    const review = evidence.get(entry.id);
    const assessed = attempted.has(entry.id);
    const value: Familiarity = review && assessed
      ? review.lapses >= 2 ? { status: 'forgotten', weight: 9 }
        : review.box === 5 ? { status: 'mastered', weight: 4 }
        : review.overdue ? { status: 'due', weight: 7 }
        : review.box >= 3 ? { status: 'learned', weight: 5 } : { status: 'studying', weight: 6 }
      : localDay(new Date(entry.createdAt)) >= today ? { status: 'recent', weight: 5 } : { status: 'saved', weight: 4 };
    profile.set(russianKey(entry.spelling), value);
  }
  const learned = [...profile.values()].filter(({ status }) => status === 'mastered' || status === 'learned').length;
  const estimate = [20, 70, 180, 400, 800, 1500].filter((limit) => learned >= limit).length;
  const level = data.settings.proficiency && data.settings.proficiency !== 'auto' ? levels.indexOf(data.settings.proficiency) : estimate;
  return { profile, level };
}

export function lemmasFor(word: string, lexicon?: Lexicon) {
  const key = russianKey(word);
  const hits = lexicon?.resolve(word) ?? [];
  if (hits.some((hit) => !hit.formLabel)) return [key];
  const forms = [...new Set(hits.map((hit) => russianKey(hit.word.spelling)))];
  return forms.length === 1 ? [key, ...forms] : [key];
}

const ignore = new Set('to of from a an the or in be on by with for grammar biology music colloquial figuratively'.split(' '));
const roots = (text: string) => normalize(text).split(' ').filter((word) => word && !ignore.has(word))
  .map((word) => word.length > 4 ? word.replace(/(?:ing|ed|es|s)$/u, '') : word);

export function senseFit(example: AttributedExample, meanings: string[]) {
  if (!meanings.length) return 0;
  const expected = new Set(meanings.flatMap(roots));
  if (example.sense) return roots(example.sense).some((word) => expected.has(word)) ? 4 : -1;
  return new Set(roots(example.translation).filter((word) => expected.has(word))).size;
}

export const exampleId = (example: AttributedExample) => example.credit ? `t${example.credit.russianId}` : example.text.slice(0, 130);

export function rankExamples(options: AttributedExample[], spelling: string, meanings: string[], data: Data, lexicon?: Lexicon, onlySense = false) {
  const { profile, level } = learningProfile(data);
  const target = russianKey(spelling);
  const recent = data.settings.recentExamples?.[target] ?? [];
  return options.map((example, index) => {
    const words = example.text.match(sentenceWords) ?? [];
    const others = new Map<string, number>();
    for (const token of words) {
      const lemmas = lemmasFor(token, lexicon);
      if (lemmas.includes(target)) continue;
      const canonical = lemmas.at(-1)!;
      const weight = Math.max(0, ...lemmas.map((lemma) => profile.get(lemma)?.weight ?? (basics.has(lemma) ? 1 : 0)));
      others.set(canonical, Math.max(weight, others.get(canonical) ?? 0));
    }
    const weights = [...others.values()];
    const unknown = weights.filter((weight) => !weight).length;
    const fit = senseFit(example, meanings);
    const complexity = Math.max(0, words.length - (5 + level * 2)) * (level < 2 ? 3 : 1)
      + (example.text.match(/[,;—]/gu)?.length ?? 0) * (level < 2 ? 3 : 1);
    const score = Math.max(0, fit) * 13 + weights.reduce((sum, weight) => sum + weight, 0)
      - unknown * (level < 2 ? 5 : 2) - complexity - (recent.includes(exampleId(example)) ? 24 : 0);
    return { example, fit, score, index };
  }).filter(({ fit }) => fit >= 0 && (!onlySense || fit > 0))
    .sort((a, b) => b.score - a.score || a.index - b.index).map(({ example }) => example);
}

export function rememberExample(data: Data, spelling: string, example: AttributedExample): Data {
  const key = russianKey(spelling);
  if (!key) return data;
  const id = exampleId(example);
  const current = data.settings.recentExamples ?? {};
  const records = Object.entries(current).filter(([item]) => item !== key).slice(-179);
  const list = [...(current[key] ?? []).filter((item) => item !== id).slice(-4), id];
  if (current[key]?.at(-1) === id) return data;
  return { ...data, settings: { ...data.settings, recentExamples: Object.fromEntries([...records, [key, list]]) } };
}

export function sentenceContext(word: DictionaryWord, sentence: AttributedExample, lexicon: Lexicon) {
  const key = russianKey(word.spelling);
  const hits = [...sentence.text.matchAll(sentenceWords)].filter(([token]) => lemmasFor(token, lexicon).includes(key));
  const first = hits[0];
  if (!first || hits.length !== 1 || first.index === undefined) return;
  const [form] = first;
  return { prompt: `${sentence.text.slice(0, first.index)}___${sentence.text.slice(first.index + form.length)} · ${sentence.translation}`, answers: [form] };
}
