// Position d'un chantier sans coordonnées, pour la météo seulement.
//
// Jamais enregistrée dans la fiche : la position de la fiche déclenche le pointage automatique des employés et ne se
// règle que par un geste du gérant (bouton GPS de la fiche, Pointage › Affectations). Ici, une position approximative
// (centre de la commune) suffit. Les résultats sont gardés sur le téléphone et les appels espacés d'au moins une seconde :
// la politique d'utilisation de Nominatim l'exige, et l'adresse d'un chantier ne change pas à chaque visite.

import { adresseComplete, geocoderAdresse, type Pays } from '@/lib/btp/geocodage'

/** Ce dont la météo a besoin d'un chantier, ou d'un lieu de devis traité comme un chantier. */
export interface LieuDeMeteo {
  id: string
  titre: string
  adresse: string
  ville: string
  codePostal: string
  latitude?: number | null
  longitude?: number | null
  statut: string
}

const sansNombres = (texte: string): string => texte.replace(/\b\d+\b/g, '').trim()

/** Villes possibles dans une adresse en texte libre, de la plus sûre à la moins sûre. */
function villesPossibles(adresse: string): string[] {
  const texte = adresse.trim()
  // Après un code postal français : « 13001 Marseille ».
  const apresCodePostal = /\b\d{5}\s+([A-Za-zÀ-ÿ][\w\s-]+)/i.exec(texte)?.[1].trim().split(/[,\n]/)[0].trim() ?? ''
  // Après la dernière virgule, puis l'avant-dernière : « 12 rue X, Marseille », « 12 rue X, Marseille, 13001 ».
  const apresVirgule = texte.split(',').slice(1).slice(-2).reverse().map(sansNombres)
  const sansVoie = texte
    .replace(/\b\d{5}\b/g, '')
    .replace(/\b\d{1,3}(bis|ter)?\b/gi, '')
    .replace(/\b(rue|av|avenue|bd|boulevard|allée|impasse|place|chemin|route|lot|résidence|rés|bât|bâtiment|immeuble|quartier|zone|zi|za|zac|r\.|av\.|bd\.)\b/gi, '')
    .replaceAll(',', ' ')
    .replace(/\s+/g, ' ')
    .trim()
  const mots = sansVoie.split(' ').filter(mot => mot.length >= 4)
  return [...new Set([
    apresCodePostal,
    ...[...apresVirgule, sansVoie].filter(morceau => morceau.length >= 3),
    // Un mot à majuscule est sans doute un nom propre.
    ...mots.filter(mot => /^[A-ZÀ-Ÿ]/.test(mot)),
    ...mots,
  ])].filter(Boolean)
}

/** Ville la plus probable d'une adresse ; à défaut, l'adresse. */
export const villeProbable = (adresse: string): string => villesPossibles(adresse)[0] || adresse

export type PositionMeteo = { lat: number; lng: number }
type PositionGardee = { lat?: number; lng?: number; t: number }

const CLE_CACHE_POSITIONS = 'vitfix_btp_meteo_positions'
const DUREE_CACHE_MS = 30 * 86_400_000
/** Adresse introuvable : gardé moins longtemps (adresse corrigée entre-temps, service rétabli). */
const DUREE_CACHE_ECHEC_MS = 86_400_000
/** Au moins une seconde entre deux géocodages (Nominatim : une requête par seconde au plus). */
const ECART_APPELS_MS = 1100

function lirePositionsGardees(): Record<string, PositionGardee> {
  try {
    const lu: unknown = JSON.parse(localStorage.getItem(CLE_CACHE_POSITIONS) ?? '{}')
    return lu && typeof lu === 'object' ? (lu as Record<string, PositionGardee>) : {}
  } catch {
    // Stockage indisponible ou illisible : sans cache, les appels restent espacés.
    return {}
  }
}

/** null : cherchée en vain il y a peu ; undefined : à chercher. */
function positionConnue(gardee: PositionGardee | undefined): PositionMeteo | null | undefined {
  if (!gardee) return undefined
  const { lat, lng, t } = gardee
  const position = typeof lat === 'number' && typeof lng === 'number' ? { lat, lng } : null
  const duree = position ? DUREE_CACHE_MS : DUREE_CACHE_ECHEC_MS
  return Date.now() - t < duree ? position : undefined
}

