/**
 * Menu latéral du tableau de bord de la conciergerie et du gestionnaire (orgRole 'pro_conciergerie' et
 * 'pro_gestionnaire', coquille « V22 ») : ses rubriques et ses entrées, sans React ni rendu.
 *
 * Le menu (V22Sidebar) et la page Modules de ces deux rôles (ModulesSection) lisent cette liste : une entrée liée à un
 * module quitte le menu quand son interrupteur est éteint, et la page montre un interrupteur par entrée de ce type, sous
 * la rubrique et le libellé du menu. Test : tests/pro-dashboard/menu-v22-interrupteurs-modules.test.tsx.
 */

export type RoleV22 = 'pro_conciergerie' | 'pro_gestionnaire'

export function estRoleV22(orgRole: string | undefined): orgRole is RoleV22 {
  return orgRole === 'pro_conciergerie' || orgRole === 'pro_gestionnaire'
}

/** Traduction du tableau de bord (useTranslation) : clé, puis texte de repli si la clé manque. */
export type Traduire = (cle: string, repli?: string) => string

/** Entrée du menu, libellé traduit. */
export interface EntreeV22 {
  /** Section ouverte (clé de navigation). */
  id: string
  libelle: string
  /** Module dont l'activation (écran « Modules ») commande l'entrée ; sans valeur, l'entrée est toujours montrée. */
  module?: string
  /** Pictogramme placé devant le libellé, dans le menu seulement (la page Modules montre l'icône du module). */
  pictogramme?: string
}

export interface RubriqueV22 {
  id: string
  nom: string
  entrees: ReadonlyArray<EntreeV22>
}

/** Rubriques du haut du menu, puis la rubrique Compte, en bas du menu. */
export interface MenuV22 {
  rubriques: ReadonlyArray<RubriqueV22>
  compte: RubriqueV22
}

/** Libellé : clé de traduction (et repli), ou texte du menu écrit en dur, en français et en portugais. */
type Libelle = { cle: string; repli?: string } | { fr: string; pt: string }

interface DefinitionEntree {
  libelle: Libelle
  module?: string
  pictogramme?: string
}

const ENTREES = {
  home: { libelle: { cle: 'proDash.modules.home' } },
  proprietes: { libelle: { cle: 'proDash.conciergerie.properties' } },
  acces: { libelle: { cle: 'proDash.conciergerie.access' } },
  // proDash.conciergerie.channelManager, .revpar et proDash.gestionnaire.missions rangent les textes de leur
  // écran (des objets, pas des libellés) : ces trois entrées lisent leur libellé de menu, dans proDash.sidebar.
  channel_manager: { libelle: { cle: 'proDash.sidebar.channelManager' } },
  tarification: { libelle: { cle: 'proDash.conciergerie.pricing' } },
  checkinout: { libelle: { cle: 'proDash.conciergerie.checkinout' } },
  livret: { libelle: { cle: 'proDash.conciergerie.welcomeBook' } },
  menage: { libelle: { cle: 'proDash.conciergerie.cleaningSchedule' } },
  revpar: { libelle: { cle: 'proDash.sidebar.reportingRevpar' } },
  immeubles: { libelle: { cle: 'proDash.gestionnaire.buildings' } },
  missions: { libelle: { cle: 'proDash.sidebar.ordresMission' } },
  calendar: { libelle: { cle: 'proDash.modules.planning' }, module: 'calendar' },
  messages: { libelle: { cle: 'proDash.modules.messaging' }, module: 'messages' },
  clients: { libelle: { cle: 'proDash.modules.clients' }, module: 'clients' },
  devis: { libelle: { cle: 'proDash.modules.quotes' }, module: 'devis' },
  factures: { libelle: { cle: 'proDash.modules.invoices' }, module: 'factures' },
  rapports: { libelle: { cle: 'proDash.modules.reports' }, module: 'rapports' },
  materiaux: { libelle: { fr: 'Matériaux & Appro', pt: 'Materiais & Aprovisionamento' }, module: 'materiaux' },
  photos_chantier: { libelle: { cle: 'proDash.modules.sitePhotos', repli: 'Photos Chantier' }, module: 'photos_chantier' },
  contrats: { libelle: { cle: 'proDash.modules.contracts' }, module: 'contrats' },
  stats: { libelle: { cle: 'proDash.modules.stats' }, module: 'stats' },
  revenus: { libelle: { cle: 'proDash.modules.revenue' }, module: 'revenus' },
  comptabilite: { libelle: { cle: 'proDash.modules.accounting' }, module: 'comptabilite' },
  marches: { libelle: { cle: 'proDash.modules.marches', repli: 'Bourse aux Marchés' }, module: 'marches' },
  marketplace_btp: { libelle: { fr: 'Marketplace BTP', pt: 'Marketplace da construção' }, module: 'marketplace_btp', pictogramme: '🏗️' },
  settings: { libelle: { cle: 'proDash.myProfile' } },
  modules: { libelle: { fr: 'Modules', pt: 'Módulos' } },
  help: { libelle: { cle: 'proDash.modules.help' } },
} satisfies Record<string, DefinitionEntree>

type IdEntree = keyof typeof ENTREES

/** Entrées de la rubrique Principal, propres à chaque rôle. */
const PRINCIPAL: Record<RoleV22, ReadonlyArray<IdEntree>> = {
  pro_conciergerie: ['home', 'proprietes', 'calendar', 'acces', 'channel_manager', 'tarification', 'checkinout', 'livret', 'menage', 'revpar'],
  pro_gestionnaire: ['home', 'immeubles', 'missions', 'calendar'],
}

const FACTURATION: ReadonlyArray<IdEntree> = ['devis', 'factures', 'rapports', 'materiaux', 'photos_chantier']

function traduire(libelle: Libelle, t: Traduire, isPt: boolean): string {
  if ('cle' in libelle) return t(libelle.cle, libelle.repli)
  return isPt ? libelle.pt : libelle.fr
}

/** Menu d'un rôle, libellés traduits ; les entrées éteintes ne sont pas retirées ici. */
export function menuV22(orgRole: RoleV22, t: Traduire, isPt: boolean): MenuV22 {
  const entree = (id: IdEntree): EntreeV22 => {
    const definition: DefinitionEntree = ENTREES[id]
    return { id, libelle: traduire(definition.libelle, t, isPt), module: definition.module, pictogramme: definition.pictogramme }
  }
  const rubrique = (id: string, cle: string, entrees: ReadonlyArray<IdEntree>): RubriqueV22 => ({ id, nom: t(cle), entrees: entrees.map(entree) })
  return {
    rubriques: [
      rubrique('principal', 'proDash.sidebar.main', PRINCIPAL[orgRole]),
      rubrique('communication', 'proDash.sidebar.communication', ['messages', 'clients']),
      rubrique('facturation', 'proDash.sidebar.facturation', orgRole === 'pro_gestionnaire' ? [...FACTURATION, 'contrats'] : FACTURATION),
      rubrique('analyse', 'proDash.sidebar.analyse', ['stats', 'revenus', 'comptabilite', 'marches', 'marketplace_btp']),
    ],
    compte: rubrique('compte', 'proDash.sidebar.compte', ['settings', 'modules', 'help']),
  }
}
