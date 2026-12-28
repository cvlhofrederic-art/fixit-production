import { estEntreprise, libelleDuType, type FicheClient, type LieuIntervention } from '@/lib/base-clients'
import type { Country } from '@/lib/config/companyTypes'
import { decouperAdresse } from '@/lib/devis-prerempli'
import { normalizeForSearch } from '@/lib/fuzzy-match'
import { nomNormalise } from '@/lib/rentabilite/ca-chantier'
import type { Categorie } from '../commun/Etiquettes'
import { ABSENT } from '../commun/formats'
import { estManque, type Manque } from '../commun/manque'
import type { Obra } from '../commun/useObras'

/** Texte de l'interface dans la langue de l'écran (useTranslation). */
export type Traduire = (cle: string) => string

export type Famille = 'particuliers' | 'coproprietes' | 'institutions' | 'architectes' | 'entreprises'

interface NomDeFamille {
  pt: string
  fr: string
  /** Étiquette du type, dans le tableau. */
  teinte: Parameters<typeof Categorie>[0]['teinte']
  /** Part de l'indicateur. */
  part: string
}

export const FAMILLES: Readonly<Record<Famille, NomDeFamille>> = {
  particuliers: { pt: 'Particulares', fr: 'Particuliers', teinte: 'yellow', part: 'yx' },
  coproprietes: { pt: 'Condomínios', fr: 'Copropriétés', teinte: 'blue', part: 'bx' },
  institutions: { pt: 'Instituições', fr: 'Institutions', teinte: 'teal', part: 'tx' },
  architectes: { pt: 'Arquitetos', fr: 'Architectes', teinte: 'violet', part: 'vx' },
  entreprises: { pt: 'Empresas', fr: 'Entreprises', teinte: 'amber', part: 'ax' },
}

/** Professionnels qui ont leur propre famille ; les autres sont des entreprises. */
const FAMILLE_DU_TYPE: Readonly<Record<string, Famille>> = {
  syndic: 'coproprietes', collectivite: 'institutions', association: 'institutions', architecte: 'architectes',
}

export function familleDe(client: FicheClient): Famille {
  if (!estEntreprise(client)) return 'particuliers'
  return FAMILLE_DU_TYPE[client.type ?? ''] ?? 'entreprises'
}

/** Ce que les autres écrans savent des clients, par nom normalisé ; ou pourquoi cela manque. */
export interface Dossiers {
  /** Chantiers connus ; tant que la liste de la société n'est pas entière, ils se montrent mais ne se comptent pas. */
  obras: ReadonlyMap<string, readonly Obra[]>
  toutesLesObras: true | Manque
  /** Facturé, hors taxe. */
  ca: ReadonlyMap<string, number> | Manque
}

export interface LigneClient {
  id: string
  /** La fiche entière : le devis et la fenêtre de modification en partent. */
  fiche: FicheClient
  nom: string
  /** Nom normalisé, le seul lien entre une fiche, ses chantiers et ses documents. */
  cle: string
  type: string
  famille: Famille
  ville: string
  telephone: string
  email: string
  /** Client qui a un compte Vitfix : il ne se modifie pas et ne se supprime pas ici. */
  compte: boolean
  /** Ses chantiers connus, annulés compris. */
  obras: readonly Obra[]
  /** Chantiers non annulés et rendez-vous Vitfix terminés ; absent si la liste des chantiers n'est pas entière. */
  chantiers?: number
  /** Facturé, hors taxe ; absent si les factures manquent. */
  ca?: number
  /** Ce que lit la recherche. */
  texte: string
}

export const estActif = ({ statut }: Pick<Obra, 'statut'>): boolean => statut !== 'Annulé'

const adresseEnregistree = ({ mainAddress, address }: FicheClient): string => mainAddress || address || ''
const sansSeparateurs = (numero: string): string => numero.replaceAll(/[\s.]/g, '')
/** Lieux d'intervention remplis : une ligne ajoutée puis laissée vide s'enregistre aussi. */
export const lieuxDe = ({ interventionAddresses }: FicheClient): LieuIntervention[] => (interventionAddresses ?? []).filter(({ label, address }) => label || address)

/** Une fiche, son type dans la langue de l'écran, et ce qui se rattache à son nom. */
function ligneDuClient(fiche: FicheClient, { obras, toutesLesObras, ca }: Dossiers, isPt: boolean, t: Traduire): LigneClient {
  const cle = nomNormalise(fiche.name)
  const siennes = obras.get(cle) ?? []
  const termines = (fiche.bookings ?? []).filter(({ status }) => status === 'completed')
  const { name, notes } = fiche
  // Écrites aussi par d'autres écrans et d'anciennes versions : une valeur nulle, ou un numéro sans guillemets, se lit.
  const [telephone, email, siret] = [fiche.phone, fiche.email, fiche.siret].map((valeur) => String(valeur ?? '').trim())
  const type = libelleDuType(fiche, isPt, t)
  const adresse = adresseEnregistree(fiche)
  const ville = fiche.city?.trim() || decouperAdresse(adresse).ville
  return {
    id: fiche.id, fiche, nom: name || ABSENT, cle, type, famille: familleDe(fiche), ville, telephone, email,
    compte: fiche.source === 'auth', obras: siennes,
    chantiers: toutesLesObras === true ? siennes.filter(estActif).length + termines.length : undefined,
    ca: estManque(ca) ? undefined : ca.get(cle) ?? 0,
    // Un numéro se cherche avec ou sans ses espaces.
    texte: normalizeForSearch([
      name, type, siret, sansSeparateurs(siret), telephone, sansSeparateurs(telephone), email, ville, adresse, notes,
      ...lieuxDe(fiche).flatMap(({ label, address }) => [label, address]),
    ].filter(Boolean).join(' ')),
  }
}

