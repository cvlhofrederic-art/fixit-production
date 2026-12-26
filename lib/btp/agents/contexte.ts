/**
 * Contexte des agents IA BTP : ce que chaque agent sait de la société, résumé depuis les lignes lues en base
 * (lib/btp/agents/lecture-contexte.ts). Fonctions pures, sans accès réseau : testées seules.
 *
 * Une liste que le compte n'a pas le droit de voir, ou qui n'a pas pu être lue, n'est jamais présentée comme vide :
 * l'agent reçoit « non accessible » ou « indisponible », pour ne pas répondre « aucun chantier » à tort.
 * Ni salaire, ni coût horaire, ni téléphone, ni adresse e-mail des employés ne sont transmis.
 */
import type { Country } from '@/lib/config/companyTypes'
import type { AgentBtp } from './agents'

export type Ligne = Record<string, unknown>

/** Listes que les agents peuvent recevoir (clés de lecture de /api/btp). */
export type ListeContexte =
  | 'chantiers' | 'membres' | 'equipes' | 'pointages' | 'depenses' | 'rapports' | 'situations' | 'retenues' | 'charges_fixes'

/** Listes lues pour chaque agent : seulement ce dont il a besoin. */
export const LISTES_PAR_AGENT: Record<AgentBtp, readonly ListeContexte[]> = {
  fixy: ['chantiers', 'membres', 'equipes', 'pointages', 'depenses', 'rapports'],
  max: ['chantiers'],
  lea: ['chantiers', 'depenses', 'pointages', 'situations', 'retenues', 'charges_fixes'],
  alfredo: ['chantiers'],
  tempo: ['chantiers', 'membres', 'equipes', 'pointages', 'situations', 'retenues', 'rapports'],
}

/** Liste telle que reçue par l'agent. */
export type EtatListe<T> =
  | { etat: 'ok'; lignes: T[]; coupee: boolean }
  | { etat: 'inaccessible' }
  | { etat: 'indisponible' }

export interface ChantierResume {
  id: string
  titre: string
  client?: string
  ville?: string
  statut: string
  dateDebut?: string
  dateFin?: string
  budget?: number
  montantFacture?: number
  acompteRecu?: number
  margePrevuePct?: number
  equipe?: string
  membres?: string[]
  description?: string
}

export interface MembreResume { nom: string; poste?: string; actif: boolean }
export interface EquipeResume { nom: string; metier?: string; membres: string[]; chantier?: string }
export interface HeuresResume {
  /** Heures pointées sur les 7 derniers jours, par chantier puis par employé. */
  semaineParChantier: Array<{ chantier: string; heures: number }>
  semaineParEmploye: Array<{ employe: string; heures: number }>
  /** Heures pointées sur les 30 derniers jours, par chantier. */
  moisParChantier: Array<{ chantier: string; heures: number }>
  /** Pointages ouverts aujourd'hui (arrivée sans départ). */
  presentsAujourdhui: string[]
}
export interface DepensesResume {
  /** Nombre de dépenses lues : les totaux ne portent que sur elles (liste coupée : les plus récentes). */
  nombre: number
  total: number
  parChantier: Array<{ chantier: string; total: number }>
  /** Dépenses du mois en cours (date du jour), par chantier. */
  moisEnCoursParChantier: Array<{ chantier: string; total: number }>
  parCategorie: Array<{ categorie: string; total: number }>
  dernieres: Array<{ date?: string; libelle: string; montant: number; chantier?: string; categorie?: string }>
}

/**
 * Repères que le prompt traduit : une dépense sans chantier, une dépense dont le chantier n'est pas dans la liste lue
 * (chantiers fermés à ce compte, ou au-delà des plus récents), une dépense sans catégorie.
 */
export const SANS_CHANTIER = '§sans_chantier'
export const CHANTIER_NON_VISIBLE = '§chantier_non_visible'
export const SANS_CATEGORIE = '§sans_categorie'
export interface RapportResume { titre: string; date?: string; statut?: string; chantier?: string }
export interface SituationResume { chantier: string; numero?: number; date?: string; montantMarche?: number; statut: string }
export interface RetenueResume {
  chantier: string; montantRetenu?: number; taux?: number; dateFinTravaux?: string; dateLiberation?: string; statut: string; caution?: boolean
}
export interface ChargeFixeResume { libelle: string; montant: number; frequence: string; categorie: string }

