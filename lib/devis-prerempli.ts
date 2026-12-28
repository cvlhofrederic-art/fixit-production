/**
 * Devis et factures préremplis du tableau de bord pro (artisan et société BTP) : ligne préparée par Fixy, ordre de
 * mission de la Messagerie, export de Matériaux, fiche client, adresse saisie sur une ligne. Règles communes aux deux
 * formulaires (components/DevisFactureForm.tsx, components/DevisFactureFormBTP.tsx), éprouvées seules dans
 * tests/lib/devis-prerempli.test.ts.
 */
import type { ProductLine } from '@/lib/devis-types'
import { estClientProfessionnel } from '@/lib/devis-btp-affichage'
import { auCentime } from '@/lib/money'
import { montantNetLigne } from '@/lib/remise-commerciale'
import { parseServiceRange } from '@/lib/service-utils'

/**
 * Ligne préremplie, avec l'un de ses deux repères de passage (aucun formulaire ne les enregistre : preremplissageSociete
 * et lignesInitialesArtisan les retirent) :
 * - `prixTtc` : montant donné TVA comprise, ce que paie le client pour une unité (montant annoncé par sa demande, dicté à
 *   Fixy, prix de revente de Matériaux sur /pt) ; `priceHT` en est la part hors taxe au taux de la ligne. Document sans
 *   TVA (franchise de l'artisan) : la ligne prend ce montant à 0 %. Autre taux (société BTP dont les documents ne sont
 *   pas dans la langue de l'écran) : elle est recalculée depuis lui.
 * - `memePrixSansTva` : prix unique d'une prestation du catalogue, ou aucun prix (0). `priceHT` est le prix de la ligne
 *   avec ou sans TVA, comme quand la prestation est choisie dans le formulaire : seul le taux change.
 */
export type LignePreremplie = ProductLine & { prixTtc?: number; memePrixSansTva?: true }

/** Prestation du catalogue (table services), réduite à ce que lit le préremplissage. */
export interface PrestationCatalogue {
  name?: string | null
  description?: string | null
  price_ht?: number | null
  price_ttc?: number | null
}

const arrondiCentimes = (montant: number) => Math.round(montant * 100) / 100

/** Groupes de milliers : un premier groupe de un à trois chiffres sans zéro en tête, puis des groupes de trois chiffres. */
const groupesDeMilliers = (morceaux: readonly string[]) =>
  /^[1-9]\d{0,2}$/.test(morceaux[0]) && morceaux.slice(1).every((groupe) => /^\d{3}$/.test(groupe))

/**
 * Nombre écrit (« 850 », « 850,50 € », « 1 250,50 », « 1.250 », « 1,250.50 »). Deux séparateurs : le dernier est la
 * virgule décimale, l'autre sépare les milliers. Un seul : séparateur de milliers s'il découpe des groupes de trois
 * chiffres (« 1.250 » vaut 1 250, « 1.250.000 » un million), virgule décimale sinon (« 12.50 », « 850,5 », « 0,125 »).
 */
function nombreEcrit(texte: string): number {
  const brut = texte.replaceAll(/[\s€]/g, '')
  if (!/^\d[\d.,]*$/.test(brut)) return Number.NaN
  const virgule = brut.lastIndexOf(',')
  const point = brut.lastIndexOf('.')
  if (virgule >= 0 && point >= 0) {
    const [milliers, decimale] = virgule > point ? ['.', ','] : [',', '.']
    return Number(brut.replaceAll(milliers, '').replace(decimale, '.'))
  }
  const separateur = virgule >= 0 ? ',' : '.'
  const morceaux = brut.split(separateur)
  if (morceaux.length === 1) return Number(brut)
  if (groupesDeMilliers(morceaux)) return Number(morceaux.join(''))
  return morceaux.length === 2 ? Number(morceaux.join('.')) : Number.NaN
}

/** Montant positif lu dans une valeur venue de l'IA ou du catalogue (850, « 850 », « 1.250,50 € ») ; 0 sinon. */
export function montantPositif(valeur: unknown): number {
  let montant = Number.NaN
  if (typeof valeur === 'number') montant = valeur
  else if (typeof valeur === 'string') montant = nombreEcrit(valeur)
  return Number.isFinite(montant) && montant > 0 ? montant : 0
}

