/**
 * Devis et factures préremplis du tableau de bord pro (artisan et société BTP) : ligne préparée par Fixy, ordre de
 * mission de la Messagerie, fiche client, adresse saisie sur une ligne. Règles communes aux deux formulaires
 * (components/DevisFactureForm.tsx, components/DevisFactureFormBTP.tsx), éprouvées seules dans
 * tests/lib/devis-prerempli.test.ts.
 */
import type { ProductLine } from '@/lib/devis-types'
import { estClientProfessionnel } from '@/lib/devis-btp-affichage'
import { montantNetLigne } from '@/lib/remise-commerciale'

/**
 * Ligne préremplie. `prixTtc` porte ce que paie le client (montant dicté à Fixy, prix TTC d'une prestation du
 * catalogue) ; `priceHT` est ce prix ramené hors taxe au taux de la ligne. Le formulaire de l'artisan garde le prix HT
 * si le document a la TVA, et prend le prix TTC à 0 % s'il part sans (franchise), comme pour le choix d'une prestation ;
 * la société BTP a toujours la TVA (preremplissageSociete). Repère de passage : aucun formulaire ne l'enregistre.
 */
export type LignePreremplie = ProductLine & { prixTtc?: number }

/** Prestation du catalogue (table services), réduite à ce que lit le préremplissage. */
export interface PrestationCatalogue {
  name?: string | null
  price_ht?: number | null
  price_ttc?: number | null
}

const arrondiCentimes = (montant: number) => Math.round(montant * 100) / 100

/** Montant positif lu dans une valeur venue de l'IA ou du catalogue (850, « 850 », « 850,50 € ») ; 0 sinon. */
export function montantPositif(valeur: unknown): number {
  let montant = Number.NaN
  if (typeof valeur === 'number') montant = valeur
  else if (typeof valeur === 'string') montant = Number(valeur.replaceAll(/[\s€]/g, '').replace(',', '.'))
  return Number.isFinite(montant) && montant > 0 ? montant : 0
}

const aPrixTtc = (ligne: unknown): ligne is LignePreremplie & { prixTtc: number } =>
  typeof ligne === 'object' && ligne !== null && typeof (ligne as { prixTtc?: unknown }).prixTtc === 'number'

/**
 * Ligne d'un document prérempli, au taux `tauxTva`, quantité 1. Prix HT : celui du catalogue s'il est connu, sinon le
 * prix TTC ramené hors taxe. Prix TTC (`prixTtc`) : le montant dicté ou celui du catalogue, à défaut son prix HT (règle
 * du choix d'une prestation dans le formulaire de l'artisan : price_ttc, sinon price_ht). Aucun prix : ligne à 0, repère
 * à 0 (l'artisan sans TVA la reçoit à 0 %, comme ses autres lignes ; la société, à son taux).
 */
export function lignePreremplie(options: {
  id: number
  description: string
  tauxTva: number
  unite?: string
  prixHt?: unknown
  prixTtc?: unknown
}): LignePreremplie {
  const prixHt = montantPositif(options.prixHt)
  const prixTtc = montantPositif(options.prixTtc) || prixHt
  const priceHT = arrondiCentimes(prixHt || prixTtc / (1 + options.tauxTva / 100))
  const ligne: LignePreremplie = {
    id: options.id,
    description: options.description,
    qty: 1,
    unit: options.unite || 'u',
    priceHT,
    tvaRate: options.tauxTva,
    totalHT: priceHT,
  }
  ligne.prixTtc = arrondiCentimes(prixTtc)
  return ligne
}

/**
 * Ligne du devis ou de la facture que prépare Fixy (réponse de l'IA comme lecture locale du message) : montant dicté,
 * c'est-à-dire ce que paie le client, sinon prix de la prestation du catalogue reconnue. Intitulé : la prestation du
 * catalogue, sinon celle qui est dictée, sinon `intituleParDefaut`. Ni montant, ni prestation, ni intitulé : aucune
 * ligne (le formulaire en ouvre une vide).
 */
export function lignesDemandeesAFixy(options: {
  id: number
  tauxTva: number
  montant?: unknown
  prestation?: PrestationCatalogue | null
  intitule?: string
  intituleParDefaut: string
}): LignePreremplie[] | undefined {
  const montant = montantPositif(options.montant)
  const intitule = (options.prestation?.name || options.intitule || '').trim()
  if (!montant && !options.prestation && !intitule) return undefined
  const prix = montant
    ? { prixTtc: montant }
    : { prixHt: options.prestation?.price_ht, prixTtc: options.prestation?.price_ttc }
  return [lignePreremplie({ id: options.id, description: intitule || options.intituleParDefaut, tauxTva: options.tauxTva, ...prix })]
}

/**
 * Société BTP : son formulaire applique toujours la TVA, au taux du pays de ses documents (`tauxTva`). Une ligne qui
 * porte son prix TTC perd ce repère ; préparée à un autre taux (Fixy calcule au taux de l'écran : société portugaise
 * ouverte sur /fr), elle est recalculée à ce taux depuis son prix TTC. Les autres lignes ne changent pas.
 */
