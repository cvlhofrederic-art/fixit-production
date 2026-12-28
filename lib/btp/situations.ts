/**
 * Situations de travaux (« autos de medição ») d'une société BTP : ce qui est facturé à l'avancement, poste par poste.
 * Logique pure, partagée par l'écran actuel et par le design final.
 */

import { jourDe, somme } from './painel'

/** Étapes d'une situation, dans l'ordre où elles se suivent d'habitude ; on peut aussi revenir en arrière. */
export const ETAPES_SITUATION = ['brouillon', 'envoyée', 'validée', 'payée'] as const
export type EtapeSituation = (typeof ETAPES_SITUATION)[number]

export interface PosteSituation {
  poste: string
  quantite: number
  /** Une des UNITES_POSTE, enregistrée en français. */
  unite: string
  prixUnit: number
  /** Pourcentage fait, de 0 à 100. */
  avancement: number
}

/** Situation, telle que useBTPData la rend. */
export interface SituationTravaux {
  id: string
  chantier: string
  chantier_id?: string
  client: string
  /** Rang de la situation dans son chantier. */
  numero: number
  /** Jour de sa création, AAAA-MM-JJ. */
  date: string
  montantMarche: number
  travaux: PosteSituation[]
  statut: EtapeSituation
}

export const UNITES_POSTE = ['u', 'm²', 'm³', 'ml', 'kg', 'h', 'forfait'] as const

/** Unités affichées autrement en portugais ; la valeur enregistrée ne change pas. */
const UNITES_PT: Readonly<Record<string, string>> = { forfait: 'vg' }
export const uniteAffichee = (unite: string, isPt: boolean): string => (isPt ? UNITES_PT[unite] ?? unite : unite)

/** Montants sans arrondi : l'affichage arrondit au centime. */
export const montantDuPoste = ({ quantite, prixUnit, avancement }: PosteSituation): number => quantite * prixUnit * avancement / 100
export const totalDesPostes = (postes: readonly PosteSituation[]): number =>
  postes.reduce((total, { quantite, prixUnit, avancement }) => total + quantite * prixUnit * (avancement / 100), 0)

/** Numéro de la prochaine situation d'un chantier, reconnu à son nom écrit : le plus grand déjà donné, plus un. */
export function prochainNumero(situations: ReadonlyArray<Pick<SituationTravaux, 'chantier' | 'numero'>>, chantier: string): number {
  return Math.max(0, ...situations.filter((s) => s.chantier === chantier).map(({ numero }) => enNombre(numero))) + 1
}

// ── Anciennes fiches ─────────────────────────────────────────────────────────

const enNombre = (valeur: unknown): number => {
  const lu = typeof valeur === 'string' ? Number(valeur.replace(',', '.')) : valeur
  return typeof lu === 'number' && Number.isFinite(lu) ? lu : 0
}
const enTexte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : '')

/** Postes enregistrés, prêts à compter : une valeur absente ou illisible vaut zéro, et n'arrête pas l'écran. */
export function postesDe(travaux: unknown): PosteSituation[] {
  if (!Array.isArray(travaux)) return []
  return travaux.filter((ligne): ligne is Partial<PosteSituation> => typeof ligne === 'object' && ligne !== null).map((ligne) => ({
    poste: enTexte(ligne.poste), quantite: enNombre(ligne.quantite), unite: enTexte(ligne.unite), prixUnit: enNombre(ligne.prixUnit), avancement: enNombre(ligne.avancement),
  }))
}

// ── Par chantier ─────────────────────────────────────────────────────────────

/** Situation prête à montrer : champs lisibles, nom actuel de son chantier, total au centime. `date` : '' si inconnue. */
export interface SituationChiffree extends SituationTravaux {
  total: number
}

export interface ChantierSitue {
  cle: string
  /** Identifiant du chantier lié ; '' quand il n'y a que son nom écrit. */
  obra: string
  nom: string
  client: string
  /** Montant du contrat ; 0 quand il n'est pas connu. */
  contrat: number
  /** De la plus récente à la plus ancienne, jamais vide. */
  situations: SituationChiffree[]
}

type ObraDuContrat = Readonly<{ titre: string; budget?: unknown }>

const memeNom = (nom: unknown): string => enTexte(nom).trim().toLowerCase()

/**
 * Chantier lié à une situation. Celles reprises du navigateur n'ont que son nom écrit : c'est alors le seul chantier qui le
 * porte, comme dans Rentabilité, sinon son cumul les oublierait. Deux chantiers du même nom : '', rien ne se devine.
 */
function lienVersLeChantier(situations: readonly SituationTravaux[], obras: ReadonlyMap<string, ObraDuContrat>): (situation: SituationTravaux) => string {
  const nommes = new Map<string, Set<string>>()
  const nommer = (nom: unknown, id: string) => { nommes.set(memeNom(nom), (nommes.get(memeNom(nom)) ?? new Set()).add(id)) }
  for (const [id, { titre }] of obras) nommer(titre, id)
  for (const { chantier_id: id, chantier } of situations) if (id) nommer(chantier, id)
  return ({ chantier_id: id, chantier }) => {
    if (id) return id
    const [seul = '', autre] = memeNom(chantier) ? nommes.get(memeNom(chantier)) ?? [] : []
    return autre ? '' : seul
  }
}

