// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { downloadFile, saveWord } from '@/ui/download';

afterEach(() => vi.unstubAllGlobals());

/** Collects what the page hands to the Android app. */
function android() {
  const calls: string[] = [];
  const parts: Uint8Array[] = [];
  vi.stubGlobal('AndroidApp', {
    shareStart: (name: string, type: string) => calls.push(`start ${name} ${type}`),
    sharePart: (base64: string) => parts.push(Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))),
    shareEnd: () => calls.push('end'),
  });
  const received = () => new Uint8Array(parts.flatMap((part) => [...part]));
  return { calls, parts, received };
}

describe('taking a file out of the app', () => {
  it('goes through the Share window on Android, letter by letter as it was', () => {
    const { calls, received } = android();
    const pgn = '[White "Dvořák ♞"]\n\n1. e4 e5 *\n';
    downloadFile('game.pgn', pgn, 'application/x-chess-pgn');
    expect(calls).toEqual(['start game.pgn application/x-chess-pgn', 'end']);
    expect(new TextDecoder().decode(received())).toBe(pgn);
    expect(saveWord()).toBe('Share');
  });

  it('hands a large file over in parts', () => {
    const { parts, received } = android();
    const data = Uint8Array.from({ length: 1_000_003 }, (_, index) => (index * 7) % 256);
    downloadFile('report.pdf', data, 'application/pdf');
    expect(parts.length).toBeGreaterThan(1);
    expect(received()).toEqual(data);
  });

  it('is an ordinary download in a browser', () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:file', revokeObjectURL: () => undefined }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    downloadFile('game.pgn', '*', 'application/x-chess-pgn');
    expect(click).toHaveBeenCalledTimes(1);
    expect(saveWord()).toBe('Download');
    click.mockRestore();
  });
});
