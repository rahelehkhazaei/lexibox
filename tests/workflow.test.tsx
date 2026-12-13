// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { Mode } from '../src/domain/model';
import { openRepository } from '../src/native';
import type { Repository } from '../src/native';
import { initialData } from './fixtures/starter';
import type { TransferView } from '../src/ui/BulkTransfer';
import { ConfirmProvider } from '../src/ui/Confirmation';
import { Practice } from '../src/ui/Practice';
import { Vocabulary } from '../src/ui/Vocabulary';
import type { Change } from '../src/ui/shared';

beforeEach(() => localStorage.clear());

function Workflow({ repo }: { repo: Repository }) {
  const [data, setData] = useState(repo.get);
  const [view, setView] = useState('vocabulary');
  const [mode, setMode] = useState<Mode>('recognition');
  const [editId, setEditId] = useState<string | null>('new');
  const [transfer, setTransfer] = useState<TransferView | null>(null);
  const [sessionVisible, setSessionVisible] = useState(false);
  const speak = vi.fn();
  const commit = async (change: Change) => {
    const saved = await repo.commit(change);
    setData(saved);
    return saved;
  };
  return <ConfirmProvider><button onClick={() => setView('practice')}>Open practice</button>
    {view === 'vocabulary' ? <Vocabulary {...{ data, commit, speak, editId, setEditId, transfer, setTransfer }} busy={false} />
      : <Practice {...{ data, commit, speak, mode, setMode, sessionVisible, setSessionVisible }} day="2026-12-11" busy={false} />}</ConfirmProvider>;
}

it('creates and edits vocabulary, starts a practice session, and persists feedback and rating', async () => {
  const user = userEvent.setup();
  const repo = await openRepository();
  await repo.commit(() => {
    const data = initialData();
    data.entries[0] = { ...data.entries[0], phonetic: '' };
    return data;
  });
  render(<Workflow repo={repo} />);
  await user.type(screen.getByLabelText('Original spelling'), 'книга');
  await user.type(screen.getByLabelText('English meanings'), 'book');
  await user.click(screen.getByRole('button', { name: 'Save entry' }));
  const vocabularyRow = await screen.findByRole('button', { name: /книга book/ });
  await user.click(vocabularyRow);
  const examples = await screen.findByRole('region', { name: 'Example sentences' });
  expect(await within(examples).findByText('This book is on the table.')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Add your own example' }));
  const example = await screen.findByLabelText('Examples');
  await user.type(example, 'Я читаю книгу. | I’m reading a book.');
  await user.type(screen.getByLabelText('English meanings'), ' | volume');
  await user.click(screen.getByRole('button', { name: 'Save entry' }));
  expect(await screen.findByText('book · volume')).toBeTruthy();
  expect(await screen.findByText('I’m reading a book.')).toBeTruthy();
  expect(screen.queryByText('This book is on the table.')).toBeNull();
  await user.click(screen.getByRole('button', { name: 'Open practice' }));
  await user.click(screen.getByRole('button', { name: 'Start practice' }));
  const input = await screen.findByRole('textbox', { name: 'Your answer' });
  expect(screen.queryByText(/pree-VYEHT/)).toBeNull();
  fireEvent.change(input, { target: { value: 'hello!' } });
  await user.click(screen.getByRole('button', { name: 'Check answer' }));
  const feedback = await screen.findByRole('region', { name: 'Answer feedback' });
  expect(within(feedback).getByText('Correct recall')).toBeTruthy();
  expect(within(feedback).getByText(/pree-VYEHT/)).toBeTruthy();
  await user.click(within(feedback).getByRole('button', { name: 'Easy' }));
  await user.click(within(feedback).getByRole('button', { name: 'Next' }));
  await screen.findByRole('heading', { name: 'спасибо' });
  const reopened = (await openRepository()).get();
  expect(reopened.entries.at(-1)?.meanings).toEqual(['book', 'volume']);
  expect(reopened.reviews[0]).toMatchObject({ entryId: 'starter-ru-1', mode: 'recognition', box: 2 });
  expect(reopened.session?.cursor).toBe(1);
});
