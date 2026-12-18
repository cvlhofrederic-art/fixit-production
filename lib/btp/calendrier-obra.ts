/**
 * Calendrier de travail d'une obra (demandes de Frédéric du 29/11/2026) : « Module obras, doit prendre en charge
 * unicamente os dias úteis (também posso escolher manualmente de adicionar ao criar a obra ou depois quando eu quiser
 * de marcar os sábados e domingos) mais se o orçamento diz 7 dias tem que ser contado en dias úteis », puis « quand tu
 * crées l'obra, quem vai estar na obra em que dias, pour faciliter dès la création ».
 *
 * Colonne chantiers_btp.jours_travail (jsonb, objet vide par défaut ; migration 20261130) :
 *   { "semaine": [1, 2, 3, 4, 5, 6], "sauf": { "<uuid>": [2, 6] } }
 *   - semaine : jours de la semaine travaillés sur l'obra (1 = lundi … 7 = dimanche) ; absente, du lundi au vendredi ;
 *   - sauf : pour un employé de l'équipe habituelle, les jours de la semaine où il ne vient PAS ; absent, il vient tous
 *     les jours de travail de l'obra. Gardés même hors de la semaine de l'obra : décocher puis recocher le samedi de
 *     l'obra ne fait pas venir le samedi celui qui avait dit non (relecture adverse du 29/11/2026).
 * Un jour férié national du pays de l'obra (lib/btp/jours-feries.ts) n'est jamais un jour de travail du calendrier ; un
 * jour précis (un samedi isolé, un férié travaillé, un absent) se retouche dans « Equipa por dia »
 * (lib/btp/equipe-par-jour.ts).
 *
 * La durée d'une obra, sa date de fin tirée du délai d'exécution du devis, la prolongation, l'avancement et les jours de
 * retard se comptent en jours de travail de ce calendrier (« dias úteis »), jamais en jours de calendrier.
 *
 * Module pur ; jours « AAAA-MM-JJ » calculés en UTC, comme lib/btp/equipe-par-jour.ts.
 */

import {
  JOURS_MAX_PAR_CHANTIER, MEMBRES_MAX_PAR_JOUR, jourPrecedent, jourSuivant, jourValide, type JourOuvre,
} from '@/lib/btp/equipe-par-jour'
import { estFerie, paysDuCodePostal, type PaysObra } from '@/lib/btp/jours-feries'

/** Jour de la semaine, à la norme ISO : 1 = lundi … 7 = dimanche. */
export type JourSemaine = 1 | 2 | 3 | 4 | 5 | 6 | 7

export const JOURS_SEMAINE: readonly JourSemaine[] = [1, 2, 3, 4, 5, 6, 7]

/** Semaine de travail par défaut : du lundi au vendredi. */
export const SEMAINE_PAR_DEFAUT: readonly JourSemaine[] = [1, 2, 3, 4, 5]

/**
 * Calendrier lu (jamais d'erreur) : semaine d'au moins un jour ; jours où chaque employé ne vient pas (identifiant en
 * minuscules).
 */
export interface JoursTravail {
  semaine: JourSemaine[]
  sauf: Record<string, JourSemaine[]>
}

/** Forme enregistrée dans la colonne : seulement ce qui diffère du défaut ({} : du lundi au vendredi, tout le monde). */
export interface JoursTravailEnregistres {
  semaine?: JourSemaine[]
  sauf?: Record<string, JourSemaine[]>
}

const estObjet = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const estJourSemaine = (v: unknown): v is JourSemaine => typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 7
const parOrdre = (a: number, b: number) => a - b

/** Jours de la semaine d'une liste, triés et sans doublon (valeurs hors 1-7 ignorées) ; null si ce n'est pas une liste. */
function joursSemaine(valeur: unknown): JourSemaine[] | null {
  if (!Array.isArray(valeur)) return null
  return [...new Set(valeur.filter(estJourSemaine))].sort(parOrdre)
}

