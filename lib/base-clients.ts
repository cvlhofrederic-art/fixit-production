// Base clients (?p=clients) : fiches, types de client et règles, communs à l'écran actuel (artisan, société BTP, autres
// rôles) et au design final de la société BTP. État et actions : hooks/dashboard/useClients.ts.
//
// Les fiches saisies à la main vivent dans le navigateur (`fixit_manual_clients_<fiche de l'artisan>`), recopiées au
// compte par lib/storage-sync.ts. Les devis, le portail client, les rapports et les réservations les relisent telles
// quelles : ni le nom des champs ni leur ordre ne doivent changer.

/** Lieu d'intervention d'un client, en plus de son adresse principale. */
export interface LieuIntervention {
  id: string
  label: string
  address: string
}

/** Rendez-vous d'un client qui a un compte (/api/artisan-clients). */
export interface RendezVousDuClient {
  id: string
  /** « 2026-12-24 ». */
  date: string
  status: string
  price?: number
  price_ttc?: number
  service?: string
  address?: string
}

export interface FicheClient {
  id: string
  name: string
  email?: string
  phone?: string
  /** Une valeur de TYPES_DE_CLIENT, ou un texte libre (note d'une réservation, ancienne fiche). */
  type?: string
  /** SIRET, NIF ou NIPC. */
  siret?: string
  mainAddress?: string
  /** Adresse d'un client qui a un compte, ou d'une ancienne fiche ; `mainAddress` passe devant. */
  address?: string
  mainAddressLabel?: string
  interventionAddresses?: LieuIntervention[]
  notes?: string
  /**
   * Dans la liste de useClients : « auth », client qui a un compte ; « manual », fiche saisie à la main, que l'on peut
   * modifier et supprimer. Une fiche enregistrée garde la sienne (« auto » : ajoutée par une réservation).
   */
  source?: string
  bookings?: RendezVousDuClient[]
  // Société BTP : identité et adresse en plusieurs champs.
  firstName?: string
  lastName?: string
  street?: string
  floor?: string
  apartmentNumber?: string
  postalCode?: string
  city?: string
  country?: string
  /** Champs écrits ailleurs ou autrefois : gardés à l'enregistrement. */
  [cle: string]: unknown
}

// Types de client : `value` est enregistré avec le client, seuls les libellés dépendent de la langue.
export const TYPES_DE_CLIENT = [
  { value: 'particulier', label: 'Particulier', labelPt: 'Particular', group: 'b2c' },
  { value: 'particulier_bailleur', label: 'Propriétaire bailleur', labelPt: 'Proprietário (senhorio)', group: 'b2c' },
  { value: 'particulier_secondaire', label: 'Résidence secondaire', labelPt: 'Residência secundária', group: 'b2c' },
  { value: 'professionnel', label: 'Professionnel', labelPt: 'Profissional', group: 'b2b' },
  { value: 'societe', label: 'Société / Entreprise', labelPt: 'Sociedade / Empresa', group: 'b2b' },
  { value: 'artisan_sous_traitant', label: 'Artisan / Sous-traitant', labelPt: 'Profissional / Subempreiteiro', group: 'b2b' },
  { value: 'syndic', label: 'Syndic de copropriété', labelPt: 'Administração de condomínio', group: 'b2b' },
  { value: 'conciergerie', label: 'Conciergerie / Gestion locative', labelPt: 'Gestão de alojamento / arrendamento', group: 'b2b' },
  { value: 'agence_immobiliere', label: 'Agence immobilière', labelPt: 'Agência imobiliária', group: 'b2b' },
  { value: 'promoteur', label: 'Promoteur immobilier', labelPt: 'Promotor imobiliário', group: 'b2b' },
  { value: 'architecte', label: "Architecte / Maître d'œuvre", labelPt: 'Arquiteto / Projetista', group: 'b2b' },
  { value: 'collectivite', label: 'Collectivité / Mairie', labelPt: 'Autarquia / Câmara Municipal', group: 'b2b' },
  { value: 'association', label: 'Association', labelPt: 'Associação', group: 'b2b' },
] as const

/** Particuliers (« b2c ») ou professionnels (« b2b »). */
export type FamilleDeClient = (typeof TYPES_DE_CLIENT)[number]['group']

/** Pays d'une fiche de société BTP : enregistrés en français, relus ainsi par les devis (lib/devis-prerempli.ts). */
export const PAYS_DU_CLIENT = ['France', 'Portugal', 'Belgique', 'Suisse', 'Luxembourg', 'Autre'] as const

/** Saisie de la fenêtre (nouveau client ou modification) ; une fiche neuve est enregistrée avec ses champs dans cet ordre. */
export const FORMULAIRE_VIDE = {
  type: 'particulier' as string,
  name: '',
  email: '',
  phone: '',
  siret: '',
  mainAddress: '',
  mainAddressLabel: 'Domicile',
  interventionAddresses: [] as LieuIntervention[],
  notes: '',
  // Société BTP seulement ; vides pour les autres rôles.
  firstName: '',
  lastName: '',
  street: '',
  floor: '',
  apartmentNumber: '',
  postalCode: '',
  city: '',
  country: 'France',
}

export type FormulaireClient = typeof FORMULAIRE_VIDE

/** Texte de l'interface dans la langue de l'écran (useTranslation). */
type Traduire = (cle: string) => string

/** Famille d'un type de client ; aucune pour un texte libre. */
export const familleDuType = (type: string | undefined): FamilleDeClient | undefined =>
  TYPES_DE_CLIENT.find(ct => ct.value === type)?.group

/** Professionnel : son type le dit, ou il a un SIRET (les devis : estClientProfessionnel, lib/devis-btp-affichage.ts). */
export const estEntreprise = (client: FicheClient): boolean =>
  familleDuType(client.type) === 'b2b' || (client.siret || '').trim() !== ''

