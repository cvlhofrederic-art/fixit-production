/**
 * Noms connus de la base locale, pour les pseudonymes posés dans le navigateur avant tout envoi à l'IA (décision du
 * 18/12/2026 : le serveur ne doit plus voir les noms ; ia/envoi-ia.ts, ia/pseudonymes.ts). Toutes les tables qui
 * portent un nom de personne ou d'entrepreneur sont lues directement dans Dexie : le magasin des écrans ne charge ni
 * les identités, ni le volet judiciaire des mandats.
 *
 * Le résultat est gardé en mémoire tant qu'aucune table lue ici n'a changé (une écriture dans une table « source » ou
 * dans « positions » l'efface ; une écriture ailleurs, non) ; il n'est jamais écrit ailleurs (ni stockage du navigateur, ni journal, ni trace). Une lecture en échec rejette avec une erreur sans
 * détail : l'appelant n'envoie alors rien.
 *
 * Limites connues : un nom effacé de la base (resté dans le journal d'activité) n'est plus lu ; la table des occupants
 * n'a aucun champ de nom aujourd'hui.
 */
import Dexie from 'dexie'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import type { NomsConnus, RolePseudonyme } from '@/lib/administrateur-judiciaire/ia/pseudonymes'
import { CLE_LIAISON_COPRO_AJ, analyserLiaison } from '@/lib/liaison-copro-aj/stockage'

/**
 * Classement de chaque table de la base : « source » (un champ porte un nom, lu ci-dessous), « texte libre » (un nom
 * peut y être écrit : remplacé dès que le texte entre dans un envoi) ou « sans nom ». Toute table nouvelle se classe
 * ici (un test compare cette liste aux tables de la base) ; si elle porte un nom, `lire` doit la lire.
 */
export const INVENTAIRE_NOMS: Readonly<Record<string, 'source' | 'texte libre' | 'sans nom'>> = {
  // Sources : anciennes fiches, identités (D2), entreprises et leurs contacts, magistrat et administrateurs du mandat,
  // mandant et équipe de la copropriété, parties et intervenants d'un sinistre, comptes 450 et mandats de prélèvement,
  // payeurs et bénéficiaires des relevés, tiers d'une recette, notaire du règlement.
  coproprietaires: 'source',
  identites: 'source',
  prestataires: 'source',
  mandats: 'source',
  coproprietes: 'source',
  sinistres: 'source',
  comptesCoproprietaires: 'source',
  ecritures: 'source',
  encaissements: 'source',
  immeubles: 'source',
  notifications: 'texte libre',
  taches: 'texte libre',
  echeances: 'texte libre',
  documents: 'texte libre',
  relevesImportes: 'texte libre',
  banques: 'texte libre',
  courriers: 'texte libre',
  changementsStatut: 'texte libre',
  demandes: 'texte libre',
  echeancesAppel: 'texte libre',
  activityLog: 'texte libre',
  cabinets: 'sans nom',
  societes: 'sans nom',
  utilisateurs: 'sans nom',
  roles: 'sans nom',
  batiments: 'sans nom',
  cages: 'sans nom',
  lots: 'sans nom',
  occupants: 'sans nom',
  contrats: 'sans nom',
  assurances: 'sans nom',
  comptes: 'sans nom',
  exercices: 'sans nom',
  journaux: 'sans nom',
  factures: 'sans nom',
  reglements: 'sans nom',
  budgets: 'sans nom',
  appelsDeFonds: 'sans nom',
  impayes: 'sans nom',
  fondsTravaux: 'sans nom',
  rapprochements: 'sans nom',
  ags: 'sans nom',
  resolutions: 'sans nom',
  procurations: 'sans nom',
  presences: 'sans nom',
  travaux: 'sans nom',
  planComptable: 'sans nom',
  modelesCourrier: 'sans nom',
  positions: 'sans nom',
  clesRepartition: 'sans nom',
  traitements: 'sans nom',
}

/** Noms en cours de collecte : valeurs distinctes, sans vide ni tiret seul (« — »). */
class Collecte {
  private readonly coproprietaires = new Set<string>()
  private readonly prestataires = new Set<string>()
  private readonly personnes = new Set<string>()
  private readonly proteges = new Set<string>()
  private readonly complets = new Map<string, { role: RolePseudonyme; nom: string }>()

  private static nom(valeur: unknown): string | null {
    if (typeof valeur !== 'string') return null
    const nom = valeur.trim()
    return /\p{L}{2}/u.test(nom) ? nom : null
  }

  /** Nom reconnu en entier et par ses parties (nom de famille, prénom). */
  ajouter(role: RolePseudonyme, valeur: unknown): void {
    const nom = Collecte.nom(valeur)
    if (!nom) return
    if (role === 'Copropriétaire') this.coproprietaires.add(nom)
    else if (role === 'Prestataire') this.prestataires.add(nom)
    else this.personnes.add(nom)
  }

