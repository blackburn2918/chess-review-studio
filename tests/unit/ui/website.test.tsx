// @vitest-environment happy-dom
import 'fake-indexeddb/auto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SettingsPage } from '@/ui/settings/SettingsPage';

/** Vitest runs in the folder of the project. */
const file = (path: string) => resolve(path);

describe('the page on the Home Screen', () => {
  it('has a name, a window of its own, and icons of the sizes it promises', () => {
    const manifest = JSON.parse(readFileSync(file('public/manifest.webmanifest'), 'utf8')) as { short_name: string; display: string; start_url: string; icons: { src: string; sizes: string }[] };
    // On GitHub Pages the app lives in a folder, so its addresses must not start at the top.
    expect(manifest).toMatchObject({ short_name: 'Chess Review', display: 'standalone', start_url: './' });
    for (const { src, sizes } of [...manifest.icons, { src: 'apple-touch-icon.png', sizes: '180x180' }]) {
      const png = readFileSync(file(`public/${src}`));
      expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`).toBe(sizes);
    }
    const page = readFileSync(file('index.html'), 'utf8');
    for (const [, link] of page.matchAll(/<link [^>]*href="\/([^"]+)"/g)) expect(existsSync(file(`public/${link}`)), link).toBe(true);
    expect(page).toContain('rel="manifest"');
    expect(page).toContain('rel="apple-touch-icon"');
  });
});

describe('the settings page', () => {
  const show = (matching: string[]) => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: matching.includes(query), addEventListener: () => undefined, removeEventListener: () => undefined }));
    render(<SettingsPage />);
  };
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('leads to the licence and to the source code of the engine, and to that of the app', () => {
    show([]);
    const target = (name: string | RegExp) => screen.getByRole('link', { name }).getAttribute('href');
    expect(target('GNU General Public License, version 3')).toMatch(/engine\/COPYING\.txt$/);
    expect(target('its source code')).toBe('https://github.com/nmrugg/stockfish.js');
    expect(target('source code of this app')).toBe('https://github.com/blackburn2918/chess-review-studio');
  });

  it('warns on a phone that Safari deletes the data of a page, but not when the app is on the Home Screen', () => {
    show(['(pointer: coarse)']);
    expect(screen.getByText(/put this page on the Home Screen/)).toBeTruthy();
    cleanup();
    show(['(pointer: coarse)', '(display-mode: standalone)']);
    expect(screen.queryByText(/put this page on the Home Screen/)).toBeNull();
    cleanup();
    show([]);
    expect(screen.queryByText(/put this page on the Home Screen/)).toBeNull();
  });
});
