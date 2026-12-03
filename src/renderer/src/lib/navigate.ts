import type { DocKind, JournalKind } from '@shared/types'
import { useApp } from '@renderer/store/app-store'
import { useAtlas } from '@renderer/store/atlas-store'
import { useChronos } from '@renderer/store/chronos-store'
import { useFlow } from '@renderer/store/flow-store'
import { useGenealogy } from '@renderer/store/genealogy-store'
import { useSheets } from '@renderer/store/sheets-store'
import { useVtt } from '@renderer/store/vtt-store'
import { useWorld } from '@renderer/store/world-store'

/** Opens any indexed document (backlinks, global search) in its own module. */
export function openDoc(kind: DocKind, id: string, journalKind?: JournalKind): void {
  const go = useApp.getState().go
  switch (kind) {
    case 'entity':
      useWorld.getState().openEntity(id)
      return
    case 'journal':
      useWorld.getState().selectDoc(journalKind ?? 'session', id)
      go(journalKind === 'idea' ? 'ideas' : 'journal')
      return
    case 'flow':
      void useFlow.getState().openFlow(id)
      go('flow')
      return
    case 'map':
      void useAtlas.getState().openMap(id)
      go('cartography')
      return
    case 'event':
      useChronos.getState().focusEvent(id)
      go('chronos')
      return
    case 'tree':
      void useGenealogy.getState().openTree(id)
      go('genealogy')
      return
    case 'vtt':
      void useVtt.getState().openScene(id)
      go('vtt')
      return
    case 'sheet': {
      const s = useSheets.getState()
      const category = s.index.find((m) => m.id === id)?.category ?? 'character'
      s.open(id, category)
      go(category === 'creature' ? 'bestiary' : 'sheets')
    }
  }
}

export const DOC_KIND_LABEL: Record<DocKind, string> = {
  entity: 'Wiki',
  journal: 'Diário',
  flow: 'Fluxo',
  map: 'Mapa',
  event: 'Cronos',
  tree: 'Genealogia',
  sheet: 'Ficha',
  vtt: 'Mesa virtual'
}