async function attendreSonTour(finDernierAppel: number): Promise<void> {
  const attente = finDernierAppel + ECART_APPELS_MS - Date.now()
  if (attente > 0) await new Promise(resolve => setTimeout(resolve, attente))
}

function garderPositions(positions: Record<string, PositionGardee>): void {
  try {
    localStorage.setItem(CLE_CACHE_POSITIONS, JSON.stringify(positions))
  } catch (err) {
    console.warn('[MeteoChantier] positions non gardées :', err)
  }
}

/** Dernier recours : Open-Meteo par nom de ville, en préférant une ville du pays de la société (« Porto » au Portugal). */
async function parOpenMeteo(adresse: string, pays: Pays): Promise<PositionMeteo | null> {
  for (const ville of villesPossibles(adresse)) {
    try {
      const res = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(ville)}&count=5&language=${pays === 'PT' ? 'pt' : 'fr'}`,
        { signal: AbortSignal.timeout(4000) }
      )
      if (!res.ok) continue
      const json = await res.json() as { results?: Array<{ latitude: number; longitude: number; country_code?: string }> }
      const resultat = json.results?.find(r => r.country_code === pays) ?? json.results?.[0]
      if (resultat) return { lat: resultat.latitude, lng: resultat.longitude }
    } catch (err) {
      console.warn('[MeteoChantier] Open-Meteo injoignable :', err)
    }
  }
  return null
}

/** Position pour la météo : l'adresse (même approximative : la BAN en France, Nominatim au Portugal), sinon la ville. */
async function positionMeteo(chantier: LieuDeMeteo, pays: Pays): Promise<PositionMeteo | null> {
  const trouve = await geocoderAdresse(chantier, pays)
  if (trouve) return { lat: trouve.latitude, lng: trouve.longitude }
  return parOpenMeteo(chantier.ville?.trim() || chantier.adresse || '', pays)
}

interface SuiteDeRecherches {
  /** Fin de la dernière recherche faite, pour espacer la suivante. */
  depuis?: number
  /** Faux : l'écran est quitté, les adresses suivantes ne se cherchent plus. */
  continuer?: () => boolean
}

/**
 * Positions des chantiers sans coordonnées : gardées d'une visite à l'autre, une par une sinon, appels espacés. Pays : celui
 * du code postal du chantier, sinon celui de la société (`paysDuChantier`).
 */
export async function positionsPourMeteo(
  chantiers: readonly LieuDeMeteo[], paysDuChantier: (chantier: LieuDeMeteo) => Pays, { depuis = 0, continuer = () => true }: SuiteDeRecherches = {},
): Promise<Map<string, PositionMeteo>> {
  const positions = new Map<string, PositionMeteo>()
  const gardees = lirePositionsGardees()
  let finDernierAppel = depuis
  let modifiees = false
  for (const chantier of chantiers.filter(({ latitude, longitude }) => !latitude || !longitude)) {
    const pays = paysDuChantier(chantier)
    const cle = `${pays}|${adresseComplete(chantier)}`
    const connue = positionConnue(gardees[cle])
    if (connue !== undefined) {
      if (connue) positions.set(chantier.id, connue)
      continue
    }
    await attendreSonTour(finDernierAppel)
    if (!continuer()) break
    const trouvee = await positionMeteo(chantier, pays)
    finDernierAppel = Date.now()
    finDeLaDerniere = finDernierAppel
    gardees[cle] = trouvee ? { ...trouvee, t: finDernierAppel } : { t: finDernierAppel }
    modifiees = true
    if (trouvee) positions.set(chantier.id, trouvee)
  }
  if (modifiees) garderPositions(gardees)
  return positions
}

let finDeLaDerniere = 0
let precedente: Promise<unknown> = Promise.resolve()

/**
 * Les mêmes, à la suite d'une recherche encore en cours : quitter l'écran puis y revenir ne fait jamais partir deux
 * recherches ensemble, et la seconde profite de ce que la première a trouvé.
 */
export function positionsUneParUne(
  chantiers: readonly LieuDeMeteo[], paysDuChantier: (chantier: LieuDeMeteo) => Pays, continuer: () => boolean,
): Promise<Map<string, PositionMeteo>> {
  const recherche = precedente.then(() => positionsPourMeteo(chantiers, paysDuChantier, { depuis: finDeLaDerniere, continuer }))
  precedente = recherche.catch(() => undefined)
  return recherche
}
