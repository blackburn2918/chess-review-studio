import { BarChart3, Keyboard, LibraryBig, Settings2, SquareStack } from 'lucide-react';
import { lazy, Suspense, useEffect } from 'react';
import { gameNodes } from '@/chess/tree';
import { titleOf } from '@/library/record';
import { AnalysisProvider } from '@/state/analysis';
import { startAutosave, useGame } from '@/state/game';
import { library, useLibrary } from '@/state/library';
import { afterKill, androidBack } from '@/state/android';
import { keepScreenOn } from '@/state/awake';
import { collectInterrupted, refreshOldFigures, watchClassification } from '@/state/reviews';
import { openPage, showInAddress, useRoute, type Page } from '@/state/route';
import { AnalysisPage } from './analysis/AnalysisPage';
import { PieceArtDefs } from './board/PieceArt';
import { IconButton } from './components/controls';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Dialogs } from './dialogs/Dialogs';
import { useDialogs } from './dialogStore';
import { LibraryPage } from './library/LibraryPage';
import { showToast, Toasts } from './toasts';
import { useAppearance } from './useAppearance';
import { useFailureNotice } from './useFailureNotice';
import { useShortcuts } from './useShortcuts';

// The chart library is only needed on these pages and after a review.
const InsightsPage = lazy(() => import('./insights/InsightsPage').then((module) => ({ default: module.InsightsPage })));
const SettingsPage = lazy(() => import('./settings/SettingsPage').then((module) => ({ default: module.SettingsPage })));

const PAGES: { page: Page; label: string; icon: typeof SquareStack }[] = [
  { page: 'analysis', label: 'Analysis', icon: SquareStack },
  { page: 'library', label: 'Library', icon: LibraryBig },
  { page: 'insights', label: 'Insights', icon: BarChart3 },
  { page: 'settings', label: 'Settings', icon: Settings2 },
];

export function App() {
  useAppearance();
  const page = useRoute((state) => state.page);
  const open = useDialogs((state) => state.open);
  useFailureNotice();
  useStartup();
  useAddress();
  useFileDrop();
  usePageTitle();
  useShortcuts({ i: () => open('import'), n: () => open('new-game'), x: () => useGame.getState().tree.nextId > 1 && open('export'), '?': () => open('shortcuts') });

  return (
    <AnalysisProvider>
      <PieceArtDefs />
      <div className="app-shell">
        <nav aria-label="Main" className="app-rail">
          <img src={`${import.meta.env.BASE_URL}favicon.svg`} alt="Chess Review Studio" className="app-logo" />
          {PAGES.map(({ page: target, label, icon: Icon }) => (
            <button key={target} type="button" aria-current={page === target ? 'page' : undefined} onClick={() => openPage(target)} className="app-tab">
              <Icon size={20} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
          <span className="flex-1" />
          <IconButton label="Keyboard shortcuts" shortcut="?" onClick={() => open('shortcuts')} className="app-help"><Keyboard size={18} /></IconButton>
        </nav>
        <main className="app-main">
          <ErrorBoundary key={page}>
            <Suspense fallback={null}>
              {page === 'analysis' && <AnalysisPage />}
              {page === 'library' && <LibraryPage />}
              {page === 'insights' && <InsightsPage />}
              {page === 'settings' && <SettingsPage />}
            </Suspense>
          </ErrorBoundary>
        </main>
      </div>
      <Dialogs />
      <Toasts />
    </AnalysisProvider>
  );
}

/** Loads the library and reopens the game from the address, or the one that was open last. */
function useStartup(): void {
  useEffect(() => {
    let active = true;
    const stopSaving = startAutosave();
    const stopWatching = watchClassification((count) => showToast(`${count} reviewed ${count === 1 ? 'game' : 'games'} updated.`));
    const stopHolding = keepScreenOn();
    const notice = afterKill();
    if (notice) showToast(notice, 10_000);
    // The Android app calls this by its name.
    Object.assign(globalThis, { androidBack });
    void collectInterrupted();
    void (async () => {
      await useLibrary.getState().refresh();
      const { gameId, ply } = useRoute.getState();
      const { games } = useLibrary.getState();
      const wanted = gameId ? await library.get(gameId) : games?.[0];
      if (active && wanted && useGame.getState().info.recordId === null) useGame.getState().openRecord(wanted, { ply: ply ?? 0 });
      if (active) await refreshOldFigures();
    })();
    return () => {
      active = false;
      stopSaving();
      stopWatching();
      stopHolding();
    };
  }, []);
}

/** The browser tab carries the name of the open game. */
function usePageTitle(): void {
  const page = useRoute((state) => state.page);
  const info = useGame((state) => state.info);
  useEffect(() => {
    const title = page === 'analysis' ? (info.recordId ? titleOf(info) : null) : page[0]!.toUpperCase() + page.slice(1);
    document.title = title ? `${title} · Chess Review Studio` : 'Chess Review Studio';
  }, [page, info]);
}

/** Address and board follow each other: links open a game at a move, and moving updates the address. */
function useAddress(): void {
  const route = useRoute();
  const recordId = useGame((state) => state.info.recordId);
  const ply = useGame((state) => {
    const nodes = gameNodes(state.tree);
    return nodes.findIndex((node) => node.id === state.currentId);
  });

  useEffect(() => {
    if (route.page === 'analysis' && ply >= 0) showInAddress(recordId, ply);
     
  }, [recordId, ply, route.page]);

  useEffect(() => {
    if (route.page !== 'analysis' || !route.gameId || route.gameId === useGame.getState().info.recordId) return;
    const { gameId, ply: wanted } = route;
    void library.get(gameId).then((record) => {
      if (record && useGame.getState().info.recordId !== null) useGame.getState().openRecord(record, { ply: wanted ?? 0 });
    });
  }, [route]);
}

/** PGN files can be dropped anywhere on the page, also while a dialog is open. */
function useFileDrop(): void {
  const open = useDialogs((state) => state.open);
  useEffect(() => {
    const allow = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes('Files')) event.preventDefault();
    };
    const take = (event: DragEvent) => {
      const files = [...(event.dataTransfer?.files ?? [])];
      if (files.length === 0) return;
      event.preventDefault();
      open('import', files);
    };
    window.addEventListener('dragover', allow);
    window.addEventListener('drop', take);
    return () => {
      window.removeEventListener('dragover', allow);
      window.removeEventListener('drop', take);
    };
  }, [open]);
}