  /** Source secondaire : reconnue par son nom complet seulement. */
  ajouterComplet(role: RolePseudonyme, valeur: unknown): void {
    const nom = Collecte.nom(valeur)
    if (nom && !this.complets.has(`${role}\n${nom}`)) this.complets.set(`${role}\n${nom}`, { role, nom })
  }

  proteger(valeur: unknown): void {
    const nom = Collecte.nom(valeur)
    if (nom) this.proteges.add(nom)
  }

  resultat(): NomsConnus {
    return {
      coproprietaires: [...this.coproprietaires],
      prestataires: [...this.prestataires],
      personnes: [...this.personnes],
      complets: [...this.complets.values()],
      proteges: [...this.proteges],
    }
  }
}

type Ligne = Record<string, unknown>

const objet = (valeur: unknown): Ligne => (typeof valeur === 'object' && valeur !== null && !Array.isArray(valeur) ? (valeur as Ligne) : {})
const liste = (valeur: unknown): unknown[] => (Array.isArray(valeur) ? valeur : [])

/** Contenu du portail copropriétaire relié (stockage du navigateur) ; chaîne vide s'il est absent ou inaccessible. */
function lireBrutLiaison(): string {
  try {
    return (typeof localStorage === 'undefined' ? null : localStorage.getItem(CLE_LIAISON_COPRO_AJ)) ?? ''
  } catch (err) {
    // Stockage refusé par le navigateur : le portail relié n'a alors aucune donnée à lire, donc aucun nom.
    console.warn('[noms connus] stockage local inaccessible', err instanceof Error ? err.name : typeof err)
    return ''
  }
}

function lireLiaison(collecte: Collecte, brut: string): void {
  const { demandes, votes } = analyserLiaison(brut || null)
  for (const demande of demandes) {
    collecte.ajouter('Copropriétaire', demande.nomCoproprietaire)
    for (const message of demande.messages) if (message.auteur === 'coproprietaire') collecte.ajouter('Copropriétaire', message.nom)
  }
  for (const vote of votes) collecte.ajouter('Copropriétaire', vote.nomCoproprietaire)
}

function lireIdentites(collecte: Collecte, identites: readonly Ligne[], positions: readonly Ligne[]): void {
  const avecPosition = new Set(positions.map((position) => position.identiteId))
  for (const identite of identites) {
    const role: RolePseudonyme = avecPosition.has(identite.id) ? 'Copropriétaire' : 'Personne'
    // Personne morale : sa raison sociale en entier seulement (ses mots sont souvent des mots courants).
    if (identite.nature === 'morale') collecte.ajouterComplet(role, identite.nom)
    else collecte.ajouter(role, [identite.prenom, identite.nom].filter((partie) => typeof partie === 'string').join(' '))
  }
}

function lireSinistres(collecte: Collecte, sinistres: readonly Ligne[]): void {
  for (const sinistre of sinistres) {
    for (const partie of liste(sinistre.parties).map(objet)) {
      if (partie.nature === 'Personne') collecte.ajouterComplet('Personne', partie.libelle)
      if (partie.nature === 'Entreprise') collecte.ajouterComplet('Prestataire', partie.libelle)
    }
    collecte.ajouter('Personne', objet(sinistre.responsable).nom)
    collecte.ajouter('Personne', objet(sinistre.assistant).nom)
    const assurance = objet(sinistre.assurance)
    collecte.ajouterComplet('Prestataire', assurance.courtier)
    collecte.proteger(assurance.compagnie)
  }
}