/**
 * Prix d'une prestation du catalogue repris sur une ligne préremplie. Le catalogue n'enregistre pas un prix HT et un
 * prix TTC mais une fourchette : prix minimum dans price_ht, maximum dans price_ttc, et l'étiquette [unit:…|min:…|max:…]
 * de la description (hooks/dashboard/useServices.ts, lib/btp/prestations.ts ; lecture :
 * lib/service-utils.ts). Prix unique (minimum égal au maximum, ou un seul des deux) : ce prix. Vraie fourchette, ou
 * « sur devis » : 0, le prix reste à fixer. Le minimum était pris avec la TVA, le maximum sans (09/12/2026).
 */
export function prixUniqueDuCatalogue(prestation: PrestationCatalogue | null | undefined): number {
  if (!prestation) return 0
  const { min, max } = parseServiceRange(prestation)
  const bas = montantPositif(min)
  const haut = montantPositif(max)
  return bas && haut && bas !== haut ? 0 : bas || haut
}

/** Unités du catalogue (artisan et société BTP) écrites comme dans les formulaires de devis ; les autres le sont déjà. */
const UNITES_DE_DEVIS: Record<string, string> = {
  'm²': 'm2', 'm³': 'm3', 'heure': 'h', 'jour': 'j', 'semaine': 'sem',
  'forfait': 'f', 'unite': 'u', 'arbre': 'u', 'tonne': 't',
}

/** Unité d'une prestation du catalogue reprise sur une ligne préremplie (rendez-vous, ordre de mission). */
export function uniteDuCatalogue(prestation: PrestationCatalogue): string {
  const { unit } = parseServiceRange(prestation)
  return UNITES_DE_DEVIS[unit] ?? unit
}

/** Unités d'un temps passé, chez l'artisan et la société BTP : la fiche publique n'en demande pas la durée. */
const AU_TEMPS = new Set(['heure', 'h', 'jour', 'semaine'])

/**
 * Demande d'un client à un autre montant que le prix de la prestation : un total (surface, panier), pas le prix d'une
 * unité. Au temps passé, seul un panier de plusieurs prestations fait un total ; sinon, le tarif a changé depuis. Un
 * rendez-vous du pro, sans compte client, garde l'unité pour la même raison.
 */
export function montantEstUnTotal(
  demande: { client_id?: string | null; price_ttc?: number | null; notes?: string | null },
  prestation: PrestationCatalogue,
): boolean {
  const { unit, max } = parseServiceRange(prestation)
  if (!demande.client_id || !demande.price_ttc || demande.price_ttc === auCentime(max)) return false
  // La fiche écrit le panier en tête de la note : « Services: Dépannage, Tonte (50 m²). Estimation: … »
  const [panier] = (demande.notes ?? '').split('. ')
  return !AU_TEMPS.has(unit) || /^(?:Services|Serviços): .*, /.test(panier)
}

/**
 * Prix du catalogue montré à côté d'une prestation (menus des formulaires de devis, Fixy), même règle : le prix que la
 * ligne reprend (prixUniqueDuCatalogue), sinon la fourchette à chiffrer, « bas – haut » ; null pour « sur devis ». Le
 * minimum était montré comme le prix (18/12/2026).
 */
export function libellePrixCatalogue(
  prestation: PrestationCatalogue | null | undefined,
  format: (montant: number) => string,
): string | null {
  if (!prestation) return null
  const prix = prixUniqueDuCatalogue(prestation)
  if (prix) return format(prix)
  const { min, max } = parseServiceRange(prestation)
  const bas = montantPositif(min)
  const haut = montantPositif(max)
  return bas && haut ? `${format(bas)} – ${format(haut)}` : null
}

/**
 * Ligne d'un document prérempli, au taux `tauxTva`, de quantité `quantite` (1 par défaut). Montant TVA comprise
 * (`montantTtc`, pour une unité) : prix HT ramené à ce taux, repère `prixTtc`. Sinon, prix unique de la prestation du
 * catalogue (prixUniqueDuCatalogue), à défaut 0 : repère `memePrixSansTva` (l'artisan sans TVA la reçoit à 0 %, comme
 * ses autres lignes ; la société, à son taux).
 */
