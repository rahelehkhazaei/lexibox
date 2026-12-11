// @vitest-environment jsdom
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useLayoutEffect, useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openRepository } from '../src/native';
import type { Repository } from '../src/native';
import { Transfer } from '../src/ui/BulkTransfer';
import { ConfirmProvider } from '../src/ui/Confirmation';
import { Settings } from '../src/ui/Settings';
import type { Commit } from '../src/ui/shared';
import { followTheme } from '../src/ui/theme';

beforeEach(() => localStorage.clear());
afterEach(() => vi.unstubAllGlobals());

it('opens an empty library and persists Light, Dark and System default across repository restarts', async () => {
  const media = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => media);
  const repo = await openRepository();
  expect(repo.get().entries).toEqual([]);
  const user = userEvent.setup();
  function ThemeSettings({ repo }: { repo: Repository }) {
    const [data, setData] = useState(repo.get);
    useLayoutEffect(() => followTheme(data.settings.theme), [data.settings.theme]);
    const commit: Commit = async (change) => {
      const after = await repo.commit(change);
      setData(after);
      return after;
    };
    return <Settings data={data} commit={commit} speak={vi.fn()} openTransfer={vi.fn()} />;
  }
  const view = render(<ThemeSettings repo={repo} />);
  expect(screen.getByRole('button', { name: 'System default' }).getAttribute('aria-pressed')).toBe('true');
  await user.click(screen.getByRole('button', { name: 'Dark' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  expect((await openRepository()).get().settings.theme).toBe('dark');
  media.matches = true;
  await user.click(screen.getByRole('button', { name: 'Light' }));
  expect(document.documentElement.dataset.theme).toBe('light');
  expect((await openRepository()).get().settings.theme).toBe('light');
  await user.click(screen.getByRole('button', { name: 'System default' }));
  expect(document.documentElement.dataset.theme).toBe('dark');
  media.matches = false;
  media.dispatchEvent(new Event('change'));
  expect(document.documentElement.dataset.theme).toBe('light');
  expect((await openRepository()).get().settings.theme).toBe('system');
  view.unmount();
});

it('cancels preview without writes and imports only after confirmation', async () => {
  const repo = await openRepository();
  const user = userEvent.setup();
  const commit = vi.fn<Commit>(async (change, replace) => repo.commit(change, replace));
  const view = render(<ConfirmProvider><Transfer view={{ kind: 'import' }} data={repo.get()} commit={commit} close={vi.fn()} /></ConfirmProvider>);
  fireEvent.change(screen.getByLabelText('Paste structured text'), { target: { value: 'книга\tbook\nокно\twindow' } });
  await user.click(screen.getByRole('button', { name: 'Preview pasted words' }));
  expect(screen.getByRole('heading', { name: 'Import preview' })).toBeTruthy();
  expect(within(screen.getByRole('list', { name: 'Import rows' })).getByText('книга')).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Cancel import' }));
  expect(commit).not.toHaveBeenCalled();
  expect(repo.get().entries).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Preview pasted words' }));
  await user.click(screen.getByRole('button', { name: 'Confirm import' }));
  await screen.findByRole('heading', { name: 'Import complete' });
  expect(repo.get().entries.map((item) => item.spelling)).toEqual(['книга', 'окно']);
  expect(commit).toHaveBeenCalledTimes(1);
  view.unmount();
});