export interface ContexteAgentBtp {
  /** `pays` : celui de la fiche, lu en base ; absent si elle est illisible (l'agent suit alors la langue). */
  societe: { nom?: string; formeJuridique?: string; pays?: Country }
  utilisateur?: string
  /** Vrai pour un sous-compte (rôle d'équipe) : l'agent ne voit que ce que ses droits lui ouvrent. */
  sousCompte: boolean
  /** Le compte peut créer un chantier (seule action de Fixy). */
  peutCreerChantier: boolean
  chantiers?: EtatListe<ChantierResume>
  membres?: EtatListe<MembreResume>
  equipes?: EtatListe<EquipeResume>
  heures?: EtatListe<HeuresResume>
  depenses?: EtatListe<DepensesResume>
  rapports?: EtatListe<RapportResume>
  situations?: EtatListe<SituationResume>
  retenues?: EtatListe<RetenueResume>
  chargesFixes?: EtatListe<ChargeFixeResume>
  /**
   * Agenda de la société, Fixy seulement (29/11/2026) : aujourd'hui et les six jours suivants, une ligne par élément
   * qui dit ce que c'est (lib/btp/agenda-serveur.ts, agendaPourFixy). Absent sans accès à l'agenda ou si la lecture
   * a échoué.
   */
  agenda?: string
}

/** Lignes lues pour une liste : null quand le compte n'y a pas accès, 'erreur' quand la lecture a échoué. */
export type Lecture = { lignes: Ligne[]; coupee: boolean } | null | 'erreur'

// ── Lecture prudente des colonnes ────────────────────────────────────────────

const chaine = (v: unknown, max = 200): string | undefined => {
  if (typeof v !== 'string' && typeof v !== 'number') return undefined
  const t = String(v).trim()
  return t ? t.slice(0, max) : undefined
}
const nombre = (v: unknown): number | undefined => {
  let n = Number.NaN
  if (typeof v === 'number') n = v
  else if (typeof v === 'string' && v.trim() !== '') n = Number(v)
  return Number.isFinite(n) ? n : undefined
}
const jour = (v: unknown): string | undefined => {
  const t = chaine(v, 30)
  return t && /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : undefined
}
const arrondi = (n: number, decimales = 2): number => Math.round(n * 10 ** decimales) / 10 ** decimales

function nomMembre(m: Ligne): string {
  return [chaine(m.prenom, 60), chaine(m.nom, 60)].filter(Boolean).join(' ') || '—'
}

/** Ajoute `valeur` à la clé dans une table de totaux. */
function cumuler(table: Map<string, number>, cle: string, valeur: number): void {
  table.set(cle, (table.get(cle) ?? 0) + valeur)
}
/** Totaux triés du plus grand au plus petit, sous la forme [{ [nomCle]: clé, [nomValeur]: total }]. */
const enListe = <K extends string, V extends string>(table: Map<string, number>, nomCle: K, nomValeur: V, max: number) =>
  [...table.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([cle, valeur]) => ({ [nomCle]: cle, [nomValeur]: arrondi(valeur, nomValeur === 'heures' ? 1 : 2) })) as Array<Record<K, string> & Record<V, number>>

// ── Résumés par liste ────────────────────────────────────────────────────────

export function resumerChantiers(lignes: readonly Ligne[], membres: readonly Ligne[] = []): ChantierResume[] {
  const nomsParId = new Map(membres.map((m) => [String(m.id), nomMembre(m)]))
  return lignes.slice(0, 80).map((c) => {
    const ids = Array.isArray(c.membres_ids) ? c.membres_ids.map(String) : []
    const affectes = ids.map((id) => nomsParId.get(id)).filter((n): n is string => !!n)
    const resume: ChantierResume = {
      id: String(c.id ?? ''),
      titre: chaine(c.titre) ?? '—',
      statut: chaine(c.statut, 40) ?? 'En attente',
    }
    const champs: Partial<ChantierResume> = {
      client: chaine(c.client), ville: chaine(c.ville, 80),
      dateDebut: jour(c.date_debut), dateFin: jour(c.date_fin),
      budget: nombre(c.budget),
      // 0 = valeur par défaut de la base (aucun écran ne remplit ces deux colonnes) : tu, il se lisait « rien de facturé ».
      montantFacture: nombre(c.montant_facture) || undefined, acompteRecu: nombre(c.acompte_recu) || undefined,
      margePrevuePct: nombre(c.marge_prevue_pct), equipe: chaine(c.equipe, 80),
      description: chaine(c.description, 240),
      membres: affectes.length > 0 ? affectes : undefined,
    }
    for (const [cle, valeur] of Object.entries(champs)) if (valeur !== undefined) Object.assign(resume, { [cle]: valeur })
    return resume
  })
}

