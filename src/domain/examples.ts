import type { Example } from './model';

type Pair = [text: string, translation: string, russianId: number, russianAuthor: string, englishId: number, englishAuthor: string];
export type AttributedExample = Example & { credit?: {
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

let index: Promise<Partial<Record<string, Pair>>> | undefined;

export function exampleKey(language: string, spelling: string): string {
  if (language.split('-')[0] !== 'ru') return '';
  return spelling.toLowerCase().normalize('NFC').replace(/[\u0300\u0301]/gu, '')
    .replace(/[‐‑]/gu, '-').match(/[а-яё]+(?:-[а-яё]+)*/gu)?.join(' ') ?? '';
}

export async function offlineExample(key: string): Promise<AttributedExample | undefined> {
  if (!key) return;
  if (Object.hasOwn(beginnerExamples, key)) return beginnerExamples[key];
  index ??= fetch(`${import.meta.env.BASE_URL}dictionary/tatoeba-examples.json`)
    .then(async (response) => {
      if (!response.ok) throw new Error('The offline examples could not be opened.');
      return await response.json() as Partial<Record<string, Pair>>;
    }).catch((error: unknown) => { index = undefined; throw error; });
  const result = (await index)[key];
  if (!result) return;
  const [text, translation, russianId, russianAuthor, englishId, englishAuthor] = result;
  return { text, translation, credit: { russianId, russianAuthor, englishId, englishAuthor } };
}
