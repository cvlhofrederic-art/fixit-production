import { cleDate, dateDeCle, dateValide } from '@/lib/agenda/dates'
import { calendrierDeLaFiche, jourDeLaSemaine, joursOuvresEntre, lireJoursTravail } from '@/lib/btp/calendrier-obra'
import type { JourOuvre } from '@/lib/btp/equipe-par-jour'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { statutDeTache, type SousTache, type StatutTache } from '@/lib/btp/taches-gantt'
import type { Chantier } from '../commun/chantier'
import type { TonStatut } from '../commun/Etiquettes'
import { INSECABLE, jourMois, jourMoisAnnee, joursEntre, nomCourt } from '../commun/formats'
import { jourDecale, type JourChome } from '../commun/echelle'

/** Nom de l'écran, dans son titre et au-dessus du titre de sa fenêtre. */
export const nomDeLEcran = (isPt: boolean): string => (isPt ? 'Planeamento Gantt' : 'Planning Gantt')

// ── Chantiers ────────────────────────────────────────────────────────────────

/** Chantier en cours ou en attente : sa couleur et son calendrier le suivent partout. */
export interface ChantierSuivi extends Chantier {
  couleur: string
  ouvre: JourOuvre
}

/** Chantier que la frise peut placer : ses deux dates sont connues. */
export type ChantierDate = ChantierSuivi & { debut: Date; fin: Date }
export const aSesDates = (chantier: ChantierSuivi): chantier is ChantierDate => chantier.debut !== null && chantier.fin !== null

/** « CH-001 » ; sans numéro (liste partielle), le nom du chantier. */
export const repereDe = ({ numero, titre }: Pick<Chantier, 'numero' | 'titre'>): string => numero ?? nomCourt(titre)

/** Une année mal tapée (0202, 2206) ferait dessiner des milliers de semaines et bloquerait l'écran : cette date manque. */
const plausible = (date: Date | null): Date | null => (date && date.getFullYear() >= 2000 && date.getFullYear() < 2100 ? date : null)

/** Date absente : après toutes les autres. */
const instant = (date: Date | null): number => date?.getTime() ?? Number.MAX_SAFE_INTEGER

const parPlace = (a: ChantierSuivi, b: ChantierSuivi): number =>
  Number(aSesDates(b)) - Number(aSesDates(a)) || instant(a.debut) - instant(b.debut) || repereDe(a).localeCompare(repereDe(b), undefined, { numeric: true })

/** Chantiers en cours ou en attente, du premier commencé au dernier ; à la fin, ceux dont une date manque. */
export function chantiersDuPlanning(
  chantiers: Iterable<Chantier>, { couleurs, pays }: { couleurs: ReadonlyMap<string, string>; pays: PaysObra },
): ChantierSuivi[] {
  return [...chantiers].filter(({ actif }) => actif)
    .map((chantier) => ({ ...chantier, debut: plausible(chantier.debut), fin: plausible(chantier.fin), couleur: couleurs.get(chantier.id) ?? '', ouvre: calendrierDeLaFiche(chantier.fiche, pays) }))
    .sort(parPlace)
}

/** Ce qui arrête le travail d'un chantier un jour donné : sa semaine de travail, ou un jour férié. */
export function jourChome({ fiche, ouvre }: ChantierDate): (jour: Date) => JourChome | undefined {
  const { semaine } = lireJoursTravail(fiche.joursTravail)
  return (jour) => {
    const cle = cleDate(jour)
    if (ouvre(cle)) return undefined
    return semaine.includes(jourDeLaSemaine(cle)) ? 'ferie' : 'repos'
  }
}

// ── Tâches ───────────────────────────────────────────────────────────────────

/** Une tâche prête à montrer. */
export interface Tache {
  id: string
  nom: string
  chantier: ChantierSuivi
  couleur: string
  responsable: string
  /** Numéro du devis dont elle est une ligne ; vide pour une tâche d'avant les lignes de devis. */
  devis: string
  /** null : date absente ou illisible, la tâche ne se dessine pas. */
  debut: Date | null
  fin: Date | null
  /** Horaire de chaque jour ; absent pour une tâche d'avant les horaires. */
  heures?: { debut: string; fin: string }
  /** De 0 à 100. */
  avancement: number
  statut: StatutTache
  /** Jours de travail du chantier pendant la tâche. */
  joursTravailles: number
  /** Jours de travail perdus depuis sa fin ; 0 si elle n'est pas en retard, ou depuis ce matin seulement. */
  joursPerdus: number
}

/** Tâche placée sur la frise. */
export type TacheDatee = Tache & { debut: Date; fin: Date }
export const estDatee = (tache: Tache): tache is TacheDatee => tache.debut !== null && tache.fin !== null

const texte = (valeur: unknown): string => (typeof valeur === 'string' ? valeur : '')
const jour = (valeur: unknown): Date | null => (dateValide(texte(valeur)) ? plausible(dateDeCle(texte(valeur))) : null)
const COULEUR = /^#[\da-f]{3,8}$/i

function bornes(brute: SousTache): Pick<Tache, 'debut' | 'fin'> {
  const [debut, fin] = [jour(brute.debut), jour(brute.fin)]
  return debut && fin && debut <= fin ? { debut, fin } : { debut: null, fin: null }
}

