export interface Example {
  text: string;
  translation: string;
}

export interface ContextPrompt {
  prompt: string;
  answers: string[];
}

export interface Source {
  name: string;
  url: string;
  license: string;
}

export interface Entry {
  id: string;
  lexicalId?: string;
  archived?: boolean;
  language: string;
  spelling: string;
  stressed: string;
  meanings: string[];
  synonyms: string[];
  alternatives: string[];
  englishAlternatives: string[];
  phonetic: string;
  ipa: string;
  partOfSpeech: string;
  gender: string;
  grammar: string;
  inflections: string;
  aspect: string;
  partner: string;
  examples: Example[];
  contexts: ContextPrompt[];
  source: Source;
  tags: string[];
  notes: string;
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  collectionId: string;
  createdAt: string;
  updatedAt: string;
}

export interface Collection { id: string; language: string; name: string }
export interface Language { code: string; name: string }

export const modes = ['production', 'recognition', 'spelling', 'listening', 'context', 'flashcard'] as const;
export type Mode = typeof modes[number];
export type Scope = 'due' | 'difficult' | 'all' | 'collection';
export type Grade = 'again' | 'hard' | 'good' | 'easy';
export type Verdict = 'exact' | 'synonym' | 'alternative' | 'spelling' | 'grammar' | 'incorrect' | 'forgotten';
export interface Evaluation { verdict: Verdict; correct: boolean; explanation: string }

export interface Stamp { at: string; day: string; zone: string }
export interface ReviewState {
  entryId: string;
  mode: Mode;
  box: number;
  dueDay: string;
  lastPromotion: Stamp | null;
  lapses: number;
  lastReviewed: Stamp;
}

export interface AttemptEvent {
  id: string;
  kind: 'attempt';
  sessionId: string;
  entryId: string;
  mode: Mode;
  stamp: Stamp;
  answer: string;
  evaluation: Evaluation;
  first: boolean;
  assisted: boolean;
  contextIndex?: number;
}

export interface ReviewEvent {
  id: string;
  kind: 'review';
  attemptId: string;
  entryId: string;
  mode: Mode;
  stamp: Stamp;
  grade: Grade;
  before: number | null;
  after: number;
  dueDay: string;
  advanced: boolean;
}

export interface CorrectionEvent {
  id: string;
  kind: 'correction';
  attemptId: string;
  entryId: string;
  mode: Mode;
  stamp: Stamp;
  answer: string;
  acceptedForFuture: boolean;
}

export type HistoryEvent = AttemptEvent | ReviewEvent | CorrectionEvent;

export interface SessionConfig {
  mode: Mode;
  scope: Scope;
  language: string;
  collectionId: string;
  shuffle: boolean;
}

export interface QuestionRef { entryId: string; retry: boolean }
export interface Session {
  id: string;
  config: SessionConfig;
  queue: QuestionRef[];
  cursor: number;
  attempt: AttemptEvent | null;
  input: string;
  hintUsed?: boolean;
  grade: Grade;
  first: Record<string, boolean>;
  status: 'active' | 'paused' | 'complete';
  startedAt: string;
}

export interface StudyTime {
  id: string;
  day: string;
  language: string;
  seconds: number;
}

export const activitySections = ['dictionary', 'practice', 'saved', 'other'] as const;
export type ActivitySection = typeof activitySections[number];
export interface ActivityDay {
  id: string;
  day: string;
  section: ActivitySection;
  seconds: number;
  sessions: number;
}
export interface Settings {
  theme: 'light' | 'dark' | 'system';
  starterCleanupDone?: boolean;
  language: string;
  languages: Language[];
  strictYo: boolean;
  rate: number;
  autoplay: boolean;
  dailyMinutes?: number;
  allowances?: Record<string, number>;
  dictionaryEnriched?: boolean;
  germanDictionaryEnriched?: boolean;
  recentSearches?: string[];
  recentGermanSearches?: string[];
  proficiency?: 'auto' | 'A0' | 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
  exampleHighlights?: boolean;
  recentExamples?: Record<string, string[]>;
  reminder: { enabled: boolean; time: string };
}

export interface Data {
  entries: Entry[];
  collections: Collection[];
  reviews: ReviewState[];
  history: HistoryEvent[];
  study: StudyTime[];
  activity?: ActivityDay[];
  settings: Settings;
  session: Session | null;
}

export function defaultSettings(): Settings {
  return {
    theme: 'system', starterCleanupDone: true, language: 'ru',
    languages: [{ code: 'ru', name: 'Russian' }, { code: 'de', name: 'German' }],
    strictYo: false, rate: 1, autoplay: true, reminder: { enabled: false, time: '19:00' },
  };
}

export function emptyEntry(language: string, collectionId: string, now = new Date()): Entry {
  return {
    id: crypto.randomUUID(), language, collectionId, spelling: '', stressed: '', meanings: [],
    synonyms: [], alternatives: [], englishAlternatives: [], phonetic: '', ipa: '', partOfSpeech: '', gender: '',
    grammar: '', inflections: '', aspect: '', partner: '', examples: [], contexts: [],
    source: { name: '', url: '', license: '' }, tags: [], notes: '', difficulty: 'beginner',
    createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
}

export function reviewKey(entryId: string, mode: Mode) {
  return JSON.stringify([entryId, mode]);
}
