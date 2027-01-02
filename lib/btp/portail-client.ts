// Portail du client (?p=portail_client) : les clients des chantiers, et les fiches à ajouter pour eux à la Base clients.
// Logique pure, commune à l'écran actuel et au design final. État et écriture : hooks/dashboard/usePortailClient.ts.
import type { FicheClient } from '@/lib/base-clients'

/** Ce qu'un chantier dit de son client. */
export interface ObraDUnClient {
  titre: string
  client: string
  adresse?: string
  /** Le serveur ne rend pas ces deux champs aujourd'hui ; ils passent s'ils arrivent un jour. */
  client_email?: string
  client_phone?: string
}

/** Type deviné d'après le nom, faute de fiche : une « Lda » ou un « Condomínio » y passent pour des particuliers. */
export type TypeDevine = 'particulier' | 'syndic' | 'societe'

export interface ClientDesObras<O extends ObraDUnClient = ObraDUnClient> {
  name: string
  email: string
  phone: string
  /** Celle de son premier chantier. */
  address: string
  type: TypeDevine
  chantiers: O[]
}

/** Ramène un nom à la forme sous laquelle deux clients sont le même ; par défaut, tel qu'il est écrit. */
type FormeDuNom = (nom: string) => string
const telQuel: FormeDuNom = (nom) => nom

export function typeDevine(nom: string): TypeDevine {
  const name = nom.toLowerCase()
  if (name.includes('syndic') || name.includes('copro')) return 'syndic'
  return name.includes('sci') || name.includes('sas') || name.includes('sarl') ? 'societe' : 'particulier'
}

/** Chaque client une fois, dans l'ordre des chantiers. Un chantier sans client n'est à personne. */
export function clientsDesObras<O extends ObraDUnClient>(obras: readonly O[], forme: FormeDuNom = telQuel): ClientDesObras<O>[] {
  const parNom = new Map<string, ClientDesObras<O>>()
  for (const obra of obras) {
    const cle = obra.client && forme(obra.client)
    if (!cle) continue
    const deja = parNom.get(cle)
    if (deja) {
      deja.chantiers.push(obra)
      continue
    }
    parNom.set(cle, {
      name: obra.client, email: obra.client_email || '', phone: obra.client_phone || '',
      address: obra.adresse || '', type: typeDevine(obra.client), chantiers: [obra],
    })
  }
  return [...parNom.values()]
}

/** Clients qui n'ont pas de fiche à leur nom. */
export function clientsSansFiche<O extends ObraDUnClient>(
  clients: readonly ClientDesObras<O>[], fiches: readonly Pick<FicheClient, 'name'>[], forme: FormeDuNom = telQuel,
): ClientDesObras<O>[] {
  const noms = new Set(fiches.map(({ name }) => forme(name)))
  return clients.filter(({ name }) => !noms.has(forme(name)))
}

/** Fiche d'un client de chantier, telle qu'elle s'enregistre dans la Base clients : ni les champs ni leur ordre ne changent. */
export function ficheDUnClientDeChantier({ name, email, phone, address, type, chantiers }: ClientDesObras, isPt: boolean): FicheClient {
  const [domicile, siege] = isPt ? ['Domicílio', 'Sede social'] : ['Domicile', 'Siège social']
  const titres = chantiers.map(({ titre }) => titre).join(', ')
  return {
    id: `chantier_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
    name, email, phone, type,
    mainAddress: address,
    mainAddressLabel: type === 'societe' ? siege : domicile,
    notes: isPt ? `Cliente proveniente das obras (${titres})` : `Client issu des chantiers BTP (${titres})`,
    source: 'manual',
  }
}

/** Champs d'une fiche que l'écran montre. */
const CHAMPS = [
  'name', 'email', 'phone', 'type', 'siret', 'mainAddress', 'mainAddressLabel', 'address', 'street', 'floor', 'apartmentNumber', 'postalCode', 'city', 'country',
] as const

const enTexte = (valeur: unknown): string => (typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur).trim() : '')

/** Une fiche abîmée (champ absent, nombre à la place d'un texte) reste lisible ; rien si ce n'en est pas une. */
export function ficheLisible(brute: unknown): FicheClient[] {
  if (typeof brute !== 'object' || brute === null) return []
  const champs = brute as Record<string, unknown>
  return [{ id: enTexte(champs.id), name: '', ...Object.fromEntries(CHAMPS.map((champ) => [champ, enTexte(champs[champ])])) }]
}
