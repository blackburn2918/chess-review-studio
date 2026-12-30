import { useAnalysis } from './state/analysis';
import { useGame } from './state/game';
import { library, useLibrary } from './state/library';
import { useLive } from './state/live';
import { requestReview, useReviews } from './state/reviews';
import { useSettings } from './state/settings';

/** Handles for trying things out in the browser console. Only loaded by the development server. */
Object.assign(window, { studio: { useGame, useLibrary, library, useLive, useReviews, requestReview, useSettings, useAnalysis } });
