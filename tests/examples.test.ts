import { readFile } from 'node:fs/promises';
import { afterEach, expect, it, vi } from 'vitest';
import { exampleKey, offlineExample } from '../src/domain/examples';

afterEach(() => vi.unstubAllGlobals());

it('recognizes a stress-marked word or phrase and distinguishes е from ё', () => {
  expect(exampleKey('ru', '  Кни́га!')).toBe('книга');
  expect(exampleKey('ru-RU', 'Ка́к вас зову́т?')).toBe('как вас зовут');
  expect(exampleKey('ru', 'Вы живёте?')).toBe('вы живёте');
  expect(exampleKey('ru', 'все')).not.toBe(exampleKey('ru', 'всё'));
  expect(exampleKey('de', 'Das Haus!')).toBe('das haus');
  expect(exampleKey('fr', 'maison')).toBe('');
});

it('provides original examples for beginner phrases without loading the dictionary file', async () => {
  const request = vi.fn();
  vi.stubGlobal('fetch', request);
  const example = await offlineExample('как вас зовут');
  expect(example).toEqual({ text: 'Извините, как вас зовут?', translation: 'Excuse me, what is your name?' });
  expect(request).not.toHaveBeenCalled();
});

it('loads the bundled direct translations with attributable sources', async () => {
  const raw = await readFile(new URL('../public/dictionary/tatoeba-examples.json', import.meta.url), 'utf8');
  const bundled = JSON.parse(raw) as Record<string, [string, string, number, string, number, string][]>;
  const entries = Object.entries(bundled);
  expect(entries.length).toBeGreaterThan(9000);
  expect(entries.every(([key, pairs]) => pairs.length > 0 && pairs.every(([russian, english, ruId, ruAuthor, enId, enAuthor]) =>
    ` ${exampleKey('ru', russian)} `.includes(` ${key} `) && english && ruId > 0 && ruAuthor && enId > 0 && enAuthor))).toBe(true);
  vi.stubGlobal('fetch', vi.fn(async () => new Response(raw)));
  const example = await offlineExample('окно');
  expect(example?.text).toMatch(/окно/iu);
  expect(example?.translation).toMatch(/window/iu);
  expect(example?.credit).toMatchObject({
    targetId: expect.any(Number), targetAuthor: expect.any(String),
    englishId: expect.any(Number), englishAuthor: expect.any(String),
  });
  expect(await offlineExample('невозможновыдуманноеслово')).toBeUndefined();
});
