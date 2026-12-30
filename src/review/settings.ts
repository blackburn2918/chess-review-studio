export type Strength = 'quick' | 'standard' | 'deep' | 'maximum' | 'custom';

export interface SearchDepth {
  depth: number;
  /** Upper limit per position, so that a few wild positions cannot take most of the time. */
  nodes: number;
}

export interface ReviewSettings extends SearchDepth {
  /** Lines per position. Two are needed to tell whether a move was the only good one. */
  multiPv: number;
}

export const STRENGTHS: Record<Exclude<Strength, 'custom'>, SearchDepth & { label: string }> = {
  quick: { label: 'Quick', depth: 12, nodes: 1_500_000 },
  standard: { label: 'Standard', depth: 16, nodes: 6_000_000 },
  deep: { label: 'Deep', depth: 20, nodes: 25_000_000 },
  maximum: { label: 'Maximum', depth: 24, nodes: 100_000_000 },
};

/** Second looks go this much deeper than the first pass. */
export const SECOND_LOOK_DEPTH = 4;
const SECOND_LOOK_NODES = 3;

export const secondLook = ({ depth, nodes }: SearchDepth): SearchDepth => ({
  depth: depth + SECOND_LOOK_DEPTH,
  nodes: nodes * SECOND_LOOK_NODES,
});
