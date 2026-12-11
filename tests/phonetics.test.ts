import { expect, it } from 'vitest';
import { applyImport, exportCsv, previewImport } from '../src/domain/bulk';
import { emptyLibrary } from '../src/domain/library';
import { phoneticsFor } from '../src/domain/phonetics';
import { exportBackup, restoreBackup } from '../src/domain/transfer';

const guide = (spelling: string, stressed = '') => phoneticsFor({ spelling, stressed, phonetic: '', language: 'ru' });

it('marks known Russian stress and produces an English-letter guide with vowel reduction', () => {
  expect(guide('книга', 'кни́га')).toEqual({ text: 'KNEE-guh', approximate: true });
  expect(guide('молоко', 'молоко́')?.text).toBe('muh-lah-KOH');
  expect(guide('всё')?.text).toBe('FSYOH');
  expect(guide('друг')?.text).toBe('DROOK');
});

it('preserves phrase punctuation and avoids adding unknown or mismatched stress', () => {
  expect(guide('Да, привет!', 'Да, приве́т!')?.text).toBe('DAH, pree-VYEHT!');
  expect(guide('книга')?.text).toBe('knee-gah');
  expect(guide('вода', 'кни́га')?.text).toBe('voh-dah');
  expect(phoneticsFor({ spelling: 'Wasser', stressed: '', phonetic: '', language: 'de' })).toBeUndefined();
});

it('uses imported phonetics and IPA unchanged across CSV and JSON backups', () => {
  const csv = 'spelling,meanings,phonetics,ipa\r\nкнига,book,NEE-guh,[ˈknʲiɡə]';
  const imported = applyImport(emptyLibrary(), previewImport(csv, 'csv'), 'skip').data;
  const entry = imported.entries[0];
  expect(phoneticsFor(entry)).toEqual({ text: 'NEE-guh', approximate: false });
  expect(entry.ipa).toBe('[ˈknʲiɡə]');
  const reimported = applyImport(emptyLibrary(), previewImport(exportCsv(imported), 'csv'), 'skip').data.entries[0];
  expect(reimported.phonetic).toBe(entry.phonetic);
  expect(restoreBackup(exportBackup(imported)).entries[0]).toEqual(entry);
});