export function lignePreremplie(options: {
  id: number
  description: string
  tauxTva: number
  unite?: string
  quantite?: number
  montantTtc?: unknown
  prestation?: PrestationCatalogue | null
}): LignePreremplie {
  const qty = options.quantite && options.quantite > 0 ? options.quantite : 1
  const ligne = { id: options.id, description: options.description, qty, unit: options.unite || 'u', tvaRate: options.tauxTva }
  const montantTtc = montantPositif(options.montantTtc)
  if (montantTtc) {
    const priceHT = arrondiCentimes(montantTtc / (1 + options.tauxTva / 100))
    return { ...ligne, priceHT, totalHT: montantNetLigne(qty, priceHT), prixTtc: arrondiCentimes(montantTtc) }
  }
  const prix = arrondiCentimes(prixUniqueDuCatalogue(options.prestation))
  return { ...ligne, priceHT: prix, totalHT: montantNetLigne(qty, prix), memePrixSansTva: true }
}

/**
 * Ligne du devis ou de la facture que prépare Fixy (réponse de l'IA comme lecture locale du message) : montant dicté,
 * c'est-à-dire ce que paie le client, sinon prix unique de la prestation du catalogue reconnue. Intitulé : celui qui est
 * dicté (le nom du catalogue s'il dit la même chose), sinon la prestation du catalogue, sinon `intituleParDefaut`. Ni
 * montant, ni prestation, ni intitulé : aucune ligne (le formulaire en ouvre une vide).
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
  const nomCatalogue = (options.prestation?.name || '').trim()
  const dicte = (options.intitule || '').trim()
  if (!montant && !options.prestation && !dicte) return undefined
  const intitule = dicte && texteCompare(dicte) !== texteCompare(nomCatalogue) ? dicte : nomCatalogue || dicte
  return [lignePreremplie({
    id: options.id,
    description: intitule || options.intituleParDefaut,
    tauxTva: options.tauxTva,
    montantTtc: montant,
    prestation: options.prestation,
  })]
}

const estPreremplie = (ligne: unknown): ligne is LignePreremplie =>
  typeof ligne === 'object' && ligne !== null
  && (typeof (ligne as LignePreremplie).prixTtc === 'number' || (ligne as LignePreremplie).memePrixSansTva === true)

/** Ligne sans ses repères de passage. */
function sansRepere(ligne: LignePreremplie): ProductLine {
  const copie: LignePreremplie = { ...ligne }
  delete copie.prixTtc
  delete copie.memePrixSansTva
  return copie
}

/**
 * Société BTP : son formulaire applique toujours la TVA, au taux du pays de ses documents (`tauxTva`). Une ligne
 * préremplie perd son repère ; préparée à un autre taux (Fixy calcule au taux de l'écran : société portugaise ouverte
 * sur /fr), elle passe à ce taux, recalculée depuis son prix TTC s'il en a un, à prix HT inchangé sinon (prix du
 * catalogue, ou aucun). Les autres lignes ne changent pas. Même règle pour les matériaux (ticket de caisse scanné avec
 * Fixy, lib/btp/ticket-scanne.ts).
 */
export function preremplissageSociete<T extends Record<string, unknown>>(donnees: T, tauxTva: number): T {
  const auTauxDeLaSociete = (ligne: unknown) => {
    if (!estPreremplie(ligne)) return ligne
    const reste = sansRepere(ligne)
    if (reste.tvaRate === tauxTva) return reste
    if (typeof ligne.prixTtc !== 'number') return { ...reste, tvaRate: tauxTva }
    const priceHT = arrondiCentimes(ligne.prixTtc / (1 + tauxTva / 100))
    return { ...reste, priceHT, tvaRate: tauxTva, totalHT: montantNetLigne(reste.qty || 0, priceHT, reste.remise) }
  }
  const tableaux = ['lines', 'materialLines'].flatMap((nom) => {
    const lignes = donnees[nom]
    return Array.isArray(lignes) && lignes.some(estPreremplie) ? [[nom, lignes.map(auTauxDeLaSociete)] as const] : []
  })
  return tableaux.length > 0 ? { ...donnees, ...Object.fromEntries(tableaux) } : donnees
}

/** Prix d'une ligne préremplie de l'artisan, gardés à l'ouverture : TTC payé par le client, et sa part HT. */
export type PrixTtcPreremplis = Map<number, { ttc: number; ht: number }>

