import { decalageDuChantier, joursDePrevisions, type JourPrevu } from '@/lib/btp/alerte-meteo'
import type { LieuDeMeteo, PositionMeteo } from '@/lib/btp/meteo-positions'
import { urlPrevisionsMeteo } from '@/lib/btp/meteo-url'

/** Prévisions lues pour un chantier ou un lieu de devis. */
export interface CarteMeteo {
  chantier: LieuDeMeteo
  /** Les jours tels que le service les donne, incomplets compris. */
  previsions: JourPrevu[]
  /** Les jours dont chaque mesure est un nombre. */
  jours: JourPrevu[]
  /** Décalage horaire du chantier, en secondes ; null s'il n'est pas connu. */
  decalage: number | null
  /** Instant de la lecture. */
  lueA: number
}

export type RaisonDEchec = 'adresse introuvable' | 'position invalide' | 'service' | 'réponse vide' | 'inattendu'

/** Pourquoi un chantier reste sans prévisions. */
export interface EchecMeteo {
  chantier: LieuDeMeteo
  raison: RaisonDEchec
  /** Statut HTTP d'un refus du service. */
  statut?: number
}

export const estUnEchec = (lecture: CarteMeteo | EchecMeteo): lecture is EchecMeteo => 'raison' in lecture

interface ReponseQuotidienne {
  daily?: Record<'temperature_2m_max' | 'temperature_2m_min' | 'precipitation_sum' | 'wind_speed_10m_max' | 'weather_code', number[]> & { time?: string[] }
}

/** `position` : celle trouvée pour un chantier dont la fiche n'en a pas. `delai` : attente au plus, en millisecondes. */
export async function lirePrevisions(chantier: LieuDeMeteo, position: PositionMeteo | undefined, delai?: number): Promise<CarteMeteo | EchecMeteo> {
  try {
    const { latitude, longitude } = chantier
    const lieu = latitude && longitude ? { lat: latitude, lng: longitude } : position
    if (!lieu) return { chantier, raison: 'adresse introuvable' }
    // Coordonnées converties, bornées et passées en paramètres d'URL.
    const url = urlPrevisionsMeteo(lieu.lat, lieu.lng)
    if (!url) return { chantier, raison: 'position invalide' }
    const reponse = await (delai ? fetch(url, { signal: AbortSignal.timeout(delai) }) : fetch(url))
    if (!reponse.ok) return { chantier, raison: 'service', statut: reponse.status }
    const lu = await reponse.json() as ReponseQuotidienne
    const { daily } = lu
    if (!daily?.time) return { chantier, raison: 'réponse vide' }
    const previsions = daily.time.map((date, i) => ({
      date, tempMax: daily.temperature_2m_max[i], tempMin: daily.temperature_2m_min[i],
      rain: daily.precipitation_sum[i], windMax: daily.wind_speed_10m_max[i], weatherCode: daily.weather_code[i],
    }))
    return { chantier, previsions, jours: joursDePrevisions(lu), decalage: decalageDuChantier(lu), lueA: Date.now() }
  } catch (err) {
    console.warn('[MeteoChantier] prévisions illisibles :', err)
    return { chantier, raison: 'inattendu' }
  }
}