/** Clients par ordre alphabétique, dans la langue de l'écran. */
export function lignesDesClients(clients: readonly FicheClient[], dossiers: Dossiers, isPt: boolean, t: Traduire): LigneClient[] {
  return clients.map((fiche) => ligneDuClient(fiche, dossiers, isPt, t)).sort((a, b) => a.nom.localeCompare(b.nom, isPt ? 'pt' : 'fr'))
}

/** Chaque mot cherché figure dans la fiche, sans accents ni majuscules. */
export const correspond = ({ texte }: Pick<LigneClient, 'texte'>, recherche: string): boolean =>
  normalizeForSearch(recherche).split(/\s+/).every((mot) => texte.includes(mot))

/** Une ligne par nom : deux fiches du même nom partagent les mêmes factures, à ne compter qu'une fois. */
export const parNom = (lignes: readonly LigneClient[]): LigneClient[] => [...new Map(lignes.map((ligne) => [ligne.cle, ligne])).values()]

// ── Adresse ──────────────────────────────────────────────────────────────────

/** Pays d'une fiche, enregistré en français. */
const PAYS_EN_PORTUGAIS: Readonly<Record<string, string>> = {
  France: 'França', Belgique: 'Bélgica', Suisse: 'Suíça', Luxembourg: 'Luxemburgo', Autre: 'Outro',
}
export const nomDuPays = (pays: string, isPt: boolean): string => (isPt && PAYS_EN_PORTUGAIS[pays]) || pays

/** Pays enregistré dans une fiche client pour celui d'une société. */
export const PAYS_DE_LA_SOCIETE: Readonly<Record<Country, string>> = { PT: 'Portugal', FR: 'France' }

/** Désignations du logiciel ; une fiche garde celle de la langue du jour, et une réservation l'écrit toujours en français. */
const DESIGNATIONS: ReadonlyArray<readonly [fr: string, pt: string]> = [
  ['Domicile', 'Domicílio'], ['Résidence principale', 'Residência principal'], ['Appartement', 'Apartamento'], ['Maison', 'Moradia'],
  ['Siège social', 'Sede social'], ['Bureau principal', 'Escritório principal'], ['Autre', 'Outro'],
]
/** Désignation enregistrée, dans la langue de l'écran si c'est l'une de celles du logiciel. */
export function designationDe({ mainAddressLabel = '' }: Pick<FicheClient, 'mainAddressLabel'>, isPt: boolean): string {
  const connue = DESIGNATIONS.find((noms) => noms.includes(mainAddressLabel))
  return connue ? connue[isPt ? 1 : 0] : mainAddressLabel
}

const joindre = (morceaux: ReadonlyArray<string | false | undefined>, separateur: string): string =>
  morceaux.map((morceau) => (morceau || '').trim()).filter(Boolean).join(separateur)

/** Une fiche enregistrée avec son adresse en plusieurs champs. */
const adresseDetaillee = ({ street, floor, apartmentNumber, postalCode, city }: FicheClient): boolean =>
  joindre([street, floor, apartmentNumber, postalCode, city], '') !== ''

/**
 * Adresse principale, dans la langue de l'écran ; le pays n'est écrit que s'il n'est pas celui de la société. Une fiche sans
 * champs détaillés garde l'adresse enregistrée sur une ligne.
 */
export function adresseDe(client: FicheClient, paysSociete: Country, isPt: boolean): string {
  if (!adresseDetaillee(client)) return adresseEnregistree(client)
  const { street, floor, apartmentNumber, postalCode, city, country = '' } = client
  const [etage, lot] = isPt ? ['Andar', 'Fração'] : ['Étage', 'Lot']
  const ailleurs = country !== PAYS_DE_LA_SOCIETE[paysSociete] && country !== 'Autre'
  return joindre([
    street, joindre([floor && `${etage} ${floor}`, apartmentNumber && `${lot} ${apartmentNumber}`], ' '),
    joindre([postalCode, city], ' '), ailleurs && nomDuPays(country, isPt),
  ], ', ')
}

/** Adresse que la fenêtre ne peut pas montrer dans ses champs : elle n'a été enregistrée que sur une ligne. */
export const adresseSurUneLigne = (client: FicheClient): string => (adresseDetaillee(client) ? '' : adresseEnregistree(client))

/** Numéro fiscal, sous le nom qu'il a dans le pays de la société. */
export const NOM_DU_NUMERO: Readonly<Record<Country, string>> = { PT: 'NIF / NIPC', FR: 'SIRET' }