const memesJours = (a: readonly number[], b: readonly number[]) => a.length === b.length && a.every((j, i) => j === b[i])

/** Jour de la semaine (ISO) d'un jour « AAAA-MM-JJ ». */
export function jourDeLaSemaine(jour: string): JourSemaine {
  const js = new Date(`${jour}T00:00:00Z`).getUTCDay()
  return (js === 0 ? 7 : js) as JourSemaine
}

/**
 * Lecture tolérante de la colonne : colonne absente, null, texte, valeurs hors 1-7 → défaut, jamais d'erreur à l'écran.
 * Une semaine vide (impossible à enregistrer) vaut aussi le défaut.
 */
export function lireJoursTravail(valeur: unknown): JoursTravail {
  const objet = estObjet(valeur) ? valeur : {}
  const semaine = joursSemaine(objet.semaine)
  const sauf: Record<string, JourSemaine[]> = estObjet(objet.sauf)
    ? Object.fromEntries(Object.entries(objet.sauf)
      .filter(([id, jours]) => id.length > 0 && id !== '__proto__' && Array.isArray(jours))
      .map(([id, jours]) => [id.toLowerCase(), joursSemaine(jours) ?? []]))
    : {}
  return { semaine: semaine && semaine.length > 0 ? semaine : [...SEMAINE_PAR_DEFAUT], sauf }
}

/**
 * Forme à enregistrer : seulement ce qui diffère du défaut, employés et jours triés (deux enregistrements du même
 * calendrier donnent le même objet). Un employé qui vient tous les jours n'a pas d'entrée ; avec `membresIds`, celle d'un
 * employé sorti de l'équipe habituelle disparaît aussi (remis plus tard, il vient de nouveau tous les jours, comme
 * l'écran le montre : relecture adverse du 29/11/2026).
 */
export function formeEnregistree(valeur: unknown, membresIds?: readonly string[]): JoursTravailEnregistres {
  const lu = lireJoursTravail(valeur)
  const equipe = membresIds ? new Set(membresIds.map(id => id.toLowerCase())) : null
  const forme: JoursTravailEnregistres = {}
  if (!memesJours(lu.semaine, SEMAINE_PAR_DEFAUT)) forme.semaine = lu.semaine
  const employes = Object.keys(lu.sauf)
    .filter(id => (!equipe || equipe.has(id)) && lu.sauf[id].length > 0)
    .sort((a, b) => a.localeCompare(b))
  if (employes.length > 0) forme.sauf = Object.fromEntries(employes.map(id => [id, lu.sauf[id]]))
  return forme
}

/**
 * Forme exacte attendue par /api/btp : un objet sans autre clé que « semaine » (au moins un jour, chacun de 1 à 7, sans
 * doublon) et « sauf » (au plus MEMBRES_MAX_PAR_JOUR employés, identifiants au format donné, chacun une liste de jours
 * de 1 à 7 sans doublon). Contrôle fait sur l'objet reçu lui-même : une clé « __proto__ » est refusée.
 */
export function formeJoursTravailValide(valeur: unknown, formatId: RegExp): boolean {
  if (!estObjet(valeur)) return false
  if (!Object.keys(valeur).every(cle => cle === 'semaine' || cle === 'sauf')) return false
  const listeValide = (v: unknown, minimum: number) => Array.isArray(v) && v.length >= minimum && v.length <= 7
    && v.every(estJourSemaine) && new Set(v).size === v.length
  if (Object.hasOwn(valeur, 'semaine') && !listeValide(valeur.semaine, 1)) return false
  if (!Object.hasOwn(valeur, 'sauf')) return true
  const sauf = valeur.sauf
  if (!estObjet(sauf)) return false
  const entrees = Object.entries(sauf)
  return entrees.length <= MEMBRES_MAX_PAR_JOUR && entrees.every(([id, jours]) => formatId.test(id) && listeValide(jours, 0))
}