/** Libellé du type ; pour un texte libre, celui de sa famille. */
export function libelleDuType(client: FicheClient, isPt: boolean, t: Traduire): string {
  const type = TYPES_DE_CLIENT.find(ct => ct.value === client.type)
  if (type) return isPt ? type.labelPt : type.label
  return estEntreprise(client) ? t('proDash.clients.b2bFallback') : t('proDash.clients.particulierFallback')
}

/** Désignation de départ de l'adresse principale. */
export const designationDeDepart = (professionnel: boolean, t: Traduire): string =>
  professionnel ? t('proDash.clients.siegeSocial') : t('proDash.clients.domicile')

/**
 * Désignations proposées pour l'adresse principale ; le texte choisi est enregistré tel quel, dans la langue de l'écran.
 * Société BTP : celles de la famille du type. Autres rôles : seul le type « particulier » a celles d'un particulier.
 */
export function designationsDAdresse(type: string, societe: boolean, t: Traduire): string[] {
  const particulier = societe ? familleDuType(type) === 'b2c' : type === 'particulier'
  return particulier
    ? [
      t('proDash.clients.domicile'), t('proDash.clients.residencePrincipale'), t('proDash.clients.appartement'),
      t('proDash.clients.maison'), t('proDash.clients.autre'),
    ]
    : [t('proDash.clients.siegeSocial'), t('proDash.clients.bureauPrincipal'), t('proDash.clients.autre')]
}

/** Rendez-vous d'un client, du plus récent au plus ancien ; aucun pour une fiche saisie à la main. */
export const historiqueDuClient = (client: FicheClient): RendezVousDuClient[] =>
  [...(client.bookings || [])].sort((a, b) => b.date.localeCompare(a.date))

/** Chiffre d'affaires d'un client, TVA comprise : ses rendez-vous terminés. */
export const chiffreAffairesDuClient = (client: FicheClient): number =>
  (client.bookings || [])
    .filter(rdv => rdv.status === 'completed')
    .reduce((somme, rdv) => somme + (rdv.price || rdv.price_ttc || 0), 0)

const texte = (valeur: string | undefined): string => valeur || ''

/**
 * Saisie qui modifie une fiche. Les champs détaillés de la société BTP restent vides quand la fiche n'a que l'adresse sur
 * une ligne : ils sont à ressaisir.
 */
export const formulaireDeLaFiche = (client: FicheClient, t: Traduire): FormulaireClient => ({
  type: client.type || 'particulier',
  name: texte(client.name),
  email: texte(client.email),
  phone: texte(client.phone),
  siret: texte(client.siret),
  mainAddress: texte(client.mainAddress || client.address),
  mainAddressLabel: client.mainAddressLabel || designationDeDepart(client.type === 'professionnel', t),
  interventionAddresses: client.interventionAddresses || [],
  notes: texte(client.notes),
  firstName: texte(client.firstName),
  lastName: texte(client.lastName),
  street: texte(client.street),
  floor: texte(client.floor),
  apartmentNumber: texte(client.apartmentNumber),
  postalCode: texte(client.postalCode),
  city: texte(client.city),
  country: client.country || 'France',
})

/** Assez rempli pour être enregistré : un nom ; pour le particulier d'une société BTP, un prénom ou un nom de famille. */
export function formulaireRempli(formulaire: FormulaireClient, societe: boolean): boolean {
  if (societe && familleDuType(formulaire.type) === 'b2c') return Boolean(formulaire.firstName.trim() || formulaire.lastName.trim())
  return Boolean(formulaire.name.trim())
}

/** Rue, étage et appartement, code postal et ville, puis le pays s'il n'est pas la France ; '' s'il n'y a que le pays. */
function adresseSurUneLigne(formulaire: FormulaireClient): string {
  const etage = formulaire.floor.trim()
  const appartement = formulaire.apartmentNumber.trim()
  const logement = [etage && `Étage ${etage}`, appartement && `Apt ${appartement}`].filter(Boolean).join(' ')
  const ville = [formulaire.postalCode.trim(), formulaire.city.trim()].filter(Boolean).join(' ')
  const pays = formulaire.country.trim()
  const lignes = [formulaire.street.trim(), logement, ville].filter(Boolean)
  if (lignes.length === 0) return ''
  return (pays && pays !== 'France' ? [...lignes, pays] : lignes).join(', ')
}

/**
 * Société BTP : la fenêtre ne montre que des champs détaillés. Le nom d'un particulier se compose de son prénom et de son
 * nom, l'adresse sur une ligne de sa rue, de sa ville… `avant` : la fiche modifiée, telle qu'elle est enregistrée.
 *
 * Le pays seul n'est pas une adresse : sans rue, étage, appartement, code postal ni ville, l'adresse sur une ligne de la
 * fiche reste telle quelle (elle devenait « Portugal » à l'enregistrement, constaté le 09/12/2026). Seule exception : une
 * fiche enregistrée avec des champs détaillés, tous vidés ici, perd l'adresse qui en avait été composée (elle restait,
 * invisible dans cette fenêtre).
 */
export function composerFicheSociete(formulaire: FormulaireClient, avant: FicheClient | undefined): FormulaireClient {
  const prenomEtNom = familleDuType(formulaire.type) === 'b2c' ? `${formulaire.firstName} ${formulaire.lastName}`.trim() : ''
  const avantDetaillee = [avant?.street, avant?.floor, avant?.apartmentNumber, avant?.postalCode, avant?.city].some(champ => champ?.trim())
  return {
    ...formulaire,
    name: prenomEtNom || formulaire.name,
    mainAddress: adresseSurUneLigne(formulaire) || (avantDetaillee ? '' : formulaire.mainAddress),
  }
}
