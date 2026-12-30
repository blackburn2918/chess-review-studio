import { useEffect } from 'react';
import { useSettings } from '@/state/settings';
import { configureSound } from './sound';

/** Applies theme, board colours and sound settings to the page. */
export function useAppearance(): void {
  const { theme, boardTheme, sound, volume } = useSettings();

  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      document.documentElement.dataset.theme = theme === 'system' ? (query.matches ? 'light' : 'dark') : theme;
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