/**
 * Calendrier de l'obra : un jour de sa semaine de travail, pas férié dans son pays (pays inconnu : fériés des deux pays
 * exclus, comme jourOuvreDans) ; avec un employé, s'il vient ce jour de la semaine.
 */
export function calendrierObra(pays: PaysObra | null, joursTravail: unknown): JourOuvre {
  const { semaine, sauf } = lireJoursTravail(joursTravail)
  const ferie = pays
    ? (jour: string) => estFerie(jour, pays)
    : (jour: string) => estFerie(jour, 'PT') || estFerie(jour, 'FR')
  return (jour, membreId) => {
    const js = jourDeLaSemaine(jour)
    if (!semaine.includes(js) || ferie(jour)) return false
    if (membreId === undefined) return true
    const id = membreId.toLowerCase()
    return !Object.hasOwn(sauf, id) || !sauf[id].includes(js)
  }
}

/** Une fiche d'obra telle que les écrans la reçoivent : champs de l'écran (hook) ou colonnes de la base. */
export interface FicheCalendrier {
  codePostal?: unknown
  code_postal?: unknown
  joursTravail?: unknown
  jours_travail?: unknown
}

/**
 * Calendrier d'une fiche d'obra, le même pour tous les écrans (Obras, Rentabilidade, Gantt, accueil ; 30/11/2026,
 * « sois cohérent ») : pays de son code postal, sinon `paysParDefaut` (la langue de l'écran, comme Obras) ; semaine de
 * travail et jours de chacun lus dans jours_travail.
 */
export function calendrierDeLaFiche(fiche: FicheCalendrier, paysParDefaut: PaysObra | null): JourOuvre {
  return calendrierObra(
    paysDuCodePostal(fiche.codePostal ?? fiche.code_postal) ?? paysParDefaut,
    fiche.joursTravail ?? fiche.jours_travail,
  )
}

/**
 * Obra en retard : au moins un jour de travail de son calendrier est passé depuis sa date de fin, aujourd'hui compris.
 * Le dernier jour n'est pas un retard ; un week-end chômé ou un férié après une fin le vendredi non plus : le retard
 * commence le premier jour où l'on aurait dû travailler (lundi). Règle du signe « en retard » d'Obras, du Gantt, de
 * l'accueil et de l'Agenda, et du retard de Rentabilidade. Une date absente ou invalide n'est jamais en retard.
 */
export function obraEnRetard(dateFin: unknown, aujourdhui: string, ouvre: JourOuvre): boolean {
  if (!jourValide(dateFin) || !jourValide(aujourdhui) || aujourdhui <= dateFin) return false
  return joursOuvresEntre(jourSuivant(dateFin), aujourdhui, ouvre) > 0
}

/** La semaine de l'obra est celle par défaut (du lundi au vendredi) : ses jours de travail sont des « dias úteis ». */
export function semaineParDefaut(joursTravail: unknown): boolean {
  return memesJours(lireJoursTravail(joursTravail).semaine, SEMAINE_PAR_DEFAUT)
}

/** Jours parcourus au plus pour compter une durée ou trouver une date de fin (au-delà, le délai est tenu pour illisible). */
const JOURS_MAX_RECHERCHE = JOURS_MAX_PAR_CHANTIER * 3

/**
 * Jours de travail de `debut` à `fin`, les deux inclus ; 0 si une date manque ou si la fin précède le début. Compté sur
 * au plus JOURS_MAX_RECHERCHE jours, comme finApresJoursOuvres : une obra de plus de trois ans garde sa durée quand son
 * début bouge (la liste des jours de la fiche, elle, reste plafonnée à JOURS_MAX_PAR_CHANTIER).
 */
export function joursOuvresEntre(debut: string | null | undefined, fin: string | null | undefined, ouvre: JourOuvre): number {
  if (!jourValide(debut) || !jourValide(fin) || fin < debut) return 0
  let compte = 0
  let jour = debut
  for (let i = 0; i < JOURS_MAX_RECHERCHE && jour <= fin; i++, jour = jourSuivant(jour)) {
    if (ouvre(jour)) compte++
  }
  return compte
}