export function preremplissageSociete<T extends Record<string, unknown>>(donnees: T, tauxTva: number): T {
  const lignes = donnees.lines
  if (!Array.isArray(lignes) || !lignes.some(aPrixTtc)) return donnees
  const lignesDeLaSociete = lignes.map((ligne: unknown) => {
    if (!aPrixTtc(ligne)) return ligne
    const { prixTtc, ...reste } = ligne
    if (reste.tvaRate === tauxTva) return reste
    const priceHT = arrondiCentimes(prixTtc / (1 + tauxTva / 100))
    return { ...reste, priceHT, tvaRate: tauxTva, totalHT: montantNetLigne(reste.qty || 0, priceHT, reste.remise) }
  })
  return { ...donnees, lines: lignesDeLaSociete }
}

/** Prix d'une ligne préremplie de l'artisan, gardé à l'ouverture : TTC payé par le client, HT affiché (ligne intacte). */
export type PrixTtcPreremplis = Map<number, { ttc: number; ht: number }>

/**
 * Formulaire de l'artisan, à l'ouverture : lignes préremplies sans leur repère. Document sans TVA (franchise) : une
 * ligne à prix TTC prend ce prix à 0 % (comme une prestation choisie, ou un rendez-vous importé). Avec TVA : elle garde
 * son prix HT, et son prix TTC est rendu à part, pour le cas où la fiche de l'entreprise passe ensuite le document en
 * franchise (ligneSansTva).
 */
export function lignesInitialesArtisan(lignes: unknown, tvaActive: boolean): { lignes: ProductLine[] | undefined; prixTtc: PrixTtcPreremplis } {
  const prixTtc: PrixTtcPreremplis = new Map()
  if (!Array.isArray(lignes)) return { lignes: undefined, prixTtc }
  const resultat = lignes.map((ligne: ProductLine) => {
    if (!aPrixTtc(ligne)) return ligne
    const { prixTtc: ttc, ...reste } = ligne
    if (!tvaActive) return { ...reste, priceHT: ttc, tvaRate: 0, totalHT: montantNetLigne(reste.qty || 0, ttc, reste.remise) }
    prixTtc.set(reste.id, { ttc, ht: reste.priceHT })
    return reste
  })
  return { lignes: resultat, prixTtc }
}

/**
 * Passage du document de l'artisan en franchise à la lecture de sa fiche (EI, auto-entrepreneur) : taux à 0 %, et la
 * ligne préremplie restée telle qu'ouverte (prix HT inchangé) reprend son prix TTC, ce que paie le client.
 */
export function ligneSansTva(ligne: ProductLine, prixTtc: PrixTtcPreremplis): ProductLine {
  const prix = prixTtc.get(ligne.id)
  if (!prix || ligne.priceHT !== prix.ht) return { ...ligne, tvaRate: 0 }
  return { ...ligne, priceHT: prix.ttc, tvaRate: 0, totalHT: montantNetLigne(ligne.qty || 0, prix.ttc, ligne.remise) }
}

// Mots trop courants pour désigner une prestation (4 lettres et plus ; les plus courts sont déjà écartés).
const MOTS_VIDES = new Set([
  'pour', 'avec', 'dans', 'sans', 'chez', 'sous', 'entre', 'apres', 'avant', 'plus', 'tres', 'tout', 'tous', 'toute',
  'toutes', 'etage', 'para', 'como', 'mais', 'sobre', 'desde', 'pelo', 'pela', 'numa', 'esta', 'este', 'andar',
])

/** Minuscules sans accents, ponctuation remplacée par des espaces simples. */
const texteCompare = (texte: string) => texte
  .normalize('NFD').replaceAll(/\p{M}/gu, '').toLowerCase()
  .replaceAll(/[^a-z0-9]+/g, ' ').trim()

/** Mots significatifs : 4 lettres et plus, hors mots vides, pluriel simple ramené au singulier (« fuites » → « fuite »). */
function motsSignificatifs(texte: string): Set<string> {
  const mots = texteCompare(texte).split(' ')
    .filter((mot) => mot.length >= 4 && !MOTS_VIDES.has(mot))
    .map((mot) => (mot.length > 4 && (mot.endsWith('s') || mot.endsWith('x')) ? mot.slice(0, -1) : mot))
  return new Set(mots)
}

/**
 * Prestation du catalogue qui correspond au motif d'une mission (ordre de mission de la Messagerie). Motif vide :
 * aucune (l'ancienne règle prenait alors la première prestation du catalogue). Nom de la prestation présent en entier
 * dans le motif : la plus longue ainsi trouvée. Sinon, la prestation qui partage le plus de mots significatifs avec le
 * motif, la première à égalité ; un mot doit être identique, pas seulement contenu (« pose » ne désigne plus
 * « composite »).
 */
