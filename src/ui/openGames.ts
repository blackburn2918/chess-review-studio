import type { ImportedGame } from '@/importers';
import type { GameSite } from '@/library/types';
import { useGame } from '@/state/game';
import { useLibrary } from '@/state/library';
import { requestReview } from '@/state/reviews';
import { openPage } from '@/state/route';
import { useSettings } from '@/state/settings';
import { showToast } from './toasts';

const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

/** Puts games into the library. A single game is opened and reviewed at once; several are listed. */
export async function takeIn(games: readonly ImportedGame[]): Promise<void> {
  const results = await useLibrary.getState().add(games.map(({ game, site, url }) => ({ game, site: site as GameSite, ...(url ? { url } : {}) })));
  const added = results.filter((result) => result.isNew).length;
  const known = results.length - added;
  const [first] = results;
  if (!first) return;

  if (results.length === 1) {
    openPage('analysis');
    useGame.getState().openRecord(first.record);
    if (useSettings.getState().review.auto && first.record.review === null && first.record.plies > 0) requestReview([first.record.id]);
    if (known) showToast('This game was already in your library.');
    return;
  }
  openPage('library');
  showToast(`${count(added, 'game')} added${known > 0 ? `, ${known} already in your library` : ''}.`);
}