/**
 * Date du n-ième jour de travail à partir de `debut` (inclus) : 7 dias úteis à partir du lundi 30/11/2026 finissent le
 * jeudi 10/12 au Portugal (1er et 8 décembre fériés), le mardi 8/12 en France. Un début chômé (un samedi) compte à
 * partir du jour de travail suivant. null : début invalide, n < 1, ou aucun jour de travail trouvé.
 */
export function finApresJoursOuvres(debut: string | null | undefined, n: number, ouvre: JourOuvre): string | null {
  if (!jourValide(debut) || !Number.isFinite(n) || n < 1) return null
  const cible = Math.floor(n)
  let compte = 0
  let jour = debut
  for (let i = 0; i < JOURS_MAX_RECHERCHE; i++) {
    if (ouvre(jour)) {
      compte++
      if (compte === cible) return jour
    }
    jour = jourSuivant(jour)
  }
  return null
}

// ── Délai d'exécution du devis ────────────────────────────────────────────────────────────────────────────────────

/**
 * Délai d'exécution et date de prestation, lus dans le contenu enregistré du devis (colonne raw_data, comme
 * COLONNES_LIEU_DEVIS, lib/btp/lieu-devis.ts) : la table devis n'a pas de colonne pour eux.
 */
export const COLONNES_DELAI_DEVIS = 'delai_execution:raw_data->>executionDelayDays, unite_delai:raw_data->>executionDelayType, date_prestation:raw_data->>prestationDate'

/** Unités du délai d'exécution d'un devis BTP (components/DevisFactureFormBTP.tsx), jours ouvrés par défaut. */
export type UniteDelai = 'ouvres' | 'calendaires' | 'semaines' | 'mois'

export interface DelaiDevis { nombre: number; unite: UniteDelai }

/** Délai le plus long lu dans un devis (au-delà : valeur aberrante, ramenée à ce plafond). */
const DELAI_MAX = 1000

/**
 * Délai d'exécution d'un devis (texte ou nombre, tel que raw_data le rend). Sans unité connue, des jours ouvrés :
 * « se o orçamento diz 7 dias tem que ser contado em dias úteis ». null : aucun délai indiqué.
 */
export function lireDelaiDevis(nombre: unknown, unite: unknown): DelaiDevis | null {
  let n = Number.NaN
  if (typeof nombre === 'number') n = nombre
  else if (typeof nombre === 'string') n = Number.parseInt(nombre, 10)
  if (!Number.isFinite(n) || n < 1) return null
  const lue: UniteDelai = unite === 'calendaires' || unite === 'semaines' || unite === 'mois' ? unite : 'ouvres'
  return { nombre: Math.min(Math.floor(n), DELAI_MAX), unite: lue }
}

const decaler = (jour: string, nb: number) => new Date(Date.parse(`${jour}T00:00:00Z`) + nb * 86_400_000).toISOString().slice(0, 10)

/**
 * Dernier jour d'un délai de `mois` mois commencé le `debut` : la veille du même quantième, `mois` mois plus tard ; sans
 * ce quantième dans le dernier mois (commencé le 31 mars : pas de 31 avril), le dernier jour de ce mois (le 30 avril).
 */
function finApresMois(debut: string, mois: number): string {
  const [annee, moisDebut, quantieme] = debut.split('-').map(Number)
  const rang = moisDebut - 1 + mois
  const anneeFin = annee + Math.floor(rang / 12)
  const moisFin = rang % 12
  const dernierDuMois = new Date(Date.UTC(anneeFin, moisFin + 1, 0)).getUTCDate()
  if (quantieme > dernierDuMois) return new Date(Date.UTC(anneeFin, moisFin, dernierDuMois)).toISOString().slice(0, 10)
  return decaler(new Date(Date.UTC(anneeFin, moisFin, quantieme)).toISOString().slice(0, 10), -1)
}

