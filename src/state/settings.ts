import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { DEFAULT_CLASSIFICATION, sanitizeConfig, type ClassificationConfig } from '@/classification/config';
import { STRENGTHS, type ReviewSettings, type Strength } from '@/review/settings';
import { isHandheld } from './device';

export type ThemeChoice = 'system' | 'dark' | 'light';
export type BoardTheme = 'sage' | 'walnut' | 'slate' | 'graphite';
export type AnimationSpeed = 'off' | 'fast' | 'normal' | 'slow';
export type EffectLevel = 'full' | 'subtle' | 'off';

export interface EngineSettings {
  /** `full`: the official networks. `lite`: a 7 MB network for devices with little memory; weaker. */
  net: 'full' | 'lite';
  /** Threads for the live board. 0 chooses from the number of processor cores. */
  threads: number;
  hashMb: number;
}

export interface LiveSettings {
  enabled: boolean;
  /** 0 keeps searching until the position changes. */
  depth: number;
  /** The longest search for one position. 0 is no limit. Without a depth to reach it is not used. */
  seconds: number;
  lines: number;
  /** Draw the engine's first choice on the board. */
  arrow: boolean;
}

export interface ReviewPreferences {
  strength: Strength;
  /** Used by the `custom` strength. */
  depth: number;
  lines: number;
  /** Engines that work side by side. 0 chooses from the machine. */
  engines: number;
  /** Start a review as soon as a game is opened for the first time. */
  auto: boolean;
}

export interface Settings {
  theme: ThemeChoice;
  boardTheme: BoardTheme;
  coordinates: boolean;
  showLegal: boolean;
  animation: AnimationSpeed;
  effects: EffectLevel;
  sound: boolean;
  volume: number;
  /** Width of the board in pixels, or null to fit the window. */
  boardSize: number | null;
  engine: EngineSettings;
  live: LiveSettings;
  review: ReviewPreferences;
  classification: ClassificationConfig;
  /** Names the user plays under. They are only used on this computer, to find the user's own games. */
  names: string[];
  chessComName: string;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'dark',
  boardTheme: 'sage',
  coordinates: true,
  showLegal: true,
  animation: 'normal',
  effects: 'full',
  sound: true,
  volume: 0.7,
  boardSize: null,
  // On a phone the full engine may be more than a page is allowed to load. It can still be chosen.
  engine: isHandheld() ? { net: 'lite', threads: 0, hashMb: 32 } : { net: 'full', threads: 0, hashMb: 128 },
  live: { enabled: true, depth: 24, seconds: 60, lines: 3, arrow: true },
  review: { strength: 'standard', depth: 18, lines: 3, engines: 0, auto: true },
  classification: DEFAULT_CLASSIFICATION,
  names: [],
  chessComName: '',
};

export const ANIMATION_MS: Record<AnimationSpeed, number> = { off: 0, fast: 120, normal: 210, slow: 380 };

/** Nodes per position for a custom depth, on the same scale as the presets. */
const customNodes = (depth: number) => Math.min(400_000_000, Math.round(6_000_000 * 1.42 ** (depth - 16)));

export function reviewSettings({ strength, depth, lines }: ReviewPreferences): ReviewSettings {
  if (strength === 'custom') return { depth, nodes: customNodes(depth), multiPv: lines };
  const preset = STRENGTHS[strength];
  return { depth: preset.depth, nodes: preset.nodes, multiPv: lines };
}

/**
 * All limits are saved, so a default that has changed since then has to be replaced here. A limit that was chosen
 * on purpose stays. Version 2 let a Brilliant move lose 0.02, and version 3 asked for a gap of 0.15 for a Great one.
 */
function withNewLimits(saved: Partial<Settings>, version: number): Partial<Settings> {
  if (!saved.classification) return saved;
  const classification = { ...saved.classification };
  if (version < 3 && classification.brilliantMaxLoss === 0.02) classification.brilliantMaxLoss = DEFAULT_CLASSIFICATION.brilliantMaxLoss;
  if (version < 4 && classification.greatMinGap === 0.15) classification.greatMinGap = DEFAULT_CLASSIFICATION.greatMinGap;
  return { ...saved, classification };
}

type Group = 'engine' | 'live' | 'review';

interface SettingsStore extends Settings {
  update: (change: Partial<Settings>) => void;
  /** Changes some values inside one group and leaves the others alone. */
  updateGroup: <K extends Group>(group: K, change: Partial<Settings[K]>) => void;
  updateClassification: (change: Partial<ClassificationConfig>) => void;
  reset: () => void;
}

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...DEFAULT_SETTINGS,
      update: (change) => set(change),
      updateGroup: (group, change) => set((state) => ({ [group]: { ...state[group], ...change } }) as Partial<Settings>),
      updateClassification: (change) => set((state) => ({ classification: sanitizeConfig({ ...state.classification, ...change }) })),
      // Names are data rather than preferences, so a reset keeps them.
      reset: () => set(({ names, chessComName }) => ({ ...DEFAULT_SETTINGS, names, chessComName })),
    }),
    {
      name: 'crs-settings',
      version: 4,
      migrate: (saved, version) => (version === 2 || version === 3 ? withNewLimits(saved as Partial<Settings>, version) : DEFAULT_SETTINGS),
      partialize: ({ update: _update, updateGroup: _updateGroup, updateClassification: _updateClassification, reset: _reset, ...settings }) => settings,
      // Settings added in a later version get their default instead of being undefined.
      merge: (saved, current) => {
        const old = (saved ?? {}) as Partial<Settings>;
        return {
          ...current,
          ...old,
          engine: { ...current.engine, ...old.engine },
          live: { ...current.live, ...old.live },
          review: { ...current.review, ...old.review },
          classification: sanitizeConfig(old.classification ?? {}),
        };
      },
    },
  ),
);
