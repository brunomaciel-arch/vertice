import {
  BookOpen,
  CalendarDays,
  Dices,
  FolderOpen,
  Grid3x3,
  HardDrive,
  Hourglass,
  LayoutDashboard,
  Lightbulb,
  Map as MapIcon,
  Network,
  NotebookPen,
  ScrollText,
  Share2,
  Skull,
  Workflow,
  type LucideIcon
} from 'lucide-react'
import type { View } from '@renderer/store/app-store'

export interface NavItem {
  id: string
  label: string
  description: string
  icon: LucideIcon
  view: View
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Mundo',
    items: [
      { id: 'home', label: 'Painel do mundo', description: 'Resumo e atalhos do mundo aberto.', icon: LayoutDashboard, view: 'world-home' },
      { id: 'wiki', label: 'Wiki', description: 'Personagens, locais, facções, itens e conceitos com @menções e backlinks.', icon: BookOpen, view: 'wiki' },
      { id: 'graph', label: 'Grafo', description: 'Todas as entidades e conexões, com busca de pontas soltas.', icon: Share2, view: 'graph' },
      { id: 'genealogy', label: 'Genealogia', description: 'Casas, clãs e linhagens em um canvas hierárquico.', icon: Network, view: 'genealogy' },
      { id: 'cartography', label: 'Cartografia', description: 'Mapas com pinos, regiões, rotas e escala própria.', icon: MapIcon, view: 'cartography' },
      { id: 'chronos', label: 'Cronos', description: 'Linha do tempo com várias trilhas, eras e eventos.', icon: Hourglass, view: 'chronos' },
      { id: 'calendar', label: 'Calendário', description: 'Calendários fictícios com luas, estações e feriados.', icon: CalendarDays, view: 'calendar' }
    ]
  },
  {
    label: 'Campanha',
    items: [
      { id: 'flow', label: 'Fluxo de Campanha', description: 'Canvas de cenas, testes e escolhas com modo execução ao vivo.', icon: Workflow, view: 'flow' },
      { id: 'ideas', label: 'Ideias', description: 'Caixa de ideias com conversão em 1 clique para Wiki ou Fluxo.', icon: Lightbulb, view: 'ideas' },
      { id: 'journal', label: 'Diário de sessão', description: 'Registro cronológico das sessões, com @menções.', icon: NotebookPen, view: 'journal' },
      { id: 'files', label: 'Arquivos', description: 'Biblioteca visual de imagens, áudios e PDFs do mundo.', icon: FolderOpen, view: 'files' }
    ]
  },
  {
    label: 'Sistema & Mesa',
    items: [
      { id: 'sheets', label: 'Fichas', description: 'Construtor de fichas modulares com fórmulas que recalculam.', icon: ScrollText, view: 'sheets' },
      { id: 'bestiary', label: 'Bestiário', description: 'Criaturas com ficha própria e página na Wiki, prontas para a mesa.', icon: Skull, view: 'bestiary' },
      { id: 'roller', label: 'Rolador de dados', description: 'Notação completa (4d10kh2, pools) com histórico.', icon: Dices, view: 'roller' },
      { id: 'vtt', label: 'Mesa virtual', description: 'Mapas táticos, névoa, luz e segunda tela para os jogadores.', icon: Grid3x3, view: 'vtt' }
    ]
  },
  {
    label: 'Backup',
    items: [
      { id: 'storage', label: 'Backup e armazenamento', description: 'Uso de disco, exportar/importar .zip e arquivos órfãos.', icon: HardDrive, view: 'storage' }
    ]
  }
]
