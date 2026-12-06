'use client'

/**
 * V5SidebarArtisan — Sidebar for artisan dashboard (V5 light theme)
 *
 * Same V5 design as pro_societe sidebar, adapted for artisan modules.
 * Every V22 artisan sidebar item is preserved here (zero feature loss).
 */

import LienPanneauAdmin from '@/components/common/LienPanneauAdmin'
import { ID_MODULE_DICTIONNAIRE, dictionnaireDisponible } from '@/lib/dictionnaire-materiaux/disponibilite'

interface V5SidebarArtisanProps {
  activePage: string
  navigateTo: (page: string) => void
  handleLogout: () => void
  isModuleEnabled: (module: string) => boolean
  isPt: boolean
  pendingBookings: { length: number }
  unreadMsgCount: number
  /** Téléphone : menu ouvert par le ☰ de l'en-tête (classe v5-sb-ouvert, dashboard-v5.css). */
  ouvertSurMobile?: boolean
}

// Prefetch map — hover over sidebar item → preload the JS chunk
const PREFETCH_MAP: Record<string, () => void> = {
  home: () => import('@/components/dashboard/HomeSection'),
  calendar: () => import('@/components/dashboard/CalendarSection'),
  chantiers_v22: () => import('@/components/dashboard/ChantiersSection'),
  motifs: () => import('@/components/dashboard/MotifsSection'),
  horaires: () => import('@/components/dashboard/HorairesSection'),
  devis: () => import('@/components/dashboard/DevisSection'),
  factures: () => import('@/components/dashboard/FacturesSection'),
  pipeline: () => import('@/components/dashboard/PipelineSection'),
  clients: () => import('@/components/dashboard/ClientsSection'),
  messages: () => import('@/components/dashboard/MessagerieArtisan'),
  comptabilite: () => import('@/components/dashboard/ComptabiliteSection'),
  materiaux: () => import('@/components/dashboard/MateriauxSection'),
  dictionnaire_materiaux: () => import('@/components/dashboard/DictionnaireMateriauxSection'),
  rapports: () => import('@/components/dashboard/RapportsSection'),
  stats: () => import('@/components/dashboard/StatsRevenusSection'),
  settings: () => import('@/components/dashboard/SettingsSection'),
  wallet: () => import('@/components/dashboard/WalletConformiteSection'),
  bibliotheque: () => import('@/components/dashboard/BibliothequeSection'),
  photos_chantier: () => import('@/components/dashboard/PhotosChantierSection'),
  marketplace_btp: () => import('@/components/dashboard/MarketplaceProBTPSection'),
}
const prefetched = new Set<string>()