export function resumerMembres(lignes: readonly Ligne[]): MembreResume[] {
  return lignes.slice(0, 120).map((m) => {
    const resume: MembreResume = { nom: nomMembre(m), actif: m.actif !== false }
    const poste = chaine(m.role_perso, 60) ?? chaine(m.type_compte, 40)
    if (poste) resume.poste = poste
    return resume
  })
}

export function resumerEquipes(lignes: readonly Ligne[], membres: readonly Ligne[], chantiers: readonly Ligne[]): EquipeResume[] {
  const nomsParId = new Map(membres.map((m) => [String(m.id), nomMembre(m)]))
  const titresParId = new Map(chantiers.map((c) => [String(c.id), chaine(c.titre) ?? '—']))
  return lignes.slice(0, 40).map((e) => {
    const liens = Array.isArray(e.equipe_membres_btp) ? (e.equipe_membres_btp as Array<{ membre_id?: unknown }>) : []
    const resume: EquipeResume = {
      nom: chaine(e.nom, 80) ?? '—',
      membres: liens.map((l) => nomsParId.get(String(l.membre_id))).filter((n): n is string => !!n),
    }
    const metier = chaine(e.metier, 60)
    if (metier) resume.metier = metier
    const chantier = e.chantier_id ? titresParId.get(String(e.chantier_id)) : undefined
    if (chantier) resume.chantier = chantier
    return resume
  })
}

/** Durée pointée d'une ligne, en heures : heures_travaillees, sinon départ − arrivée − pause. */
function heuresDuPointage(p: Ligne): number {
  const saisies = nombre(p.heures_travaillees)
  if (saisies !== undefined) return Math.max(0, saisies)
  const minutes = (h: unknown) => {
    const t = chaine(h, 8)
    const m = t?.match(/^(\d{1,2}):(\d{2})/)
    return m ? Number(m[1]) * 60 + Number(m[2]) : undefined
  }
  const debut = minutes(p.heure_arrivee)
  const fin = minutes(p.heure_depart)
  if (debut === undefined || fin === undefined || fin <= debut) return 0
  return Math.max(0, (fin - debut - (nombre(p.pause_minutes) ?? 0)) / 60)
}

