/**
 * Contrats d'une société (écran « Contratos », partagé avec le gestionnaire), gardés dans le navigateur.
 *
 * Un contrat garde le libellé de la langue où il a été créé pour son type, sa périodicité et son statut
 * (proDash.gestionnaire.contrats.*) : le français et le portugais comptent tous deux, et donnent la même clé.
 */

export interface ContratItem {
  id: string
  titre: string
  client: string
  type: string
  dateDebut: string
  dateFin: string
  montant: string
  periodicite: string
  statut: string
  description: string
  createdAt: string
}

/** Clés des libellés (proDash.gestionnaire.contrats.<clé>), dans l'ordre où le formulaire les propose. */
export const CLES_TYPES_CONTRAT = [
  'maintenance', 'prestation', 'sousTraitanceFilter', 'location', 'assurance', 'autre',
] as const
export const CLES_PERIODICITES_CONTRAT = ['mensuel', 'trimestriel', 'annuel', 'unique'] as const
export const CLES_STATUTS_CONTRAT = ['actif', 'expireStat', 'enRenouvellement', 'suspendu'] as const

export type CleTypeContrat = typeof CLES_TYPES_CONTRAT[number]
export type ClePeriodiciteContrat = typeof CLES_PERIODICITES_CONTRAT[number]
export type CleStatutContrat = typeof CLES_STATUTS_CONTRAT[number]

/** Libellés français puis portugais de chaque clé, en minuscules. */
const LIBELLES_TYPE: Readonly<Record<CleTypeContrat, readonly string[]>> = {
  maintenance: ['maintenance', 'manutenção'],
  prestation: ['prestation', 'prestação'],
  sousTraitanceFilter: ['sous-traitance', 'subempreitada'],
  location: ['location', 'arrendamento'],
  assurance: ['assurance', 'seguro'],
  autre: ['autre', 'outro'],
}
const LIBELLES_PERIODICITE: Readonly<Record<ClePeriodiciteContrat, readonly [francais: string, portugais: string]>> = {
  mensuel: ['mensuel', 'mensal'],
  trimestriel: ['trimestriel', 'trimestral'],
  annuel: ['annuel', 'anual'],
  unique: ['unique', 'único'],
}
const LIBELLES_STATUT: Readonly<Record<CleStatutContrat, readonly string[]>> = {
  actif: ['actif', 'ativo'],
  expireStat: ['expiré', 'expirado'],
  enRenouvellement: ['en renouvellement', 'em renovação'],
  suspendu: ['suspendu', 'suspenso'],
}

function cleDuLibelle<Cle extends string>(
  enregistre: string | undefined, cles: readonly Cle[], libelles: Readonly<Record<Cle, readonly string[]>>,
): Cle | undefined {
  const libelle = (enregistre ?? '').trim().toLowerCase()
  return cles.find(cle => libelles[cle].includes(libelle))
}

/** Clé du type enregistré ; undefined s'il n'est pas reconnu. */
export function cleDuTypeContrat(type: string | undefined): CleTypeContrat | undefined {
  return cleDuLibelle(type, CLES_TYPES_CONTRAT, LIBELLES_TYPE)
}

/**
 * Clé du statut enregistré ; undefined s'il n'est pas reconnu. Jusqu'au 18/12/2026, un contrat créé dans l'autre langue
 * gardait son libellé à l'écran, en pastille orange (« Actif » n'était pas « Ativo »).
 */
export function cleDuStatutContrat(statut: string | undefined): CleStatutContrat | undefined {
  return cleDuLibelle(statut, CLES_STATUTS_CONTRAT, LIBELLES_STATUT)
}

/** Périodicité enregistrée, dans la langue demandée et en minuscules ; telle quelle si elle n'est pas reconnue. */
export function periodiciteDuContrat(periodicite: string | undefined, isPt: boolean): string {
  const cle = cleDuLibelle(periodicite, CLES_PERIODICITES_CONTRAT, LIBELLES_PERIODICITE)
  return cle ? LIBELLES_PERIODICITE[cle][isPt ? 1 : 0] : (periodicite ?? '')
}

/**
 * Contrat de sous-traitance. Le formulaire propose ce type depuis le 06/12/2026 ; le PDF du contrat, générique,
 * présente la société en prestataire comme pour les autres types.
 */
export function estContratDeSousTraitance(type: string | undefined): boolean {
  return cleDuTypeContrat(type) === 'sousTraitanceFilter'
}

/** Référence d'un contrat : la même dans le tableau et sur son PDF (le tableau n'en montrait que les 6 chiffres). */
export function referenceContrat(contrat: Pick<ContratItem, 'id'>): string {
  return `CTR-${contrat.id.slice(-6).toUpperCase()}`
}
