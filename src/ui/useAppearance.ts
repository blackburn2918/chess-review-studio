import { useEffect } from 'react';
import { androidApp } from '@/state/device';
import { useSettings } from '@/state/settings';
import { configureSound } from './sound';

/** Applies theme, board colours and sound settings to the page. */
export function useAppearance(): void {
  const { theme, boardTheme, sound, volume } = useSettings();

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const { documentElement: page } = document;
      page.dataset.theme = theme === 'system' ? (query.matches ? 'light' : 'dark') : theme;
      // The bars around the page, of the browser or of the phone, go with it.
      const colour = getComputedStyle(page).getPropertyValue('--bg').trim();
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', colour);
      androidApp()?.colourBars(colour, page.dataset.theme === 'light');
    };
    apply();
    query.addEventListener('change', apply);
    return () => query.removeEventListener('change', apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.board = boardTheme;
  }, [boardTheme]);

  useEffect(() => configureSound({ enabled: sound, volume }), [sound, volume]);
}