function V5ArtisanItem({ icon, label, active, badge, onClick, page, isPt }: {
  icon: string; label: string; active?: boolean; badge?: number; onClick: () => void; page?: string
  /** Langue du libellé lu par les lecteurs d'écran sur la pastille (« en attente » / « pendentes »). */
  isPt?: boolean
}) {
  const handleHover = () => {
    if (page && !prefetched.has(page) && PREFETCH_MAP[page]) {
      prefetched.add(page)
      PREFETCH_MAP[page]()
    }
  }
  return (
    <button type="button" onClick={onClick} onMouseEnter={handleHover} className={`v5-sb-i${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
      <span className="v5-sb-icon" aria-hidden="true">{icon}</span>
      <span className="v5-sb-label">{label}</span>
      {badge != null && badge > 0 && <span className="v5-sb-badge" aria-label={isPt ? `${badge} pendentes` : `${badge} en attente`}>{badge}</span>}
    </button>
  )
}

export default function V5SidebarArtisan({
  activePage, navigateTo, handleLogout,
  isModuleEnabled, isPt, pendingBookings, unreadMsgCount,
  ouvertSurMobile = false,
}: V5SidebarArtisanProps) {
  // Chaque entrée suit son interrupteur de la page Modules ; une rubrique dont toutes les entrées sont éteintes
  // disparaît avec son titre, comme « Profil Pro » ici et les rubriques du menu de la société BTP.
  const auMoinsUnModule = (...modules: string[]) => modules.some((m) => isModuleEnabled(m))
  // Dictionnaire matériaux : seulement dans les langues dont le pays a un dictionnaire (comme côté BTP).
  const dictionnaireVisible = dictionnaireDisponible(isPt ? 'PT' : 'FR') && isModuleEnabled(ID_MODULE_DICTIONNAIRE)
  return (
    <aside className={ouvertSurMobile ? 'v5-sb v5-sb-ouvert' : 'v5-sb'} role="navigation" aria-label="Menu principal">
      <div className="v5-sb-logo">
        <div className="v5-sb-logo-name" style={{ cursor: 'pointer' }} onClick={() => navigateTo('home')}>
          VITFIX <span className="v5-sb-logo-badge">PRO</span>
        </div>
      </div>
      <div className="v5-sb-nav">

        {/* ═══ PRINCIPAL ═══ */}
        <div className="v5-sb-sec">
          <div className="v5-sb-sec-t">Principal</div>
          <V5ArtisanItem icon="📊" label={isPt ? 'Painel' : 'Tableau de bord'} active={activePage === 'home'} onClick={() => navigateTo('home')} page="home" />
          {isModuleEnabled('calendar') && (
            <V5ArtisanItem icon="📅" label="Agenda" active={activePage === 'calendar'} badge={pendingBookings.length || undefined} isPt={isPt} onClick={() => navigateTo('calendar')} page="calendar" />
          )}
          {isModuleEnabled('chantiers') && (
            <V5ArtisanItem icon="🏗️" label={isPt ? 'Obras' : 'Chantiers'} active={activePage === 'chantiers_v22'} onClick={() => navigateTo('chantiers_v22')} page="chantiers_v22" />
          )}
          {isModuleEnabled('motifs') && (
            <V5ArtisanItem icon="🗂️" label={isPt ? 'Serviços' : 'Prestations'} active={activePage === 'motifs'} onClick={() => navigateTo('motifs')} page="motifs" />
          )}
          {isModuleEnabled('horaires') && (
            <V5ArtisanItem icon="⏱️" label={isPt ? 'Horários' : 'Horaires'} active={activePage === 'horaires'} onClick={() => navigateTo('horaires')} page="horaires" />
          )}
        </div>

        {/* ═══ COMMERCIAL ═══ */}
        {auMoinsUnModule('pipeline', 'devis', 'marches') && (
          <div className="v5-sb-sec">
            <div className="v5-sb-sec-t">{isPt ? 'Comercial' : 'Commercial'}</div>
            {isModuleEnabled('pipeline') && (
              <V5ArtisanItem icon="📊" label="Pipeline" active={activePage === 'pipeline'} onClick={() => navigateTo('pipeline')} page="pipeline" />
            )}
            {isModuleEnabled('devis') && (
              <V5ArtisanItem icon="📄" label={isPt ? 'Orçamentos' : 'Devis'} active={activePage === 'devis'} onClick={() => navigateTo('devis')} page="devis" />
            )}
            {isModuleEnabled('marches') && (
              <V5ArtisanItem icon="📢" label={isPt ? 'Bolsa de oportunidades' : 'Bourse aux Marchés'} active={activePage === 'marches'} onClick={() => navigateTo('marches')} />
            )}
          </div>
        )}

        {/* ═══ FACTURATION ═══ */}
        {auMoinsUnModule('factures', 'rapports', 'photos_chantier', 'bibliotheque') && (
          <div className="v5-sb-sec">
            <div className="v5-sb-sec-t">{isPt ? 'Faturação' : 'Facturation'}</div>
            {isModuleEnabled('factures') && (
              <V5ArtisanItem icon="💳" label={isPt ? 'Faturas' : 'Factures'} active={activePage === 'factures'} onClick={() => navigateTo('factures')} page="factures" />
            )}
            {isModuleEnabled('rapports') && (
              <V5ArtisanItem icon="📋" label={isPt ? 'Relatórios' : 'Rapports'} active={activePage === 'rapports'} onClick={() => navigateTo('rapports')} page="rapports" />
            )}
            {isModuleEnabled('photos_chantier') && (
              <V5ArtisanItem icon="📸" label={isPt ? 'Fotos de obra' : 'Photos Chantier'} active={activePage === 'photos_chantier'} onClick={() => navigateTo('photos_chantier')} page="photos_chantier" />
            )}
            {isModuleEnabled('bibliotheque') && (
              <V5ArtisanItem icon="📚" label={isPt ? 'Biblioteca' : 'Bibliothèque'} active={activePage === 'bibliotheque'} onClick={() => navigateTo('bibliotheque')} page="bibliotheque" />
            )}
          </div>
        )}

        {/* ═══ COMMUNICATION ═══ */}
        {auMoinsUnModule('messages', 'clients') && (
          <div className="v5-sb-sec">
            <div className="v5-sb-sec-t">{isPt ? 'Comunicação' : 'Communication'}</div>
            {isModuleEnabled('messages') && (
              <V5ArtisanItem icon="💬" label={isPt ? 'Mensagens' : 'Messagerie'} active={activePage === 'messages' || activePage === 'comm_pro'} badge={(unreadMsgCount + pendingBookings.length) || undefined} isPt={isPt} onClick={() => navigateTo('messages')} page="messages" />
            )}
            {isModuleEnabled('clients') && (
              <V5ArtisanItem icon="👥" label={isPt ? 'Clientes' : 'Base clients'} active={activePage === 'clients'} onClick={() => navigateTo('clients')} page="clients" />
            )}
          </div>
        )}

        {/* ═══ ANALYSE ═══ */}
        {(auMoinsUnModule('stats', 'revenus', 'comptabilite', 'materiaux', 'marketplace_btp') || dictionnaireVisible) && (
          <div className="v5-sb-sec">
            <div className="v5-sb-sec-t">{isPt ? 'Análise' : 'Analyse'}</div>
            {isModuleEnabled('stats') && (
              <V5ArtisanItem icon="📈" label={isPt ? 'Estatísticas' : 'Statistiques'} active={activePage === 'stats'} onClick={() => navigateTo('stats')} page="stats" />
            )}
            {isModuleEnabled('revenus') && (
              <V5ArtisanItem icon="💰" label={isPt ? 'Receitas' : 'Revenus'} active={activePage === 'revenus'} onClick={() => navigateTo('revenus')} />
            )}
            {isModuleEnabled('comptabilite') && (
              <V5ArtisanItem icon="🧮" label={isPt ? 'Contabilidade' : 'Comptabilité'} active={activePage === 'comptabilite'} onClick={() => navigateTo('comptabilite')} page="comptabilite" />
            )}
            {isModuleEnabled('materiaux') && (
              <V5ArtisanItem icon="🧱" label={isPt ? 'Materiais' : 'Matériaux'} active={activePage === 'materiaux'} onClick={() => navigateTo('materiaux')} page="materiaux" />
            )}
            {dictionnaireVisible && (
              <V5ArtisanItem icon="📖" label={isPt ? 'Dicionário de materiais' : 'Dictionnaire matériaux'} active={activePage === ID_MODULE_DICTIONNAIRE} onClick={() => navigateTo(ID_MODULE_DICTIONNAIRE)} page={ID_MODULE_DICTIONNAIRE} />
            )}
            {isModuleEnabled('marketplace_btp') && (
              <V5ArtisanItem icon="🏪" label={isPt ? 'Marketplace da construção' : 'Marketplace BTP'} active={activePage === 'marketplace_btp'} onClick={() => navigateTo('marketplace_btp')} page="marketplace_btp" />
            )}
          </div>
        )}

        {/* ═══ PROFIL PRO ═══ */}
        {auMoinsUnModule('wallet', 'portfolio', 'parrainage') && (
          <div className="v5-sb-sec">
            <div className="v5-sb-sec-t">{isPt ? 'Perfil Pro' : 'Profil Pro'}</div>
            {isModuleEnabled('wallet') && (
              <V5ArtisanItem icon="📁" label={isPt ? 'Conformidade' : 'Conformité'} active={activePage === 'wallet'} onClick={() => navigateTo('wallet')} page="wallet" />
            )}
            {isModuleEnabled('portfolio') && (
              <V5ArtisanItem icon="🖼️" label={isPt ? 'Referências' : 'Portfolio'} active={activePage === 'portfolio'} onClick={() => navigateTo('portfolio')} />
            )}
            {isModuleEnabled('parrainage') && (
              <V5ArtisanItem icon="🎁" label={isPt ? 'Programa de recomendação' : 'Parrainage'} active={activePage === 'parrainage'} onClick={() => navigateTo('parrainage')} />
            )}
          </div>
        )}

        {/* ═══ COMPTE (bottom) ═══ */}
        <div className="v5-sb-bottom">
          <div className="v5-sb-sec">
            <div className="v5-sb-sec-t">{isPt ? 'Conta' : 'Compte'}</div>
            <V5ArtisanItem icon="⚙️" label={isPt ? 'O meu perfil' : 'Mon profil'} active={activePage === 'settings'} onClick={() => navigateTo('settings')} page="settings" />
            <V5ArtisanItem icon="🧩" label={isPt ? 'Módulos' : 'Modules'} active={activePage === 'modules'} onClick={() => navigateTo('modules')} />
            <V5ArtisanItem icon="❓" label={isPt ? 'Ajuda' : 'Aide'} active={activePage === 'help'} onClick={() => navigateTo('help')} />
            {/* Super_admin (ou « vue en tant que ») seulement — même lien côté BTP (V5Sidebar), voulu pour la démo. */}
            <LienPanneauAdmin className="v5-sb-i" style={{ textDecoration: 'none' }}>
              <span className="v5-sb-icon">🛡️</span>
              <span className="v5-sb-label">{isPt ? 'Painel de administração' : 'Panneau admin'}</span>
            </LienPanneauAdmin>
            <div className="v5-sb-i logout" onClick={handleLogout}>
              <span className="v5-sb-icon">🚪</span>
              <span className="v5-sb-label">{isPt ? 'Sair' : 'Déconnexion'}</span>
            </div>
          </div>
        </div>

      </div>
    </aside>
  )
}
