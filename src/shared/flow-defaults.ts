import type { ScenePaletteEntry } from './types'

/** Eight semantic scene colors; labels and colors are editable per flow. */
export const DEFAULT_PALETTE: ScenePaletteEntry[] = [
  { id: 'combat', label: 'Combate', color: '#ef476f' },
  { id: 'investigation', label: 'Investigação', color: '#4cc9f0' },
  { id: 'social', label: 'Social', color: '#ffd166' },
  { id: 'exploration', label: 'Exploração', color: '#06d6a0' },
  { id: 'climax', label: 'Clímax', color: '#f78fb3' },
  { id: 'mystery', label: 'Mistério', color: '#b385ff' },
  { id: 'rest', label: 'Descanso', color: '#4d9de0' },
  { id: 'transition', label: 'Transição', color: '#8d99ae' }
]
