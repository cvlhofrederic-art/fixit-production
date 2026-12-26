/**
 * Chiffres et alertes de l'accueil du tableau de bord BTP pro (pro_societe). Logique pure, sans React.
 *
 * Audit des fondations BTP du 11/11/2026 :
 * - le « CA total chantiers » additionnait des budgets livrés en TEXTE par useBTPData (« 15000 » + « 8000 » donnait
 *   150 008 000) ;
 * - la marge et les acomptes affichaient 0 pour toute société, les colonnes lues n'étant alimentées par aucun
 *   écran : l'absence de donnée se dit maintenant « — » au lieu d'un zéro trompeur ;
 * - les alertes lisaient une clé du navigateur que plus rien n'écrit (`fixit_docs_<id>`) : elles se calculent sur les
 *   documents réellement chargés par la page.
 * Relecture adverse du 14/11/2026 : les alertes lisent le statut des documents comme les listes Devis et Factures
 * (un brouillon ou une facture annulée ne vaut pas facture, un devis annulé ne vaut pas devis), un brouillon sans
 * numéro est nommé sans référence, et le retard d'un chantier se calcule à un seul endroit (`chantierEnRetard` ; en
 * jours de travail de l'obra depuis le 30/11/2026, comme Obras et le Gantt).
 * Lecture seule : rien ici n'écrit ni ne modifie un chantier ou un document.
 */

// `estDuType` et `estAnnule` vivaient ici. Elles sont descendues dans le module partagé des documents le
// 26/11/2026, quatre écrans posant la même question — et deux d'entre eux y répondaient faux.
import { estAnnule, estDuType } from '@/lib/documents/liste-effective'
import { calendrierDeLaFiche, joursOuvresEntre, obraEnRetard } from '@/lib/btp/calendrier-obra'
import { jourSuivant } from '@/lib/btp/equipe-par-jour'
import type { PaysObra } from '@/lib/btp/jours-feries'

export interface ChantierAccueil {
  id: string
  titre?: string | null
  client?: string | null
  statut?: string | null
  /** Livré en texte par le hook (valeur de formulaire), en nombre par la base. */
  budget?: number | string | null
  montant_facture?: number | string | null
  acompte_recu?: number | string | null
  marge_prevue_pct?: number | string | null
  dateFin?: string | null
  /** Pays (fériés) et semaine de travail de l'obra : le retard se compte en jours de travail, comme dans Obras. */
  codePostal?: string | null
  joursTravail?: unknown
}

/** Un devis ou une facture tel qu'enregistré par les formulaires (`docType`) ou par d'anciens écrans (`type`). */
export interface DocumentAccueil {
  id?: string
  docType?: string
  type?: string
  status?: string
  clientName?: string
  client_name?: string
  client?: string
  docNumber?: string
  ref?: string
  number?: string
}

export interface ChiffresChantiers {
  /** Somme des chantiers non annulés : montant facturé s'il est renseigné, sinon budget. */
  caTotal: number
  /** Acomptes reçus, ou null si aucun chantier n'en porte. */
  acomptes: number | null
  /** Moyenne des marges prévues renseignées (arrondie), ou null si aucune ne l'est. */
  margeMoyenne: number | null
}