export function prestationPourMotif<T extends PrestationCatalogue>(motif: string, prestations: readonly T[]): T | null {
  const texte = texteCompare(motif)
  if (!texte) return null
  const motsDuMotif = motsSignificatifs(motif)
  let meilleure: T | null = null
  let meilleurScore = 0
  for (const prestation of prestations) {
    const nom = texteCompare(prestation.name || '')
    if (!nom) continue
    const nomEntier = nom.length >= 3 && ` ${texte} `.includes(` ${nom} `)
    const score = nomEntier
      ? 1000 + nom.length
      : [...motsSignificatifs(nom)].filter((mot) => motsDuMotif.has(mot)).length
    if (score > meilleurScore) {
      meilleure = prestation
      meilleurScore = score
    }
  }
  return meilleure
}

/** Fiche de la base clients (components/dashboard/ClientsSection.tsx), réduite à ce que reprend un devis. */
export interface ClientPourDevis {
  name?: string
  email?: string
  phone?: string
  siret?: string
  type?: string
  mainAddress?: string
  address?: string
  firstName?: string
  lastName?: string
  street?: string
  floor?: string
  apartmentNumber?: string
  postalCode?: string
  city?: string
  country?: string
}

const texteSaisi = (valeur: unknown) => (typeof valeur === 'string' ? valeur.trim() : '')

/**
 * Fiche client → devis : ce que reprend le choix du même client dans le formulaire (selectClientFromDb côté artisan,
 * selectClient côté BTP), et non plus le seul nom. Société BTP : type « professionnel » ou « particulier » (même règle,
 * estClientProfessionnel), identité et adresse détaillées. Champs vides omis : le formulaire garde ses valeurs par
 * défaut (pays de la société, par exemple).
 */
export function prerempliDepuisClient(client: ClientPourDevis, orgRole: string): Record<string, string> {
  const champs: Record<string, string> = {
    clientName: texteSaisi(client.name),
    clientEmail: texteSaisi(client.email),
    clientPhone: texteSaisi(client.phone),
    clientSiret: texteSaisi(client.siret),
    clientAddress: texteSaisi(client.mainAddress) || texteSaisi(client.address),
  }
  if (orgRole === 'pro_societe') {
    Object.assign(champs, {
      clientType: estClientProfessionnel(client) ? 'professionnel' : 'particulier',
      clientFirstName: texteSaisi(client.firstName),
      clientLastName: texteSaisi(client.lastName),
      clientStreet: texteSaisi(client.street),
      clientFloor: texteSaisi(client.floor),
      clientApartmentNumber: texteSaisi(client.apartmentNumber),
      clientPostalCode: texteSaisi(client.postalCode),
      clientCity: texteSaisi(client.city),
      clientCountry: texteSaisi(client.country),
    })
  } else {
    champs.clientType = texteSaisi(client.type)
  }
  return Object.fromEntries(Object.entries(champs).filter(([, valeur]) => valeur !== ''))
}

/** Adresse découpée pour les champs détaillés du formulaire BTP. */
export interface AdresseDecoupee {
  rue: string
  codePostal: string
  ville: string
  pays: string
}

/** Dernière occurrence d'un code postal (motif global) dans le texte. */
function dernierCodePostal(texte: string, motif: RegExp): { valeur: string; position: number } | null {
  let dernier: { valeur: string; position: number } | null = null
  for (const trouve of texte.matchAll(motif)) dernier = { valeur: trouve[0], position: trouve.index ?? 0 }
  return dernier
}

/** Texte sans les espaces, virgules, points-virgules et tirets qui le terminent. */
function sansSeparateurFinal(texte: string): string {
  let fin = texte.length
  while (fin > 0 && ' ,;-'.includes(texte[fin - 1])) fin -= 1
  return texte.slice(0, fin)
}

/**
 * Adresse saisie sur une seule ligne (rendez-vous de l'agenda, Fixy, ancienne fiche client) découpée pour les champs
 * détaillés du formulaire BTP. Code postal portugais (« 4700-123 ») ou français (cinq chiffres), le dernier de la
 * ligne : avant lui la rue, après lui la ville jusqu'à la virgule suivante, puis le pays. Sans code postal, ou si ce
 * qui suit la ville porte des chiffres (étage, appartement) : toute la ligne dans la rue. Rien n'est inventé.
 */
export function decouperAdresse(adresse: string): AdresseDecoupee {
  const texte = adresse.replaceAll(/\s+/g, ' ').trim()
  const enUneLigne: AdresseDecoupee = { rue: texte, codePostal: '', ville: '', pays: '' }
  const code = dernierCodePostal(texte, /\b\d{4}-\d{3}\b/g) ?? dernierCodePostal(texte, /\b\d{5}\b/g)
  if (!code) return enUneLigne
  const [ville = '', ...suite] = texte.slice(code.position + code.valeur.length).split(',').map((partie) => partie.trim())
  const pays = suite.filter(Boolean).join(', ')
  if (/\d/.test(pays)) return enUneLigne
  return { rue: sansSeparateurFinal(texte.slice(0, code.position)), codePostal: code.valeur, ville, pays }
}