/**
 * Date de fin d'une obra commencée le `debut`, selon le délai du devis. En jours ouvrés (le cas par défaut) : le n-ième
 * jour de travail du calendrier de l'obra (samedis compris s'ils sont travaillés). En jours calendaires, semaines ou
 * mois : le dernier jour de la période, tel que le devis l'a promis au client. null : début invalide.
 */
export function finSelonDelai(debut: string | null | undefined, delai: DelaiDevis, ouvre: JourOuvre): string | null {
  if (!jourValide(debut)) return null
  switch (delai.unite) {
    case 'calendaires': return decaler(debut, delai.nombre - 1)
    case 'semaines': return decaler(debut, delai.nombre * 7 - 1)
    case 'mois': return finApresMois(debut, delai.nombre)
    default: return finApresJoursOuvres(debut, delai.nombre, ouvre)
  }
}

// ── La fiche change : garder la durée ─────────────────────────────────────────────────────────────────────────────

/**
 * Le début change : la fin se déplace pour garder la même durée en jours de travail (« 7 dias úteis » restent 7).
 * Sans durée lisible (une date manquait, aucun jour de travail), la fin ne bouge pas.
 */
export function finApresNouveauDebut(ancienDebut: string, nouveauDebut: string, fin: string, ouvre: JourOuvre): string {
  const n = joursOuvresEntre(ancienDebut, fin, ouvre)
  if (n < 1 || !jourValide(nouveauDebut)) return fin
  return finApresJoursOuvres(nouveauDebut, n, ouvre) ?? fin
}

/**
 * La semaine de travail de l'obra change (samedis cochés…) : la fin se déplace pour garder le même nombre de jours de
 * travail ; travailler le samedi fait finir plus tôt. Avec `aujourdhui` (obra déjà enregistrée), seuls les jours à partir
 * d'aujourd'hui sont recomptés : les jours passés se sont déroulés selon l'ancienne semaine. Obra finie (fin avant
 * aujourd'hui) ou sans durée lisible : la fin ne bouge pas.
 */
export function finApresNouvelleSemaine(
  debut: string, fin: string, ancienne: JourOuvre, nouvelle: JourOuvre, aujourdhui?: string,
): string {
  const depart = aujourdhui !== undefined && jourValide(aujourdhui) && jourValide(debut) && aujourdhui > debut ? aujourdhui : debut
  const n = joursOuvresEntre(depart, fin, ancienne)
  if (n < 1) return fin
  return finApresJoursOuvres(depart, n, nouvelle) ?? fin
}

/**
 * Avancement d'une obra en cours, en jours de travail : jours de travail écoulés (avant aujourd'hui) sur les jours de
 * travail prévus, de 0 à 100. Fin passée : 100 ; dates invalides ou aucun jour de travail prévu : 0.
 */
export function avancementObra(debut: string, fin: string, aujourdhui: string, ouvre: JourOuvre): number {
  if (!jourValide(debut) || !jourValide(fin) || !jourValide(aujourdhui) || fin < debut) return 0
  if (aujourdhui > fin) return 100
  const total = joursOuvresEntre(debut, fin, ouvre)
  if (total === 0 || aujourdhui <= debut) return 0
  return Math.round((joursOuvresEntre(debut, jourPrecedent(aujourdhui), ouvre) / total) * 100)
}

/**
 * Avancement affiché d'une obra, le même dans Obras, le Gantt et l'accueil : 100 terminée, 0 en attente ou annulée,
 * sinon ses jours de travail écoulés (avancementObra).
 */
export function avancementSelonStatut(statut: unknown, debut: string, fin: string, aujourdhui: string, ouvre: JourOuvre): number {
  if (statut === 'Terminé') return 100
  if (statut === 'En attente' || statut === 'Annulé') return 0
  return avancementObra(debut, fin, aujourdhui, ouvre)
}

// ── Saisie dans la fiche ──────────────────────────────────────────────────────────────────────────────────────────