function decrireTache(brute: SousTache, chantier: ChantierSuivi, maintenant: Date): Tache {
  const { debut, fin } = bornes(brute)
  const statut = statutDeTache(brute, maintenant)
  const enRetard = statut === 'en_retard' && fin !== null
  const heures = { debut: texte(brute.heureDebut), fin: texte(brute.heureFin) }
  // Un nombre écrit en texte se lit, comme dans l'application des salariés.
  const avancement = Number(brute.avancement)
  return {
    id: brute.id, nom: texte(brute.nom), chantier, responsable: texte(brute.responsable).trim(), devis: texte(brute.devisNumero), debut, fin, statut,
    couleur: COULEUR.test(texte(brute.couleur)) ? brute.couleur : chantier.couleur,
    heures: heures.debut && heures.fin ? heures : undefined,
    avancement: Number.isFinite(avancement) ? Math.min(100, Math.max(0, Math.round(avancement))) : 0,
    joursTravailles: debut && fin ? joursOuvresEntre(cleDate(debut), cleDate(fin), chantier.ouvre) : 0,
    joursPerdus: enRetard ? joursOuvresEntre(cleDate(jourDecale(fin, 1)), cleDate(maintenant), chantier.ouvre) : 0,
  }
}

/** Tâches des chantiers du planning, chantier par chantier, de la première commencée à la dernière. Les autres ne comptent nulle part. */
export function tachesDecrites(sousTaches: readonly SousTache[], chantiers: readonly ChantierSuivi[], maintenant: Date): Tache[] {
  return chantiers.flatMap((chantier) =>
    sousTaches.filter(({ chantierId }) => chantierId === chantier.id).map((brute) => decrireTache(brute, chantier, maintenant)).sort((a, b) => instant(a.debut) - instant(b.debut)))
}

/** Statut d'une tâche : son étiquette, son ton, et la classe de la feuille qui colore sa ligne. */
export const STATUTS: readonly { id: StatutTache; ton: TonStatut; classe: string; pt: string; fr: string }[] = [
  { id: 'planifié', ton: 'info', classe: 's-planeado', pt: 'Planeado', fr: 'Planifié' },
  { id: 'en_cours', ton: 'yel', classe: 's-curso', pt: 'Em curso', fr: 'En cours' },
  { id: 'terminé', ton: 'ok', classe: 's-concluido', pt: 'Concluído', fr: 'Terminé' },
  { id: 'en_retard', ton: 'bad', classe: 's-atrasado', pt: 'Atrasado', fr: 'En retard' },
]
export const statutDe = ({ statut }: Tache): (typeof STATUTS)[number] => STATUTS.find(({ id }) => id === statut) ?? STATUTS[0]

// ── Avancement d'un chantier ─────────────────────────────────────────────────

/** Travaux réalisés, chaque tâche comptant pour sa durée ; null sans tâche. */
export function travauxRealises(taches: readonly Tache[]): number | null {
  if (taches.length === 0) return null
  const poids = taches.map(({ joursTravailles }) => Math.max(1, joursTravailles))
  const total = poids.reduce((somme, n) => somme + n, 0)
  return taches.reduce((somme, { avancement }, i) => somme + avancement * poids[i], 0) / total
}

/** Points d'avance ou de retard sur le temps passé à partir desquels on le dit. */
const AVANCE = 4
const RETARD = 8

export interface Verdict { ton: 'ok' | 'warn' | 'bad'; pt: string; fr: string }

/** Les travaux comparés au temps passé ; rien si le chantier n'a pas commencé, ou s'il n'a aucune tâche à comparer. */
export function verdictDe({ statut, enRetard, avancement }: ChantierDate, realises: number | null): Verdict | undefined {
  if (realises === null || statut !== 'En cours') return undefined
  const ecart = realises - (avancement ?? 0)
  if (enRetard) return { ton: 'bad', pt: 'Fora do prazo', fr: 'Hors délai' }
  if (ecart >= AVANCE) return { ton: 'ok', pt: 'Adiantada', fr: 'En avance' }
  if (ecart < -RETARD) return { ton: 'warn', pt: 'A acompanhar', fr: 'À surveiller' }
  return { ton: 'ok', pt: 'Dentro do prazo', fr: 'Dans les temps' }
}

// ── Textes ───────────────────────────────────────────────────────────────────

/** « 01/02 → 05/02/2030 » ; un seul jour s'écrit une fois, et l'année une fois si elle ne change pas. */
export function periode(debut: Date, fin: Date): string {
  if (joursEntre(debut, fin) === 0) return jourMoisAnnee(debut)
  return `${debut.getFullYear() === fin.getFullYear() ? jourMois(debut) : jourMoisAnnee(debut)} → ${jourMoisAnnee(fin)}`
}

export const periodeDe = ({ debut, fin }: Tache, isPt: boolean): string => {
  if (debut && fin) return periode(debut, fin)
  return isPt ? 'Sem datas' : 'Sans dates'
}

/** « 08:00 à 17:00 » ; vide sans horaire. */
export const horaireDe = ({ heures }: Tache, isPt: boolean): string => (heures ? [heures.debut, isPt ? 'às' : 'à', heures.fin].join(' ') : '')

/** « CH-001 · Travaux · lieu » */
export const nomEntier = ({ numero, titre }: Chantier): string => [numero, titre].filter(Boolean).join(' · ')

/** Avancement d'un chantier en attente ou en cours, d'après son calendrier. */
export const tempsEcoule = ({ avancement }: Chantier): number => Math.round(avancement ?? 0)

export const enPourcent = (part: number): string => `${part}${INSECABLE}%`

/** Un compte qui ne modifie pas les chantiers les reçoit sans leurs tâches (lib/btp/perimetre-compte.ts). */
export const tachesFermees = (isPt: boolean): string =>
  (isPt ? 'As tarefas são visíveis para quem gere as obras.' : 'Les tâches sont visibles par ceux qui gèrent les chantiers.')
