'use client'

import './dashboard-v5.css'
import './dashboard-v5-overrides.css'
// Nouveau design (maquette « Vitfix Pro Painel », 06/12/2026) : n'agit que sous la classe dn-app de la racine.
import './design-nouveau.css'
// Menu et barre du haut du design final (23/12/2026) : n'agit que sous la classe dn-final.
import './coquille-finale.css'
import { useState, useEffect, useMemo, useCallback, useRef, Suspense } from 'react'
import { flushSync } from 'react-dom'
import { useRouter, useSearchParams } from 'next/navigation'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { supabase } from '@/lib/supabase'
import { lireSessionSure } from '@/lib/auth/session-navigateur'
import { absencesDetaillees, fusionnerAbsences, lireAbsencesArtisan } from '@/lib/absences-artisan'
import { fetchAllBookings } from '@/lib/bookings-fetch'
import { signalerReservationNonCreee } from '@/lib/agenda/statut-reservation'
import { useTranslation } from '@/lib/i18n/context'
import { SectionErrorBoundary } from '@/components/common/SectionErrorBoundary'
import { useDashboardMessaging } from '@/hooks/useDashboardMessaging'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { useModuleCategories } from '@/hooks/useModuleCategories'
import { useDesignDeLEcran } from '@/hooks/useDesignPro'
import { definirCompteDesignPro, espaceDuDesign, lireDesignPro } from '@/lib/design-pro/preference'
import { executerActionRapide, libelleDuRole, sectionDuModuleSelonLeRole, useMenuNouveau } from '@/components/dashboard/nouveau/useMenuNouveau'
import { groupeDeLaSection, type CreationDemandee, type IdActionRapide } from '@/components/dashboard/nouveau/menu-nouveau'
import { estUnEcranFinal } from '@/components/dashboard/final/ecrans'
import type { BookingBasic, DevisFactureData, ServiceBasic } from '@/lib/devis-types'
import { nomDeLaPersonne, nomDeModuleFinal, personneEtRole } from '@/components/dashboard/final/noms-menu'
// Chargée avec la page, pas au premier clic : après un déploiement, un onglet ancien ne trouverait plus son code et
// rechargerait la page au lieu de demander confirmation.
import FenetreDeconnexion from '@/components/dashboard/nouveau/FenetreDeconnexion'
import FilAriane from '@/components/dashboard/nouveau/FilAriane'
import { prefetchBTPTables } from '@/lib/hooks/use-btp-data'
import { OrgRoleProvider } from '@/lib/hooks/useOrgRoleContext'
import { avoirsEmisHorsBase, fetchDocumentsFromSupabase, fusionnerDocumentsDeLaBase, renvoyerAvoirsHorsBase } from '@/lib/document-sync'
import { lireDocumentsSociete, lireTitulaireSociete } from '@/lib/documents/societe-client'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { dateDuJourLocale } from '@/lib/documents/date-paiement'
import { estFicheEnTeteSeulement, estSousCompteSociete, idFicheDocuments } from '@/lib/documents/identite-documents'
import { dedupeDocsByIdentity, optionsFusionPourRole, stableDocId } from '@/lib/devis-utils'
import { seedDemoLocalStorage } from '@/lib/seed-demo-localStorage'
import { usePermissions } from '@/hooks/usePermissions'
import { useNotifications } from '@/hooks/useNotifications'
import { useServices, useAbsences, useAvailability, useCalendar, useSettings, useBookings } from '@/hooks/dashboard'
import { getPriceRangeLabel, getPricingUnit, getCleanDescription } from '@/lib/service-utils'
import type { Artisan, Service, Booking, Notification, ChatMessage } from '@/lib/types'
import type { User } from '@supabase/supabase-js'
import { toast } from 'sonner'
import { notificationOuvreMessagerie } from '@/lib/messagerie-pro'
import { FicheSocieteIndisponible, messageFicheSocieteAbsente, prevenirFicheSocieteAbsente } from '@/components/dashboard/btp/FicheSocieteIndisponible'
import { sectionOuverteAuCompte, SECTIONS_DES_SOUS_COMPTES, SECTIONS_SOCIETE_BTP } from '@/lib/btp/sections-tableau-de-bord'
import { compterNouveauxDocuments } from '@/components/dashboard/btp/espace-salarie/api-documents'
import { agentDeLaSection } from '@/lib/btp/agents/agents'
import { AVATARS_AGENTS_BTP } from '@/lib/btp/agents/avatars'
import { estRoleDeTerrain, peutModifierFicheDeMonProfil } from '@/lib/permissions'
import { FiletSocieteBtp } from '@/components/dashboard/btp/FiletSocieteBtp'
import { useArriveeSurEcran, ZONE_FOCALISABLE } from '@/components/dashboard/final/commun/arrivee'
import { quitterLEcran } from '@/components/dashboard/final/commun/sortieGardee'
import { useLectureDocuments } from '@/hooks/dashboard/useLectureDocuments'
import { useLectureHoraires } from '@/hooks/dashboard/useLectureHoraires'
import { useLectureReservations } from '@/hooks/dashboard/useLectureReservations'
import { documentsDuNavigateur } from '@/lib/documents/relecture-documents'
import { annulerAlertesProgrammees } from '@/lib/btp/alerte-meteo-telephone'
import { langueDocumentsBtp } from '@/lib/btp/langue-documents'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { notesOrdreDeMission } from '@/lib/btp/notes-ordre-de-mission'
import { lignePreremplie, prerempliDepuisClient, preremplissageSociete, prestationPourMotif, uniteDuCatalogue, type ClientPourDevis } from '@/lib/devis-prerempli'
import { localeTva, tauxTvaParDefaut } from '@/lib/tva-calculator'
import { annulerNotification } from '@/lib/notifications'
import { annulerRappelsTelephone } from '@/lib/btp/rappels-agenda'
import { SELECT_PROPRE_FICHE } from '@/lib/fiche-publique'
import { prestationAuPrixClient } from '@/lib/prix-client'
// Menu de la conciergerie et du gestionnaire (coquille V22), chargé avec la page comme le menu qu'il remplace.
import V22Sidebar from '@/components/dashboard/V22Sidebar'
import { estRoleV22 } from '@/components/dashboard/menu-pro/menu-v22'

// Section loading spinner — shown while JS chunks load
const SectionLoader = () => (
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 200 }}>
    <div style={{ width: 24, height: 24, border: '3px solid #E0E0E0', borderTopColor: 'var(--tv-primary-border, #FFC107)', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
  </div>
)

// dynamic() WITHOUT ssr:false — code-splits without creating Suspense boundaries
// ssr:false was causing React hydration error #419 that broke all button handlers
// webpackPrefetch: true on high-priority sections — browser downloads them during idle time
const HomeSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/HomeSection'), { loading: SectionLoader })
const CalendarSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/CalendarSection'), { loading: SectionLoader })
const HorairesSection = dynamic(() => import('@/components/dashboard/HorairesSection'), { loading: SectionLoader })
const MotifsSection = dynamic(() => import('@/components/dashboard/MotifsSection'), { loading: SectionLoader })
const DevisSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/DevisSection'), { loading: SectionLoader })
const FacturesSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/FacturesSection'), { loading: SectionLoader })
const StatsRevenusSection = dynamic(() => import('@/components/dashboard/StatsRevenusSection'), { loading: SectionLoader })
const SettingsSection = dynamic(() => import('@/components/dashboard/SettingsSection'), { loading: SectionLoader })
const CarteDesign = dynamic(() => import('@/components/dashboard/CarteDesign'), { ssr: false })

const ComptabiliteSection = dynamic(() => import('@/components/dashboard/ComptabiliteSection'), { loading: SectionLoader })
const MateriauxSection = dynamic(() => import('@/components/dashboard/MateriauxSection'), { loading: SectionLoader })
const EstimationMateriauxSection = dynamic(() => import('@/components/dashboard/EstimationMateriauxSection'), { loading: SectionLoader })
const DictionnaireMateriauxSection = dynamic(() => import('@/components/dashboard/DictionnaireMateriauxSection'), { loading: SectionLoader })
const ClientsSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/ClientsSection'), { loading: SectionLoader })
const RapportsSection = dynamic(() => import('@/components/dashboard/RapportsSection'), { loading: SectionLoader })
const RFQSection = dynamic(() => import('@/components/dashboard/RFQSection'), { loading: SectionLoader })
const CanalProSection = dynamic(() => import('@/components/dashboard/CanalProSection'), { loading: SectionLoader })
const MessagerieArtisan = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/MessagerieArtisan'), { loading: SectionLoader })
const AiChatBot = dynamic(() => import('@/components/chat/AiChatBot'))

const WalletConformiteSection = dynamic(() => import('@/components/dashboard/WalletConformiteSection'), { loading: SectionLoader })
const CarnetDeVisiteSection = dynamic(() => import('@/components/dashboard/CarnetDeVisiteSection'), { loading: SectionLoader })
const PhotosChantierSection = dynamic(() => import('@/components/dashboard/PhotosChantierSection'), { loading: SectionLoader })
const BourseAuxMarchesSection = dynamic(() => import('@/components/marches/BourseAuxMarchesSection'), { loading: SectionLoader })
const MarketplaceProBTPSection = dynamic(() => import('@/components/dashboard/MarketplaceProBTPSection'), { loading: SectionLoader })

// V22 new sections
const ChantiersV22Section = dynamic(() => import('@/components/dashboard/ChantiersSection'), { loading: SectionLoader })
const PipelineSection = dynamic(() => import('@/components/dashboard/PipelineSection'), { loading: SectionLoader })
const BibliothequeSection = dynamic(() => import('@/components/dashboard/BibliothequeSection'), { loading: SectionLoader })
const PrestationsBTPSection = dynamic(() => import('@/components/dashboard/PrestationsBTPSection'), { loading: SectionLoader })
const ParrainageSection = dynamic(() => import('@/components/dashboard/ParrainageSection'), { loading: SectionLoader })
const AideSection = dynamic(() => import('@/components/dashboard/AideSection'), { loading: SectionLoader })
const ModulesSection = dynamic(() => import('@/components/dashboard/ModulesSection'), { loading: SectionLoader })

// BTP sections — direct imports (no barrel) for proper tree-shaking
const EquipesBTPV2 = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/EquipesBTPV2'), { loading: SectionLoader })
const ChantiersBTPSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/btp/ChantiersBTPSection').then(mod => mod.ChantiersBTPSection), { loading: SectionLoader })
const GanttSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/btp/GanttSection').then(mod => mod.GanttSection), { loading: SectionLoader })
const SituationsTravaux = dynamic(() => import('@/components/dashboard/btp/SituationsTravaux').then(mod => mod.SituationsTravaux), { loading: SectionLoader })
const RetenuesGarantieSection = dynamic(() => import('@/components/dashboard/btp/RetenuesGarantieSection').then(mod => mod.RetenuesGarantieSection), { loading: SectionLoader })
const PointageEquipesSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/btp/PointageEquipesSection').then(mod => mod.PointageEquipesSection), { loading: SectionLoader })
const SousTraitanceDC4Section = dynamic(() => import('@/components/dashboard/btp/SousTraitanceDC4Section').then(mod => mod.SousTraitanceDC4Section), { loading: SectionLoader })
const DPGFSection = dynamic(() => import('@/components/dashboard/btp/DPGFSection').then(mod => mod.DPGFSection), { loading: SectionLoader })
const PortailClientSection = dynamic(() => import('@/components/dashboard/btp/PortailClientSection'), { loading: SectionLoader })
const SousTraitanceOffresSection = dynamic(() => import('@/components/dashboard/SousTraitanceOffresSection'), { loading: SectionLoader })
const RentabiliteChantierSection = dynamic(() => import('@/components/dashboard/RentabiliteChantierSection'), { loading: SectionLoader })
const ChantiersBTPV2 = dynamic(() => import('@/components/dashboard/ChantiersBTPV2').then(mod => mod.ChantiersBTPV2), { loading: SectionLoader })
const PointageGeoSection = dynamic(() => import('@/components/dashboard/PointageGeoSection').then(mod => mod.PointageGeoSection), { loading: SectionLoader })
const OutillageSection = dynamic(() => import('@/components/dashboard/btp/OutillageSection').then(mod => mod.OutillageSection), { loading: SectionLoader })
const SegurosSection = dynamic(() => import('@/components/dashboard/btp/SegurosSection').then(mod => mod.SegurosSection), { loading: SectionLoader })
const EspaceSalarieSection = dynamic(() => import('@/components/dashboard/btp/EspaceSalarieSection'), { loading: SectionLoader })
const ComptaBTPSection = dynamic(() => import('@/components/dashboard/ComptaBTPSection').then(mod => mod.ComptaBTPSection), { loading: SectionLoader })
const ContasSection = dynamic(() => import('@/components/dashboard/btp/ContasSection'), { loading: SectionLoader })
const AgentsIaBtp = dynamic(() => import('@/components/dashboard/btp/agents-ia/AgentsIaBtp'), { loading: SectionLoader })
const CompteUtilisateursSection = dynamic(() => import(/* webpackPrefetch: true */ '@/components/dashboard/CompteUtilisateursSection'), { loading: SectionLoader })
const MeteoChantierSection = dynamic(() => import('@/components/dashboard/btp/MeteoChantierSection').then(mod => mod.MeteoChantierSection), { loading: SectionLoader })
// Alerte météo de la veille sur le téléphone (appli seulement, 26/11/2026) : n'affiche rien.
const AlertesMeteoTelephone = dynamic(() => import('@/components/dashboard/btp/AlertesMeteoTelephone'), { ssr: false })
// Agenda de la société BTP (29/11/2026) : plusieurs agendas, réunions et rendez-vous typés, chantiers, chronogramme.
const AgendaBtpSection = dynamic(() => import('@/components/dashboard/btp/agenda/AgendaBtpSection'), { loading: SectionLoader })
// Design final de la société BTP (23/12/2026), écran par écran : un écran pas encore refait garde celui d'avant.
// `ssr: false` tient leur code hors du Worker, dont la taille est limitée. Sans le risque #419 dit plus haut : le design
// final ne s'active qu'une fois le compte connu, dans le navigateur ; le serveur ne rend jamais ces écrans.
const TableauDeBordFinal = dynamic(() => import('@/components/dashboard/final/tableau-de-bord/TableauDeBordFinal'), { ssr: false, loading: SectionLoader })
const ChantiersFinal = dynamic(() => import('@/components/dashboard/final/chantiers/ChantiersFinal'), { ssr: false, loading: SectionLoader })
const BolsaFinal = dynamic(() => import('@/components/dashboard/final/bolsa/BolsaFinal'), { ssr: false, loading: SectionLoader })
const RecrutarFinal = dynamic(() => import('@/components/dashboard/final/recrutar/RecrutarFinal'), { ssr: false, loading: SectionLoader })
const AjudaFinal = dynamic(() => import('@/components/dashboard/final/ajuda/AjudaFinal'), { ssr: false, loading: SectionLoader })
const DicionarioFinal = dynamic(() => import('@/components/dashboard/final/dicionario/DicionarioFinal'), { ssr: false, loading: SectionLoader })
const ClientsFinal = dynamic(() => import('@/components/dashboard/final/clients/ClientsFinal'), { ssr: false, loading: SectionLoader })
const ComptesFinal = dynamic(() => import('@/components/dashboard/final/comptes/ComptesFinal'), { ssr: false, loading: SectionLoader })
const ConcursosFinal = dynamic(() => import('@/components/dashboard/final/concursos/ConcursosFinal'), { ssr: false, loading: SectionLoader })
const SubempreitadasFinal = dynamic(() => import('@/components/dashboard/final/subempreitadas/SubempreitadasFinal'), { ssr: false, loading: SectionLoader })
const ConformidadeFinal = dynamic(() => import('@/components/dashboard/final/conformidade/ConformidadeFinal'), { ssr: false, loading: SectionLoader })
const ContratsFinal = dynamic(() => import('@/components/dashboard/final/contrats/ContratsFinal'), { ssr: false, loading: SectionLoader })
const EstimativaFinal = dynamic(() => import('@/components/dashboard/final/estimativa/EstimativaFinal'), { ssr: false, loading: SectionLoader })
const EquipesFinal = dynamic(() => import('@/components/dashboard/final/equipes/EquipesFinal'), { ssr: false, loading: SectionLoader })
const PrestationsFinal = dynamic(() => import('@/components/dashboard/final/prestations/PrestationsFinal'), { ssr: false, loading: SectionLoader })
const RapportsFinal = dynamic(() => import('@/components/dashboard/final/rapports/RapportsFinal'), { ssr: false, loading: SectionLoader })
const AgendaFinal = dynamic(() => import('@/components/dashboard/final/agenda/AgendaFinal'), { ssr: false, loading: SectionLoader })
const GanttFinal = dynamic(() => import('@/components/dashboard/final/gantt/GanttFinal'), { ssr: false, loading: SectionLoader })
const HorairesFinal = dynamic(() => import('@/components/dashboard/final/horaires/HorairesFinal'), { ssr: false, loading: SectionLoader })
const PhotosFinal = dynamic(() => import('@/components/dashboard/final/photos/PhotosFinal'), { ssr: false, loading: SectionLoader })
const ReferencesFinal = dynamic(() => import('@/components/dashboard/final/referencias/ReferencesFinal'), { ssr: false, loading: SectionLoader })
const MeteoFinal = dynamic(() => import('@/components/dashboard/final/meteo/MeteoFinal'), { ssr: false, loading: SectionLoader })
const ParrainageFinal = dynamic(() => import('@/components/dashboard/final/parrainage/ParrainageFinal'), { ssr: false, loading: SectionLoader })
const PerfilFinal = dynamic(() => import('@/components/dashboard/final/perfil/PerfilFinal'), { ssr: false, loading: SectionLoader })
const PipelineFinal = dynamic(() => import('@/components/dashboard/final/pipeline/PipelineFinal'), { ssr: false, loading: SectionLoader })
const OutillageFinal = dynamic(() => import('@/components/dashboard/final/outillage/OutillageFinal'), { ssr: false, loading: SectionLoader })
const SegurosFinal = dynamic(() => import('@/components/dashboard/final/seguros/SegurosFinal'), { ssr: false, loading: SectionLoader })
const PointageFinal = dynamic(() => import('@/components/dashboard/final/pointage/PointageFinal'), { ssr: false, loading: SectionLoader })
const ContabilidadeFinal = dynamic(() => import('@/components/dashboard/final/contabilidade/ContabilidadeFinal'), { ssr: false, loading: SectionLoader })
const RecettesFinal = dynamic(() => import('@/components/dashboard/final/recettes/RecettesFinal'), { ssr: false, loading: SectionLoader })
const FacturesFinal = dynamic(() => import('@/components/dashboard/final/factures/FacturesFinal'), { ssr: false, loading: SectionLoader })
const SituationsFinal = dynamic(() => import('@/components/dashboard/final/situations/SituationsFinal'), { ssr: false, loading: SectionLoader })
const RentabilidadeFinal = dynamic(() => import('@/components/dashboard/final/rentabilidade/RentabilidadeFinal'), { ssr: false, loading: SectionLoader })
const RetenuesFinal = dynamic(() => import('@/components/dashboard/final/retenues/RetenuesFinal'), { ssr: false, loading: SectionLoader })
const StatistiquesFinal = dynamic(() => import('@/components/dashboard/final/statistiques/StatistiquesFinal'), { ssr: false, loading: SectionLoader })
const DevisFinal = dynamic(() => import('@/components/dashboard/final/devis/DevisFinal'), { ssr: false, loading: SectionLoader })
const EditeurFinal = dynamic(() => import('@/components/dashboard/final/editeur/EditeurFinal'), { ssr: false, loading: SectionLoader })
const PortalClienteFinal = dynamic(() => import('@/components/dashboard/final/portal-cliente/PortalClienteFinal'), { ssr: false, loading: SectionLoader })
const RfqFinal = dynamic(() => import('@/components/dashboard/final/rfq/RfqFinal'), { ssr: false, loading: SectionLoader })
const MensagensFinal = dynamic(() => import('@/components/dashboard/final/mensagens/MensagensFinal'), { ssr: false, loading: SectionLoader })
const MessagesRendezVous = dynamic(() => import('@/components/dashboard/final/mensagens/MessagesRendezVous'), { ssr: false })
const ContabilidadeIaFinal = dynamic(() => import('@/components/dashboard/final/contabilidade-ia/ContabilidadeIaFinal'), { ssr: false, loading: SectionLoader })
const AgentesFinal = dynamic(() => import('@/components/dashboard/final/agentes/AgentesFinal'), { ssr: false, loading: SectionLoader })
const ContasFinal = dynamic(() => import('@/components/dashboard/final/contas/ContasFinal'), { ssr: false, loading: SectionLoader })
const MarketplaceFinal = dynamic(() => import('@/components/dashboard/final/marketplace/MarketplaceFinal'), { ssr: false, loading: SectionLoader })
const ModulosFinal = dynamic(() => import('@/components/dashboard/final/modulos/ModulosFinal'), { ssr: false, loading: SectionLoader })
const MinhaAreaFinal = dynamic(() => import('@/components/dashboard/final/minha-area/MinhaAreaFinal'), { ssr: false, loading: SectionLoader })
// Rappels de cet agenda (téléphone : notifications programmées ; navigateur : message à l'heure) : n'affiche rien.
const RappelsAgendaBtp = dynamic(() => import('@/components/dashboard/btp/agenda/RappelsAgendaBtp'), { ssr: false })

// V5 layout components
const V5Sidebar = dynamic(() => import('@/components/dashboard/V5Sidebar'), { loading: SectionLoader })
const V5SidebarArtisan = dynamic(() => import('@/components/dashboard/V5SidebarArtisan'), { loading: SectionLoader })
const V5Header = dynamic(() => import('@/components/dashboard/V5Header'), { loading: SectionLoader })
// Nouveau design (06/12/2026), choisi dans Mon profil ; le design « Rétro » est la coquille V5 ci-dessus.
const MenuNouveau = dynamic(() => import('@/components/dashboard/nouveau/MenuNouveau'), { loading: SectionLoader })
const EnTeteNouveau = dynamic(() => import('@/components/dashboard/nouveau/EnTeteNouveau'), { loading: SectionLoader })

// Conciergerie sections — NO ssr:false (causes React #419 hydration error)
const ProprietesConciergerieSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.ProprietesConciergerieSection), { loading: SectionLoader })
const AccesConciergerieSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.AccesConciergerieSection), { loading: SectionLoader })
const ChannelManagerSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.ChannelManagerSection), { loading: SectionLoader })
const TarificationSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.TarificationSection), { loading: SectionLoader })
const CheckinOutSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.CheckinOutSection), { loading: SectionLoader })
const LivretAccueilSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.LivretAccueilSection), { loading: SectionLoader })
const PlanningMenageSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.PlanningMenageSection), { loading: SectionLoader })
const RevPARSection = dynamic(() => import('@/components/dashboard/ConciergerieSections').then(mod => mod.RevPARSection), { loading: SectionLoader })

