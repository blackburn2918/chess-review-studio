// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDialogs } from '@/ui/dialogStore';
import { Dialogs } from '@/ui/dialogs/Dialogs';

const pgn = (white: string, black = 'Black') => `[White "${white}"]\n[Black "${black}"]\n\n1. e4 e5 2. Nf3 Nc6 *\n`;
const file = (content: BlobPart, name = 'games.pgn') => new File([content], name);

function openImport(dropped: File[] = []) {
  const view = render(<Dialogs />);
  act(() => useDialogs.getState().open('import', dropped));
  const field = () => view.container.querySelector<HTMLTextAreaElement>('#import-text')!;
  const chooser = view.container.querySelector<HTMLInputElement>('input[type=file]')!;
  const choose = (...files: File[]) => fireEvent.change(chooser, { target: { files } });
  return { ...view, field, chooser, choose };
}

afterEach(() => {
  act(() => useDialogs.getState().close());
  cleanup();
});

describe('import dialog', () => {
  it('reads chosen files and shows a short text in the field', async () => {
    const { choose, field } = openImport();
    choose(file(pgn('Anna')), file(pgn('Boris')));
    await screen.findByText('2 of 2 selected');
    expect(screen.getByText('Anna – Black')).toBeTruthy();
    expect(field().value).toContain('Boris');
  });

  it('reads the same file again after the field was cleared', async () => {
    const { choose, field, chooser } = openImport();
    // Browsers report the same file as a change only when the chooser was emptied in between.
    const empty = vi.spyOn(chooser, 'value', 'set');
    choose(file(pgn('Anna')));
    await screen.findByText('1 of 1 selected');
    expect(empty).toHaveBeenCalledWith('');
    fireEvent.change(field(), { target: { value: '' } });
    expect(screen.queryByText('1 of 1 selected')).toBeNull();
    choose(file(pgn('Anna')));
    await screen.findByText('1 of 1 selected');
  });

  it('takes files that are dropped before and while it is open', async () => {
    openImport([file(pgn('First'))]);
    await screen.findByText('First – Black');
    act(() => useDialogs.getState().open('import', [file(pgn('Second'))]));
    await screen.findByText('Second – Black');
    expect(screen.queryByText('First – Black')).toBeNull();
  });

  it('says which file cannot be read', async () => {
    openImport([file(new Uint8Array([0x89, 0x50, 0, 0]), 'photo.png')]);
    expect((await screen.findByRole('alert')).textContent).toContain('"photo.png" is not a text file');
  });

  it('keeps a long text out of the field', async () => {
    const { field } = openImport([file(Array.from({ length: 2500 }, (_, index) => `${pgn(`Player ${index}`)}{${'x'.repeat(60)}}\n`).join('\n'))]);
    await waitFor(() => expect(screen.getByText('2500 of 2500 selected')).toBeTruthy(), { timeout: 20_000 });
    expect(field().value).toBe('');
    const rest = () => screen.getByText(/^and 2300 more/).textContent;
    expect(rest()).toBe('and 2300 more, which are selected as well');
    fireEvent.click(screen.getByText('Select none'));
    expect(rest()).toBe('and 2300 more, which are not selected');
  }, 30_000);

  it('lets every file be chosen on a phone, because Safari there greys out the endings it does not know', () => {
    const accepted = () => document.querySelector('input[type=file]')!.getAttribute('accept');
    openImport();
    expect(accepted()).toContain('.pgn');
    cleanup();
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: coarse)' }));
    openImport();
    expect(accepted()).toBeNull();
    vi.unstubAllGlobals();
  });

  it('stays open when the file chooser is closed without a choice', () => {
    const { chooser, container } = openImport();
    fireEvent(chooser, new Event('cancel', { bubbles: true }));
    expect(useDialogs.getState().current).toBe('import');
    fireEvent(container.querySelector('dialog')!, new Event('cancel', { cancelable: true }));
    expect(useDialogs.getState().current).toBeNull();
  });

  it('drops the games of a text that is no longer there', async () => {
    const { field } = openImport();
    fireEvent.change(field(), { target: { value: pgn('Anna') } });
    await screen.findByText('1 of 1 selected');
    fireEvent.change(field(), { target: { value: 'https://lichess.org/q7ZvsdUF' } });
    expect(screen.queryByText('Anna – Black')).toBeNull();
    expect(screen.getByText('Get from Lichess')).toBeTruthy();
  });
});
