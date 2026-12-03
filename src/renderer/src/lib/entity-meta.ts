import { BookMarked, Gem, MapPin, PawPrint, Shapes, User, Users, type LucideIcon } from 'lucide-react'
import type { Entity, EntityType, RelationCategory } from '@shared/types'

export interface EntityTypeInfo {
  value: EntityType
  label: string
  plural: string
  icon: LucideIcon
}

export const ENTITY_TYPES: EntityTypeInfo[] = [
  { value: 'character', label: 'Personagem', plural: 'Personagens', icon: User },
  { value: 'creature', label: 'Criatura', plural: 'Criaturas', icon: PawPrint },
  { value: 'location', label: 'Local', plural: 'Locais', icon: MapPin },
  { value: 'faction', label: 'Facção', plural: 'Facções', icon: Users },
  { value: 'item', label: 'Item', plural: 'Itens', icon: Gem },
  { value: 'concept', label: 'Conceito', plural: 'Conceitos', icon: BookMarked },
  { value: 'custom', label: 'Outro', plural: 'Outros', icon: Shapes }
]

export const typeInfo = (type: EntityType): EntityTypeInfo => ENTITY_TYPES.find((t) => t.value === type) ?? ENTITY_TYPES[6]

export const RELATION_CATEGORIES: Array<{ value: RelationCategory; label: string }> = [
  { value: 'social', label: 'Social' },
  { value: 'family', label: 'Família' },
  { value: 'spatial', label: 'Espacial' },
  { value: 'causal', label: 'Causal' }
]

export const categoryLabel = (c: RelationCategory): string => RELATION_CATEGORIES.find((x) => x.value === c)?.label ?? c

export const RELATION_SUGGESTIONS: Record<RelationCategory, string[]> = {
  social: ['aliado de', 'inimigo de', 'rival de', 'mentor de', 'membro de', 'serve a', 'lidera'],
  family: ['pai de', 'mãe de', 'filho(a) de', 'irmão(ã) de', 'cônjuge de', 'herdeiro de'],
  spatial: ['localizado em', 'fica perto de', 'governa', 'habita', 'contém'],
  causal: ['causou', 'causado por', 'criou', 'destruiu', 'descende de']
}

export const ENTITY_COLORS = ['#b385ff', '#4cc9f0', '#f4a261', '#ef476f', '#06d6a0', '#ffd166', '#8d99ae', '#f78fb3']

/** Length-preserving fold: lowercase and strip accents. */
export const fold = (s: string): string => s.replace(/[\u00C0-\u024F]/g, (ch) => ch.normalize('NFD')[0]).toLowerCase()

export function entitySearchText(e: Entity): string {
  return fold([e.name, ...e.aliases, ...e.tags, e.summary, typeInfo(e.type).label].join(' '))
}

/** Every token of the query must appear somewhere in the entity's searchable text. */
export function matchesQuery(haystackFolded: string, query: string): boolean {
  const tokens = fold(query).split(/\s+/).filter(Boolean)
  return tokens.every((t) => haystackFolded.includes(t))
}

export function previewOf(markdown: string): string {
  return markdown
    .replace(/\[@([^\]]*)\]\(entity:[a-f0-9-]{36}\)/g, '@$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^>\s?\[![\w-]+\][^\n]*/gm, '')
    .replace(/[#>*_`~]|^\s*[-+]\s+(\[[ xX]\]\s+)?/gm, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 160)
}