// Gestionnaire sections — NO ssr:false (causes React #419 hydration error)
const ImmeublesGestionnaireSection = dynamic(() => import('@/components/dashboard/GestionnaireSections').then(mod => mod.ImmeublesGestionnaireSection), { loading: SectionLoader })
const MissionsGestionnaireSection = dynamic(() => import('@/components/dashboard/GestionnaireSections').then(mod => mod.MissionsGestionnaireSection), { loading: SectionLoader })
const ContratsSection = dynamic(() => import('@/components/dashboard/GestionnaireSections').then(mod => mod.ContratsSection), { loading: SectionLoader })


type OrgRole = 'artisan' | 'pro_societe' | 'pro_conciergerie' | 'pro_gestionnaire'

interface DevisLine {
  id: number
  description: string
  qty: number
  unit: string
  priceHT: number
  tvaRate: number
  totalHT: number
}

function SuspenseFallback() {
  // Neutral spinner — pure inline styles, safe for SSR hydration, no V22/V5 leak
  return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F2F2F0' }}>
      <div style={{ width: 28, height: 28, border: '3px solid #E0E0E0', borderTopColor: '#FFC107', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
    </div>
  )
}

// Écran d'ouverture d'un salarié dont le rôle n'a pas accès à la section demandée : son poste de travail d'abord,
// puis ce qui lui reste. 'home' en dernier recours, même s'il ne l'a pas : mieux vaut un accueil vide qu'une boucle.
const ORDRE_ACCUEIL_SALARIE = ['pointage', 'chantiers', 'meteo', 'outillage', 'contas', 'dictionnaire_materiaux', 'calendar', 'photos_chantier'] as const

export default function DashboardPageWrapper() {
  return (
    <Suspense fallback={<SuspenseFallback />}>
      <DashboardPage />
    </Suspense>
  )
}

function DashboardPage() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const dateFmtLocale = locale === 'pt' ? 'pt-PT' : 'fr-FR'

  // ── Core auth state (kept here — loadDashboardData initializes all hooks) ──
  const [artisan, setArtisan] = useState<Artisan | null>(null)
  // Always start as 'artisan' to match SSR — loadDashboardData sets the real role
  const [orgRole, setOrgRole] = useState<OrgRole>('artisan')
  const [loading, setLoading] = useState(true)
  // Société BTP dont la fiche n'a pas pu être lue au chargement : écran « réessayer » au lieu d'une société de secours
  const [ficheSocieteIllisible, setFicheSocieteIllisible] = useState(false)
  // Fiche de la société réduite à l'en-tête par le serveur (salarié sans droit sur les documents ni sur la fiche) :
  // décidé une fois, à la lecture. Horaires remet ensuite la présentation dans `artisan` ; Mon profil ne doit pas pour
  // autant réafficher, vides, les champs que le serveur ne transmet pas à ce compte.
  const [ficheEnTeteSeulement, setFicheEnTeteSeulement] = useState(false)
  /** Refus du serveur sur l'identité de la société d'un salarié invité : son message, à afficher en plein écran. */
  const [societeIndisponible, setSocieteIndisponible] = useState<string | null>(null)
  const [showAdminBtn, setShowAdminBtn] = useState(false)
  /** Prénom et nom de la personne connectée (fenêtre du compte du design final). */
  const [personne, setPersonne] = useState('')
  const [adminLoading, setAdminLoading] = useState(false)
  const [notifLoading, setNotifLoading] = useState(false)
  const [activePage, setActivePage] = useState(() => searchParams?.get('p') || 'home')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  // Formulaire demandé par la recherche rapide (Nova obra, Nova equipa, Registar horas) : l'écran l'ouvre quand il est prêt.
  const [creationDemandee, setCreationDemandee] = useState<CreationDemandee | null>(null)
  const creationServie = useCallback(() => setCreationDemandee(null), [])
  // Chantier qu'un écran du design final demande de montrer dans la liste des chantiers.
  const [chantierDemande, setChantierDemande] = useState<string | null>(null)
  // Bas de l'écran pris par un champ ou une barre (Messages et éditeur, design final) : le bouton de Fixy se pose au-dessus.
  const [basOccupe, setBasOccupe] = useState(0)
  const chantierServi = useCallback(() => setChantierDemande(null), [])

  // ── Dynamic tab title: show company name (reset on unmount) ──
  useEffect(() => {
    if (artisan?.company_name) {
      document.title = `Vitfix - ${artisan.company_name}`
      return () => { document.title = 'Vitfix' }
    }
  }, [artisan?.company_name])

  // ── Custom hooks (state + logic extracted) ──
  const svcHook = useServices(artisan?.id, t)
  const { services, setServices, showMotifModal, setShowMotifModal, editingMotif, motifForm, setMotifForm, savingMotif, openNewMotif, openEditMotif, saveMotif, toggleMotifActive, deleteMotif } = svcHook
  // Prestations pas lues (compte invité, panne) : l'écran Horaires final ne dira pas « aucun lot ».
  const [servicesLus, setServicesLus] = useState(false)

  // Agenda et horaires d'un compte invité : ceux de la fiche de SA société (idFicheDocuments) ; le cache du navigateur
  // reste rangé sous son propre compte. Pour un artisan ou le gérant, les deux identifiants sont les mêmes.
  const ficheAgenda = idFicheDocuments(artisan)
  const agendaDeLaSociete = estSousCompteSociete(artisan)
  const absHook = useAbsences(artisan?.id, isPt, ficheAgenda)
  const { absences, setAbsences, showAbsenceModal, setShowAbsenceModal, newAbsence, setNewAbsence, createAbsence, deleteAbsence, isDateAbsent } = absHook

  const availHook = useAvailability(artisan, setArtisan)
  const { availability, dayServices, setDayServices, autoAccept, setAutoAccept, savingAvail, toggleAutoAccept, toggleDayAvailability, updateAvailabilityTime, toggleDayService, rafraichirHoraires, getCalendarHours } = availHook
  const { lectureHoraires, lireHoraires } = useLectureHoraires(availHook)

  const bkHook = useBookings(artisan, services, isPt)
  const {
    bookings, setBookings, showNewRdv, setShowNewRdv, newRdv, setNewRdv,
    selectedBooking, setSelectedBooking, showBookingDetail, setShowBookingDetail,
    convertingDevis, setConvertingDevis, showDevisForm, setShowDevisForm,
    showFactureForm, setShowFactureForm, savedDocuments, setSavedDocuments,
    completedBookings, pendingBookings, totalRevenue,
    autoAddClientFromBooking, createRdvManual, updateBookingStatus,
    handleEmptyCellClick, handleBookingClick, transformBookingToDevis, convertDevisToFacture,
  } = bkHook
  const { lectureDocuments, lireDocuments, relireDocuments } = useLectureDocuments(savedDocuments)
  const { lectureReservations, noterReservations, relireReservations } = useLectureReservations(setBookings)

  // Écran affiché, lu par le retour du navigateur ci-dessous sans le réabonner à chaque changement d'écran, et par
  // navigateTo (écran déjà affiché : adresse remplacée).
  const ecranAffiche = useRef(activePage)
  useEffect(() => { ecranAffiche.current = activePage }, [activePage])

  // ── Sync URL → state on browser back/forward ──
  useEffect(() => {
    const onPopState = () => {
      const params = new URLSearchParams(window.location.search)
      const ecran = params.get('p') || 'home'
      setActivePage(ecran)
      // Comme navigateTo : une demande de la recherche rapide pas encore servie ne survit pas à Précédent/Suivant.
      setCreationDemandee(null)
      // Un formulaire de devis ou de facture ouvert se referme aussi quand l'écran change. Il restait ouvert, caché sur
      // l'écran quitté, et Suivant ou le retour sur Devis le remontrait avec son ancien document (décision du
      // 09/12/2026). Une ancre du même écran (lien d'évitement « Aller au contenu principal », #main-content) déclenche
      // aussi popstate : le formulaire reste ouvert, et sa saisie pas encore enregistrée avec lui.
      if (ecran !== ecranAffiche.current) {
        setShowDevisForm(false)
        setShowFactureForm(false)
      }
    }
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [setShowDevisForm, setShowFactureForm])

  /**
   * Callbacks unifiés pour ouvrir les formulaires devis/facture.
   * Garantit que le state `convertingDevis` est toujours dans l'état attendu :
   * - openDevisForm()       → formulaire vide (nouveau devis)
   * - openDevisForm(doc)    → formulaire pré-rempli (édition / duplication)
   *
   * Évite le bug où un ancien devis édité fuit dans un "+ Nouveau devis" parce
   * que le bouton appelait setShowDevisForm(true) sans reset de convertingDevis.
   * Pattern pro SaaS : single source of truth pour l'ouverture des forms.
   */
  const openDevisForm = useCallback((doc: typeof convertingDevis | null = null) => {
    setConvertingDevis(doc)
    setShowDevisForm(true)
  }, [setConvertingDevis, setShowDevisForm])

  const openFactureForm = useCallback((doc: typeof convertingDevis | null = null) => {
    setConvertingDevis(doc)
    setShowFactureForm(true)
  }, [setConvertingDevis, setShowFactureForm])

  const calHook = useCalendar(bookings, availability, dateFmtLocale, t)
  const { calendarView, setCalendarView, selectedDay, setSelectedDay, getBookingsForDate, getWorkingWeekDates, getCalendarTitle, navigateCalendar, getMonthDays } = calHook

  const setHook = useSettings(artisan, setArtisan, isPt, t)
  const { settingsForm, setSettingsForm, savingSettings, profilePhotoFile, setProfilePhotoFile, profilePhotoPreview, setProfilePhotoPreview, profilePhotoUploading, setProfilePhotoUploading, uploadMsg, setUploadMsg, saveSettings, uploadDocument, initSettingsForm } = setHook

  // Société BTP : le pays de sa fiche décide des règles (taxes, jours fériés, adresses, documents, catégories…), la langue
  // de l'écran des mots seulement. Les autres métiers n'en reçoivent pas : leurs écrans suivent la langue, comme avant.
  const paysSociete = orgRole === 'pro_societe' ? paysDeLaSociete(artisan, isPt) : undefined

  // ── Modules config ──
  const { ALL_MODULES, modulesConfig, setModulesConfig: saveModulesConfig, isModuleEnabled, moveModule, categoriesOrder, saveCategoriesOrder, moveCategory, reorderModuleTo, reorderCategoryTo, CATEGORIES_DEFAULT } = useModulesConfig(artisan?.id, t, isPt, paysSociete)
  // Shared sidebar/modules categories (single source of truth for V5Sidebar + ModulesSection)
  // Société BTP : organisation du menu propre au compte (clé commune inchangée pour les autres rôles)
  const { categories: moduleCategories, setCategories: setModuleCategories, ready: rubriquesLues } = useModuleCategories(ALL_MODULES, orgRole === 'pro_societe' ? artisan?.id : undefined)

  // ── Pro team permissions (RBAC for pro_societe sub-accounts) ──
  const { permissions: proPermissions, isGerant: isProGerant, canAccess: proCanAccess, canWrite: proCanWrite, proTeamRole, loading: droitsEnChargement } = usePermissions(orgRole, artisan)
  // Ouvrier, chef de chantier, conducteur de travaux : menu et écrans réduits à ce que la matrice leur ouvre.
  const salarieDeTerrain = orgRole === 'pro_societe' && !isProGerant && estRoleDeTerrain(proTeamRole)
  // Employé invité (tout rôle sauf gérant) : « Mon espace salarié », et la pastille de ses documents pas encore ouverts.
  const espaceSalarie = orgRole === 'pro_societe' && !isProGerant && !!artisan
  const [nouveauxDocumentsSalarie, setNouveauxDocumentsSalarie] = useState(0)
  useEffect(() => {
    if (!espaceSalarie || droitsEnChargement) return
    let actif = true
    void compterNouveauxDocuments().then((n) => { if (actif) setNouveauxDocumentsSalarie(n) })
    return () => { actif = false }
  }, [espaceSalarie, droitsEnChargement])

  // ── Messagerie artisan dashboard ──
  const messaging = useDashboardMessaging({ artisan, isPt, dateFmtLocale })
  const {
    dashMsgModal, setDashMsgModal,
    dashMsgList, setDashMsgList,
    dashMsgText, setDashMsgText,
    dashMsgSending, dashMsgUploading, dashMsgRecording,
    dashMsgBlockingAgenda,
    dashMsgFullscreenImg, setDashMsgFullscreenImg,
    openDashMessages, sendDashMessage, sendDashPhotoMessage,
    startDashVoiceRecording, stopDashVoiceRecording,
    handleBlockAgendaFromDevis, uploadDashAttachment, getDashAuthToken,
  } = messaging

  // Échap ferme la visionneuse des photos de la messagerie où que soit le focus : la vignette qui l'ouvre ne le prend
  // pas, et la visionneuse ne le reçoit pas (son onKeyDown n'agit que si son ✕ a le focus).
  useEffect(() => {
    if (!dashMsgFullscreenImg) return
    const surTouche = (e: KeyboardEvent) => { if (e.key === 'Escape') setDashMsgFullscreenImg(null) }
    globalThis.addEventListener('keydown', surTouche)
    return () => globalThis.removeEventListener('keydown', surTouche)
  }, [dashMsgFullscreenImg, setDashMsgFullscreenImg])

  // ── Notifications ── (refs to break circular dependency with navigateTo)
  const navigateRef = useRef<(page: string) => void>(() => {})
  const notifCallbacks = useMemo(() => ({
    onNavigate: (page: string) => navigateRef.current(page),
    onNewBooking: (b: Booking) => { setBookings(prev => [b, ...prev]); if (b.status === 'confirmed') autoAddClientFromBooking(b) },
    getAuthToken: getDashAuthToken,
    t, isPt,
    estSociete: orgRole === 'pro_societe',
  }), [getDashAuthToken, t, isPt, setBookings, autoAddClientFromBooking, orgRole])
  const {
    notifications, setNotifications,
    showNotifDropdown, setShowNotifDropdown,
    unreadNotifCount, setUnreadNotifCount,
    unreadMsgCount, unreadMsgSenders, refreshUnreadMsgCount,
  } = useNotifications(artisan?.user_id, artisan?.id, notifCallbacks)

  // ── Day names for calendar/horaires (memoized to avoid re-renders) ──
  const DAY_NAMES = useMemo(() => [t('proDash.days.sunday'), t('proDash.days.monday'), t('proDash.days.tuesday'), t('proDash.days.wednesday'), t('proDash.days.thursday'), t('proDash.days.friday'), t('proDash.days.saturday')], [t])
  const DAY_SHORT = useMemo(() => [t('proDash.days.sunShort'), t('proDash.days.monShort'), t('proDash.days.tueShort'), t('proDash.days.wedShort'), t('proDash.days.thuShort'), t('proDash.days.friShort'), t('proDash.days.satShort')], [t])

  // ══════════ AUTH INIT + DATA LOAD ══════════
  const isMountedRef = useRef(true)
  /** Relectures demandées par Fixy : numéro de la dernière lancée, et de la dernière affichée. */
  const relecturesRef = useRef({ lancee: 0, affichee: 0 })
  useEffect(() => {
    isMountedRef.current = true
    let didLoad = false

    const initAuth = async () => {
      // getSession suffit côté client — getUser (round-trip réseau) n'est nécessaire
      // que si la session locale est corrompue, ce qui est géré par onAuthStateChange.
      // Lecture protégée : un abandon du verrou d'auth, un délai ou une panne réseau ne redirige jamais
      // (lot 1 Sentry du 28/10/2026) ; on attend alors INITIAL_SESSION, SIGNED_IN ou TOKEN_REFRESHED.
      const { session, indisponible } = await lireSessionSure(supabase.auth)
      // Un seul chargement : SIGNED_IN ou TOKEN_REFRESHED a pu le lancer pendant cette lecture (jeton expiré
      // rafraîchi à l'initialisation du client, page déjà abonnée).
      if (session?.user) { if (!didLoad) { didLoad = true; void loadDashboardData(session.user) } }
      else if (indisponible) { console.warn('[pro/dashboard] session indisponible, attente de INITIAL_SESSION, SIGNED_IN ou TOKEN_REFRESHED') }
      // Si pas de session, on attend INITIAL_SESSION de onAuthStateChange
      // qui va soit fournir un user, soit on redirige après un timeout
      else { setTimeout(() => { if (!didLoad) window.location.href = `/${locale}/auth/login` }, 3000) }
    }

    // Ensure URL shows locale prefix (/fr/ or /pt/) even when landing on /pro/dashboard
    try {
      const path = window.location.pathname
      if (!path.startsWith(`/${locale}/`) && !path.startsWith('/fr/') && !path.startsWith('/pt/')) {
        const newPath = `/${locale}${path}${window.location.search}${window.location.hash}`
        window.history.replaceState(null, '', newPath)
      }
    } catch { /* noop */ }

    initAuth()

    // Callback synchrone : aucun appel Supabase lancé dans un callback onAuthStateChange (interblocage documenté
    // par Supabase) ; le chargement est différé. TOKEN_REFRESHED reprend une session restée indisponible au
    // chargement : jeton expiré et rafraîchissement en échec réseau → INITIAL_SESSION nul, puis le tick
    // d'auto-refresh d'auth-js réussit et n'émet que TOKEN_REFRESHED.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') { window.location.href = `/${locale}/auth/login`; return }
      if (!didLoad && (event === 'INITIAL_SESSION' || event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.user) {
        didLoad = true
        const utilisateur = session.user
        setTimeout(() => { void loadDashboardData(utilisateur) }, 0)
      }
    })
    return () => { isMountedRef.current = false; subscription.unsubscribe() }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Central data loader — initializes state across all hooks */
  const loadDashboardData = async (user: User) => {
    if (!user) { router.push(`/${locale}/auth/login`); return }
    // Design choisi par ce compte (Mon profil) : connu avant que la coquille s'affiche (écran de chargement neutre).
    definirCompteDesignPro(user.id)
    setPersonne(nomDeLaPersonne(user.user_metadata))

    const role = user.app_metadata?.role || 'artisan'
    if (['pro_societe', 'pro_conciergerie', 'pro_gestionnaire'].includes(role)) {
      setOrgRole(role as OrgRole)
      try { sessionStorage.setItem('fixit_org_role', role) } catch { /* private browsing */ }
    }

    // Store pro team role in localStorage for usePermissions hook
    if (role === 'pro_societe') {
      try {
        // app_metadata UNIQUEMENT (source serveur) — le fallback user_metadata
        // (forgeable client) a été retiré : isProGerant côté serveur ne lit que
        // app_metadata, un fallback UI divergent masquerait les 403 (audit 2026-06-10).
        const teamRole = user.app_metadata?.pro_team_role
        const companyId = user.app_metadata?.company_id
        if (teamRole) localStorage.setItem('fixit_pro_team_role', teamRole)
        else localStorage.removeItem('fixit_pro_team_role')
        if (companyId) localStorage.setItem('fixit_pro_company_id', companyId)
        else localStorage.removeItem('fixit_pro_company_id')
      } catch { /* private browsing */ }
    }

    // Colonnes nommées : les comptes connectés ne lisent plus les colonnes privées de la fiche (lib/fiche-publique.ts).
    const { data: artisanData, error: erreurFiche } = await supabase.from('profiles_artisan').select(SELECT_PROPRE_FICHE).eq('user_id', user.id).single()
    // Société BTP : une lecture en échec (réseau, serveur) n'ouvre plus le tableau de bord sur une société de secours.
    // « Aucune ligne » (PGRST116) reste le cas de la fiche absente, traité plus bas ; la démonstration du super_admin
    // (vue BTP) garde son repli.
    if (role === 'pro_societe' && user.app_metadata?._original_role !== 'super_admin' && erreurFiche && erreurFiche.code !== 'PGRST116') {
      console.warn('[pro/dashboard] fiche société illisible :', erreurFiche.message)
      setFicheSocieteIllisible(true)
      return
    }
    if (user.app_metadata?.role === 'super_admin') setShowAdminBtn(true)
    const isProOrgRole = ['pro_societe', 'pro_conciergerie', 'pro_gestionnaire'].includes(role)
    const isSuperAdmin = user.app_metadata?.role === 'super_admin'
    if (!artisanData && !isSuperAdmin && !isProOrgRole) { router.push(`/${locale}/auth/login`); return }

    // ── Salarié invité d'une société BTP : il n'a pas de fiche à lui ────────────────────────────────────────
    // Avant le 25/11/2026, il tombait dans le repli ci-dessous : une identité bâtie sur son propre compte (nom
    // tiré de son e-mail, « SARL », ni SIRET ni adresse ni logo) et des documents cherchés sous SON identifiant,
    // donc une liste vide, sans message, et une série de numéros qui serait partie à côté de celle du gérant.
    //
    // Il reçoit maintenant l'identité de SA société, et ses documents viennent du serveur, seul capable de les
    // lire : la RLS de `devis` et `factures` ne laisse passer que les lignes du compte connecté.
    //
    // `id` reste SON compte, volontairement : c'est lui qui fait les clés `fixit_documents_<id>` et
    // `fixit_drafts_<id>` de son navigateur. Si son écran écrivait la clé de la société, un poste de bureau
    // partagé ferait relire au gérant une liste tronquée, et ses brouillons — qui n'existent nulle part ailleurs
    // qu'en local — seraient perdus. La fiche de la société voyage donc dans `fiche_societe_id`
    // (lib/documents/identite-documents.ts).
    const rattachementBrut = user.app_metadata?.company_id
    const societeDuSalarie = typeof rattachementBrut === 'string' && rattachementBrut !== '' && rattachementBrut !== user.id
      ? rattachementBrut
      : null
    if (!artisanData && role === 'pro_societe' && !isSuperAdmin && societeDuSalarie) {
      const titulaire = await lireTitulaireSociete()
      if (!titulaire.ok) {
        // Un refus n'est pas une liste vide. Ouvrir le tableau de bord ici afficherait des listes vides sans
        // raison — le défaut même que ce lot supprime : on rend l'écran qui dit pourquoi, avec « Réessayer ».
        setSocieteIndisponible(messageRefusDocuments(titulaire, isPt))
        setLoading(false)
        return
      }
      // La fiche arrive du serveur en lignes de base brutes ; `id` et `user_id` sont posés juste après.
      const ficheSociete = titulaire.valeur.fiche as unknown as Artisan
      const identiteSociete: Artisan = {
        ...ficheSociete,
        id: user.id,
        user_id: titulaire.valeur.societeId,
        fiche_societe_id: titulaire.valeur.ficheId,
      }
      setArtisan(identiteSociete)
      setFicheEnTeteSeulement(estFicheEnTeteSeulement(identiteSociete))
      // « Mon profil » part de la fiche de la société, comme pour le gérant. Sans cela le formulaire restait vide, sans
      // valeurs de référence, et son premier enregistrement aurait effacé nom, coordonnées et mentions légales de la
      // fiche. Aucune adresse de connexion en repli : celle du salarié n'est pas celle de l'entreprise.
      initSettingsForm(ficheSociete, '')
      // État de l'interrupteur « Validation automatique » : celui de la société (absent de la fiche d'en-tête d'un
      // salarié de terrain, qui ne peut de toute façon pas le changer).
      setAutoAccept(!!(ficheSociete as { auto_accept?: unknown }).auto_accept)

      // Ses propres brouillons d'abord, pour que l'écran s'ouvre tout de suite, puis la liste de la société.
      try {
        const docs = JSON.parse(localStorage.getItem(`fixit_documents_${user.id}`) || '[]')
        const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${user.id}`) || '[]')
        setSavedDocuments([...docs, ...drafts])
      } catch { /* private browsing */ }

      lireDocuments(user.id, async echec => {
        // Un ouvrier ou un chef de chantier n'a aucun droit sur les documents : il ouvre l'application pour
        // pointer ses heures, et on ne va rien chercher pour lui (la route lui répondrait 403).
        if (titulaire.valeur.lisibles.length === 0) return []
        const lecture = await lireDocumentsSociete().catch(() => ({ ok: false as const, message: '', code: 'lecture_impossible' }))
        if (lecture.ok) return lecture.valeur
        echec()
        toast.error(messageRefusDocuments(lecture, isPt))
        return []
      }, lus => {
        // Fusion SANS écriture du cache, à la différence du chemin d'un titulaire : y recopier les documents de
        // la société mettrait toute leur liste dans le navigateur du salarié et dans son espace `user_storage`.
        // Le cache ne lui sert à rien — le repli local de numérotation est déjà interdit côté BTP
        // (`repliLocal: false`) — et il n'a pas à emporter une copie de la comptabilité de l'entreprise.
        setSavedDocuments(prev => dedupeDocsByIdentity(prev, lus, optionsFusionPourRole(role)))
      })

      void prefetchBTPTables(['chantiers', 'membres', 'equipes', 'pointages', 'situations', 'retenues', 'dc4', 'dpgf'], titulaire.valeur.societeId)
      setLoading(false)
      return
    }

    if (!artisanData) {
      // Admin override / pro org sans profil artisan → SARL par défaut (compte démo BTP super admin)
      // Compte de la société BTP (ni démonstration ni compte invité dans une équipe) : la fiche de secours n'est plus ouverte en silence.
      if (role === 'pro_societe' && prevenirFicheSocieteAbsente(user.app_metadata, user.id)) toast.error(messageFicheSocieteAbsente(isPt), { duration: Infinity })
      setArtisan({ id: user.id, company_name: user.user_metadata?.company_name || user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split('@')[0] || 'Mon entreprise', email: user.email, phone: user.user_metadata?.phone || '', bio: '', user_id: user.id, legal_form: 'SARL' } as Artisan)
      seedDemoLocalStorage(user.id, isSuperAdmin)
      // Charger les devis/factures du seed démo dans le state (bugfix : sans ça, UI affiche "Aucun devis")
      setSavedDocuments(documentsDuNavigateur(user.id))
      try {
        setAbsences(JSON.parse(localStorage.getItem(`fixit_absences_${user.id}`) || '[]'))
        const svc = localStorage.getItem(`fixit_availability_services_${user.id}`); if (svc) setDayServices(JSON.parse(svc))
        const bks = localStorage.getItem(`fixit_bookings_${user.id}`); if (bks) setBookings(JSON.parse(bks))
      } catch { /* private browsing */ }
      // Merge Supabase docs non-blocking (additive, Supabase wins on docNumber conflict)
      lireDocuments(user.id, echec => fetchDocumentsFromSupabase(undefined, echec), sbDocs => {
        // Cloud prime sur le local à identité stable égale (cf. dedupeDocsByIdentity), puis le cache
        // localStorage des docs émis est hydraté (même clé que la lecture ci-dessus : user.id sur ce chemin
        // admin/sans-profil) → le fallback de numérotation voit les docs DB-only. Brouillons exclus. Société
        // BTP : deux documents distincts au même numéro restent tous les deux, et le brouillon plus récent de
        // ce navigateur passe devant la base (optionsFusionPourRole).
        setSavedDocuments(prev => fusionnerDocumentsDeLaBase(user.id, prev, sbDocs as typeof prev, optionsFusionPourRole(role)))
      })
      prefetchBTPTables(['chantiers', 'membres', 'equipes', 'pointages', 'situations', 'retenues', 'dc4', 'dpgf'], user.id)
      setLoading(false); return
    }

    // Super admin en mode impersonation : si le profil artisan DB n'a pas de legal_form,
    // forcer SARL pour le compte démo BTP (cohérent avec société multi-salariés)
    if (user.app_metadata?.role === 'super_admin' && !(artisanData as { legal_form?: string }).legal_form) {
      (artisanData as { legal_form?: string }).legal_form = 'SARL'
    }
    setArtisan(artisanData)
    supabase.from('profiles_artisan').update({ last_seen_at: new Date().toISOString() }).eq('id', artisanData.id).then()
    initSettingsForm(artisanData, user.email || '')
    if (artisanData.auto_accept !== undefined) setAutoAccept(!!artisanData.auto_accept)

    const aid = artisanData.id

    // Seed demo localStorage data for super admin demo account (no-op for other accounts)
    seedDemoLocalStorage(aid, isSuperAdmin)

    // Load localStorage data first (instant) — unblocks UI immediately
    try { setAbsences(JSON.parse(localStorage.getItem(`fixit_absences_${aid}`) || '[]')) } catch { setAbsences([]) }
    try { const s = localStorage.getItem(`fixit_availability_services_${aid}`); if (s) setDayServices(JSON.parse(s)) } catch { console.warn('fixit_availability_services: JSON.parse failed (private browsing?)') }
    try {
      const docs = JSON.parse(localStorage.getItem(`fixit_documents_${aid}`) || '[]')
      const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${aid}`) || '[]')
      setSavedDocuments([...docs, ...drafts])
    } catch { console.warn('fixit_documents/drafts: JSON.parse failed (private browsing?)') }
    // Merge Supabase docs non-blocking (additive, Supabase wins on docNumber conflict)
    lireDocuments(aid, echec => fetchDocumentsFromSupabase(undefined, echec), sbDocs => {
      // Fusion puis hydratation du cache localStorage des docs émis (même clé que la lecture ci-dessus :
      // aid = artisanData.id) → le fallback de numérotation voit les docs DB-only (anti-collision cross-device).
      // Brouillons exclus (drafts_*). Société BTP : deux documents distincts au même numéro restent tous les
      // deux, dans la liste et dans le cache (optionsFusionPourRole) ; artisan inchangé.
      // Société BTP : avoirs émis restés dans ce navigateur, refusés par la base faute de lien vers leur facture
      // (jusqu'au 09/12/2026). Relevés AVANT la fusion, qui réécrit le cache du navigateur, puis renvoyés en
      // « création seulement ». Côté artisan, aucun avoir de ce type : rien n'est fait.
      const avoirsARenvoyer = role === 'pro_societe' ? avoirsEmisHorsBase(aid, sbDocs) : []
      setSavedDocuments(prev => fusionnerDocumentsDeLaBase(aid, prev, sbDocs as typeof prev, optionsFusionPourRole(role)))
      if (avoirsARenvoyer.length > 0) void renvoyerAvoirsHorsBase(avoirsARenvoyer, idFicheDocuments(artisanData) || aid)
    })

    noterReservations(aid)
    setLoading(false)

    // Prefetch BTP data in parallel (fills cache for Chantiers, Équipes, Membres, Pointages)
    prefetchBTPTables(['chantiers', 'membres', 'equipes', 'pointages', 'situations', 'retenues', 'dc4', 'dpgf'], artisanData.user_id || artisanData.id)

    // Parallel fetch: bookings + services (non-blocking, UI already visible)
    // Bookings : historique COMPLET (paginé, borné) — l'ancien .limit(20)
    // faussait CA/compteurs/inbox calculés depuis ce tableau (fix 2026-06-10).
    const [bookingsRes, servicesRes] = await Promise.all([
      fetchAllBookings(supabase, aid),
      supabase.from('services').select('*').eq('artisan_id', aid),
    ])
    if (!isMountedRef.current) return // Composant démonté pendant le fetch
    // Merge Supabase bookings with localStorage demo bookings (super admin demo account)
    let mergedBookings: Booking[] = bookingsRes.data || []
    try {
      const demoBks = JSON.parse(localStorage.getItem(`fixit_bookings_${aid}`) || '[]')
      if (Array.isArray(demoBks) && demoBks.length > 0) {
        const existingIds = new Set(mergedBookings.map(b => b.id))
        mergedBookings = [...demoBks.filter((b: Booking) => !existingIds.has(b.id)), ...mergedBookings]
      }
    } catch { /* ignore */ }
    setBookings(mergedBookings)
    noterReservations(aid, bookingsRes)
    setServices(servicesRes.data || [])
    setServicesLus(Boolean(servicesRes.data))

    // Auto-add clients from bookings (deferred, non-blocking).
    // Borné aux 100 plus récents (tableau trié desc) : l'objet du mécanisme est
    // d'attraper les confirmations récentes — les anciennes ont déjà été
    // auto-ajoutées lors des sessions passées. Sans borne, le chargement de
    // l'historique complet ferait O(n) parse/stringify localStorage sur le
    // main thread à chaque ouverture du dashboard.
    const confirmed = mergedBookings
      .filter((b: Booking) => b.status === 'confirmed' || b.status === 'completed')
      .slice(0, 100)
    requestAnimationFrame(() => { for (const b of confirmed) autoAddClientFromBooking(b) })
  }

  const chargerAgenda = useCallback(async () => {
    if (!ficheAgenda) return
    // Un compte invité n'amorce pas de créneaux par défaut sur la fiche de la société (useAvailability).
    const apiAbsences = await lireHoraires(ficheAgenda, !agendaDeLaSociete)
    // Les saisies gardées dans le navigateur pendant la panne d'enregistrement restent affichées (fusionnerAbsences).
    if (apiAbsences && apiAbsences.length > 0) setAbsences(prev => fusionnerAbsences(apiAbsences, prev))
  }, [ficheAgenda, agendaDeLaSociete, lireHoraires, setAbsences])

  // Lazy-load calendar/horaires data when first visited
  useEffect(() => {
    if (activePage === 'calendar' || activePage === 'horaires') void chargerAgenda()
  }, [activePage, chargerAgenda])

  // ── Navigation — syncs state + URL (bookmarkable, back/forward works) ──
  // `remplacer` : l'adresse courante est remplacée au lieu d'ajouter une entrée d'historique.
  const changerDEcran = useCallback((page: string, options?: { remplacer?: boolean }) => {
    window.scrollTo(0, 0)
    setActivePage(page)
    setSidebarOpen(false)
    // Une demande (formulaire de la recherche rapide, chantier à montrer) qui n'a pas été servie ne survit pas à un changement d'écran.
    setCreationDemandee(null)
    setChantierDemande(null)
    if (page === 'devis') setShowDevisForm(false)
    if (page === 'factures') setShowFactureForm(false)
    // Push URL without full page reload — enables back/forward + bookmarks
    // Respecte le segment actuel (/pro/dashboard ou /artisan/dashboard selon rôle)
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : ''
    const basePath = currentPath.includes('/artisan/dashboard') ? `/${locale}/artisan/dashboard` : `/${locale}/pro/dashboard`
    const url = page === 'home' ? basePath : `${basePath}?p=${page}`
    // Écran déjà affiché (Fixy ou « Nouveau devis » depuis la liste des devis, l'entrée du menu de l'écran) : l'adresse
    // est remplacée. Une seconde entrée du même écran faisait de Précédent un retour sur place, formulaire ouvert, que
    // le retour du navigateur ne referme qu'en changeant d'écran (09/12/2026).
    if (options?.remplacer || page === ecranAffiche.current) window.history.replaceState({}, '', url)
    else window.history.pushState({}, '', url)
    // Update tab title with current section name
    const PAGE_TITLES_FR: Record<string, string> = {
      home: 'Accueil', revenus: 'Revenus', stats: 'Statistiques', prestations: 'Prestations',
      chantiers: 'Chantiers', gantt: 'Planning Gantt', equipes: 'Équipes', pointage: 'Pointage', outillage: 'Outillage et véhicules',
      estimation_materiaux: 'Estimation matériaux', dictionnaire_materiaux: 'Dictionnaire matériaux', calendar: 'Agenda', meteo: 'Météo',
      photos_chantier: 'Photos chantier', rapports: 'Rapports', pipeline: 'Pipeline',
      devis: 'Devis', dpgf: 'Appels d\'offres', marches: 'Marchés', factures: 'Factures',
      situations: 'Situations', garanties: 'Retenues de garantie', sous_traitance: 'Sous-traitance',
      sous_traitance_offres: 'Recruter sous-traitants', rfq_btp: 'Devis fournisseurs',
      marketplace_btp: 'Marketplace', compta_btp: 'Comptabilité IA', rentabilite: 'Rentabilité',
      comptabilite: 'Comptabilité', contas: 'Notes de frais', messages: 'Messagerie', clients: 'Clients',
      portail_client: 'Portail client', wallet: 'Conformité', seguros: 'Assurances', contrats: 'Contrats',
      horaires: 'Horaires', portfolio: 'Références', parrainage: 'Parrainage',
      settings: 'Mon profil', modules: 'Modules', help: 'Aide', gestion_comptes: 'Comptes utilisateurs', espace_salarie: 'Mon espace salarié',
      bibliotheque: 'Bibliothèque',
      agent_fixy: 'Fixy', agent_max: 'Max Expert', agent_lea: 'Léa', agent_alfredo: 'Alfredo', agent_tempo: 'Tempo',
    }
    const PAGE_TITLES_PT: Record<string, string> = {
      home: 'Painel', revenus: 'Receitas', stats: 'Estatísticas', prestations: 'Serviços', motifs: 'Serviços',
      chantiers: 'Obras', chantiers_v22: 'Obras', gantt: 'Planeamento Gantt', equipes: 'Equipas', pointage: 'Registo de horas', outillage: 'Ferramentas e viaturas',
      estimation_materiaux: 'Estimativa de materiais', dictionnaire_materiaux: 'Dicionário de materiais', calendar: 'Agenda', meteo: 'Meteorologia',
      photos_chantier: 'Fotos de obra', rapports: 'Relatórios', pipeline: 'Pipeline',
      devis: 'Orçamentos', dpgf: 'Concursos', marches: 'Bolsa de oportunidades', factures: 'Faturas',
      situations: 'Autos de medição', garanties: 'Retenções para garantia', sous_traitance: 'Subempreitadas',
      sous_traitance_offres: 'Recrutar subempreiteiros', rfq_btp: 'Orçamentos de fornecedores', materiaux: 'Materiais',
      marketplace_btp: 'Marketplace', compta_btp: 'Contabilidade IA', rentabilite: 'Rentabilidade',
      comptabilite: 'Contabilidade', contas: 'Contas', messages: 'Mensagens', comm_pro: 'Mensagens', clients: 'Clientes',
      portail_client: 'Portal cliente', wallet: 'Conformidade', seguros: 'Seguros', contrats: 'Contratos',
      horaires: 'Horários', portfolio: 'Referências', parrainage: 'Programa de recomendação', canal: 'Canal Pro',
      settings: 'O meu perfil', modules: 'Módulos', help: 'Ajuda', gestion_comptes: 'Contas de utilizadores', espace_salarie: 'A minha área',
      bibliotheque: 'Biblioteca',
      agent_fixy: 'Fixy', agent_max: 'Max Expert', agent_lea: 'Léa', agent_alfredo: 'Alfredo', agent_tempo: 'Tempo',
    }
    const titles = locale === 'pt' ? PAGE_TITLES_PT : PAGE_TITLES_FR
    const sectionName = titles[page] || page.charAt(0).toUpperCase() + page.slice(1).replace(/_/g, ' ')
    // Dans le design final, le nom que porte son menu.
    const titre = lireDesignPro(espaceDuDesign(orgRole), page) === 'final' ? nomDeModuleFinal(page, sectionName, locale === 'pt') : sectionName
    document.title = `Vitfix - ${titre}`
  }, [setShowDevisForm, setShowFactureForm, locale, orgRole])
  // Un devis envoyé en cours de modification (éditeur du design final) demande d'abord s'il faut quitter sans enregistrer.
  const navigateTo = useCallback((page: string, options?: { remplacer?: boolean }) => {
    quitterLEcran(() => changerDEcran(page, options))
  }, [changerDEcran])

  // Keep ref in sync for notification callbacks
  navigateRef.current = navigateTo

  // Société BTP : une section inconnue ou d'un autre métier (?p=…, lien interne) ramène à l'accueil, l'adresse
  // remplacée, au lieu d'une zone centrale vide ou d'un écran étranger au BTP.
  //
  // Et depuis le 24/11/2026, le rôle d'équipe garde aussi les sections. Jusque-là la matrice de lib/permissions.ts
  // ne servait qu'à dessiner le menu : un salarié atteignait n'importe quel écran en tapant son nom dans l'adresse
  // (?p=devis, ?p=comptabilite, ?p=revenus, ?p=settings). Un compte sans section ouverte reste où il est plutôt que
  // de rebondir sans fin. Garde d'interface seulement — usePermissions lit le localStorage et accorde tout quand ses
  // clés manquent : ce qui protège vraiment les données est le périmètre serveur (lib/btp/perimetre-compte.ts).
  useEffect(() => {
    if (orgRole !== 'pro_societe') return
    if (!SECTIONS_SOCIETE_BTP.has(activePage)) { navigateTo('home', { remplacer: true }); return }
    // Le gérant n'a pas d'espace salarié : il gère les documents de chacun depuis Équipes. Seulement une fois son rôle
    // lu (« GERANT ») : au premier rendu, usePermissions rend un rôle encore vide, que isGerant compte comme gérant ; un
    // salarié qui recharge « Mon espace salarié » serait sinon renvoyé à l'accueil (relecture du 04/12/2026).
    if (isProGerant) {
      if (proTeamRole === 'GERANT' && SECTIONS_DES_SOUS_COMPTES.has(activePage)) navigateTo('home', { remplacer: true })
      return
    }
    // Droits par défaut posés, dérogations du gérant pas encore lues : un module qu'il a rouvert à cet employé serait
    // refusé à tort (rechargement de ?p=dictionnaire_materiaux, par exemple). On attend la réponse, ou son échec.
    if (droitsEnChargement) return
    if (sectionOuverteAuCompte(activePage, { proCanAccess, salarieDeTerrain })) return
    const repli = ORDRE_ACCUEIL_SALARIE.find((section) => proCanAccess(section)) ?? 'home'
    if (repli !== activePage) navigateTo(repli, { remplacer: true })
  }, [orgRole, activePage, navigateTo, isProGerant, proTeamRole, proCanAccess, salarieDeTerrain, droitsEnChargement])

  // ── Devis ou facture prérempli : Fixy, fiche client, Matériaux, ordre de mission, agenda (« → devis ») ──
  // L'écran d'abord, le formulaire ensuite. navigateTo referme le formulaire de l'écran visé (le menu y ramène à la
  // liste) ; React applique dans l'ordre les mises à jour d'un même geste, et la dernière l'emporte. Ouvert avant
  // navigateTo, le document prérempli restait caché derrière la liste (défaut relevé le 06/12/2026).
  // navigateTo est rendu à part (flushSync) : un formulaire déjà ouvert sur cet écran (Fixy reste affiché partout) se
  // referme vraiment avant le nouveau document. Sinon il resterait monté (sans key côté artisan, même key « …-new »
  // côté BTP pour deux documents neufs) et ses useState(initialData…) garderaient le document précédent. Les appelants
  // sont des gestes de l'utilisateur (clic, réponse à Fixy), jamais un rendu ni un effet, où flushSync ne peut rien.
  // Société BTP : son formulaire applique toujours la TVA, au taux du pays de ses documents ; une ligne préremplie à prix
  // TTC (Fixy) y est ramenée (lib/devis-prerempli.ts, 09/12/2026). Artisan : son formulaire décide (TVA ou franchise).
  const langueDocumentsSociete = langueDocumentsBtp(artisan, locale)
  const tauxTvaSociete = tauxTvaParDefaut(localeTva(langueDocumentsSociete))
  const pourLeFormulaire = useCallback((donnees: Record<string, unknown>) => (
    orgRole === 'pro_societe' ? preremplissageSociete(donnees, tauxTvaSociete) : donnees
  ), [orgRole, tauxTvaSociete])
  const ouvrirDevisPrerempli = useCallback((prerempli: Record<string, unknown>) => {
    quitterLEcran(() => {
      flushSync(() => changerDEcran('devis'))
      openDevisForm(pourLeFormulaire(prerempli))
    })
  }, [changerDEcran, openDevisForm, pourLeFormulaire])
  const ouvrirFacturePreremplie = useCallback((preremplie: Record<string, unknown>) => {
    quitterLEcran(() => {
      flushSync(() => changerDEcran('factures'))
      openFactureForm(pourLeFormulaire(preremplie))
    })
  }, [changerDEcran, openFactureForm, pourLeFormulaire])

  const ouvrirNouvelleFacture = useCallback(() => {
    flushSync(() => navigateTo('factures'))
    openFactureForm()
  }, [navigateTo, openFactureForm])

  // ── Wrap transformBookingToDevis to also navigate ──
  // Société BTP : la date du rendez-vous n'est pas le début du chantier de son devis (02/12/2026) ; note, intitulé et taux
  // par défaut dans la langue de ses documents (03/12/2026). Artisan : date du rendez-vous reprise, langue de l'écran
  // (celle de son formulaire), par défaut dans le hook. L'écran d'abord, comme ouvrirDevisPrerempli :
  // transformBookingToDevis ouvre ensuite le devis prérempli. Sans rendu à part : l'agenda n'est jamais affiché sur
  // l'écran Devis, dont le formulaire est donc monté à neuf.
  const handleTransformBookingToDevis = useCallback((booking: Booking) => {
    navigateTo('devis')
    transformBookingToDevis(booking, orgRole === 'pro_societe'
      ? { dateDuRendezVous: false, langueDocument: langueDocumentsSociete }
      : { dateDuRendezVous: true })
    setSidebarOpen(false)
  }, [transformBookingToDevis, navigateTo, orgRole, langueDocumentsSociete])

  // ── Devis → Facture : confirmation modal + deferred navigation ──
  const [showFactureConvModal, setShowFactureConvModal] = useState(false)
  const pendingConvDevisRef = useRef<Record<string, unknown> | null>(null)
  // Sous-type pré-sélectionné si l'utilisateur choisit "acompte" via le
  // garde-fou (prestation > today). Le form garde la possibilité de changer.
  const pendingFactureSubTypeRef = useRef<'standard' | 'acompte' | 'situation' | null>(null)

  const handleConvertDevisToFacture = useCallback((devis: Record<string, unknown>) => {
    // Garde-fou pro 2026 : facture standard = émission après prestation
    // (art. 289 CGI + BOFIP-TVA-DECLA-30-20-10-40). Avant prestation, le bon
    // type est facture d'acompte (versement reçu) ou facture de situation
    // (BTP, avancement). On suggère le type adapté.
    const todayStr = dateDuJourLocale()
    const prestationStr = String((devis as { prestationDate?: string }).prestationDate || '').slice(0, 10)
    if (prestationStr && prestationStr > todayStr) {
      const fmtDate = (s: string) => new Date(s).toLocaleDateString(locale === 'pt' ? 'pt-PT' : 'fr-FR')
      const msg = locale === 'pt'
        ? `⚠️ A prestação está prevista para ${fmtDate(prestationStr)}.\n\n`
          + `Uma fatura padrão não pode ser emitida antes da prestação (art. 289 CGI).\n\n`
          + `OK = Criar uma FATURA DE ADIANTAMENTO (versão correta antes da prestação)\n`
          + `Cancelar = Não converter`
        : `⚠️ La prestation est prévue le ${fmtDate(prestationStr)}.\n\n`
          + `Une facture standard ne peut être émise avant la prestation (art. 289 CGI).\n\n`
          + `OK = Créer une FACTURE D'ACOMPTE (type correct avant prestation)\n`
          + `Annuler = Ne pas convertir`
      if (!window.confirm(msg)) return
      // Suggest acompte sub-type — the form lets the user change it
      pendingFactureSubTypeRef.current = 'acompte'
    } else {
      pendingFactureSubTypeRef.current = null
    }
    pendingConvDevisRef.current = devis
    setShowFactureConvModal(true)
  }, [locale])

  const handleGoToConvertedFacture = useCallback(() => {
    const devis = pendingConvDevisRef.current
    setShowFactureConvModal(false)
    if (!devis) return
    // Identifiant UUID, comme tout document neuf : la synchronisation reconnaît la facture à son identifiant. Horodaté,
    // il la faisait chercher par numéro, et l'émission pouvait réécrire une autre facture au même numéro.
    const newId = stableDocId()
    // docNumber brouillon AU MÊME FORMAT que les autres séries : BR-AAAA-NNN
    // (compteur local par an), au lieu de l'ancien BR-<timestamp> illisible.
    // C'est une série DISTINCTE : un brouillon ne consomme aucun numéro
    // FACT-/AC-/AV-. Le vrai numéro définitif est attribué à la validation
    // via next_doc_number RPC (art. 242 nonies A I 2° CGI).
    const _brYear = new Date().getFullYear()
    const _brKey = `fixit_br_seq_${artisan?.id || 'x'}_${_brYear}`
    const _brSeq = (parseInt(localStorage.getItem(_brKey) || '0', 10) || 0) + 1
    try { localStorage.setItem(_brKey, String(_brSeq)) } catch { /* quota localStorage */ }
    const tempDocNumber = `BR-${_brYear}-${String(_brSeq).padStart(3, '0')}`
    // Pré-enregistre immédiatement une facture brouillon dans localStorage
    // pour qu'elle apparaisse dans la liste même si l'utilisateur ferme
    // le formulaire sans valider l'envoi.
    try {
      if (artisan?.id) {
        const {
          id: _id, docNumber: _dn, docType: _dt, status: _st,
          savedAt: _sa, sentAt: _se, signatureData: _sig,
          docDate: _dd,
          ...rest
        } = devis as Record<string, unknown>
        const srcAcomptesEnabled = (devis as { acomptesEnabled?: boolean }).acomptesEnabled === true
        // Préserve explicitement les sections BTP (cf. règle artisan-vs-btp) :
        // si le devis source en a, on les copie ; sinon valeurs par défaut sûres
        // pour que FacturesSection / computeDocumentTotalHT ne tombent jamais
        // sur des `undefined` qui propagent dans les forms.
        const srcLines = Array.isArray((rest as { lines?: unknown }).lines) ? (rest as { lines?: unknown[] }).lines!.filter(Boolean) : []
        const srcMaterial = Array.isArray((rest as { materialLines?: unknown }).materialLines) ? (rest as { materialLines?: unknown[] }).materialLines!.filter(Boolean) : []
        const srcFrais = Array.isArray((rest as { fraisLines?: unknown }).fraisLines) ? (rest as { fraisLines?: unknown[] }).fraisLines!.filter(Boolean) : []
        const srcCustom = Array.isArray((rest as { customTables?: unknown }).customTables)
          ? (rest as { customTables?: unknown[] }).customTables!.filter((t): t is object => t !== null && typeof t === 'object')
          : []
        // Antidatage interdit (art. 1737-II CGI, pénalité jusqu'à 50 %) : la
        // facture ne peut hériter du docDate du devis. La date d'émission est
        // la date de génération (today), conformément à l'art. 289 CGI et à la
        // pratique des SaaS comptables (Henrri, EBP, Pennylane, Sage). Le cas
        // prestation > today est intercepté en amont par handleConvertDevisToFacture.
        const factureDocDate = dateDuJourLocale()
        // Sous-type pré-sélectionné par le garde-fou (acompte si prestation
        // future, standard sinon). Le form garde la possibilité de changer.
        const suggestedSubType = pendingFactureSubTypeRef.current || 'standard'
        const draftFacture = {
          ...rest,
          id: newId,
          docNumber: tempDocNumber,
          docType: 'facture',
          docDate: factureDocDate,
          factureSubType: suggestedSubType,
          status: 'brouillon',
          savedAt: new Date().toISOString(),
          lines: srcLines,
          materialLines: srcMaterial,
          fraisLines: srcFrais,
          customTables: srcCustom,
          acomptesEnabled: srcAcomptesEnabled,
          acomptes: srcAcomptesEnabled ? (rest as { acomptes?: unknown }).acomptes : undefined,
        }
        const drafts = JSON.parse(localStorage.getItem(`fixit_drafts_${artisan.id}`) || '[]')
        drafts.push(draftFacture)
        localStorage.setItem(`fixit_drafts_${artisan.id}`, JSON.stringify(drafts))
        // FR-V1.2 — functional update : append le nouveau brouillon au state mergé
        // (DB + localStorage), sans écraser. Avant : setSavedDocuments([...persisted, ...drafts])
        // tronquait à localStorage uniquement, faisant disparaître les factures DB-only.
        // Incident Sud travaux 2026-05-26.
        setSavedDocuments(prev => [...prev, draftFacture as typeof savedDocuments[number]])
      }
    } catch (err) {
      console.warn('[ConvertDevisToFacture] Pré-enregistrement échoué:', err)
    }
    // Navigate first (this resets showFactureForm to false), then re-open form
    navigateTo('factures')
    setTimeout(() => {
      convertDevisToFacture(devis, newId, pendingFactureSubTypeRef.current)
      pendingConvDevisRef.current = null
      pendingFactureSubTypeRef.current = null
    }, 60)
  }, [convertDevisToFacture, navigateTo, artisan?.id, setSavedDocuments])

  // ── Design du tableau de bord (choix dans Mon profil, 06/12/2026) : « final » par défaut pour une société BTP depuis
  // le 27/12/2026, « nouveau » pour un artisan ; « retro » = coquille V5 ──
  const designPro = useDesignDeLEcran(espaceDuDesign(orgRole), activePage, !loading)
  // Design final (23/12/2026) : la coquille du nouveau design, avec les écrans refaits d'après la maquette. Un écran que
  // la maquette ne montre pas garde le nouveau design.
  const designFinal = designPro === 'final'
  const zoneEcran = useRef<HTMLElement>(null)
  const { reouvertures, rouvrir } = useArriveeSurEcran(zoneEcran, activePage, designFinal)
  const ouvrirParLaRecherche = useCallback((page: string) => { navigateTo(page); rouvrir(page) }, [navigateTo, rouvrir])
  const roleMenu = orgRole === 'pro_societe' ? 'pro_societe' : 'artisan'
  const roleDuCompte = libelleDuRole(roleMenu, isPt, isProGerant, proTeamRole)
  // Mêmes entrées, mêmes droits que le menu Rétro (menu-pro/menu-btp et menu-pro/menu-artisan).
  const menuNouveau = useMenuNouveau({
    orgRole: roleMenu, isPt, isModuleEnabled, enAttente: pendingBookings.length, nonLus: unreadMsgCount,
    isProGerant, proCanAccess, proCanWrite, categories: moduleCategories, salarieDeTerrain, espaceSalarie,
    nouveauxDocuments: nouveauxDocumentsSalarie, definitionsModules: ALL_MODULES, designFinal,
  })
  const sectionDuModuleNouveau = useCallback((id: string) => sectionDuModuleSelonLeRole(roleMenu, id), [roleMenu])
  // Écrans du design final : une donnée fermée à ce compte se dit, elle ne devient pas un zéro.
  const droitsDuCompte = useMemo(() => ({
    ouvre: (ecran: string) => isProGerant || sectionOuverteAuCompte(ecran, { proCanAccess, salarieDeTerrain }),
    modifie: (module: string) => isProGerant || proCanWrite(module),
  }), [isProGerant, proCanAccess, proCanWrite, salarieDeTerrain])
  const editeurDeDevis = activePage === 'devis' && showDevisForm
  const editeurDeFacture = activePage === 'factures' && showFactureForm
  // Le document de l'autre écran ne s'ouvre pas ici : un devis ne se charge jamais dans l'éditeur de factures.
  const typeDuDocument = (convertingDevis as { docType?: string } | null)?.docType
  const documentDeLEditeur = (editeurDeDevis || typeDuDocument === 'facture' || typeDuDocument === 'avoir' ? convertingDevis : null) as Partial<DevisFactureData> | null
  const cleDeLEditeur = `${editeurDeDevis ? 'devis' : 'facture'}-${documentDeLEditeur?.id || documentDeLEditeur?.docNumber || 'neuf'}`
  const fermerLEditeur = () => { setShowDevisForm(false); setShowFactureForm(false); setConvertingDevis(null) }
  const idRubrique = groupeDeLaSection(menuNouveau.groupes, roleMenu, activePage)
  const ouvrirChantier = useCallback((id: string) => {
    navigateTo('chantiers')
    setChantierDemande(id)
  }, [navigateTo])
  const entreeEcranFinal = {
    documents: savedDocuments, lectureDocuments, relireDocuments, droits: droitsDuCompte, aller: navigateTo,
    ouvrirChantier: designFinal && droitsDuCompte.ouvre('chantiers') ? ouvrirChantier : undefined,
    rubrique: menuNouveau.groupes.find(groupe => groupe.id === idRubrique)?.nom,
  }
  // Messages d'un rendez-vous dans le design final : la fenêtre lit et envoie elle-même (components/dashboard/final/mensagens).
  const [rendezVousAuxMessages, setRendezVousAuxMessages] = useState<Booking | null>(null)
  // ── Ordre de mission reçu dans la messagerie → devis, ou facture quand le travail est fait (design final) ──
  const preremplirDepuisLaMission = (
    missionData: { titre?: string; description?: string; adresse?: string; date_souhaitee?: string; contactName?: string },
    docType: 'devis' | 'facture',
  ): Record<string, unknown> => {
    // ── Motif de la mission → prestation du catalogue (prix, unité) : lib/devis-prerempli.ts. Motif vide :
    // aucune (la première du catalogue était prise) ; un mot doit être identique, pas seulement contenu.
    const matchedService = prestationPourMotif(missionData.description || missionData.titre || '', services)

    // ── Matching client : chercher email/téléphone dans bookings existants ──
    const contactLower = (missionData.contactName || '').toLowerCase()
    const matchedBooking = contactLower.length > 2 ? bookings.find((b: Booking) => (b.notes || '').toLowerCase().includes(contactLower)) : null
    const clientEmail = matchedBooking?.client_email || ''
    const clientPhone = matchedBooking?.client_phone || ''

    // Notes de l'artisan, inchangées ; société BTP : notesOrdreDeMission, dans la langue de ses documents.
    const notesArtisan = `Mission : ${missionData.description || missionData.titre || ''}${missionData.adresse ? '\nLieu d\'intervention : ' + missionData.adresse : ''}${missionData.date_souhaitee ? '\nDate souhaitée : ' + new Date(missionData.date_souhaitee + 'T12:00:00').toLocaleDateString(dateFmtLocale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}`

    // ── Pré-remplir le document avec TOUTES les données de la mission ──
    return {
      docType,
      docTitle: matchedService?.name || missionData.titre || missionData.description || '',
      clientName: missionData.contactName || '',
      clientEmail,
      clientPhone,
      // Adresse du donneur d'ordre inconnue : laissée à saisir (le nom du contact y était recopié). Le lieu
      // de la mission est le lieu d'intervention.
      interventionAddress: missionData.adresse || '',
      // Société BTP : la date souhaitée par le donneur d'ordre n'est pas le début du chantier de son devis
      // (« Início da obra », 03/12/2026) ; elle reste dans les notes (« Date souhaitée »). Artisan inchangé.
      prestationDate: orgRole === 'pro_societe' ? '' : missionData.date_souhaitee || '',
      // Société BTP : notes visibles par le client sur le PDF, dans la langue de ses documents (03/12/2026).
      notes: orgRole === 'pro_societe' ? notesOrdreDeMission(missionData, langueDocumentsSociete) : notesArtisan,
      // Ligne au format du formulaire (ProductLine) : un identifiant et `qty`, pas `quantity`. Prix unique
      // de la prestation du catalogue, au taux normal (pays des documents de la société, de l'écran pour
      // l'artisan) ; une fourchette reste à chiffrer. Son maximum était posé comme prix HT, à 0 % (09/12/2026).
      lines: [lignePreremplie({
        id: 1,
        description: matchedService?.name || missionData.description || missionData.titre || '',
        unite: matchedService ? uniteDuCatalogue(matchedService) : 'f',
        tauxTva: orgRole === 'pro_societe' ? tauxTvaSociete : tauxTvaParDefaut(localeTva(locale)),
        prestation: matchedService,
      })],
    }
  }

  // Prestations et bibliothèque : le même écran pour une société BTP.
  const catalogueBtp = designFinal && artisan ? <PrestationsFinal artisan={artisan} {...entreeEcranFinal} />
    : <PrestationsBTPSection artisan={artisan!} orgRole={orgRole} navigateTo={navigateTo} />
  // Base clients, dans tous les designs : ce qu'ouvrent les boutons d'un client.
  const gestesDesClients = {
    onNewRdv: (clientName: string) => {
      setNewRdv({ client_name: clientName, service_id: '', date: '', time: '', address: '', notes: '', phone: '', duration: '' })
      setShowNewRdv(true)
      navigateTo('calendar')
    },
    // La fiche entière, comme le choix du même client dans le formulaire : coordonnées, SIRET, type, adresse
    // (détaillée côté société BTP), et non plus le seul nom (lib/devis-prerempli.ts, 09/12/2026).
    onNewDevis: (client: ClientPourDevis) => ouvrirDevisPrerempli({ ...prerempliDepuisClient(client, orgRole), docType: 'devis' }),
  }
  const lancerActionRapide = useCallback((id: IdActionRapide) => {
    quitterLEcran(() => executerActionRapide(id, {
      navigateTo: changerDEcran, openDevisForm, openFactureForm, setShowNewRdv, demanderCreation: setCreationDemandee, ecranAffiche: activePage,
      formulaireOuvert: activePage === 'devis' ? showDevisForm : activePage === 'factures' && showFactureForm,
    }))
  }, [changerDEcran, openDevisForm, openFactureForm, setShowNewRdv, activePage, showDevisForm, showFactureForm])
  const [confirmerSortie, setConfirmerSortie] = useState(false)
  const demanderDeconnexion = useCallback(() => {
    // Design final, comme sa maquette : le tiroir du menu (petit écran) se ferme avant la fenêtre de confirmation.
    if (designFinal) setSidebarOpen(false)
    setConfirmerSortie(true)
  }, [designFinal])
  const annulerDeconnexion = useCallback(() => setConfirmerSortie(false), [])
  const ouvrirMenuMobile = useCallback(() => setSidebarOpen(true), [])
  const fermerMenuMobile = useCallback(() => setSidebarOpen(false), [])

  const handleLogout = async () => {
    // Société BTP : les alertes météo programmées sur ce téléphone ne sonnent plus après la déconnexion (26/11/2026).
    if (orgRole === 'pro_societe') await annulerAlertesProgrammees(annulerNotification)
    // Rappels de l'agenda programmés sur ce téléphone (29/11/2026) : ne sonnent plus après la déconnexion.
    if (orgRole === 'pro_societe') await annulerRappelsTelephone(annulerNotification)
    await supabase.auth.signOut()
    window.location.href = `/${locale}/`
  }

  const firstName = artisan?.company_name?.split(' ')[0] || 'Pro'
  const initials = artisan?.company_name
    ? artisan.company_name.split(' ').filter(Boolean).map((n: string) => n[0]).join('').substring(0, 2).toUpperCase() || 'PR'
    : 'PR'

  // V5 layout applies to pro_societe AND artisan
  const isV5 = orgRole === 'pro_societe' || orgRole === 'artisan'
  // Nouveau design : menu noir, barre du haut et écrans repeints (design-nouveau.css). Rétro : la coquille V5 inchangée.
  const nouveauDesign = isV5 && designPro !== 'retro'
  let classeRacine = 'h-screen flex flex-col overflow-hidden'
  if (isV5) classeRacine = nouveauDesign ? 'v5-app dn-app' : 'v5-app'
  if (designFinal) classeRacine += ' dn-final'
  // Voile du menu ouvert, seulement là où le menu s'ouvre par un ☰ : tiroir du nouveau design jusqu'à 900 px
  // (dn-voile-menu, design-nouveau.css), ☰ du Rétro sous 768 px (« md:hidden », comme lui), V22 sous 1024 px.
  let classeVoileMenu = 'lg:hidden'
  if (isV5) classeVoileMenu = nouveauDesign ? 'dn-voile-menu' : 'md:hidden'
  if (designFinal && sidebarOpen) classeVoileMenu += ' ouvert'

  if (ficheSocieteIllisible) return <FicheSocieteIndisponible isPt={isPt} nouveauDesign={nouveauDesign} onReessayer={() => window.location.reload()} />
  if (societeIndisponible) return <FicheSocieteIndisponible isPt={isPt} nouveauDesign={nouveauDesign} message={societeIndisponible} onReessayer={() => window.location.reload()} />

  if (loading) {
    // Neutral loading screen — no V22 or V5 styling to prevent flash
    // orgRole is always 'artisan' initially so we can't branch on isV5 here
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#F2F2F0' }}>
        <div style={{ width: 28, height: 28, border: '3px solid #E0E0E0', borderTopColor: '#FFC107', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
      </div>
    )
  }

  return (
    <OrgRoleProvider orgRole={orgRole}>
    <div id={isV5 ? 'artisan-dashboard-v5' : 'artisan-dashboard-v22'} className={classeRacine}>

      {/* ── BOUTON RETOUR ADMIN : retiré (vuln privilege escalation via user_metadata) ──
          Le super_admin navigue directement sur /admin/dashboard. L'impersonation
          doit passer par un endpoint server-side gated sur app_metadata. */}

      {/* ══════════ V5 SIDEBAR ═══════��══ */}
      {nouveauDesign && (
        <MenuNouveau
          orgRole={roleMenu} groupes={menuNouveau.groupes} activePage={activePage} navigateTo={navigateTo}
          demanderDeconnexion={demanderDeconnexion} isPt={isPt} ouvert={sidebarOpen} fermer={fermerMenuMobile}
          designFinal={designFinal} rubriquesLues={rubriquesLues} reouvertures={reouvertures}
        />
      )}
      {isV5 && !nouveauDesign && orgRole === 'pro_societe' && (
        <V5Sidebar
          activePage={activePage} navigateTo={navigateTo} handleLogout={handleLogout}
          isProGerant={isProGerant} proCanAccess={proCanAccess} isModuleEnabled={isModuleEnabled}
          isPt={isPt} pendingBookings={pendingBookings} unreadMsgCount={unreadMsgCount}
          dynamicCategories={moduleCategories}
          definitionsModules={ALL_MODULES}
          salarieDeTerrain={salarieDeTerrain}
          espaceSalarie={espaceSalarie} nouveauxDocuments={nouveauxDocumentsSalarie}
          ouvertSurMobile={sidebarOpen}
        />
      )}
      {isV5 && !nouveauDesign && orgRole === 'artisan' && (
        <V5SidebarArtisan
          activePage={activePage} navigateTo={navigateTo} handleLogout={handleLogout}
          isModuleEnabled={isModuleEnabled} isPt={isPt} pendingBookings={pendingBookings}
          unreadMsgCount={unreadMsgCount}
          ouvertSurMobile={sidebarOpen}
        />
      )}

      {/* ══════════ V22 TOPBAR — non pro_societe ══════════ */}
      {!isV5 && (
      <header className="h-14 flex-shrink-0 flex items-center px-5 gap-4" style={{ background: 'var(--v22-text)', borderBottom: '2px solid var(--v22-yellow)' }}>
        <button className="lg:hidden text-white text-lg" onClick={() => setSidebarOpen(!sidebarOpen)}>☰</button>
        <a href="#" className="v22-mono text-xs font-medium tracking-wider uppercase no-underline" onClick={(e) => { e.preventDefault(); navigateTo('home') }}>
          <span style={{ color: 'var(--v22-yellow)' }}>VIT</span><span className="text-white">FIX</span>
        </a>
        <span className="v22-mono text-[10px] font-medium uppercase tracking-wide px-2 py-0.5 rounded-sm" style={{ background: 'var(--v22-yellow)', color: 'var(--v22-text)' }}>Espace Pro</span>
        {/* ── Bouton Notifications ── */}
        <div className="relative ml-auto">
          <button
            onClick={() => setShowNotifDropdown(!showNotifDropdown)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded v22-mono text-xs transition hover:bg-white/10"
            style={{ border: '1px solid rgba(255,255,255,0.25)', color: '#fff' }}
            aria-label="Notifications"
          >
            <span>Notifications</span>
            {unreadNotifCount > 0 && (
              <span className="min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full text-[10px] font-bold" style={{ background: 'var(--v22-red, #ef4444)', color: '#fff' }}>
                {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
              </span>
            )}
            <span style={{ fontSize: 10, opacity: 0.7 }}>▾</span>
          </button>
          {showNotifDropdown && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowNotifDropdown(false)} />
              <div className="absolute right-0 top-full mt-1 z-50 overflow-hidden v22-card" style={{ width: 360, maxHeight: 480 }}>
                <div className="flex items-center justify-between px-3 py-2.5" style={{ borderBottom: '1px solid var(--v22-border)' }}>
                  <span className="text-xs font-semibold" style={{ color: 'var(--v22-text)' }}>Notifications</span>
                  {unreadNotifCount > 0 && (
                    <button
                      onClick={async () => {
                        setNotifLoading(true)
                        try {
                          const token = await getDashAuthToken()
                          await fetch('/api/syndic/notify-artisan', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                            body: JSON.stringify({ mark_all_read: true, artisan_id: artisan?.user_id || '' }),
                          })
                          setNotifications(prev => prev.map(n => ({ ...n, read: true })))
                          setUnreadNotifCount(0)
                        } catch { toast.error('Impossible de marquer les notifications comme lues') }
                        finally { setNotifLoading(false) }
                      }}
                      disabled={notifLoading}
                      className="text-[10px] v22-mono hover:underline" style={{ color: 'var(--v22-yellow)' }}
                    >
                      Tout marquer lu
                    </button>
                  )}
                </div>
                <div style={{ maxHeight: 420, overflowY: 'auto' }}>
                  {notifications.length === 0 ? (
                    <div className="px-3 py-6 text-center text-xs" style={{ color: 'var(--v22-text-muted)' }}>
                      Aucune notification
                    </div>
                  ) : (
                    notifications.slice(0, 20).map((n: Notification) => (
                      <button
                        key={n.id}
                        disabled={notifLoading}
                        onClick={async () => {
                          // Marquer comme lue
                          if (!n.read) {
                            setNotifLoading(true)
                            try {
                              const token = await getDashAuthToken()
                              await fetch('/api/syndic/notify-artisan', {
                                method: 'PATCH',
                                headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                                body: JSON.stringify({ notification_id: n.id, artisan_id: artisan?.user_id }),
                              })
                              setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, read: true } : x))
                              setUnreadNotifCount(prev => Math.max(0, prev - 1))
                            } catch { toast.error('Impossible de marquer la notification comme lue') }
                            finally { setNotifLoading(false) }
                          }
                          setShowNotifDropdown(false)
                          // Navigation selon le type
                          if (n.type === 'message' || n.type === 'booking_message') navigateTo('messages')
                          else if (n.type === 'new_booking') {
                            // Ouvrir le booking detail directement
                            let dataJson: Record<string, unknown> = {}
                            try { dataJson = typeof n.data_json === 'string' ? JSON.parse(n.data_json || '{}') : (n.data_json || {}) } catch { /* malformed JSON */ }
                            const bookingId = dataJson.booking_id
                            const found = bookingId ? bookings.find((b: Booking) => b.id === bookingId) : null
                            if (found) {
                              setSelectedBooking(found)
                              setShowBookingDetail(true)
                              navigateTo('calendar')
                            } else {
                              navigateTo('calendar')
                            }
                          }
                          else if (notificationOuvreMessagerie(n)) navigateTo('messages') // ordre de mission : à accepter dans Messagerie > Pro
                          else if (n.type === 'new_mission' || n.type === 'planning_change') navigateTo('calendar')
                          else if (n.type === 'devis_signed') navigateTo('devis')
                          else if (n.type === 'tva_threshold') navigateTo('comptabilite')
                          else if (n.type?.startsWith('marketplace_')) navigateTo('marketplace_btp')
                          else navigateTo('home')
                        }}
                        className="w-full px-3 py-2.5 text-left flex items-start gap-2.5 transition text-xs hover:bg-[var(--v22-bg)]"
                        style={{ background: n.read ? 'transparent' : 'rgba(250, 204, 21, 0.04)', borderBottom: '1px solid var(--v22-border)' }}
                      >
                        <span style={{ fontSize: 8, marginTop: 4, color: n.read ? 'var(--v22-text-muted)' : 'var(--v22-yellow)' }}>
                          {n.read ? '○' : '●'}
                        </span>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium truncate" style={{ color: 'var(--v22-text)' }}>{n.title}</div>
                          {n.body && <div className="truncate mt-0.5" style={{ color: 'var(--v22-text-muted)', fontSize: 11 }}>{n.body}</div>}
                          <div className="mt-1 v22-mono" style={{ color: 'var(--v22-text-muted)', fontSize: 10 }}>
                            {(() => {
                              const diff = Date.now() - new Date(n.created_at || '').getTime()
                              const mins = Math.floor(diff / 60000)
                              if (mins < 1) return 'à l\'instant'
                              if (mins < 60) return `${mins}min`
                              const hours = Math.floor(mins / 60)
                              if (hours < 24) return `${hours}h`
                              return `${Math.floor(hours / 24)}j`
                            })()}
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </>
          )}
        </div>
        <div className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold v22-mono" style={{ background: 'var(--v22-yellow)', color: 'var(--v22-text)' }}>
          {initials}
        </div>
      </header>
      )}

      {/* ══════════ BODY ══════════ */}
      <div className={isV5 ? 'v5-main' : 'flex flex-1 overflow-hidden'}>

      {/* ── V5 header (inside v5-main column) ── */}
      {nouveauDesign && (
        <EnTeteNouveau
          isPt={isPt} artisan={artisan} libelleRole={designFinal ? personneEtRole(personne, artisan?.company_name, roleDuCompte) : roleDuCompte}
          salarieDeTerrain={salarieDeTerrain}
          notifications={notifications} showNotifDropdown={showNotifDropdown} setShowNotifDropdown={setShowNotifDropdown}
          unreadNotifCount={unreadNotifCount} setUnreadNotifCount={setUnreadNotifCount}
          setNotifications={setNotifications} notifLoading={notifLoading} setNotifLoading={setNotifLoading}
          getDashAuthToken={getDashAuthToken} bookings={bookings}
          setSelectedBooking={setSelectedBooking} setShowBookingDetail={setShowBookingDetail}
          navigateTo={navigateTo} ouvrirParLaRecherche={ouvrirParLaRecherche} ouvrirMenu={ouvrirMenuMobile} menuOuvert={sidebarOpen}
          cherchables={menuNouveau.cherchables} actions={menuNouveau.actions}
          sectionDuModule={sectionDuModuleNouveau} lancerAction={lancerActionRapide}
          demanderDeconnexion={demanderDeconnexion} designFinal={designFinal}
        />
      )}
      {isV5 && !nouveauDesign && (
        <V5Header
          artisan={artisan} initials={initials} notifications={notifications}
          showNotifDropdown={showNotifDropdown} setShowNotifDropdown={setShowNotifDropdown}
          unreadNotifCount={unreadNotifCount} setUnreadNotifCount={setUnreadNotifCount}
          setNotifications={setNotifications} notifLoading={notifLoading} setNotifLoading={setNotifLoading}
          getDashAuthToken={getDashAuthToken} bookings={bookings}
          setSelectedBooking={setSelectedBooking} setShowBookingDetail={setShowBookingDetail}
          navigateTo={navigateTo} sidebarOpen={sidebarOpen} setSidebarOpen={setSidebarOpen}
        />
      )}

      {/* ══════════ V22 SIDEBAR — conciergerie & gestionnaire only ══════════ */}
      {estRoleV22(orgRole) && (
        <V22Sidebar
          orgRole={orgRole} activePage={activePage} navigateTo={navigateTo} isModuleEnabled={isModuleEnabled}
          t={t} isPt={isPt} ouvert={sidebarOpen} aTraiter={unreadMsgCount + pendingBookings.length}
          seDeconnecter={async () => { await supabase.auth.signOut(); window.location.href = `/${locale}/` }}
        />
      )}

      {/* Voile du menu ouvert : seulement là où le ☰ existe (classeVoileMenu), sans quoi un téléphone que l'on fait
          pivoter au-delà de ce seuil, menu ouvert, garderait la page sous le voile. Décoratif (aria-hidden) : au clavier,
          le ☰ ou le choix d'une entrée referme le menu. Design final : toujours dans la page, pour ses fondus ; sans la
          classe « ouvert », il est transparent et ne reçoit aucun clic (coquille-finale.css). */}
      {(sidebarOpen || designFinal) && (
        <div className={`fixed inset-0 z-30 ${classeVoileMenu} bg-black/50`} aria-hidden="true" onClick={() => setSidebarOpen(false)} />
      )}

      {/* ══════════ CONTENT ══════════ */}
      <main className={isV5 ? 'v5-ct' : 'flex-1 overflow-y-auto p-6'} style={isV5 ? undefined : { background: 'var(--v22-bg)' }}
        ref={zoneEcran} {...(designFinal && ZONE_FOCALISABLE)}>

          {/* Fil « Tableau de bord › rubrique » au-dessus du titre de l'écran (nouveau design) ; un écran final a le sien. */}
          {nouveauDesign && !(designFinal && estUnEcranFinal(activePage)) && (
            <FilAriane groupes={menuNouveau.groupes} orgRole={roleMenu} activePage={activePage} isPt={isPt} navigateTo={navigateTo} />
          )}

          {/* ────── HOME ────── */}
          {activePage === 'home' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro no painel' : 'Erreur dans le tableau de bord'}>
            {designFinal && artisan ? <TableauDeBordFinal
              artisan={artisan} reservations={bookings} demandes={pendingBookings}
              lectureReservations={lectureReservations} relireReservations={relireReservations}
              messagesNonLus={unreadMsgCount} expediteurs={unreadMsgSenders}
              actions={menuNouveau.actions} lancerAction={lancerActionRapide} {...entreeEcranFinal}
            /> : <HomeSection
              artisan={artisan!} orgRole={orgRole} bookings={bookings} services={services}
              pendingBookings={pendingBookings} completedBookings={completedBookings}
              firstName={firstName}
              navigateTo={navigateTo} setShowNewRdv={setShowNewRdv}
              setShowDevisForm={setShowDevisForm} setShowFactureForm={setShowFactureForm}
              openDevisForm={openDevisForm} openFactureForm={openFactureForm}
              setActivePage={navigateTo} setSidebarOpen={setSidebarOpen}
              openNewMotif={openNewMotif}
              documentsEnregistres={savedDocuments} pays={paysSociete}
            />}
            </SectionErrorBoundary>
          )}

          {/* ────── AGENDA ────── */}
          {activePage === 'calendar' && orgRole === 'pro_societe' && artisan && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na agenda' : "Erreur dans l'agenda"}>
            {designFinal ? <AgendaFinal
              artisan={artisan} bookings={bookings} lectureReservations={lectureReservations} relireReservations={relireReservations}
              getCalendarHours={getCalendarHours} absences={absences}
              isDateAbsent={isDateAbsent} deleteAbsence={deleteAbsence}
              showAbsenceModal={showAbsenceModal} setShowAbsenceModal={setShowAbsenceModal}
              newAbsence={newAbsence} setNewAbsence={setNewAbsence} createAbsence={createAbsence}
              updateBookingStatus={updateBookingStatus}
              openDashMessages={setRendezVousAuxMessages} transformBookingToDevis={handleTransformBookingToDevis}
              showNewRdv={showNewRdv} setShowNewRdv={setShowNewRdv} newRdv={newRdv}
              showBookingDetail={showBookingDetail} setShowBookingDetail={setShowBookingDetail}
              selectedBooking={selectedBooking} setSelectedBooking={setSelectedBooking} {...entreeEcranFinal}
            /> : <AgendaBtpSection
              artisan={artisan} bookings={bookings} pendingBookings={pendingBookings}
              getCalendarHours={getCalendarHours} availability={availability}
              isDateAbsent={isDateAbsent} deleteAbsence={deleteAbsence}
              showAbsenceModal={showAbsenceModal} setShowAbsenceModal={setShowAbsenceModal}
              newAbsence={newAbsence} setNewAbsence={setNewAbsence} createAbsence={createAbsence}
              updateBookingStatus={updateBookingStatus}
              openDashMessages={openDashMessages} transformBookingToDevis={handleTransformBookingToDevis}
              onNavigate={navigateTo}
              showNewRdv={showNewRdv} setShowNewRdv={setShowNewRdv} newRdv={newRdv}
              showBookingDetail={showBookingDetail} setShowBookingDetail={setShowBookingDetail}
              selectedBooking={selectedBooking} setSelectedBooking={setSelectedBooking} pays={paysSociete}
            />}
            </SectionErrorBoundary>
          )}
          {activePage === 'calendar' && orgRole !== 'pro_societe' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na agenda' : "Erreur dans l'agenda"}>
            <CalendarSection
              artisan={artisan!} bookings={bookings} services={services}
              pendingBookings={pendingBookings} completedBookings={completedBookings}
              calendarView={calendarView} setCalendarView={setCalendarView}
              selectedDay={selectedDay} setSelectedDay={setSelectedDay}
              showNewRdv={showNewRdv} setShowNewRdv={setShowNewRdv}
              newRdv={newRdv} setNewRdv={setNewRdv}
              showAbsenceModal={showAbsenceModal} setShowAbsenceModal={setShowAbsenceModal}
              newAbsence={newAbsence} setNewAbsence={setNewAbsence}
              showBookingDetail={showBookingDetail} setShowBookingDetail={setShowBookingDetail}
              selectedBooking={selectedBooking} setSelectedBooking={setSelectedBooking}
              getCalendarTitle={getCalendarTitle} navigateCalendar={navigateCalendar}
              getCalendarHours={getCalendarHours} getBookingsForDate={getBookingsForDate}
              isDateAbsent={isDateAbsent} getWorkingWeekDates={getWorkingWeekDates}
              getMonthDays={getMonthDays}
              handleEmptyCellClick={handleEmptyCellClick} handleBookingClick={handleBookingClick}
              createRdvManual={createRdvManual} createAbsence={createAbsence}
              deleteAbsence={deleteAbsence} updateBookingStatus={updateBookingStatus}
              transformBookingToDevis={handleTransformBookingToDevis} openDashMessages={openDashMessages}
              DAY_NAMES={DAY_NAMES} DAY_SHORT={DAY_SHORT}
              orgRole={orgRole}
            />
            </SectionErrorBoundary>
          )}

          {/* ────── HORAIRES D'OUVERTURE ────── */}
          {activePage === 'horaires' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos horários' : "Erreur dans les horaires"}>
            {designFinal && artisan ? (
              <HorairesFinal
                artisan={artisan} services={servicesLus ? services : null} horaires={availHook} lecture={lectureHoraires}
                relire={chargerAgenda} {...entreeEcranFinal}
              />
            ) : <HorairesSection
              artisan={artisan!} services={services} availability={availability}
              dayServices={dayServices} autoAccept={autoAccept} savingAvail={savingAvail}
              toggleAutoAccept={toggleAutoAccept} toggleDayAvailability={toggleDayAvailability}
              updateAvailabilityTime={updateAvailabilityTime} toggleDayService={toggleDayService}
              saveAllDayServices={availHook.saveAllDayServices}
              DAY_NAMES={DAY_NAMES} orgRole={orgRole}
            />}
            </SectionErrorBoundary>
          )}

          {/* ────── MOTIFS / PRESTATIONS - FULL CRUD ────── */}
          {(activePage === 'motifs' || activePage === 'prestations') && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos serviços' : 'Erreur dans les services'}>
            {orgRole === 'pro_societe' ? catalogueBtp : (
              <MotifsSection
                services={services}
                showMotifModal={showMotifModal} setShowMotifModal={setShowMotifModal}
                editingMotif={editingMotif} motifForm={motifForm} setMotifForm={setMotifForm}
                savingMotif={savingMotif} openNewMotif={openNewMotif} openEditMotif={openEditMotif}
                saveMotif={saveMotif} toggleMotifActive={toggleMotifActive} deleteMotif={deleteMotif}
                getPriceRangeLabel={(s: Service) => getPriceRangeLabel(s, t('proDash.onQuote'))} getPricingUnit={getPricingUnit} getCleanDescription={getCleanDescription}
                orgRole={orgRole} artisan={artisan}
              />
            )}
            </SectionErrorBoundary>
          )}

          {/* ────── MESSAGERIE V2 ────── */}
          {(activePage === 'messages' || activePage === 'comm_pro') && artisan && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas mensagens' : 'Erreur dans la messagerie'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal ? <MensagensFinal
              artisan={artisan} documentsEnregistres={savedDocuments} onConversationRead={refreshUnreadMsgCount}
              reservations={bookings} lectureReservations={lectureReservations} relireReservations={relireReservations} isDateAbsent={isDateAbsent}
              ouvrirMessagesDuRendezVous={setRendezVousAuxMessages} degagerLeBas={setBasOccupe}
              proposerDevis={(mission) => ouvrirDevisPrerempli(preremplirDepuisLaMission(mission, 'devis'))}
              facturer={(mission) => ouvrirFacturePreremplie(preremplirDepuisLaMission(mission, 'facture'))} {...entreeEcranFinal}
            /> : <div className="animate-fadeIn" style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 64px)' }}>
              {!isV5 && (
              <div className="v22-page-header" style={{ flexShrink: 0 }}>
                <div className="v22-page-title">💬 {t('proDash.modules.messaging')}</div>
                <div className="v22-page-sub">{t('proDash.messaging.subtitle')}</div>
              </div>
              )}
              <div style={{ flex: 1, minHeight: 0, padding: isV5 ? '0' : '12px' }}>
            <MessagerieArtisan
              artisan={artisan!}
              orgRole={orgRole}
              navigateTo={navigateTo}
              onConversationRead={refreshUnreadMsgCount}
              documentsEnregistres={savedDocuments}
              onProposerDevis={(missionData) => ouvrirDevisPrerempli(preremplirDepuisLaMission(missionData, 'devis'))}
            />
              </div>
            </div>}
            </FiletSocieteBtp>
          )}


          {/* ────── DEVIS ET FACTURES : l'éditeur du design final ────── */}
          {designFinal && artisan && (editeurDeDevis || editeurDeFacture) && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro no editor' : "Erreur dans l'éditeur"}>
              <EditeurFinal
                cle={cleDeLEditeur} artisan={artisan} {...entreeEcranFinal} services={services as unknown as ServiceBasic[]} bookings={bookings as unknown as BookingBasic[]}
                genre={editeurDeDevis ? 'devis' : 'facture'} ouvert={documentDeLEditeur} garder={(doc) => setConvertingDevis(doc as typeof convertingDevis)}
                ouvrirEditeur={(doc) => (editeurDeDevis ? openDevisForm : openFactureForm)(doc as typeof convertingDevis)}
                modifierDocuments={setSavedDocuments} fermer={fermerLEditeur} degagerLeBas={setBasOccupe}
              />
            </SectionErrorBoundary>
          )}

          {/* ────── DEVIS ────── */}
          {activePage === 'devis' && !(designFinal && artisan && editeurDeDevis) && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos orçamentos' : 'Erreur dans les devis'}>
            {designFinal && artisan ? <DevisFinal
              artisan={artisan} {...entreeEcranFinal} modifierDocuments={setSavedDocuments} ouvrirEditeur={openDevisForm as (devis?: unknown) => void}
            /> : <DevisSection
              artisan={artisan!} services={services} bookings={bookings}
              /* eslint-disable @typescript-eslint/no-explicit-any */
              savedDocuments={savedDocuments as any} setSavedDocuments={setSavedDocuments as any}
              showDevisForm={showDevisForm} setShowDevisForm={setShowDevisForm}
              convertingDevis={convertingDevis as any} setConvertingDevis={setConvertingDevis as any}
              openDevisForm={openDevisForm as any}
              convertDevisToFacture={handleConvertDevisToFacture as any}
              /* eslint-enable @typescript-eslint/no-explicit-any */
            />}
            </SectionErrorBoundary>
          )}

          {/* ────── FACTURES ────── */}
          {activePage === 'factures' && !(designFinal && artisan && editeurDeFacture) && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nas faturas' : 'Erreur dans les factures'}>
            {designFinal && artisan ? <FacturesFinal
              artisan={artisan} {...entreeEcranFinal} modifierDocuments={setSavedDocuments} ouvrirEditeur={openFactureForm}
            /> : <FacturesSection
              artisan={artisan!} services={services} bookings={bookings}
              /* eslint-disable @typescript-eslint/no-explicit-any */
              savedDocuments={savedDocuments as any} setSavedDocuments={setSavedDocuments as any}
              showFactureForm={showFactureForm} setShowFactureForm={setShowFactureForm}
              convertingDevis={convertingDevis as any} setConvertingDevis={setConvertingDevis as any}
              openFactureForm={openFactureForm as any}
              /* eslint-enable @typescript-eslint/no-explicit-any */
            />}
            </SectionErrorBoundary>
          )}

          {/* ────── STATISTIQUES ────── */}
          {activePage === 'stats' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nas estatísticas' : 'Erreur dans les statistiques'}>
            {designFinal && artisan ? <StatistiquesFinal artisan={artisan} {...entreeEcranFinal} />
              : <StatsRevenusSection artisan={artisan!} bookings={bookings} services={services} pendingBookings={pendingBookings} completedBookings={completedBookings} totalRevenue={totalRevenue} activePage="stats" orgRole={orgRole} savedDocuments={savedDocuments} />}
            </SectionErrorBoundary>
          )}

          {/* ────── REVENUS ────── */}
          {activePage === 'revenus' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nas receitas' : 'Erreur dans les revenus'}>
            {designFinal && artisan ? <RecettesFinal artisan={artisan} {...entreeEcranFinal} />
              : <StatsRevenusSection artisan={artisan!} bookings={bookings} services={services} pendingBookings={pendingBookings} completedBookings={completedBookings} totalRevenue={totalRevenue} activePage="revenus" orgRole={orgRole} savedDocuments={savedDocuments} />}
            </SectionErrorBoundary>
          )}

          {/* ────── PARAMETRES ────── */}
          {activePage === 'settings' && (
            // C'est d'ici qu'une société change de design : si l'écran tombe en panne, sa carte « Design » reste.
            <SectionErrorBoundary
              key={designFinal ? 'final' : 'settings'} locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nas definições' : 'Erreur dans les paramètres'}
              secours={orgRole === 'pro_societe' && <CarteDesign isPt={isPt} espace="societe" />}
            >
            {designFinal && artisan && paysSociete ? (
              <PerfilFinal
                artisan={artisan} {...entreeEcranFinal} reglages={setHook} changerLaFiche={setArtisan} initials={initials} pays={paysSociete}
                ficheModifiable={peutModifierFicheDeMonProfil(estSousCompteSociete(artisan), proPermissions)} ficheEnTeteSeulement={ficheEnTeteSeulement}
                accepteAuto={autoAccept} basculerAcceptation={toggleAutoAccept}
              />
            ) : (
            <SettingsSection
              artisan={artisan!}
              orgRole={orgRole}
              pays={paysSociete}
              initials={initials}
              settingsForm={settingsForm}
              setSettingsForm={setSettingsForm}
              savingSettings={savingSettings}
              saveSettings={saveSettings}
              autoAccept={autoAccept}
              toggleAutoAccept={toggleAutoAccept}
              ficheModifiable={peutModifierFicheDeMonProfil(estSousCompteSociete(artisan), proPermissions)}
              ficheEnTeteSeulement={ficheEnTeteSeulement}
              profilePhotoPreview={profilePhotoPreview}
              setProfilePhotoPreview={setProfilePhotoPreview}
              profilePhotoFile={profilePhotoFile}
              setProfilePhotoFile={setProfilePhotoFile}
              profilePhotoUploading={profilePhotoUploading}
              uploadDocument={uploadDocument}
              setProfilePhotoUploading={setProfilePhotoUploading}
              uploadMsg={uploadMsg}
              setUploadMsg={setUploadMsg}
            />
            )}
            </SectionErrorBoundary>
          )}

          {/* ────── MODULES ────── */}
          {activePage === 'modules' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos módulos' : 'Erreur dans les modules'}>
            {designFinal && artisan ? (
              <ModulosFinal
                artisan={artisan} {...entreeEcranFinal} definitions={ALL_MODULES} modulesConfig={modulesConfig} saveModulesConfig={saveModulesConfig}
                categories={moduleCategories} setCategories={setModuleCategories} rubriquesLues={rubriquesLues}
              />
            ) : (
              <ModulesSection
                orgRole={orgRole}
                ALL_MODULES={ALL_MODULES}
                modulesConfig={modulesConfig}
                saveModulesConfig={saveModulesConfig}
                moveModule={moveModule}
                categoriesOrder={categoriesOrder}
                saveCategoriesOrder={saveCategoriesOrder}
                moveCategory={moveCategory}
                reorderModuleTo={reorderModuleTo}
                reorderCategoryTo={reorderCategoryTo}
                CATEGORIES_DEFAULT={CATEGORIES_DEFAULT}
                categories={moduleCategories}
                setCategories={setModuleCategories}
              />
            )}
            </SectionErrorBoundary>
          )}

          {/* ────── COMPTABILITÉ ────── */}
          {activePage === 'comptabilite' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na contabilidade' : 'Erreur dans la comptabilité'}>
              {designFinal && artisan && paysSociete ? <ContabilidadeFinal
                artisan={artisan} {...entreeEcranFinal} bookings={bookings} lectureReservations={lectureReservations} relireReservations={relireReservations}
                services={services} pays={paysSociete} nouvelleFacture={ouvrirNouvelleFacture}
              /> : <ComptabiliteSection
                bookings={bookings}
                savedDocuments={savedDocuments} lectureDocuments={lectureDocuments} relireDocuments={relireDocuments}
                artisan={artisan!}
                services={services}
                orgRole={orgRole}
                pays={paysSociete}
                navigateTo={navigateTo}
              />}
            </SectionErrorBoundary>
          )}

          {/* ────── MATÉRIAUX & PRIX ────── */}
          {activePage === 'materiaux' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos materiais' : 'Erreur dans les matériaux'}>
              <MateriauxSection
                artisan={artisan!}
                orgRole={orgRole}
                pays={paysSociete}
                onExportDevis={(lines: DevisLine[]) => ouvrirDevisPrerempli({ docType: 'devis', lines })}
              />
            </SectionErrorBoundary>
          )}

          {/* ────── ESTIMATION MATÉRIAUX (quantitatifs DTU) ────── */}
          {activePage === 'estimation_materiaux' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na estimativa' : 'Erreur dans l\'estimation'}>
              {designFinal && artisan ? <EstimativaFinal artisan={artisan} {...entreeEcranFinal} isAdminOverride={showAdminBtn} /> : (
                <EstimationMateriauxSection
                  artisan={artisan}
                  isAdminOverride={showAdminBtn}
                  pays={paysSociete}
                />
              )}
            </SectionErrorBoundary>
          )}

          {/* ────── DICTIONNAIRE MATÉRIAUX (matériaux à utiliser selon la situation) ────── */}
          {activePage === 'dictionnaire_materiaux' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro no dicionário de materiais' : 'Erreur dans le dictionnaire matériaux'}>
              {designFinal && artisan ? <DicionarioFinal artisan={artisan} {...entreeEcranFinal} /> : <DictionnaireMateriauxSection pays={paysSociete} />}
            </SectionErrorBoundary>
          )}



          {/* ────── BOURSE AUX MARCHÉS ────── */}
          {activePage === 'marches' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na bolsa de oportunidades' : 'Erreur dans la bourse aux marchés'}>
              {designFinal && artisan
                ? <BolsaFinal artisan={artisan} {...entreeEcranFinal} />
                : <BourseAuxMarchesSection artisan={artisan!} orgRole={orgRole} navigateTo={navigateTo} pays={paysSociete} />}
            </SectionErrorBoundary>
          )}

          {/* ────── MARKETPLACE PRO BTP ────── */}
          {activePage === 'marketplace_btp' && artisan && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro no Marketplace da construção' : 'Erreur dans le Marketplace BTP'}>
              {designFinal ? <MarketplaceFinal artisan={artisan} {...entreeEcranFinal} /> : <MarketplaceProBTPSection artisan={artisan!} orgRole={orgRole} pays={paysSociete} />}
            </SectionErrorBoundary>
          )}

          {/* ────── DEVIS PRO BTP ────── */}
          {activePage === 'rfq_btp' && orgRole === 'pro_societe' && artisan && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos orçamentos de fornecedores' : 'Erreur dans les devis pro'}>
              {designFinal
                ? <RfqFinal artisan={artisan} {...entreeEcranFinal} />
                : <RFQSection artisan={artisan!} orgRole={orgRole} pays={paysSociete} />}
            </SectionErrorBoundary>
          )}

          {/* ────── WALLET CONFORMITÉ ────── */}
          {activePage === 'wallet' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro na conformidade' : 'Erreur dans la conformité'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan
              ? <ConformidadeFinal artisan={artisan} {...entreeEcranFinal} />
              : <div className="animate-fadeIn"><WalletConformiteSection artisan={artisan!} orgRole={orgRole} pays={paysSociete} /></div>}
            </FiletSocieteBtp>
          )}

          {/* ────── CARNET DE VISITE / PORTFOLIO ────── */}
          {activePage === 'portfolio' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas referências' : 'Erreur dans les références'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <ReferencesFinal artisan={artisan} {...entreeEcranFinal} /> : <div className="animate-fadeIn">
              <CarnetDeVisiteSection artisan={artisan!} orgRole={orgRole} />
            </div>}
            </FiletSocieteBtp>
          )}

          {/* ────── BASE CLIENTS ────── */}
          {activePage === 'clients' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na secção de clientes' : 'Erreur dans la section clients'}>
            {designFinal && artisan ? <ClientsFinal artisan={artisan} {...entreeEcranFinal} {...gestesDesClients} />
              : <ClientsSection artisan={artisan!} bookings={bookings} services={services} orgRole={orgRole} {...gestesDesClients} />}
            </SectionErrorBoundary>
          )}

          {/* ────── ÉQUIPES (Société BTP) ────── */}
          {activePage === 'equipes' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas equipas' : 'Erreur dans les équipes'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan
              ? <EquipesFinal artisan={artisan} {...entreeEcranFinal} creationDemandee={creationDemandee === 'equipe'} creationServie={creationServie} />
              : <EquipesBTPV2 artisan={artisan!} orgRole={orgRole} creationDemandee={creationDemandee === 'equipe'} creationServie={creationServie} />}
            </FiletSocieteBtp>
          )}

          {/* ────── CHANTIERS V2 (Société BTP) — Supabase + GPS ────── */}
          {activePage === 'chantiers' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas obras' : 'Erreur dans les chantiers'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan
              ? <ChantiersFinal artisan={artisan} {...entreeEcranFinal} creationDemandee={creationDemandee === 'chantier'} creationServie={creationServie}
                  chantierDemande={chantierDemande} chantierServi={chantierServi} />
              : <ChantiersBTPV2 artisan={artisan!} orgRole={orgRole} pays={paysSociete} lectureSeule={!isProGerant && !proCanWrite('chantiers')}
                  gestionMateriaux={isProGerant || (proCanWrite('chantiers') && proCanWrite('compta_btp'))}
                  depensesVisibles={isProGerant || proCanWrite('compta_btp')}
                  creationDemandee={creationDemandee === 'chantier'} creationServie={creationServie} />}
            </FiletSocieteBtp>
          )}

          {/* ────── GANTT (Société BTP) ────── */}
          {activePage === 'gantt' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro no planeamento Gantt' : 'Erreur dans le planning Gantt'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <GanttFinal artisan={artisan} {...entreeEcranFinal} /> : (
              <div className="p-4 lg:p-5 animate-fadeIn">
                <GanttSection userId={artisan?.id || ''} authUserId={artisan?.user_id || ''} orgRole={orgRole} pays={paysSociete} devisParLeServeur={estSousCompteSociete(artisan)} />
              </div>
            )}
            </FiletSocieteBtp>
          )}

          {/* ────── SITUATIONS DE TRAVAUX (Société BTP) ────── */}
          {activePage === 'situations' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nos autos de medição' : 'Erreur dans les situations de travaux'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <SituationsFinal artisan={artisan} {...entreeEcranFinal} />
              : <div className="p-4 lg:p-5 animate-fadeIn">
                <SituationsTravaux userId={artisan?.id || ''} authUserId={artisan?.user_id || ''} orgRole={orgRole} />
              </div>}
            </FiletSocieteBtp>
          )}

          {/* ────── RETENUES DE GARANTIE (Société BTP) ────── */}
          {activePage === 'garanties' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas retenções para garantia' : 'Erreur dans les retenues de garantie'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <RetenuesFinal artisan={artisan} {...entreeEcranFinal} />
              : <div className="p-4 lg:p-5 animate-fadeIn">
                <RetenuesGarantieSection userId={artisan?.id || ''} authUserId={artisan?.user_id || ''} orgRole={orgRole} />
              </div>}
            </FiletSocieteBtp>
          )}

          {/* ────── POINTAGE GÉO V2 (Société BTP) — GPS + Manuel ────── */}
          {activePage === 'pointage' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro no registo de horas' : 'Erreur dans le pointage'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan
              ? <PointageFinal artisan={artisan} {...entreeEcranFinal} saisieDemandee={creationDemandee === 'heures'} saisieServie={creationServie} />
              : <div className="p-4 lg:p-5 animate-fadeIn">
                <PointageGeoSection artisan={artisan!} orgRole={orgRole} pays={paysSociete}
                  saisieDemandee={creationDemandee === 'heures'} saisieServie={creationServie} />
              </div>}
            </FiletSocieteBtp>
          )}

          {/* ────── OUTILLAGE ET VÉHICULES (Société BTP) — répertoire et vérification du vendredi ────── */}
          {activePage === 'outillage' && orgRole === 'pro_societe' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas ferramentas e viaturas' : 'Erreur dans l’outillage'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <OutillageFinal artisan={artisan} {...entreeEcranFinal} />
              : <div className="p-4 lg:p-5 animate-fadeIn"><OutillageSection /></div>}
            </FiletSocieteBtp>
          )}

          {/* ────── MON ESPACE SALARIÉ (employé invité d'une société BTP) — fiches de paie, contrat, heures, droits ────── */}
          {activePage === 'espace_salarie' && orgRole === 'pro_societe' && espaceSalarie && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro na sua área' : 'Erreur dans votre espace'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <MinhaAreaFinal artisan={artisan} {...entreeEcranFinal} onNouveauxChange={setNouveauxDocumentsSalarie} />
              : <div className="p-4 lg:p-5 animate-fadeIn"><EspaceSalarieSection onNouveauxChange={setNouveauxDocumentsSalarie} /></div>}
            </FiletSocieteBtp>
          )}

          {/* ────── SEGUROS (Société BTP) — assurances des viaturas et de l'entreprise, échéances de renouvellement ────── */}
          {activePage === 'seguros' && orgRole === 'pro_societe' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nos seguros' : 'Erreur dans les assurances'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <SegurosFinal artisan={artisan} {...entreeEcranFinal} />
              : <div className="p-4 lg:p-5 animate-fadeIn"><SegurosSection /></div>}
            </FiletSocieteBtp>
          )}

          {/* ────── SOUS-TRAITANCE DC4 (Société BTP) ────── */}
          {activePage === 'sous_traitance' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro na subempreitada' : 'Erreur dans la sous-traitance'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <SubempreitadasFinal artisan={artisan} {...entreeEcranFinal} /> : <div className="p-4 lg:p-5 animate-fadeIn">
              <SousTraitanceDC4Section userId={artisan?.id || ''} authUserId={artisan?.user_id || ''} orgRole={orgRole} pays={paysSociete} />
            </div>}
            </FiletSocieteBtp>
          )}

          {/* ────── RENTABILITÉ CHANTIER (Société BTP) ────── */}
          {activePage === 'rentabilite' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro na rentabilidade' : 'Erreur dans la rentabilité'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <RentabilidadeFinal artisan={artisan} {...entreeEcranFinal} />
              : <div className="p-4 lg:p-5 animate-fadeIn">
                <RentabiliteChantierSection artisan={artisan!} orgRole={orgRole} savedDocuments={savedDocuments} pays={paysSociete} />
              </div>}
            </FiletSocieteBtp>
          )}

          {/* ────── COMPTA INTELLIGENTE BTP ────── */}
          {activePage === 'compta_btp' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro na contabilidade IA' : 'Erreur dans la comptabilité IA'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <ContabilidadeIaFinal artisan={artisan} {...entreeEcranFinal} /> : (
              <div className="p-4 lg:p-5 animate-fadeIn">
                <ComptaBTPSection artisan={artisan!} orgRole={orgRole} />
              </div>
            )}
            </FiletSocieteBtp>
          )}

          {/* ────── CONTAS (Société BTP) — talões, faturas et recibos des dépenses de l'équipe, en photo, par mois ────── */}
          {activePage === 'contas' && orgRole === 'pro_societe' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas contas' : 'Erreur dans les notes de frais'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <ContasFinal artisan={artisan} {...entreeEcranFinal} /> : (
              <div className="p-4 lg:p-5 animate-fadeIn">
                <ContasSection userId={artisan?.id || ''} authUserId={artisan?.user_id || ''} pays={paysSociete} />
              </div>
            )}
            </FiletSocieteBtp>
          )}

          {/* ────── AGENTS IA (Société BTP) — Fixy, Max Expert, Léa, Alfredo, Tempo, comme le dashboard syndic v54.
              Ni pour le salarié de terrain (comme la bulle Fixy), ni pour un autre métier. ────── */}
          {(activePage === 'agent_fixy' || activePage === 'agent_max' || activePage === 'agent_lea' || activePage === 'agent_alfredo' || activePage === 'agent_tempo') && orgRole === 'pro_societe' && artisan && !salarieDeTerrain && (
            <FiletSocieteBtp actif titre={isPt ? 'Erro nos agentes IA' : 'Erreur dans les agents IA'} locale={isPt ? 'pt' : 'fr'}>
              {designFinal
                ? <AgentesFinal {...entreeEcranFinal} artisan={artisan} agent={agentDeLaSection(activePage) ?? 'fixy'} pays={paysSociete} menu={menuNouveau.groupes} modules={ALL_MODULES} />
                : <AgentsIaBtp agent={agentDeLaSection(activePage) ?? 'fixy'} isPt={isPt} artisanId={artisan.id} userId={artisan.user_id || ''} pays={paysSociete} />}
            </FiletSocieteBtp>
          )}

          {/* ────── RECRUTEMENT SOUS-TRAITANTS (Société BTP) ────── */}
          {activePage === 'sous_traitance_offres' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro no recrutamento de subempreiteiros' : 'Erreur dans le recrutement de sous-traitants'} locale={isPt ? 'pt' : 'fr'}>
              {designFinal && artisan ? <RecrutarFinal artisan={artisan} {...entreeEcranFinal} /> : (
                <div className="p-4 lg:p-5 animate-fadeIn">
                  <SousTraitanceOffresSection artisan={artisan!} orgRole={orgRole} />
                </div>
              )}
            </FiletSocieteBtp>
          )}

          {/* ────── DPGF APPELS D'OFFRES (Société BTP) ────── */}
          {activePage === 'dpgf' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nos concursos' : 'Erreur dans les appels d’offres'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <ConcursosFinal artisan={artisan} {...entreeEcranFinal} /> : <div className="p-4 lg:p-5 animate-fadeIn">
              <DPGFSection userId={artisan?.id || ''} authUserId={artisan?.user_id || ''} orgRole={orgRole} country={paysSociete} />
            </div>}
            </FiletSocieteBtp>
          )}

          {/* ────── PROPRIÉTÉS (Conciergerie) ────── */}
          {activePage === 'proprietes' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans les propriétés">
            <ProprietesConciergerieSection artisan={artisan!} />
            </SectionErrorBoundary>
          )}

          {/* ────── ACCÈS & CLÉS (Conciergerie) ────── */}
          {activePage === 'acces' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans les accès">
            <AccesConciergerieSection artisan={artisan!} />
            </SectionErrorBoundary>
          )}

          {/* ────── CHANNEL MANAGER (Conciergerie) ────── */}
          {activePage === 'channel_manager' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans le channel manager">
            <div className="p-4 lg:p-5 animate-fadeIn">
              <ChannelManagerSection userId={artisan?.id || ''} />
            </div>
            </SectionErrorBoundary>
          )}

          {/* ────── TARIFICATION (Conciergerie) ────── */}
          {activePage === 'tarification' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans la tarification">
            <div className="p-4 lg:p-5 animate-fadeIn">
              <TarificationSection userId={artisan?.id || ''} />
            </div>
            </SectionErrorBoundary>
          )}

          {/* ────── CHECK-IN / CHECK-OUT (Conciergerie) ────── */}
          {activePage === 'checkinout' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans le check-in/out">
            <div className="p-4 lg:p-5 animate-fadeIn">
              <CheckinOutSection userId={artisan?.id || ''} />
            </div>
            </SectionErrorBoundary>
          )}

          {/* ────── LIVRET D'ACCUEIL (Conciergerie) ────── */}
          {activePage === 'livret' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans le livret d'accueil">
            <div className="p-4 lg:p-5 animate-fadeIn">
              <LivretAccueilSection userId={artisan?.id || ''} />
            </div>
            </SectionErrorBoundary>
          )}

          {/* ────── PLANNING MÉNAGE (Conciergerie) ────── */}
          {activePage === 'menage' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans le planning ménage">
            <div className="p-4 lg:p-5 animate-fadeIn">
              <PlanningMenageSection userId={artisan?.id || ''} />
            </div>
            </SectionErrorBoundary>
          )}

          {/* ────── REVPAR (Conciergerie) ────── */}
          {activePage === 'revpar' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans le RevPAR">
            <div className="p-4 lg:p-5 animate-fadeIn">
              <RevPARSection userId={artisan?.id || ''} />
            </div>
            </SectionErrorBoundary>
          )}

          {/* ────── IMMEUBLES (Gestionnaire) ────── */}
          {activePage === 'immeubles' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans les immeubles">
            <ImmeublesGestionnaireSection artisan={artisan!} />
            </SectionErrorBoundary>
          )}

          {/* ────── ORDRES DE MISSION (Gestionnaire) ────── */}
          {activePage === 'missions' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle="Erreur dans les missions">
            <MissionsGestionnaireSection artisan={artisan!} bookings={bookings} />
            </SectionErrorBoundary>
          )}

          {/* ────── CONTRATS ────── */}
          {activePage === 'contrats' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos contratos' : 'Erreur dans les contrats'}>
            {designFinal && artisan ? <ContratsFinal artisan={artisan} {...entreeEcranFinal} /> : <ContratsSection artisan={artisan!} />}
            </SectionErrorBoundary>
          )}

          {/* ────── RAPPORTS D'INTERVENTION ────── */}
          {activePage === 'rapports' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nos relatórios' : 'Erreur dans les rapports'}>
              {designFinal && artisan
                ? <RapportsFinal artisan={artisan} bookings={bookings} services={services} {...entreeEcranFinal} />
                : <RapportsSection artisan={artisan!} bookings={bookings} services={services} onNavigate={navigateTo} orgRole={orgRole} savedDocuments={savedDocuments} />}
            </SectionErrorBoundary>
          )}

          {/* ────── PHOTOS CHANTIER ────── */}
          {activePage === 'photos_chantier' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro nas fotos de obra' : 'Erreur dans les photos de chantier'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan
              ? <PhotosFinal artisan={artisan} bookings={bookings} lectureReservations={lectureReservations} {...entreeEcranFinal} />
              : <PhotosChantierSection artisan={artisan!} bookings={bookings} orgRole={orgRole} />}
            </FiletSocieteBtp>
          )}

          {/* ────── CHANTIERS V22 (Artisan) ────── */}
          {activePage === 'chantiers_v22' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro nas obras' : 'Erreur dans les chantiers'}>
              <ChantiersV22Section artisan={artisan!} navigateTo={navigateTo} orgRole={orgRole} />
            </SectionErrorBoundary>
          )}

          {/* ────── PIPELINE KANBAN ────── */}
          {activePage === 'pipeline' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro no pipeline' : 'Erreur dans le pipeline'}>
              {designFinal && artisan
                ? <PipelineFinal artisan={artisan} {...entreeEcranFinal} nouveauDevis={() => { navigateTo('devis'); openDevisForm() }} />
                : <PipelineSection artisan={artisan!} orgRole={orgRole} navigateTo={navigateTo} savedDocuments={savedDocuments as any} />}
            </SectionErrorBoundary>
          )}

          {/* ────── BIBLIOTHÈQUE D'OUVRAGES ────── */}
          {/* pro_societe : la bibliothèque est fusionnée dans Prestations (PrestationsBTPSection) */}
          {activePage === 'bibliotheque' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na biblioteca' : 'Erreur dans la bibliothèque'}>
              {orgRole === 'pro_societe' ? catalogueBtp : <BibliothequeSection artisan={artisan!} orgRole={orgRole} navigateTo={navigateTo} />}
            </SectionErrorBoundary>
          )}

          {/* ────── PARRAINAGE ────── */}
          {activePage === 'parrainage' && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro no programa de recomendação' : 'Erreur dans le module parrainage'}>
              {designFinal && artisan ? <ParrainageFinal artisan={artisan} {...entreeEcranFinal} /> : <ParrainageSection artisan={artisan!} orgRole={orgRole} />}
            </SectionErrorBoundary>
          )}

          {/* ────── CANAL PRO ────── */}
          {activePage === 'canal' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro no Canal Pro' : 'Erreur dans le Canal Pro'} locale={isPt ? 'pt' : 'fr'}>
            <CanalProSection artisan={artisan!} orgRole={orgRole} />
            </FiletSocieteBtp>
          )}

          {/* ────── GESTION COMPTES (Société BTP — gérant ou permission accordée) ────── */}
          {activePage === 'gestion_comptes' && orgRole === 'pro_societe' && (isProGerant || proCanAccess('gestion_comptes')) && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na gestão de contas' : 'Erreur dans la gestion des comptes'}>
              {designFinal && artisan
                ? <ComptesFinal artisan={artisan} {...entreeEcranFinal} gerant={isProGerant} titulaire={isProGerant && !estSousCompteSociete(artisan)} modules={ALL_MODULES} />
                : <CompteUtilisateursSection artisan={artisan!} isGerant={isProGerant} />}
            </SectionErrorBoundary>
          )}

          {/* ────── METEO CHANTIERS (pro_societe v5) ────── */}
          {activePage === 'meteo' && isV5 && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro na meteorologia' : 'Erreur météo'}>
              {designFinal && artisan
                ? <MeteoFinal artisan={artisan} {...entreeEcranFinal} />
                : (
                  <MeteoChantierSection
                    userId={artisan?.id || ''} authUserId={artisan?.user_id || ''} isPt={isPt} pays={paysSociete}
                    importDevis={isProGerant || proCanAccess('devis')} gestionChantiers={isProGerant || proCanWrite('chantiers')}
                    devisParLeServeur={estSousCompteSociete(artisan)}
                  />
                )}
            </SectionErrorBoundary>
          )}

          {/* ────── PORTAIL CLIENT (pro_societe v5) ────── */}
          {activePage === 'portail_client' && isV5 && (
            <SectionErrorBoundary locale={isPt ? 'pt' : 'fr'} fallbackTitle={isPt ? 'Erro no portal do cliente' : 'Erreur dans le portail client'}>
              {designFinal && artisan ? <PortalClienteFinal artisan={artisan} {...entreeEcranFinal} />
                : <PortailClientSection userId={artisan?.user_id || artisan?.id || ''} artisanId={artisan?.id || ''} orgRole={orgRole} />}
            </SectionErrorBoundary>
          )}

          {/* ────── AIDE ────── */}
          {activePage === 'help' && (
            <FiletSocieteBtp actif={orgRole === 'pro_societe'} titre={isPt ? 'Erro na ajuda' : 'Erreur dans l’aide'} locale={isPt ? 'pt' : 'fr'}>
            {designFinal && artisan ? <AjudaFinal artisan={artisan} {...entreeEcranFinal} />
              : <AideSection navigateTo={navigateTo} orgRole={orgRole} pays={paysSociete} />}
            </FiletSocieteBtp>
          )}

      </main>
      </div>

      <style jsx global>{`
        @keyframes fadeIn {
          from { opacity: 0; transform: translateY(15px); }
          to { opacity: 1; transform: translateY(0); }
        }
        .animate-fadeIn {
          animation: fadeIn 0.3s ease;
        }
      `}</style>

      {/* Alerte météo des chantiers soumis à l'alerte, sur le téléphone (appli seulement) : gérant comme salariés. */}
      {orgRole === 'pro_societe' && artisan && (
        <AlertesMeteoTelephone artisanId={artisan.id} userId={artisan.user_id || ''} isPt={isPt} />
      )}

      {/* Rappels de l'agenda de la société (réunions, rendez-vous, fins de chantier) : pour les comptes qui voient l'agenda. */}
      {orgRole === 'pro_societe' && artisan && !droitsEnChargement && (isProGerant || proCanAccess('calendar')) && (
        <RappelsAgendaBtp ficheId={artisan.id} isPt={isPt} onOuvrirAgenda={() => navigateTo('calendar')} />
      )}

      {/* Nouveau design : la déconnexion demande confirmation (menu latéral et menu du compte). */}
      {nouveauDesign && confirmerSortie && (
        <FenetreDeconnexion
          isPt={isPt} nomCompte={artisan?.company_name || 'Pro'} annuler={annulerDeconnexion} confirmer={handleLogout} designFinal={designFinal}
        />
      )}

      {/* AI ChatBot — pas pour le salarié de terrain : il crée des rendez-vous et mène aux devis et factures, hors de
          ce qu'il reçoit (25/11/2026 : « uniquement » la météo, son chantier et le pointage). */}
      {artisan && !salarieDeTerrain && (
        <AiChatBot
          artisan={artisan!}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          bookings={bookings as any}
          services={services}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          availability={availability as any}
          dayServices={dayServices}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          absences={absences as any}
          onCreateRdv={async (data) => {
            const service = data.service_id ? services.find((s: Service) => s.id === data.service_id) : services[0]
            const prixClient = service && prestationAuPrixClient(service, artisan)
            const status = autoAccept ? 'confirmed' : 'pending'
            const { data: newBooking, error, status: statutHttp } = await supabase.from('bookings').insert({
              artisan_id: artisan.id,
              service_id: service?.id || services[0]?.id,
              status,
              booking_date: data.date,
              booking_time: data.time,
              duration_minutes: service?.duration_minutes || 60,
              address: data.address || 'A definir',
              notes: data.client_name ? `Client: ${data.client_name}. ${data.notes || ''}` : data.notes || '',
              price_ht: prixClient?.price_ht || 0,
              price_ttc: prixClient?.price_ttc || 0,
            }).select('*, services(name)').single()
            if (error || !newBooking) {
              signalerReservationNonCreee({ status: statutHttp, error }, isPt)
              return false
            }
            setBookings(prev => [newBooking, ...prev])
            return true
          }}
          onCreateDevis={(data) => {
            if (data.docType === 'facture') ouvrirFacturePreremplie(data)
            else ouvrirDevisPrerempli(data)
          }}
          onNavigate={navigateTo}
          // Fixy d'une société : l'avatar du BTP Pro (30/11/2026) ; l'artisan garde le sien.
          avatarFixy={orgRole === 'pro_societe' ? AVATARS_AGENTS_BTP.fixy : undefined}
          basOccupe={basOccupe}
          onDataRefresh={async () => {
            // Refresh all data after Fixy executes server-side actions
            const numero = ++relecturesRef.current.lancee
            // Créneaux, prestations par jour et absences : ceux de la fiche affichée (la société pour un compte invité).
            void rafraichirHoraires(ficheAgenda ?? artisan.id)
            const [svcRes, bkRes, absRes, ficheRes] = await Promise.all([
              supabase.from('services').select('*').eq('artisan_id', artisan.id).order('created_at'),
              // Historique complet (paginé, borné) — parité avec le chargement
              // initial, sinon le refresh Fixy re-tronquerait CA/compteurs.
              fetchAllBookings(supabase, artisan.id),
              // Avec la session : le motif et le libellé des absences ne sont rendus qu'au propriétaire de la fiche.
              lireAbsencesArtisan(ficheAgenda ?? artisan.id),
              supabase.from('profiles_artisan').select(SELECT_PROPRE_FICHE).eq('id', artisan.id).single(),
            ])
            // Finie après une plus récente, celle-ci remettrait ce que Fixy vient de supprimer.
            if (numero < relecturesRef.current.affichee) return
            relecturesRef.current.affichee = numero
            if (svcRes.data) setServices(svcRes.data)
            if (bkRes.data) setBookings(bkRes.data)
            noterReservations(artisan.id, bkRes)
            // Présentation, nom ou rayon changés par Fixy : « Mon profil » les montre, au lieu de ceux de l'ouverture. Le nom
            // vaut aussi pour l'en-tête, les devis et les factures.
            const fiche = ficheRes.data
            if (fiche) {
              initSettingsForm(fiche, '')
              setArtisan(prev => prev && prev.company_name !== fiche.company_name ? { ...prev, company_name: fiche.company_name } : prev)
            }
            try {
              const absJson = await absRes.json()
              // Une réponse « dates seules » (session illisible ou non reconnue) ne remplace pas les absences affichées.
              const absencesLues = absencesDetaillees(absJson.data)
              // Même fusion qu'à l'ouverture de l'agenda : les saisies gardées dans le navigateur restent affichées.
              if (absencesLues) setAbsences(prev => fusionnerAbsences(absencesLues, prev))
            } catch { toast.error('Erreur lors du chargement des absences') }
          }}
        />
      )}

      {/* ── Visionneuse plein écran des photos de la messagerie (artisan et société BTP). Elle s'ouvre depuis la fenêtre
          de messagerie et passe au-dessus de son voile (.v22-modal-overlay : z-index 1000 sous #artisan-dashboard-v5,
          200 sous #artisan-dashboard-v22), sous les fenêtres du nouveau design (1050) et sa palette (1100). ── */}
      {dashMsgFullscreenImg && (
        <div className="dn-sombre fixed inset-0 bg-black/90 z-[1010] flex items-center justify-center p-4" onClick={() => setDashMsgFullscreenImg(null)} onKeyDown={e => { if (e.key === 'Escape') setDashMsgFullscreenImg(null) }}>
          <Image src={dashMsgFullscreenImg} alt="Photo" width={1200} height={800} className="max-w-full max-h-full object-contain rounded-lg" sizes="100vw" />
          <button onClick={() => setDashMsgFullscreenImg(null)} className="absolute top-4 right-4 text-white text-base bg-black/50 rounded-full w-8 h-8 flex items-center justify-center">✕</button>
        </div>
      )}

      {designFinal && rendezVousAuxMessages && artisan && (
        <MessagesRendezVous
          key={rendezVousAuxMessages.id} rendezVous={rendezVousAuxMessages} compte={artisan.user_id} fermer={() => setRendezVousAuxMessages(null)}
          bloquerAgenda={(message) => void handleBlockAgendaFromDevis(message)} enBlocage={dashMsgBlockingAgenda}
        />
      )}

      {/* ── Modal Messagerie Artisan Dashboard ── */}
      {dashMsgModal && (
        <div className="v22-modal-overlay" onClick={() => setDashMsgModal(null)}>
          <div className="v22-modal" style={{ width: 520, maxHeight: '80vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
            <div className="v22-modal-head">
              <div>
                <div style={{ fontSize: 14, fontWeight: 600 }}>💬 {t('proDash.msg.title')}</div>
                <div className="v22-ref" style={{ marginTop: 2 }}>{dashMsgModal.services?.name || 'Service'} · {dashMsgModal.booking_date} à {dashMsgModal.booking_time?.substring(0, 5)}</div>
              </div>
              <button onClick={() => setDashMsgModal(null)} className="v22-btn v22-btn-sm">✕</button>
            </div>
            <div className="v22-modal-body" style={{ flex: 1, overflowY: 'auto', minHeight: 200, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {dashMsgList.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '32px 14px', fontSize: 12, color: 'var(--v22-text-muted)' }}>
                  {t('proDash.msg.noMessages')}
                </div>
              ) : (
                dashMsgList.map((msg: ChatMessage) => {
                  const isMe = msg.sender_role === 'artisan'
                  const time = new Date(msg.created_at || '').toLocaleTimeString(dateFmtLocale, { hour: '2-digit', minute: '2-digit' })

                  // ── Photo message ──
                  if (msg.type === 'photo' && msg.attachment_url) {
                    return (
                      <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div style={{ maxWidth: '75%', borderRadius: 4, padding: 6, background: isMe ? 'var(--v22-yellow-light)' : 'var(--v22-bg)', border: `1px solid ${isMe ? 'var(--v22-yellow-border)' : 'var(--v22-border)'}` }}>
                          {!isMe && <div className="text-xs font-semibold text-gray-500 px-2 mb-1">{msg.sender_name || 'Client'}</div>}
                          <img
                            src={msg.attachment_url}
                            alt="Photo"
                            className="rounded-md max-w-[220px] max-h-[220px] object-cover cursor-pointer"
                            onClick={() => setDashMsgFullscreenImg(msg.attachment_url ?? null)}
                          />
                          {msg.content && <p className="text-xs mt-1 px-2">{msg.content}</p>}
                          <p className={`text-[10px] px-2 mt-0.5 ${isMe ? 'text-gray-700' : 'text-gray-500'}`}>{time}</p>
                        </div>
                      </div>
                    )
                  }

                  // ── Voice message ──
                  if (msg.type === 'voice' && msg.attachment_url) {
                    return (
                      <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div style={{ maxWidth: '75%', borderRadius: 4, padding: '8px 12px', background: isMe ? 'var(--v22-yellow-light)' : 'var(--v22-bg)', border: `1px solid ${isMe ? 'var(--v22-yellow-border)' : 'var(--v22-border)'}` }}>
                          {!isMe && <div className="text-xs font-semibold text-gray-500 mb-1">{msg.sender_name || 'Client'}</div>}
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm">🎤</span>
                            <span className="text-xs font-medium">{t('proDash.msg.voiceMessage')}</span>
                          </div>
                          <audio controls src={msg.attachment_url} className="max-w-[200px] h-8" style={{ filter: 'sepia(20%) saturate(70%) grayscale(1) contrast(99%) invert(12%)' }} />
                          <p className={`text-[10px] mt-1 ${isMe ? 'text-gray-700' : 'text-gray-500'}`}>{time}</p>
                        </div>
                      </div>
                    )
                  }

                  // ── Devis sent (côté artisan = carte informative) ──
                  if (msg.type === 'devis_sent' && msg.metadata) {
                    const m = msg.metadata as { signed?: boolean; docNumber?: string; totalStr?: string; docTitle?: string; signer_name?: string }
                    const isSigned = m.signed === true
                    return (
                      <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[85%] rounded-md border overflow-hidden ${isSigned ? 'border-green-300 bg-green-50' : 'border-amber-300 bg-amber-50'}`}>
                          <div className="px-3 py-2.5">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-sm">{isSigned ? '✅' : '📄'}</span>
                              <span className="font-semibold text-xs text-gray-900">{isSigned ? t('proDash.msg.quotesSigned') : t('proDash.msg.quotesSent')}</span>
                            </div>
                            <p className="text-xs text-gray-700">N°{m.docNumber} — {m.totalStr}</p>
                            {m.docTitle && <p className="text-xs text-gray-600 mt-0.5">{m.docTitle}</p>}
                            {!isSigned && <p className="text-xs text-amber-600 mt-1 italic">⏳ {t('proDash.msg.awaitingSignature')}</p>}
                            {isSigned && <p className="text-xs text-green-700 mt-1 font-semibold">✅ Signé par {m.signer_name || 'le client'}</p>}
                          </div>
                          <p className="text-[10px] text-gray-500 px-4 pb-2">{time}</p>
                        </div>
                      </div>
                    )
                  }

                  // ── Devis signed (artisan voit avec bouton bloquer agenda) ──
                  if (msg.type === 'devis_signed' && msg.metadata) {
                    const m = msg.metadata as { docNumber?: string; totalStr?: string; signer_name?: string; signed_at?: string; prestationDate?: string }
                    return (
                      <div key={msg.id} className="flex justify-start">
                        <div className="max-w-[85%] rounded-md border border-green-400 bg-green-50 overflow-hidden">
                          <div className="px-3 py-2.5">
                            <div className="flex items-center gap-2 mb-1">
                              <span className="text-sm">✅</span>
                              <span className="font-semibold text-xs text-green-800">{t('proDash.msg.clientSigned')}</span>
                            </div>
                            <p className="text-xs text-green-700">N°{m.docNumber} — {m.totalStr}</p>
                            {m.signer_name && <p className="text-xs text-green-600 mt-0.5">Signé par {m.signer_name}</p>}
                            {m.signed_at && <p className="text-xs text-green-600">le {new Date(m.signed_at).toLocaleDateString(dateFmtLocale)} à {new Date(m.signed_at).toLocaleTimeString(dateFmtLocale, { hour: '2-digit', minute: '2-digit' })}</p>}
                          </div>
                          {m.prestationDate && (
                            <div className="border-t border-green-200 px-3 py-2">
                              <button
                                onClick={() => handleBlockAgendaFromDevis(msg)}
                                disabled={dashMsgBlockingAgenda === msg.id}
                                className="w-full py-1.5 rounded bg-red-500 hover:bg-red-600 text-white text-xs font-semibold transition flex items-center justify-center gap-1.5 disabled:opacity-50"
                              >
                                {dashMsgBlockingAgenda === msg.id ? (
                                  <><span className="animate-spin">⏳</span> {t('proDash.msg.blocking')}</>
                                ) : (
                                  <><span>📅</span> {t('proDash.msg.blockCalendar')}</>
                                )}
                              </button>
                            </div>
                          )}
                          <p className="text-[10px] text-gray-500 px-4 pb-2">{time}</p>
                        </div>
                      </div>
                    )
                  }

                  // ── Default text / auto_reply ──
                  return (
                    <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                      <div style={{
                        maxWidth: '75%', borderRadius: 4, padding: '8px 14px',
                        background: isMe ? 'var(--v22-yellow-light)' : msg.type === 'auto_reply' ? '#E8F0FE' : 'var(--v22-bg)',
                        border: `1px solid ${isMe ? 'var(--v22-yellow-border)' : msg.type === 'auto_reply' ? '#B3D4FC' : 'var(--v22-border)'}`,
                        color: 'var(--v22-text)'
                      }}>
                        {msg.type === 'auto_reply' && <div className="text-[10px] font-semibold opacity-70 mb-1">{t('proDash.msg.autoReply')}</div>}
                        {!isMe && msg.sender_role === 'client' && <div className="text-xs font-semibold text-gray-500 mb-1">{msg.sender_name || 'Client'}</div>}
                        <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
                        <p className={`text-[10px] mt-1 ${isMe ? 'text-gray-700' : 'text-gray-500'}`}>{time}</p>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* ── Input bar with photo & voice (artisan) ── */}
            <div className="px-4 pb-4 pt-2 border-t border-gray-100 flex-shrink-0">
              {dashMsgUploading && (
                <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 px-3 py-1.5 rounded-lg mb-2">
                  <span className="animate-spin">⏳</span> {t('proDash.msg.sending')}
                </div>
              )}
              <div className="flex items-center gap-1.5">
                {/* Photo button */}
                <label className="cursor-pointer p-2 rounded-lg hover:bg-gray-100 transition text-gray-500 hover:text-gray-700 flex-shrink-0">
                  <span className="text-lg">📷</span>
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0]
                      if (f) sendDashPhotoMessage(f)
                      e.target.value = ''
                    }}
                  />
                </label>
                {/* Voice button */}
                <button
                  onMouseDown={startDashVoiceRecording}
                  onMouseUp={stopDashVoiceRecording}
                  onMouseLeave={() => { if (dashMsgRecording) stopDashVoiceRecording() }}
                  onTouchStart={startDashVoiceRecording}
                  onTouchEnd={stopDashVoiceRecording}
                  className={`p-2 rounded-lg transition flex-shrink-0 ${dashMsgRecording ? 'bg-red-100 text-red-600 animate-pulse' : 'hover:bg-gray-100 text-gray-500 hover:text-gray-700'}`}
                  title={t('proDash.msg.holdToRecord')}
                >
                  <span className="text-lg">{dashMsgRecording ? '⏹️' : '🎤'}</span>
                </button>
                {/* Text input */}
                <input
                  type="text"
                  value={dashMsgText}
                  onChange={e => setDashMsgText(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendDashMessage()}
                  placeholder={dashMsgRecording ? `🔴 ${t('proDash.msg.recording')}` : t('proDash.msg.placeholder')}
                  aria-label="Écrire un message"
                  disabled={dashMsgRecording}
                  className="flex-1 border border-[#E0E0E0] rounded px-3 py-2 text-xs focus:outline-none focus:border-[color:var(--tv-primary,#FFC107)] disabled:bg-gray-50"
                />
                {/* Send button */}
                <button
                  onClick={sendDashMessage}
                  disabled={dashMsgSending || !dashMsgText.trim() || dashMsgRecording}
                  className="v22-btn v22-btn-primary" style={{ flexShrink: 0 }}
                >
                  {t('common.send')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Modal : Devis → Facture. La facture naît avec « Aller à la facture » ; « Fermer » n'écrit rien (27/12/2026). ── */}
      {showFactureConvModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setShowFactureConvModal(false)}
          style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: 16 }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{ background: '#fff', borderRadius: 14, padding: '28px 28px 24px', maxWidth: 440, width: '100%', boxShadow: '0 20px 60px rgba(0,0,0,0.25)', textAlign: 'center' }}
          >
            <div style={{ width: 56, height: 56, borderRadius: '50%', background: '#E8F5E9', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 14px' }}>
              <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#2E7D32" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12" /></svg>
            </div>
            <h3 style={{ margin: '0 0 8px', fontSize: 18, fontWeight: 700, color: '#111' }}>
              {isPt ? 'Faturar este orçamento' : 'Facturer ce devis'}
            </h3>
            <p style={{ margin: '0 0 22px', fontSize: 14, color: '#555', lineHeight: 1.5 }}>
              {isPt
                ? 'A fatura retoma o conteúdo do orçamento, que continua na sua lista. Só é criada quando clicar em «Ir para a fatura», e poderá revê-la antes de a enviar.'
                : 'La facture reprend le contenu du devis, qui reste dans votre liste. Elle n\u2019est créée qu\u2019avec «\u00a0Aller à la facture\u00a0», et vous pourrez la relire avant de l\u2019envoyer.'}
            </p>
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
              <button
                type="button"
                onClick={() => setShowFactureConvModal(false)}
                style={{ padding: '10px 18px', borderRadius: 8, border: '1px solid #E0E0E0', background: '#fff', color: '#555', cursor: 'pointer', fontSize: 13, fontWeight: 500 }}
              >
                {isPt ? 'Fechar' : 'Fermer'}
              </button>
              <button
                type="button"
                onClick={handleGoToConvertedFacture}
                style={{ padding: '10px 18px', borderRadius: 8, border: 'none', background: 'var(--tv-primary-fill, #FFC107)', color: '#111', cursor: 'pointer', fontSize: 13, fontWeight: 700 }}
                autoFocus
              >
                {isPt ? 'Ir para a fatura' : 'Aller à la facture'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
    </OrgRoleProvider>
  )
}


