import { useEffect } from 'react'
import { ImagePickerDialog } from '@renderer/components/ImagePicker'
import { NewEntityDialog } from '@renderer/components/entity/NewEntityDialog'
import { Sidebar } from '@renderer/components/Sidebar'
import { Topbar } from '@renderer/components/Topbar'
import { CalendarView } from '@renderer/views/CalendarView'
import { CartographyView } from '@renderer/views/CartographyView'
import { ChronosView } from '@renderer/views/ChronosView'
import { FilesView } from '@renderer/views/FilesView'
import { GenealogyView } from '@renderer/views/GenealogyView'
import { GraphView } from '@renderer/views/GraphView'
import { BestiaryView } from '@renderer/views/BestiaryView'
import { RollerView } from '@renderer/views/RollerView'
import { SheetsView } from '@renderer/views/SheetsView'
import { VttView } from '@renderer/views/VttView'
import { FlowView } from '@renderer/views/FlowView'
import { IdeasView } from '@renderer/views/IdeasView'
import { JournalView } from '@renderer/views/JournalView'
import { StorageView } from '@renderer/views/StorageView'
import { WikiView } from '@renderer/views/WikiView'
import { WorldHome } from '@renderer/views/WorldHome'
import { WorldsDashboard } from '@renderer/views/WorldsDashboard'
import { useApp } from '@renderer/store/app-store'
import { useAtlas } from '@renderer/store/atlas-store'
import { useCalendar } from '@renderer/store/calendar-store'
import { useChronos } from '@renderer/store/chronos-store'
import { useGenealogy } from '@renderer/store/genealogy-store'
import { useRolls } from '@renderer/store/roll-store'
import { useTable } from '@renderer/store/table-store'
import { useSheets } from '@renderer/store/sheets-store'
import { useVtt } from '@renderer/store/vtt-store'
import '@renderer/lib/vtt-sync'
import { useFlow } from '@renderer/store/flow-store'
import { useWorld } from '@renderer/store/world-store'

export function Shell(): JSX.Element {
  const view = useApp((s) => s.view)
  const currentWorldId = useApp((s) => s.currentWorldId)

  // On narrow windows the sidebar collapses to icons so the editors keep enough room.
  useEffect(() => {
    const query = window.matchMedia('(max-width: 1279px)')
    useApp.getState().setSidebarCollapsed(query.matches)
    const onChange = (e: MediaQueryListEvent): void => useApp.getState().setSidebarCollapsed(e.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  // Entities and journal documents of the open world live in their own store.
  useEffect(() => {
    if (currentWorldId) {
      void useWorld.getState().loadWorld(currentWorldId)
      void useFlow.getState().loadIndex(currentWorldId)
      void useCalendar.getState().load(currentWorldId)
      void useChronos.getState().load(currentWorldId)
      void useAtlas.getState().loadIndex(currentWorldId)
      void useGenealogy.getState().loadIndex(currentWorldId)
      void useSheets.getState().loadIndex(currentWorldId)
      void useRolls.getState().load(currentWorldId)
      void useVtt.getState().loadIndex(currentWorldId)
      void useTable.getState().load(currentWorldId)
    } else {
      useWorld.getState().reset()
      useFlow.getState().reset()
      useCalendar.getState().reset()
      useChronos.getState().reset()
      useAtlas.getState().reset()
      useGenealogy.getState().reset()
      useSheets.getState().reset()
      useRolls.getState().reset()
      useVtt.getState().reset()
      useTable.getState().reset()
    }
  }, [currentWorldId])

  return (
    <div className="flex h-full">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className={view === 'world-home' || view === 'worlds' || view === 'storage' ? 'min-h-0 flex-1 overflow-y-auto' : 'min-h-0 flex-1 overflow-hidden'}>
          {view === 'worlds' && <WorldsDashboard />}
          {view === 'world-home' && currentWorldId && <WorldHome key={currentWorldId} />}
          {view === 'storage' && currentWorldId && <StorageView key={currentWorldId} />}
          {view === 'wiki' && currentWorldId && <WikiView key={currentWorldId} />}
          {view === 'ideas' && currentWorldId && <IdeasView key={currentWorldId} />}
          {view === 'journal' && currentWorldId && <JournalView key={currentWorldId} />}
          {view === 'files' && currentWorldId && <FilesView key={currentWorldId} />}
          {view === 'flow' && currentWorldId && <FlowView key={currentWorldId} />}
          {view === 'graph' && currentWorldId && <GraphView key={currentWorldId} />}
          {view === 'genealogy' && currentWorldId && <GenealogyView key={currentWorldId} />}
          {view === 'cartography' && currentWorldId && <CartographyView key={currentWorldId} />}
          {view === 'chronos' && currentWorldId && <ChronosView key={currentWorldId} />}
          {view === 'calendar' && currentWorldId && <CalendarView key={currentWorldId} />}
          {view === 'sheets' && currentWorldId && <SheetsView key={currentWorldId} />}
          {view === 'bestiary' && currentWorldId && <BestiaryView key={currentWorldId} />}
          {view === 'roller' && currentWorldId && <RollerView key={currentWorldId} />}
          {view === 'vtt' && currentWorldId && <VttView key={currentWorldId} />}
        </main>
        <NewEntityDialog />
        <ImagePickerDialog />
      </div>
    </div>
  )
}