/**
 * Formulaire de l'artisan, à l'ouverture : lignes préremplies sans leur repère. Document sans TVA (franchise) : une
 * ligne à prix TTC prend ce prix à 0 %, une ligne au prix du catalogue garde le sien à 0 % (comme une prestation
 * choisie). Avec TVA : elle garde son prix HT. Les deux prix d'une ligne à prix TTC sont rendus à part, pour le cas où la
 * TVA du document change ensuite (ligneAuTaux).
 */
export function lignesInitialesArtisan(lignes: unknown, tvaActive: boolean): { lignes: ProductLine[] | undefined; prixTtc: PrixTtcPreremplis } {
  const prixTtc: PrixTtcPreremplis = new Map()
  if (!Array.isArray(lignes)) return { lignes: undefined, prixTtc }
  const resultat = lignes.map((ligne: ProductLine) => {
    if (!estPreremplie(ligne)) return ligne
    const reste = sansRepere(ligne)
    const ttc = ligne.prixTtc
    if (typeof ttc !== 'number') return tvaActive ? reste : { ...reste, tvaRate: 0 }
    prixTtc.set(reste.id, { ttc, ht: reste.priceHT })
    return tvaActive ? reste : { ...reste, priceHT: ttc, tvaRate: 0, totalHT: montantNetLigne(reste.qty || 0, ttc, reste.remise) }
  })
  return { lignes: resultat, prixTtc }
}

/**
 * Ligne du document de l'artisan quand sa TVA est retirée (`tauxTva` 0 : lecture d'une fiche en franchise, bouton TVA) ou
 * remise. Une ligne préremplie restée telle qu'ouverte laisse au client le montant annoncé : son prix TTC sans TVA, la
 * part HT avec. Toute autre ligne garde son prix ; seul le taux change.
 */