const decalerJours = (aujourdhui: string, jours: number): string => {
  const d = new Date(`${aujourdhui}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() - jours)
  return d.toISOString().slice(0, 10)
}

export function resumerHeures(lignes: readonly Ligne[], chantiers: readonly Ligne[], aujourdhui: string): HeuresResume {
  const titresParId = new Map(chantiers.map((c) => [String(c.id), chaine(c.titre) ?? '—']))
  const depuis7 = decalerJours(aujourdhui, 6)
  const depuis30 = decalerJours(aujourdhui, 29)
  const semaineChantier = new Map<string, number>()
  const semaineEmploye = new Map<string, number>()
  const moisChantier = new Map<string, number>()
  const presents = new Set<string>()
  for (const p of lignes) {
    const date = jour(p.date)
    if (!date || date < depuis30 || date > aujourdhui) continue
    const chantier = (p.chantier_id ? titresParId.get(String(p.chantier_id)) : undefined) ?? chaine(p.chantier_nom, 120) ?? '—'
    const employe = chaine(p.employe, 80) ?? '—'
    const heures = heuresDuPointage(p)
    cumuler(moisChantier, chantier, heures)
    if (date >= depuis7) {
      cumuler(semaineChantier, chantier, heures)
      cumuler(semaineEmploye, employe, heures)
    }
    if (date === aujourdhui && chaine(p.heure_arrivee, 8) && !chaine(p.heure_depart, 8)) presents.add(`${employe} (${chantier})`)
  }
  return {
    semaineParChantier: enListe(semaineChantier, 'chantier', 'heures', 30),
    semaineParEmploye: enListe(semaineEmploye, 'employe', 'heures', 60),
    moisParChantier: enListe(moisChantier, 'chantier', 'heures', 30),
    presentsAujourdhui: [...presents].slice(0, 60),
  }
}

/** Chantier d'une dépense : son titre, ou un repère quand elle n'en a pas ou que son chantier n'a pas été lu. */
function chantierDeLaDepense(d: Ligne, titresParId: ReadonlyMap<string, string>): string {
  if (!d.chantier_id) return SANS_CHANTIER
  return titresParId.get(String(d.chantier_id)) ?? CHANTIER_NON_VISIBLE
}

export function resumerDepenses(lignes: readonly Ligne[], chantiers: readonly Ligne[], aujourdhui: string): DepensesResume {
  const titresParId = new Map(chantiers.map((c) => [String(c.id), chaine(c.titre) ?? '—']))
  const moisEnCours = aujourdhui.slice(0, 7)
  const parChantier = new Map<string, number>()
  const duMois = new Map<string, number>()
  const parCategorie = new Map<string, number>()
  let total = 0
  let compte = 0
  const dernieres: DepensesResume['dernieres'] = []
  for (const d of lignes) {
    const montant = nombre(d.amount)
    if (montant === undefined) continue
    const chantier = chantierDeLaDepense(d, titresParId)
    const categorie = chaine(d.category, 60)
    const date = jour(d.date)
    total += montant
    compte += 1
    cumuler(parChantier, chantier, montant)
    if (date?.startsWith(moisEnCours)) cumuler(duMois, chantier, montant)
    cumuler(parCategorie, categorie ?? SANS_CATEGORIE, montant)
    if (dernieres.length < 15) {
      const ligne: DepensesResume['dernieres'][number] = { libelle: chaine(d.label, 120) ?? '—', montant: arrondi(montant), chantier }
      if (date) ligne.date = date
      if (categorie) ligne.categorie = categorie
      dernieres.push(ligne)
    }
  }
  return {
    nombre: compte,
    total: arrondi(total),
    parChantier: enListe(parChantier, 'chantier', 'total', 30),
    moisEnCoursParChantier: enListe(duMois, 'chantier', 'total', 30),
    parCategorie: enListe(parCategorie, 'categorie', 'total', 20),
    dernieres,
  }
}

export function resumerRapports(lignes: readonly Ligne[], chantiers: readonly Ligne[]): RapportResume[] {
  const titresParId = new Map(chantiers.map((c) => [String(c.id), chaine(c.titre) ?? '—']))
  return lignes.slice(0, 12).map((r) => {
    const resume: RapportResume = { titre: chaine(r.titre, 120) ?? '—' }
    const date = jour(r.date) ?? jour(r.created_at)
    if (date) resume.date = date
    const statut = chaine(r.status, 40)
    if (statut) resume.statut = statut
    const chantier = r.chantier_id ? titresParId.get(String(r.chantier_id)) : undefined
    if (chantier) resume.chantier = chantier
    return resume
  })
}

export function resumerSituations(lignes: readonly Ligne[]): SituationResume[] {
  return lignes.slice(0, 40).map((s) => {
    const resume: SituationResume = { chantier: chaine(s.chantier, 120) ?? '—', statut: chaine(s.statut, 40) ?? '—' }
    const numero = nombre(s.numero)
    if (numero !== undefined) resume.numero = numero
    const date = jour(s.date)
    if (date) resume.date = date
    const marche = nombre(s.montant_marche)
    if (marche !== undefined) resume.montantMarche = marche
    return resume
  })
}

export function resumerRetenues(lignes: readonly Ligne[]): RetenueResume[] {
  return lignes.slice(0, 40).map((r) => {
    const resume: RetenueResume = { chantier: chaine(r.chantier, 120) ?? '—', statut: chaine(r.statut, 40) ?? '—' }
    const champs: Partial<RetenueResume> = {
      montantRetenu: nombre(r.montant_retenu), taux: nombre(r.taux_retenue),
      dateFinTravaux: jour(r.date_fin_travaux), dateLiberation: jour(r.date_liberation),
      caution: typeof r.caution === 'boolean' ? r.caution : undefined,
    }
    for (const [cle, valeur] of Object.entries(champs)) if (valeur !== undefined) Object.assign(resume, { [cle]: valeur })
    return resume
  })
}

export function resumerChargesFixes(lignes: readonly Ligne[]): ChargeFixeResume[] {
  return lignes.slice(0, 60).flatMap((c) => {
    const montant = nombre(c.montant)
    if (montant === undefined) return []
    return [{
      libelle: chaine(c.label, 120) ?? '—', montant: arrondi(montant),
      frequence: chaine(c.frequence, 30) ?? '—', categorie: chaine(c.categorie, 60) ?? '—',
    }]
  })
}

// ── Assemblage ───────────────────────────────────────────────────────────────

/** État d'une liste à partir de sa lecture et de son résumé. */
function etat<T>(lecture: Lecture, resumer: (lignes: Ligne[]) => T[]): EtatListe<T> {
  if (lecture === null) return { etat: 'inaccessible' }
  if (lecture === 'erreur') return { etat: 'indisponible' }
  return { etat: 'ok', lignes: resumer(lecture.lignes), coupee: lecture.coupee }
}

/** Comme `etat`, pour une liste résumée en un seul objet (heures, dépenses). */
function etatUnique<T>(lecture: Lecture, resumer: (lignes: Ligne[]) => T): EtatListe<T> {
  if (lecture === null) return { etat: 'inaccessible' }
  if (lecture === 'erreur') return { etat: 'indisponible' }
  return { etat: 'ok', lignes: [resumer(lecture.lignes)], coupee: lecture.coupee }
}

const lignesDe = (lecture: Lecture | undefined): Ligne[] => (lecture && lecture !== 'erreur' ? lecture.lignes : [])

/**
 * Contexte d'un agent à partir des lectures faites pour lui (une entrée par liste de LISTES_PAR_AGENT[agent]).
 * `aujourdhui` : date du jour (AAAA-MM-JJ) pour les heures de la semaine et du mois.
 */
export function construireContexteAgentBtp(params: {
  agent: AgentBtp
  lectures: Partial<Record<ListeContexte, Lecture>>
  societe: ContexteAgentBtp['societe']
  utilisateur?: string
  sousCompte: boolean
  peutCreerChantier: boolean
  aujourdhui: string
}): ContexteAgentBtp {
  const { agent, lectures, aujourdhui } = params
  const voulues = new Set(LISTES_PAR_AGENT[agent])
  const chantiers = lignesDe(lectures.chantiers)
  const membres = lignesDe(lectures.membres)
  const contexte: ContexteAgentBtp = {
    societe: params.societe,
    sousCompte: params.sousCompte,
    peutCreerChantier: agent === 'fixy' && params.peutCreerChantier,
  }
  if (params.utilisateur) contexte.utilisateur = params.utilisateur
  // null (liste non accessible) reste null : seule une lecture absente compte comme un échec.
  const lecture = (cle: ListeContexte): Lecture => (lectures[cle] === undefined ? 'erreur' : lectures[cle] as Lecture)
  if (voulues.has('chantiers')) contexte.chantiers = etat(lecture('chantiers'), (l) => resumerChantiers(l, membres))
  if (voulues.has('membres')) contexte.membres = etat(lecture('membres'), resumerMembres)
  if (voulues.has('equipes')) contexte.equipes = etat(lecture('equipes'), (l) => resumerEquipes(l, membres, chantiers))
  if (voulues.has('pointages')) contexte.heures = etatUnique(lecture('pointages'), (l) => resumerHeures(l, chantiers, aujourdhui))
  if (voulues.has('depenses')) contexte.depenses = etatUnique(lecture('depenses'), (l) => resumerDepenses(l, chantiers, aujourdhui))
  if (voulues.has('rapports')) contexte.rapports = etat(lecture('rapports'), (l) => resumerRapports(l, chantiers))
  if (voulues.has('situations')) contexte.situations = etat(lecture('situations'), resumerSituations)
  if (voulues.has('retenues')) contexte.retenues = etat(lecture('retenues'), resumerRetenues)
  if (voulues.has('charges_fixes')) contexte.chargesFixes = etat(lecture('charges_fixes'), resumerChargesFixes)
  return contexte
}
