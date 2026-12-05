import { Axe, Box, Coins, FlaskConical, Gem, Key, Package, ScrollText, Shield, Skull, Sword, type LucideProps } from 'lucide-react'
import type { VttObjectIcon } from '@shared/types'

/* Bow and pistol are not in the icon set: drawn here in the same style (24×24, 2px round strokes). */
function Bow(props: LucideProps): JSX.Element {
  const { size = 24, strokeWidth = 2, ...rest } = props
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d="M5 3c8 2 14 8 16 16" />
      <path d="M5 3 21 19" strokeDasharray="1 2.5" />
      <path d="M3 21 14 10" />
      <path d="M14 10h-4M14 10v4" />
      <path d="M3 21l2-.5M3 21l.5-2" />
    </svg>
  )
}

function Pistol(props: LucideProps): JSX.Element {
  const { size = 24, strokeWidth = 2, ...rest } = props
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" {...rest}>
      <path d="M3 7h17l1 3H11l-1.5 2H8l-2 7H3l1.5-7L3 10Z" />
      <path d="M11 10v2.5a1.5 1.5 0 0 1-1.5 1.5H9" />
      <path d="M18 7V5" />
    </svg>
  )
}

export const OBJECT_ICON_LIST: Array<{ id: VttObjectIcon; label: string; Icon: React.ComponentType<LucideProps> }> = [
  { id: 'sword', label: 'Espada / lâmina', Icon: Sword },
  { id: 'axe', label: 'Machado', Icon: Axe },
  { id: 'bow', label: 'Arco', Icon: Bow },
  { id: 'gun', label: 'Arma de fogo', Icon: Pistol },
  { id: 'shield', label: 'Escudo / armadura', Icon: Shield },
  { id: 'potion', label: 'Poção', Icon: FlaskConical },
  { id: 'key', label: 'Chave', Icon: Key },
  { id: 'chest', label: 'Baú', Icon: Package },
  { id: 'coins', label: 'Moedas', Icon: Coins },
  { id: 'scroll', label: 'Pergaminho', Icon: ScrollText },
  { id: 'gem', label: 'Gema', Icon: Gem },
  { id: 'skull', label: 'Restos', Icon: Skull },
  { id: 'box', label: 'Objeto', Icon: Box }
]

export function ObjectGlyph({ icon, ...props }: { icon: VttObjectIcon } & LucideProps): JSX.Element {
  const entry = OBJECT_ICON_LIST.find((o) => o.id === icon) ?? OBJECT_ICON_LIST[OBJECT_ICON_LIST.length - 1]
  const Icon = entry.Icon
  return <Icon {...props} />
}
