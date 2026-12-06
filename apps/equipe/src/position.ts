// Suivi de la position pendant que l'écran de pointage est ouvert : il sert à dire au salarié sur quel chantier il
// se trouve et à quelle distance, et à proposer le bon bouton.
//
// La position n'est JAMAIS une condition pour pointer. La règle 5.1.2(i) d'Apple l'interdit — « Your app may not
// require users to enable system functionalities (such as push notifications, location services, tracking) in order
// to access functionality » — et la règle 5.1.1(iv) demande un chemin de repli. Ici le repli est naturel : le
// serveur n'enregistre que le chantier, l'heure et le mode (app/api/btp/pointage/route.ts), donc un pointage
// « manuel » se fait sans aucune coordonnée. Sans autorisation, le salarié choisit son chantier dans la liste.
//
// Le calcul de distance est celui du dépôt (lib/geo, haversineDistance) et la validation des coordonnées celle du
// pointage (lib/btp/pointage-geo) : une seule vérité, partagée avec le tableau de bord.
import { haversineDistance } from '@/lib/geo'
import { coordonneesValides, PRECISION_MAX_M } from '@/lib/btp/pointage-geo'
import type { ChantierDuTelephone } from '@/lib/btp/pointage-regles'

/** Code « autorisation refusée » de l'API de géolocalisation. */
const AUTORISATION_REFUSEE = 1

export type EtatPosition =
  | { etat: 'inconnue' }
  | { etat: 'indisponible' }
  | { etat: 'refusee' }
  | { etat: 'attente' }
  | { etat: 'connue'; latitude: number; longitude: number; precisionM: number }

export interface ChantierSitue {
  chantier: ChantierDuTelephone
  /** Distance en mètres, ou null si la position du téléphone ou celle du chantier manque. */
  distanceM: number | null
  /** Vrai si le téléphone est dans le rayon de déclenchement du chantier. */
  surPlace: boolean
}

/**
 * Suit la position tant que `surChangement` n'est pas détaché. Rend la fonction d'arrêt.
 * Ne demande rien si la géolocalisation n'existe pas : l'écran reste utilisable.
 */
export function suivrePosition(
  geo: Geolocation | undefined,
  surChangement: (etat: EtatPosition) => void,
): () => void {
  if (geo === undefined || typeof geo.watchPosition !== 'function') {
    surChangement({ etat: 'indisponible' })
    return () => {}
  }

  surChangement({ etat: 'attente' })
  const surveillance = geo.watchPosition(
    position => {
      const { latitude, longitude, accuracy } = position.coords
      if (!coordonneesValides(latitude, longitude)) return
      surChangement({
        etat: 'connue',
        latitude,
        longitude,
        precisionM: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : Number.POSITIVE_INFINITY,
      })
    },
    erreur => {
      // Un refus est définitif pour cette session ; une position momentanément introuvable ne l'est pas.
      if (erreur.code === AUTORISATION_REFUSEE) surChangement({ etat: 'refusee' })
    },
    { enableHighAccuracy: true, maximumAge: 15_000, timeout: 30_000 },
  )

  return () => geo.clearWatch(surveillance)
}

/**
 * Situe chaque chantier par rapport au téléphone. Le plus proche d'abord ; sans position, l'ordre d'origine.
 * « Sur place » exige une position assez précise (PRECISION_MAX_M, la règle du tableau de bord) : avec la position
 * approximative d'iOS (plusieurs kilomètres), l'appli dirait sinon « Está na obra » à tort. La distance, elle, reste
 * affichée.
 */
export function situerChantiers(
  chantiers: readonly ChantierDuTelephone[],
  position: EtatPosition,
): ChantierSitue[] {
  const situes = chantiers.map((chantier): ChantierSitue => {
    if (position.etat !== 'connue' || chantier.latitude === null || chantier.longitude === null) {
      return { chantier, distanceM: null, surPlace: false }
    }
    const km = haversineDistance(position.latitude, position.longitude, chantier.latitude, chantier.longitude)
    const distanceM = Math.round(km * 1000)
    const precise = position.precisionM <= PRECISION_MAX_M
    return { chantier, distanceM, surPlace: precise && distanceM <= chantier.rayonM }
  })

  if (position.etat !== 'connue') return situes
  return situes.sort((a, b) => {
    if (a.distanceM === null) return b.distanceM === null ? 0 : 1
    if (b.distanceM === null) return -1
    return a.distanceM - b.distanceM
  })
}

/** Distance lisible : « 40 m », « 1,2 km ». */
export function distanceLisible(metres: number): string {
  if (metres < 1000) return `${metres} m`
  return `${(metres / 1000).toFixed(1).replace('.', ',')} km`
}
