/** Shared visual palette for the light blueprint world and vector hazards. */
export const COLORS = {
  ink: '#0a101d',
  inkSoft: '#334155',
  slate: '#64748b',
  muted: '#94a3b8',
  line: '#c3cedb',
  paper: '#f4f7fa',
  solidTop: '#1e293b',
  solidBottom: '#0b1220',
  solidEdge: '#0f172a',
  solidHighlight: '#475569',
  crimson: '#ef2d56',
  crimsonDeep: '#a8123a',
  yellow: '#ffd43b',
  yellowDeep: '#e0a800',
  emerald: '#10b981',
  emeraldDeep: '#047857',
  cyan: '#06b6d4',
  cyanDeep: '#0e7490',
  amber: '#f59e0b',
  white: '#ffffff',
  dust: '#7c8aa0',
} as const;

export type PaletteColor = (typeof COLORS)[keyof typeof COLORS];
