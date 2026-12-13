import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Data, Settings } from './domain/model';
import type { PluginListenerHandle } from '@capacitor/core';
import { reviewKey } from './domain/model';
import { emptyLibrary, migrateStarterLibrary } from './domain/library';
import { readData } from './domain/transfer';

type Table = 'entries' | 'collections' | 'reviews' | 'history' | 'study' | 'activity';
type Row = { id: string; value: NonNullable<Data[Table]>[number] };
type Change = { put: Row[]; remove: string[] };
type Patch = { replace?: boolean; tables: Partial<Record<Table, Change>>; settings?: Data['settings']; session?: Data['session'] };

interface StoragePlugin {
  read(): Promise<{ revision: number; data?: Data }>;
  write(options: { revision: number; patch: Patch }): Promise<{ revision: number }>;
  importDocument(): Promise<{ cancelled: true } | { cancelled: false; name: string; content: string }>;
  shareDocument(options: { name: string; content: string; mime: string }): Promise<void>;
  exportDocument(options: { name: string; content: string; mime: string }): Promise<{ saved: boolean }>;
}
interface VoicePlugin {
  status(options: { language: string }): Promise<{ availability: 'offline' | 'network' | 'missing' }>;
  speak(options: { language: string; text: string; rate: number }): Promise<void>;
  stop(): Promise<void>;
  install(): Promise<void>;
}
interface ReminderPlugin {
  configure(options: { enabled: boolean; hour: number; minute: number; requestPermission: boolean }): Promise<{ enabled: boolean }>;
}

interface AppearancePlugin {
  set(options: { theme: Settings['theme'] }): Promise<{ dark: boolean }>;
  addListener(event: 'foregroundChanged', listener: (event: { active: boolean }) => void): Promise<PluginListenerHandle>;
  addListener(event: 'appearanceChanged', listener: (event: { dark: boolean }) => void): Promise<PluginListenerHandle>;
}

export const appearance = registerPlugin<AppearancePlugin>('LexiAppearance');
const storage = registerPlugin<StoragePlugin>('LexiStorage');
const voice = registerPlugin<VoicePlugin>('LexiVoice');
const reminders = registerPlugin<ReminderPlugin>('LexiReminders');
export const isAndroid = Capacitor.getPlatform() === 'android';

function changed(previous: Data | undefined, next: Data): Patch {
  const patch: Patch = { tables: {} };
  const names: Table[] = ['entries', 'collections', 'reviews', 'history', 'study', 'activity'];
  for (const name of names) {
    const rows = (items: NonNullable<Data[Table]>) => items.map((value) => ({
      id: 'box' in value ? reviewKey(value.entryId, value.mode) : value.id, value,
    }));
    const old = new Map(rows(previous?.[name] ?? []).map((row) => [row.id, row.value]));
    const all = rows(next[name] ?? []);
    const currentIds = new Set(all.map(({ id }) => id));
    const put = all.filter(({ id, value }) => {
      const prior = old.get(id);
      return value !== prior && JSON.stringify(value) !== JSON.stringify(prior);
    });
    const remove = [...old.keys()].filter((id) => !currentIds.has(id));
    if (put.length || remove.length) patch.tables[name] = { put, remove };
  }
  if (previous?.settings !== next.settings) patch.settings = next.settings;
  if (previous?.session !== next.session) patch.session = next.session;
  return patch;
}

const browserKey = 'lexibox-data-v1';

export interface Repository {
  get(): Data;
  commit(change: (data: Data) => Data, replace?: boolean): Promise<Data>;
}

export async function openRepository(): Promise<Repository> {
  const raw = isAndroid ? await storage.read() : { revision: 0, data: JSON.parse(localStorage.getItem(browserKey) ?? 'null') as unknown };
  let revision = raw.revision;
  const stored = raw.data ? readData(raw.data) : undefined;
  let current = stored ? await migrateStarterLibrary(stored) : emptyLibrary();
  const persist = async (before: Data | undefined, after: Data, replace = false) => {
    if (isAndroid) ({ revision } = await storage.write({ revision, patch: { ...changed(replace ? undefined : before, after), replace } }));
    else localStorage.setItem(browserKey, JSON.stringify(after));
  };
  if (stored !== current) await persist(stored, current);
  let pending: Promise<unknown> = Promise.resolve();
  return {
    get: () => current,
    commit(change, replace) {
      const operation = pending.then(async () => {
        const after = change(current);
        if (after !== current) {
          await persist(current, after, replace);
          current = after;
        }
        return current;
      });
      pending = operation.catch(() => undefined);
      return operation;
    },
  };
}

export const pickImportFile = () => storage.importDocument();

export async function saveFile(name: string, content: string, mime: string, share = false): Promise<boolean> {
  if (isAndroid) {
    if (share) { await storage.shareDocument({ name, content, mime }); return true; }
    return (await storage.exportDocument({ name, content, mime })).saved;
  }
  const url = URL.createObjectURL(new Blob([content], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export const speech = {
  status: (language: string) => isAndroid ? voice.status({ language }) : Promise.resolve({ availability: 'missing' as const }),
  speak: (language: string, text: string, rate: number) => isAndroid
    ? voice.speak({ language, text: text.replace(/[\u0300\u0301]/gu, ''), rate })
    : Promise.reject(new Error('Pronunciation is available in the Android app.')),
  stop: () => isAndroid ? voice.stop() : Promise.resolve(),
  install: () => isAndroid ? voice.install() : Promise.reject(new Error('Install voices in Android’s text-to-speech settings.')),
};

export async function configureReminder(reminder: Data['settings']['reminder'], requestPermission = false): Promise<boolean> {
  if (!isAndroid) return false;
  const [hour, minute] = reminder.time.split(':').map(Number);
  return (await reminders.configure({ enabled: reminder.enabled, hour, minute, requestPermission })).enabled;
}