export function ligneAuTaux(ligne: ProductLine, tauxTva: number, prixTtc: PrixTtcPreremplis): ProductLine {
  const prix = prixTtc.get(ligne.id)
  if (!prix || ligne.priceHT !== (ligne.tvaRate ? prix.ht : prix.ttc)) return { ...ligne, tvaRate: tauxTva }
  const priceHT = tauxTva ? prix.ht : prix.ttc
  return { ...ligne, priceHT, tvaRate: tauxTva, totalHT: montantNetLigne(ligne.qty || 0, priceHT, ligne.remise) }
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
 * Prestation du catalogue nommée en entier dans le texte (accents, casse et ponctuation ignorés), la plus longue s'il y
 * en a plusieurs, la première à égalité ; aucune sinon. Ordre de mission (prestationPourMotif) : le nom entier d'une
 * prestation dans le motif passe avant les mots en commun.
 */
export function prestationNommee<T extends PrestationCatalogue>(texte: string, prestations: readonly T[]): T | null {
  const compare = ` ${texteCompare(texte)} `
  let meilleure: T | null = null
  let longueur = 0
  for (const prestation of prestations) {
    const nom = texteCompare(prestation.name || '')
    if (nom.length >= 3 && nom.length > longueur && compare.includes(` ${nom} `)) {
      meilleure = prestation
      longueur = nom.length
    }
  }
  return meilleure
}

/**
 * Prestation du catalogue qui porte exactement ce nom (accents, casse et ponctuation ignorés), la première s'il y en a
 * plusieurs ; aucune sinon. Règle de Fixy : la prestation qu'il dicte ne prend le prix du catalogue que sous son nom.
 * Un mot commun prenait une autre prestation (« Limpeza de caleiras » celle de « Limpeza de telhados »), un nom
 * seulement contenu donnait son prix à toute la ligne (« Taille de haies » à « Taille de haies et évacuation des
 * déchets »), 09/12/2026.
 */
export function prestationDeMemeNom<T extends PrestationCatalogue>(texte: string, prestations: readonly T[]): T | null {
  const nom = texteCompare(texte)
  if (!nom) return null
  return prestations.find((prestation) => texteCompare(prestation.name || '') === nom) ?? null
}

/**
 * Prestation du catalogue qui correspond au motif d'une mission (ordre de mission de la Messagerie). Motif vide :
 * aucune (l'ancienne règle prenait alors la première prestation du catalogue). Nom de la prestation présent en entier
 * dans le motif : prestationNommee. Sinon, la prestation qui partage le plus de mots significatifs avec le motif, la
 * première à égalité ; un mot doit être identique, pas seulement contenu (« pose » ne désigne plus « composite »).
 */
export function prestationPourMotif<T extends PrestationCatalogue>(motif: string, prestations: readonly T[]): T | null {
  if (!texteCompare(motif)) return null
  const nommee = prestationNommee(motif, prestations)
  if (nommee) return nommee
  const motsDuMotif = motsSignificatifs(motif)
  let meilleure: T | null = null
  let meilleurScore = 0
  for (const prestation of prestations) {
    const score = [...motsSignificatifs(prestation.name || '')].filter((mot) => motsDuMotif.has(mot)).length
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

/**
 * Pays du sélecteur du formulaire BTP (valeurs de ses options, components/DevisFactureFormBTP.tsx) et les noms sous
 * lesquels une adresse peut les écrire. « Autre » se lit seulement écrit (adresse d'une fiche client composée avec lui,
 * lib/base-clients.ts) : un pays absent ou inconnu n'est jamais lu « Autre ».
 */
const PAYS_DU_FORMULAIRE_BTP: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['France', ['france', 'franca']],
  ['Portugal', ['portugal']],
  ['Belgique', ['belgique', 'belgica', 'belgium']],
  ['Suisse', ['suisse', 'suica', 'switzerland']],
  ['Luxembourg', ['luxembourg', 'luxemburgo']],
  ['Espagne', ['espagne', 'espanha', 'espana', 'spain']],
  ['Autre', ['autre', 'outro']],
]

/** Pays du sélecteur que désigne ce texte (« Portugal », « França », « BELGIQUE ») ; chaîne vide sinon. */
function paysDuFormulaire(texte: string): string {
  const nom = texteCompare(texte)
  return PAYS_DU_FORMULAIRE_BTP.find(([, noms]) => noms.includes(nom))?.[0] ?? ''
}

/** Ce qui suit un code postal commence par un nom (une lettre), après une virgule éventuelle. */
function suiviDUneVille(suite: string): boolean {
  const debut = suite.trimStart()
  return /^\p{L}/u.test(debut.startsWith(',') ? debut.slice(1).trimStart() : debut)
}

/**
 * Code postal de la ligne : portugais (« 4700-123 »), sinon français (cinq chiffres) ; le dernier suivi d'une ville
 * (« 75008 Paris, CS 12345 » : 75008), à défaut le dernier.
 */
function codePostalDeLaLigne(texte: string): { valeur: string; position: number } | null {
  for (const motif of [/\b\d{4}-\d{3}\b/g, /\b\d{5}\b/g]) {
    const codes = [...texte.matchAll(motif)].map((trouve) => ({ valeur: trouve[0], position: trouve.index ?? 0 }))
    const code = codes.filter((c) => suiviDUneVille(texte.slice(c.position + c.valeur.length))).at(-1) ?? codes.at(-1)
    if (code) return code
  }
  return null
}

/**
 * Pays du sélecteur qu'indique le format du code postal : « 4700-123 », Portugal ; cinq chiffres, France ou Espagne. Le
 * premier est celui de la ligne qui n'écrit pas de pays : cinq chiffres seuls restent la France, que le code ne
 * distingue pas de l'Espagne. Sans pays écrit, celui de la société était ajouté : « 12 rue de la Paix, 69002 Lyon »
 * devenait « …, Lyon, Portugal » sur le devis d'une société portugaise (09/12/2026).
 */
function paysDuCodePostal(code: string): readonly string[] {
  if (/^\d{4}-\d{3}$/.test(code)) return ['Portugal']
  return /^\d{5}$/.test(code) ? ['France', 'Espagne'] : []
}

/** Texte sans les espaces, virgules, points-virgules et tirets qui le terminent. */
function sansSeparateurFinal(texte: string): string {
  let fin = texte.length
  while (fin > 0 && ' ,;-–—'.includes(texte[fin - 1])) fin -= 1
  return texte.slice(0, fin)
}

/**
 * Ville et pays de la ligne quand un pays du code postal termine la ville sans virgule (« Braga - Portugal », « Braga
 * (Portugal) », « Madrid España ») : il était recomposé une seconde fois après elle (« …Braga - Portugal, Portugal »).
 * La France, que l'adresse composée n'écrit pas, reste dans la ville (« 95700 Roissy en France »). Sinon, la ville
 * entière et le premier pays du code.
 */
function villeEtPaysDuCode(ville: string, paysDuCode: readonly string[]): { ville: string; pays: string } {
  // Dernier mot, après une espace ou un tiret ; paysDuFormulaire ne lit que ses lettres (« (Portugal) »).
  const coupure = Math.max(ville.lastIndexOf(' '), ville.lastIndexOf('-'))
  const avant = coupure > 0 ? sansSeparateurFinal(ville.slice(0, coupure)) : ''
  const pays = paysDuFormulaire(ville.slice(coupure + 1))
  return avant && pays !== 'France' && paysDuCode.includes(pays)
    ? { ville: avant, pays }
    : { ville, pays: paysDuCode[0] ?? '' }
}

/**
 * Toute la ligne dans la rue. Un pays du sélecteur qui la termine (« Rua das Flores 12, Braga, Portugal ») va au champ
 * Pays : laissé dans la rue, il était recomposé deux fois (« …, Portugal, Portugal »). Sinon, le pays du code postal de
 * la ligne (paysDuCode), s'il y en a un.
 */
function enUneLigne(texte: string, paysDuCode: string): AdresseDecoupee {
  const virgule = texte.lastIndexOf(',')
  const pays = virgule >= 0 ? paysDuFormulaire(texte.slice(virgule + 1)) : ''
  return pays
    ? { rue: sansSeparateurFinal(texte.slice(0, virgule)), codePostal: '', ville: '', pays }
    : { rue: texte, codePostal: '', ville: '', pays: paysDuCode }
}

/**
 * Adresse saisie sur une seule ligne (rendez-vous de l'agenda, Fixy, fiche client sans champs détaillés) découpée pour
 * les champs détaillés du formulaire BTP. Code postal (codePostalDeLaLigne) : avant lui la rue, après lui la ville, puis,
 * le cas échéant, un pays du sélecteur. Un pays du code postal juste après lui (« 4700-123, Portugal ») n'est pas la
 * ville, ni la fin de la ville (villeEtPaysDuCode) ; un autre nom de pays y est une localité (« 5300-591 França »,
 * freguesia de Bragança). Sans pays écrit, celui du code postal (paysDuCodePostal). Sans code postal, ou si ce qui suit
 * la ville n'est pas un pays du sélecteur (étage, « Escalier B », « CS 12345 », pays qui ne s'y choisit pas) : toute la
 * ligne dans la rue (enUneLigne). Le nom d'un pays seul n'est pas une adresse : rue vide (brouillon d'une société
 * portugaise enregistré à l'adresse « Portugal »). Rien d'autre n'est déduit.
 */
export function decouperAdresse(adresse: string): AdresseDecoupee {
  const texte = adresse.replaceAll(/\s+/g, ' ').trim()
  const seulementUnPays = paysDuFormulaire(texte)
  if (seulementUnPays) return { rue: '', codePostal: '', ville: '', pays: seulementUnPays }
  const code = codePostalDeLaLigne(texte)
  if (!code) return enUneLigne(texte, '')
  const paysDuCode = paysDuCodePostal(code.valeur)
  const rue = sansSeparateurFinal(texte.slice(0, code.position))
  const [ville = '', ...suite] = texte.slice(code.position + code.valeur.length).split(',')
    .map((partie) => partie.trim()).filter(Boolean)
  if (suite.length === 0) {
    // Pays du code postal juste après lui, sans ville : il partait dans le champ Ville (« Rua X 12, 4700-123, Portugal »).
    // Un autre nom de pays y est une localité : « 5300-591 França » la perdait, pays France (09/12/2026). « Autre »
    // n'en est pas une : fiche client sans ville (« Hauptstraße 1, 10115, Autre », 18/12/2026).
    const paysSeul = paysDuFormulaire(ville)
    if (paysSeul === 'Autre' || paysDuCode.includes(paysSeul)) {
      return { rue, codePostal: code.valeur, ville: '', pays: paysSeul }
    }
    return { rue, codePostal: code.valeur, ...villeEtPaysDuCode(ville, paysDuCode) }
  }
  const pays = suite.length === 1 ? paysDuFormulaire(suite[0]) : ''
  if (pays) return { rue, codePostal: code.valeur, ville, pays }
  return enUneLigne(texte, paysDuCode[0] ?? '')
}