async function lire(brutLiaison: string): Promise<NomsConnus> {
  const [
    coproprietaires, identites, positions, prestataires, mandats, coproprietes, sinistres, comptes, ecritures,
    encaissements, immeubles,
  ] = (await Promise.all([
    ajDb.coproprietaires.toArray(),
    ajDb.identites.toArray(),
    ajDb.positions.toArray(),
    ajDb.prestataires.toArray(),
    ajDb.mandats.toArray(),
    ajDb.coproprietes.toArray(),
    ajDb.sinistres.toArray(),
    ajDb.comptesCoproprietaires.toArray(),
    ajDb.ecritures.toArray(),
    ajDb.encaissements.toArray(),
    ajDb.immeubles.toArray(),
  ])) as unknown as Ligne[][]
  const collecte = new Collecte()

  for (const fiche of coproprietaires) collecte.ajouter('Copropriétaire', fiche.nom)
  lireIdentites(collecte, identites, positions)
  for (const prestataire of prestataires) {
    collecte.ajouter('Prestataire', prestataire.nom)
    collecte.proteger(prestataire.metier)
    collecte.proteger(prestataire.ville)
    for (const contact of liste(objet(prestataire.fiche).contacts).map(objet)) {
      // Sans civilité, le contact est souvent un service (« Service dépannage », « Centre de relation clients ») : nom
      // complet seulement, pour ne pas remplacer « service » ou « dépannage » dans tous les textes. Contrepartie (limite
      // L12) : une personne de contact saisie sans civilité, citée par son seul nom de famille, n'est pas reconnue.
      if (typeof contact.civilite === 'string' && contact.civilite.trim()) collecte.ajouter('Personne', contact.nom)
      else collecte.ajouterComplet('Personne', contact.nom)
    }
  }
  for (const mandat of mandats) {
    const volet = objet(mandat.voletJudiciaire)
    collecte.proteger(mandat.tribunal)
    collecte.proteger(volet.tribunal)
    collecte.ajouter('Personne', volet.president)
    for (const administrateur of liste(volet.administrateurs)) collecte.ajouter('Personne', administrateur)
  }
  for (const copropriete of coproprietes) {
    const fiche = objet(copropriete.fiche)
    collecte.proteger(copropriete.nom)
    collecte.ajouterComplet('Personne', fiche.mandant)
    for (const membre of liste(fiche.equipe).map(objet)) collecte.ajouter('Personne', membre.collaborateur)
  }
  lireSinistres(collecte, sinistres)
  for (const compte of comptes) {
    collecte.ajouterComplet('Copropriétaire', compte.libelle)
    collecte.ajouterComplet('Copropriétaire', objet(objet(compte.reglement).mandat).debiteur)
  }
  for (const ecriture of ecritures) {
    const releve = objet(ecriture.releve)
    collecte.ajouterComplet('Personne', releve.payeur)
    collecte.ajouterComplet('Personne', releve.beneficiaire)
  }
  // Tiers et payeur d'un encaissement : lus s'ils sont portés par la ligne (constat du 18/12/2026 : les lignes écrites
  // aujourd'hui ne les portent pas ; lecture gardée pour ne rien manquer le jour où elles les porteront).
  for (const encaissement of encaissements) {
    collecte.ajouterComplet('Personne', encaissement.tiers)
    collecte.ajouterComplet('Personne', encaissement.payeur)
  }
  for (const immeuble of immeubles) {
    collecte.ajouter('Personne', objet(objet(immeuble.referencesJuridiques).reglement).notaire)
  }
  lireLiaison(collecte, brutLiaison)
  return collecte.resultat()
}

let memoire: { noms: NomsConnus; brutLiaison: string } | null = null
/** Avance à chaque écriture de la base : une lecture commencée avant n'est pas gardée. */
let etatDeLaBase = 0
let abonne = false

/** Oublie les noms gardés en mémoire (changement de base, essais). */
export function oublierNomsConnus(): void {
  etatDeLaBase += 1
  memoire = null
}

/**
 * Tables lues par `lire` : celles classées « source », plus « positions » (aucun nom, mais elle décide du rôle d'une
 * identité). Une écriture dans une autre table (tâche, notification, lot, facture…) ne change aucun nom connu.
 */
export const TABLES_LUES: ReadonlySet<string> = new Set([
  ...Object.entries(INVENTAIRE_NOMS).filter(([, classement]) => classement === 'source').map(([table]) => table),
  'positions',
])

/**
 * Écriture Dexie (cet onglet ou un autre). Les parties modifiées s'écrivent « idb://base/table/index ». Les noms gardés
 * ne valent plus si une table lue a changé ; une partie d'une autre forme, par prudence, les efface aussi.
 */
function surEcriture(parties: Record<string, unknown>): void {
  const debut = `idb://${ajDb.name}/`
  const touche = Object.keys(parties).some((partie) => {
    if (!partie.startsWith('idb://')) return true
    return partie.startsWith(debut) && TABLES_LUES.has(partie.slice(debut.length).split('/')[0])
  })
  if (touche) oublierNomsConnus()
}

function sAbonner(): void {
  if (abonne) return
  abonne = true
  Dexie.on('storagemutated', surEcriture)
}

/**
 * Noms de toute la base locale et du portail copropriétaire relié, par rôle. Rejette si la base ne se lit pas, avec un
 * message fixe (le message de la base peut citer une ligne, donc un nom).
 */
export async function lireNomsConnus(): Promise<NomsConnus> {
  sAbonner()
  const brutLiaison = lireBrutLiaison()
  if (memoire?.brutLiaison === brutLiaison) return memoire.noms
  const etatAuDepart = etatDeLaBase
  let noms: NomsConnus
  try {
    noms = await lire(brutLiaison)
  } catch (err) {
    throw new Error(`Lecture des noms de la base locale impossible (${err instanceof Error ? err.name : typeof err})`)
  }
  if (etatAuDepart === etatDeLaBase) memoire = { noms, brutLiaison }
  return noms
}