function chiffrer(situation: SituationTravaux, obra: string, obras: ReadonlyMap<string, ObraDuContrat>): SituationChiffree {
  const travaux = postesDe(situation.travaux)
  return {
    ...situation, chantier_id: obra, travaux, total: somme([totalDesPostes(travaux)]), chantier: obras.get(obra)?.titre || enTexte(situation.chantier),
    client: enTexte(situation.client), numero: enNombre(situation.numero), date: jourDe(situation.date) ?? '', montantMarche: enNombre(situation.montantMarche),
  }
}

/** Situations rangées par chantier lié, sinon par nom écrit ; d'abord le chantier qui a la plus récente. */
export function situationsParChantier(situations: readonly SituationTravaux[], obras: ReadonlyMap<string, ObraDuContrat>): ChantierSitue[] {
  const groupes = new Map<string, SituationChiffree[]>()
  const lien = lienVersLeChantier(situations, obras)
  const recentes = situations.map((situation) => chiffrer(situation, lien(situation), obras)).sort((a, b) => b.date.localeCompare(a.date))
  for (const situation of recentes) {
    const cle = situation.chantier_id ? `obra ${situation.chantier_id}` : `nom ${situation.chantier}`
    groupes.set(cle, [...groupes.get(cle) ?? [], situation])
  }
  return [...groupes].map(([cle, duChantier]) => {
    const rangees = duChantier.sort((a, b) => b.date.localeCompare(a.date) || b.numero - a.numero)
    const [{ chantier_id: obra = '', chantier: nom, montantMarche }] = rangees
    return { cle, obra, nom, client: rangees.find(({ client }) => client)?.client ?? '', contrat: montantMarche || enNombre(obras.get(obra)?.budget), situations: rangees }
  })
}

const partDuContrat = (montant: number, contrat: number): number | null => (contrat > 0 ? montant / contrat * 100 : null)
const montantDe = (situations: readonly SituationChiffree[]): number => somme(situations.map(({ total }) => total))

/** Facturé au chantier jusqu'à cette situation comprise, brouillons compris, et sa part du contrat ; elle peut dépasser 100. */
export function cumulDeLaSituation({ situations, contrat }: ChantierSitue, id: string): { montant: number; part: number | null } {
  const montant = montantDe(situations.slice(situations.findIndex((situation) => situation.id === id)))
  return { montant, part: partDuContrat(montant, contrat) }
}

// ── Société ──────────────────────────────────────────────────────────────────

export interface BilanSituations {
  /** Tout sauf les brouillons, dans l'ordre des dates. */
  emises: SituationChiffree[]
  payees: SituationChiffree[]
  validees: SituationChiffree[]
  envoyees: SituationChiffree[]
  emis: number
  paye: number
  /** Envoyé ou validé, pas encore payé. */
  attendu: number
  /** Part payée de l'émis ; null quand rien n'est émis. */
  partPayee: number | null
  /** Part du contrat facturée, par chantier, 100 au plus, la plus grande d'abord. Sans brouillon ni chantier sans contrat. */
  avancements: { chantier: ChantierSitue; part: number }[]
  avancementMoyen: number | null
}

const estEmise = ({ statut }: SituationTravaux): boolean => statut === 'envoyée' || statut === 'validée' || statut === 'payée'

export function bilanDesSituations(chantiers: readonly ChantierSitue[]): BilanSituations {
  // Tout est rangé du plus récent au plus ancien : à l'envers, deux situations du même jour restent dans l'ordre de leur création.
  const emises = chantiers.flatMap(({ situations }) => situations.filter(estEmise)).reverse().sort((a, b) => a.date.localeCompare(b.date))
  const aLEtape = (etape: EtapeSituation) => emises.filter(({ statut }) => statut === etape)
  const [envoyees, validees, payees] = [aLEtape('envoyée'), aLEtape('validée'), aLEtape('payée')]
  const [emis, paye] = [montantDe(emises), montantDe(payees)]
  const avancements = chantiers.flatMap((chantier) => {
    const duChantier = chantier.situations.filter(estEmise)
    const part = partDuContrat(montantDe(duChantier), chantier.contrat)
    return duChantier.length > 0 && part !== null ? [{ chantier, part: Math.min(100, part) }] : []
  }).sort((a, b) => b.part - a.part)
  return {
    emises, payees, validees, envoyees, emis, paye, attendu: montantDe([...envoyees, ...validees]), partPayee: emis > 0 ? paye / emis * 100 : null,
    avancements, avancementMoyen: avancements.length > 0 ? avancements.reduce((total, { part }) => total + part, 0) / avancements.length : null,
  }
}