/** Coche ou décoche un jour de la semaine de l'obra ; le dernier jour coché reste (une obra travaille au moins un jour). */
export function basculerJourObra(valeur: unknown, jour: JourSemaine): JoursTravailEnregistres {
  const lu = lireJoursTravail(valeur)
  const semaine = lu.semaine.includes(jour) ? lu.semaine.filter(j => j !== jour) : [...lu.semaine, jour].sort(parOrdre)
  return formeEnregistree(semaine.length === 0 ? lu : { ...lu, semaine })
}

/** Jours de la semaine où l'employé vient sur l'obra : ceux de l'obra, moins ceux où il ne vient pas. */
export function joursDuMembre(valeur: unknown, membreId: string): JourSemaine[] {
  const lu = lireJoursTravail(valeur)
  const id = membreId.toLowerCase()
  const absents = Object.hasOwn(lu.sauf, id) ? lu.sauf[id] : []
  return lu.semaine.filter(j => !absents.includes(j))
}

/** Coche ou décoche un jour de la semaine pour un employé : il vient ou non sur l'obra ce jour-là de chaque semaine. */
export function basculerJourMembre(valeur: unknown, membreId: string, jour: JourSemaine): JoursTravailEnregistres {
  const lu = lireJoursTravail(valeur)
  const id = membreId.toLowerCase()
  const absents = Object.hasOwn(lu.sauf, id) ? lu.sauf[id] : []
  const suivants = absents.includes(jour) ? absents.filter(j => j !== jour) : [...absents, jour].sort(parOrdre)
  return formeEnregistree({ ...lu, sauf: { ...lu.sauf, [id]: suivants } })
}

// ── Textes ────────────────────────────────────────────────────────────────────────────────────────────────────────

/** Initiales des jours de la semaine, du lundi (1) au dimanche (7). */
export const NOMS_JOURS_COURTS: Record<'pt' | 'fr', Record<JourSemaine, string>> = {
  pt: { 1: 'Seg', 2: 'Ter', 3: 'Qua', 4: 'Qui', 5: 'Sex', 6: 'Sáb', 7: 'Dom' },
  fr: { 1: 'Lun', 2: 'Mar', 3: 'Mer', 4: 'Jeu', 5: 'Ven', 6: 'Sam', 7: 'Dim' },
}

/** Noms complets des jours de la semaine (pour les lecteurs d'écran). */
export const NOMS_JOURS: Record<'pt' | 'fr', Record<JourSemaine, string>> = {
  pt: { 1: 'segunda-feira', 2: 'terça-feira', 3: 'quarta-feira', 4: 'quinta-feira', 5: 'sexta-feira', 6: 'sábado', 7: 'domingo' },
  fr: { 1: 'lundi', 2: 'mardi', 3: 'mercredi', 4: 'jeudi', 5: 'vendredi', 6: 'samedi', 7: 'dimanche' },
}

/**
 * « 7 dias úteis » / « 7 jours ouvrés » pour une obra du lundi au vendredi ; « 7 dias de trabalho » / « 7 jours de
 * travail » quand elle travaille aussi le week-end, ou pas tous les jours de semaine.
 */
export function libelleJoursTravail(n: number, parDefaut: boolean, isPt: boolean): string {
  if (isPt) {
    if (parDefaut) return n === 1 ? '1 dia útil' : `${n} dias úteis`
    return n === 1 ? '1 dia de trabalho' : `${n} dias de trabalho`
  }
  const s = n >= 2 ? 's' : ''
  return parDefaut ? `${n} jour${s} ouvré${s}` : `${n} jour${s} de travail`
}

/** Unité au pluriel, sans nombre : « dias úteis » / « jours ouvrés », ou « dias de trabalho » / « jours de travail ». */
export function uniteJoursTravail(parDefaut: boolean, isPt: boolean): string {
  if (isPt) return parDefaut ? 'dias úteis' : 'dias de trabalho'
  return parDefaut ? 'jours ouvrés' : 'jours de travail'
}
