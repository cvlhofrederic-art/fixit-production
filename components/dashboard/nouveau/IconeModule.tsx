import {
  Banknote, BookOpen, Bot, Boxes, Calculator, CalendarDays, Camera, ChartColumn, ChartGantt, CircleHelp, ClipboardList,
  Clock, CloudSun, Contact, FilePenLine, FileSpreadsheet, FileText, FolderOpen, Gauge, Gift, Globe, Handshake, HardHat,
  Images, Landmark, LayoutGrid, Library, Lock, LogOut, Megaphone, MessagesSquare, Package, Puzzle, ReceiptEuro, ReceiptText,
  Ruler, Scale, Settings, Shield, ShieldCheck, ShoppingCart, SquareKanban, Sparkles, Store, Timer, TrendingUp, Truck,
  UserCog, UserSearch, Users, Wrench, type LucideIcon,
} from 'lucide-react'

/**
 * Icône de chaque module dans le nouveau design (icônes Lucide, comme la maquette « Vitfix Pro Painel ») ; le design
 * Rétro garde ses émojis. Un module sans icône attitrée prend une grille.
 */
export const ICONES_MODULES: Readonly<Record<string, LucideIcon>> = {
  // Agents IA
  agent_fixy: Bot,
  agent_max: HardHat,
  agent_lea: Calculator,
  agent_alfredo: Scale,
  agent_tempo: CloudSun,
  // Pilotage
  home: Gauge,
  gestion_comptes: UserCog,
  stats: ChartColumn,
  revenus: Banknote,
  motifs: Wrench,
  prestations: Wrench,
  // Chantiers
  chantiers: Landmark,
  chantiers_v22: Landmark,
  gantt: ChartGantt,
  equipes: Users,
  pointage: Clock,
  outillage: Truck,
  estimation_materiaux: Boxes,
  dictionnaire_materiaux: BookOpen,
  calendar: CalendarDays,
  meteo: CloudSun,
  photos_chantier: Camera,
  rapports: ClipboardList,
  // Commercial
  pipeline: SquareKanban,
  devis: FileText,
  dpgf: FileSpreadsheet,
  marches: Megaphone,
  // Facturation
  factures: ReceiptText,
  situations: Ruler,
  garanties: Lock,
  // Sous-traitance et achats
  sous_traitance: Handshake,
  sous_traitance_offres: UserSearch,
  rfq_btp: ShoppingCart,
  materiaux: Package,
  marketplace_btp: Store,
  // Finances
  compta_btp: Sparkles,
  rentabilite: TrendingUp,
  comptabilite: Calculator,
  contas: ReceiptEuro,
  // Communication
  messages: MessagesSquare,
  clients: Contact,
  portail_client: Globe,
  // Administration
  wallet: ShieldCheck,
  seguros: Shield,
  contrats: FilePenLine,
  bibliotheque: Library,
  horaires: Timer,
  // Vitrine
  portfolio: Images,
  parrainage: Gift,
  // Compte
  settings: Settings,
  espace_salarie: FolderOpen,
  modules: Puzzle,
  help: CircleHelp,
  deconnexion: LogOut,
}

export function IconeModule({ id, className }: Readonly<{ id: string; className?: string }>) {
  const Icone = ICONES_MODULES[id] ?? LayoutGrid
  return <Icone className={className ?? 'dn-i'} aria-hidden="true" focusable="false" />
}