/** Nombre lu dans une valeur de base (nombre) ou de formulaire (texte, virgule acceptée) ; null si absent ou illisible. */
export function nombreOuNul(valeur: unknown): number | null {
  if (valeur === null || valeur === undefined || valeur === '') return null
  const n = typeof valeur === 'number' ? valeur : Number.parseFloat(String(valeur).replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export function chiffresChantiers(chantiers: readonly ChantierAccueil[]): ChiffresChantiers {
  let caTotal = 0
  let acomptes = 0
  let sommeMarges = 0
  let nbMarges = 0
  for (const chantier of chantiers) {
    if (chantier.statut === 'Annulé') continue
    caTotal += nombreOuNul(chantier.montant_facture) || nombreOuNul(chantier.budget) || 0
    acomptes += nombreOuNul(chantier.acompte_recu) ?? 0
    const marge = nombreOuNul(chantier.marge_prevue_pct)
    if (marge !== null && marge !== 0) { sommeMarges += marge; nbMarges += 1 }
  }
  return {
    caTotal: Math.round(caTotal * 100) / 100,
    acomptes: acomptes === 0 ? null : Math.round(acomptes * 100) / 100,
    margeMoyenne: nbMarges === 0 ? null : Math.round(sommeMarges / nbMarges),
  }
}

/** Liste reçue de la page : elle vient en partie du navigateur et peut contenir une entrée qui n'est pas un document. */
export type DocumentsAccueil = ReadonlyArray<DocumentAccueil | null | undefined>

/** Les seules entrées exploitables : des objets. Une entrée nulle ou d'un autre type est ignorée, sans erreur. */
function documentsLisibles(documents: DocumentsAccueil): DocumentAccueil[] {
  return documents.filter((doc): doc is DocumentAccueil => typeof doc === 'object' && doc !== null)
}

/**
 * Jamais émis : statut vide, « brouillon » (navigateur) ou « draft » (base). C'est la lecture des listes Devis et
 * Factures, qui affichent « Brouillon » dans ces trois cas.
 */
const estBrouillon = (doc: DocumentAccueil) => ['', 'brouillon', 'draft'].includes(String(doc.status ?? ''))

/** Nom du client d'un document, sous la forme comparable (minuscules, sans espaces autour). */
export function clientDuDocument(doc: DocumentAccueil): string {
  return String(doc.clientName || doc.client_name || doc.client || '').toLowerCase().trim()
}

/** Jour local au format AAAA-MM-JJ (les dates de chantier sont saisies en jours, sans heure). */
export function jourLocal(date: Date): string {
  const mois = String(date.getMonth() + 1).padStart(2, '0')
  const jour = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${mois}-${jour}`
}

/**
 * Numéro de semaine (ISO 8601) : elle commence le lundi, et la première de l'année est celle du premier jeudi. Compter
 * depuis le 1er janvier donnerait une semaine de trop les années qui commencent un vendredi, un samedi ou un dimanche.
 */
export function semaineIso(date: Date): number {
  const jeudi = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 3 - ((date.getDay() + 6) % 7))
  const premierJanvier = new Date(jeudi.getFullYear(), 0, 1)
  return 1 + Math.floor(Math.round((jeudi.getTime() - premierJanvier.getTime()) / 86_400_000) / 7)
}

/**
 * Date de fin dépassée : strictement antérieure au jour local, le dernier jour d'un chantier n'étant pas dépassé.
 * Ce n'est plus la règle du retard de l'accueil (chantierEnRetard, en jours de travail depuis le 30/11/2026), qui
 * attend qu'un jour de travail soit perdu. Une date absente ou qui n'est pas au format AAAA-MM-JJ n'est jamais dépassée.
 */
export function finDepassee(dateFin: string | null | undefined, maintenant: Date): boolean {
  const jour = String(dateFin ?? '').slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(jour) && jour < jourLocal(maintenant)
}

/**
 * Chantier en retard, la règle d'Obras et du Gantt (obraEnRetard, lib/btp/calendrier-obra.ts, 30/11/2026) : au moins un
 * jour de travail de son calendrier est passé depuis sa fin, aujourd'hui compris. Un samedi chômé après une fin le
 * vendredi ne déclenche plus l'alerte ; le lundi, si. Pays : son code postal, sinon `paysParDefaut` (langue de l'écran).
 */
export function chantierEnRetard(c: ChantierAccueil, maintenant: Date, paysParDefaut: PaysObra | null): boolean {
  return obraEnRetard(String(c.dateFin ?? '').slice(0, 10), jourLocal(maintenant), calendrierDeLaFiche(c, paysParDefaut))
}

/** Jours de travail perdus depuis la fin d'un chantier, aujourd'hui compris ; 0 s'il n'est pas en retard. */
export function joursDeRetard(c: ChantierAccueil, maintenant: Date, paysParDefaut: PaysObra | null): number {
  if (!chantierEnRetard(c, maintenant, paysParDefaut)) return 0
  return joursOuvresEntre(jourSuivant(String(c.dateFin).slice(0, 10)), jourLocal(maintenant), calendrierDeLaFiche(c, paysParDefaut))
}

export interface AlertesChantiers {
  /** En retard (chantierEnRetard : un jour de travail perdu après la fin), ni terminé ni annulé. */
  enRetard: ChantierAccueil[]
  /** Terminés dont le client n'a aucune facture émise : un brouillon ou une facture annulée ne compte pas. */
  terminesSansFacture: ChantierAccueil[]
  /** Devis encore à l'état de brouillon (statut vide compris). */
  devisBrouillon: DocumentAccueil[]
}

export function alertesChantiers(
  chantiers: readonly ChantierAccueil[],
  documents: DocumentsAccueil,
  maintenant: Date,
  paysParDefaut: PaysObra | null = null,
): AlertesChantiers {
  const lisibles = documentsLisibles(documents)
  const enRetard = chantiers.filter(c => c.statut !== 'Terminé' && c.statut !== 'Annulé' && chantierEnRetard(c, maintenant, paysParDefaut))

  // Facturé = une facture émise et non annulée porte ce client. Une facture d'acompte ou un avoir comptent comme
  // une facture : règle inchangée, laissée à la décision du propriétaire.
  const clientsFactures = new Set(
    lisibles.filter(d => estDuType(d, 'facture') && !estBrouillon(d) && !estAnnule(d)).map(clientDuDocument).filter(Boolean),
  )
  const terminesSansFacture = chantiers.filter(c => {
    const client = String(c.client || '').toLowerCase().trim()
    return c.statut === 'Terminé' && client !== '' && !clientsFactures.has(client)
  })

  const devisBrouillon = lisibles.filter(d => estDuType(d, 'devis') && estBrouillon(d))
  return { enRetard, terminesSansFacture, devisBrouillon }
}

/** Clients (forme comparable) qui ont au moins un devis enregistré, brouillon compris ; un devis annulé ne compte pas. */
export function clientsAvecDevis(documents: DocumentsAccueil): Set<string> {
  return new Set(documentsLisibles(documents).filter(d => estDuType(d, 'devis') && !estAnnule(d)).map(clientDuDocument).filter(Boolean))
}

/** Demande d'un client (réservation), telle que la page la charge : champs lus ici seulement. */
export interface DemandeAccueil {
  notes?: string | null
  client_name?: string | null
  services?: { name?: string | null } | null
}

/** Nom du client d'une demande : celui de ses notes (« Client: … | Tél: … »), sinon son nom, sinon la prestation. */
export function clientDeLaDemande(demande: DemandeAccueil): string {
  const dansLesNotes = (demande.notes || '').match(/Client:\s*([^|.]+)/)
  if (dansLesNotes) return dansLesNotes[1].trim()
  return demande.client_name || demande.services?.name || 'Client'
}

/** Demandes dont le client, s'il est connu, n'a encore aucun devis : un devis à faire. */
export function demandesSansDevis<T extends DemandeAccueil>(
  demandes: readonly T[], documents: DocumentsAccueil, clientDe: (demande: T) => string = clientDeLaDemande,
): T[] {
  const clients = clientsAvecDevis(documents)
  return demandes.filter(demande => {
    const client = clientDe(demande).toLowerCase().trim()
    return client !== '' && client !== 'client' && !clients.has(client)
  })
}

/** Conversation gardée par la messagerie dans ce navigateur (`fixit_messagerie_convs_<fiche>`). */
export interface ConversationGardee {
  unread_count?: number
  other_user_name?: string
  client_name?: string
  participant_name?: string
}

export interface MessagesNonLus {
  nombre: number
  /** Nom de la première conversation non lue, s'il est connu. */
  de: string | null
}

/** Messages non lus des conversations gardées dans ce navigateur ; null s'il n'y en a pas. */
export function messagesNonLus(conversations: readonly ConversationGardee[]): MessagesNonLus | null {
  const nombre = conversations.reduce((somme, c) => somme + (c.unread_count || 0), 0)
  if (nombre <= 0) return null
  const premiere = conversations.find(c => (c.unread_count || 0) > 0)
  return { nombre, de: premiere?.other_user_name || premiere?.client_name || premiere?.participant_name || null }
}

/** Document de la Conformité expiré, ou qui expire dans moins de 60 jours. */
export interface DocumentAExpirer {
  /** Identifiant du document dans la Conformité. */
  cle: string
  /** Date d'expiration enregistrée (AAAA-MM-JJ). */
  echeance: string
  /** Jours restants, arrondis ; négatif une fois la date passée. */
  jours: number
  expire: boolean
}

const JOURS_AVANT_EXPIRATION = 60

/** Documents de la Conformité à renouveler (`fixit_wallet_<fiche>`), du plus urgent au moins urgent. */
export function documentsAExpirer(
  coffre: Readonly<Record<string, { expiryDate?: string } | null | undefined>>,
  maintenant: Date,
): DocumentAExpirer[] {
  const aRenouveler: DocumentAExpirer[] = []
  for (const [cle, doc] of Object.entries(coffre)) {
    if (!doc?.expiryDate) continue
    const ecart = (new Date(doc.expiryDate).getTime() - maintenant.getTime()) / 86_400_000
    if (ecart < JOURS_AVANT_EXPIRATION) aRenouveler.push({ cle, echeance: doc.expiryDate, jours: Math.round(ecart), expire: ecart < 0 })
  }
  return aRenouveler.sort((a, b) => a.jours - b.jours)
}

/**
 * Texte de l'alerte « devis en brouillon ». Un brouillon BTP n'a pas de numéro avant sa validation : sans numéro,
 * aucune référence n'est affichée (l'identifiant technique du document n'apparaît nulle part dans l'application).
 * Avec un numéro, par exemple le numéro provisoire d'un ancien brouillon, c'est celui que montre la liste des devis.
 */
export function libelleDevisBrouillon(doc: DocumentAccueil, portugais: boolean): string {
  const numero = String(doc.docNumber || doc.ref || doc.number || '').trim()
  const reference = numero === '' ? '' : ` ${numero}`
  const client = String(doc.clientName || doc.client || doc.client_name || '').trim()
  return portugais
    ? `Orçamento${reference} em rascunho, por enviar (${client || 'cliente'})`
    : `Devis${reference} en brouillon — à envoyer (${client || 'client'})`
}
