import { defaultSettings, emptyEntry } from '../../src/domain/model';
import type { Data, Entry } from '../../src/domain/model';

const collectionId = 'starter-ru';
const starter: Array<Partial<Entry> & Pick<Entry, 'spelling' | 'stressed' | 'meanings'>> = [
  { spelling: 'привет', stressed: 'приве́т', meanings: ['hi', 'hello'], phonetic: 'pree-VYET', ipa: '[prʲɪˈvʲet]', partOfSpeech: 'interjection', grammar: 'Informal greeting.',
    examples: [{ text: 'Привет, Анна!', translation: 'Hi, Anna!' }], contexts: [{ prompt: 'Greet a friend casually: «___, Анна!»', answers: ['привет'] }] },
  { spelling: 'спасибо', stressed: 'спаси́бо', meanings: ['thank you', 'thanks'], phonetic: 'spuh-SEE-buh', ipa: '[spɐˈsʲibə]', partOfSpeech: 'interjection',
    examples: [{ text: 'Спасибо за помощь!', translation: 'Thank you for your help!' }], contexts: [{ prompt: 'Someone helps you. Say “thank you.”', answers: ['спасибо'] }] },
  { spelling: 'сок', stressed: 'со́к', meanings: ['juice'], phonetic: 'sok', ipa: '[sok]', partOfSpeech: 'noun', gender: 'masculine', inflections: 'Genitive singular со́ка. Nominative plural со́ки.',
    examples: [{ text: 'Я пью сок.', translation: 'I drink juice.' }], contexts: [{ prompt: 'Complete “I drink juice”: «Я пью ___.»', answers: ['сок'] }] },
  { spelling: 'вода', stressed: 'вода́', meanings: ['water'], phonetic: 'vuh-DAH', ipa: '[vɐˈda]', partOfSpeech: 'noun', gender: 'feminine', inflections: 'Genitive воды́. Accusative singular во́ду.',
    examples: [{ text: 'Я пью воду.', translation: 'I drink water.' }], contexts: [{ prompt: 'Complete “I drink water”: «Я пью ___.»', answers: ['воду'] }] },
  { spelling: 'дом', stressed: 'до́м', meanings: ['house', 'home'], phonetic: 'dom', ipa: '[dom]', partOfSpeech: 'noun', gender: 'masculine', inflections: 'Genitive singular до́ма. Nominative plural дома́.',
    examples: [{ text: 'Это мой дом.', translation: 'This is my house.' }], contexts: [{ prompt: 'Complete “This is my house”: «Это мой ___.»', answers: ['дом'] }] },
  { spelling: 'хорошо', stressed: 'хорошо́', meanings: ['well', 'good', 'okay'], synonyms: ['all right'], phonetic: 'khuh-ruh-SHOH', ipa: '[xərɐˈʂo]', partOfSpeech: 'adverb',
    examples: [{ text: 'У меня всё хорошо.', translation: 'Everything is fine with me.' }], contexts: [{ prompt: 'Complete “Everything is fine”: «Всё ___.»', answers: ['хорошо'] }] },
  { spelling: 'до свидания', stressed: 'до свида́ния', meanings: ['goodbye'], synonyms: ['good bye', 'bye'], phonetic: 'duh svee-DAH-nee-yuh', partOfSpeech: 'phrase', grammar: 'Polite leave-taking. До takes the genitive.',
    examples: [{ text: 'До свидания, Анна!', translation: 'Goodbye, Anna!' }], contexts: [{ prompt: 'Say a polite goodbye.', answers: ['до свидания'] }] },
  { spelling: 'здравствуйте', stressed: 'здра́вствуйте', meanings: ['hello'], synonyms: ['greetings'], phonetic: 'ZDRAH-stvooy-tyeh', ipa: '[ˈzdrastvʊjtʲɪ]', partOfSpeech: 'interjection', grammar: 'Polite or plural greeting.',
    examples: [{ text: 'Здравствуйте, Анна Ивановна!', translation: 'Hello, Anna Ivanovna!' }], contexts: [{ prompt: 'Greet a stranger politely.', answers: ['здравствуйте'] }] },
  { spelling: 'меня зовут', stressed: 'меня́ зову́т', meanings: ['my name is'], phonetic: 'mee-NYAH zuh-VOOT', partOfSpeech: 'phrase', grammar: 'Меня is accusative. Зовут is third-person plural.',
    examples: [{ text: 'Меня зовут Анна.', translation: 'My name is Anna.' }], contexts: [{ prompt: 'Complete “My name is Anna”: «___ Анна.»', answers: ['меня зовут'] }] },
  { spelling: 'как вас зовут', stressed: 'ка́к вас зову́т', meanings: ['what is your name'], synonyms: ["what's your name"], phonetic: 'kahk vahs zuh-VOOT', partOfSpeech: 'phrase', grammar: 'Вас addresses one person politely or multiple people.',
    examples: [{ text: 'Извините, как вас зовут?', translation: 'Excuse me, what is your name?' }], contexts: [{ prompt: 'Politely ask for someone’s name.', answers: ['как вас зовут'] }] },
  { spelling: 'очень приятно', stressed: 'о́чень прия́тно', meanings: ['nice to meet you'], synonyms: ['pleased to meet you'], phonetic: 'OH-cheen pree-YAHT-nuh', partOfSpeech: 'phrase',
    examples: [{ text: 'Очень приятно, Анна.', translation: 'Nice to meet you, Anna.' }], contexts: [{ prompt: 'You have just been introduced. Say “nice to meet you.”', answers: ['очень приятно'] }] },
  { spelling: 'я из Ирана', stressed: 'я из Ира́на', meanings: ['i am from iran'], synonyms: ["i'm from iran"], phonetic: 'yah eez ee-RAH-nuh', partOfSpeech: 'sentence', grammar: 'Из takes the genitive. Иран becomes Ирана.',
    examples: [{ text: 'Здравствуйте! Я из Ирана.', translation: 'Hello! I am from Iran.' }], contexts: [{ prompt: 'Say that you are from Iran.', answers: ['я из Ирана'] }] },
  { spelling: 'я живу в Тегеране', stressed: 'я живу́ в Тегера́не', meanings: ['i live in tehran'], phonetic: 'yah zhih-VOO f tee-gee-RAH-nyeh', partOfSpeech: 'sentence', grammar: 'В takes the prepositional case for location. Тегеран becomes Тегеране.',
    examples: [{ text: 'Я из Ирана и живу в Тегеране.', translation: 'I am from Iran and I live in Tehran.' }], contexts: [{ prompt: 'Say “I live in Tehran.”', answers: ['я живу в Тегеране'] }] },
  { spelling: 'вы живёте', stressed: 'вы живёте', meanings: ['you live'], phonetic: 'vih zhih-VYOH-tyeh', partOfSpeech: 'phrase', grammar: 'Polite singular or plural you. Живёте is the second-person plural of жить.', aspect: 'imperfective',
    examples: [{ text: 'Где вы живёте?', translation: 'Where do you live?' }], contexts: [{ prompt: 'Complete “Where do you live?”: «Где ___?»', answers: ['вы живёте'] }] },
];

export function initialData(now = new Date()): Data {
  return {
    entries: starter.map((entry, index) => ({
      ...emptyEntry('ru', collectionId, now), ...entry, id: `starter-ru-${index + 1}`,
      source: { name: 'LexiBox starter vocabulary', url: '', license: '' }, tags: ['starter'],
    })),
    collections: [{ id: collectionId, name: 'Russian Starter', language: 'ru' }],
    reviews: [], history: [], study: [], settings: defaultSettings(), session: null,
  };
}
