import { vi } from 'vitest'
import type { ContexteOutillage, LigneVerifiee, OutilEcran, VerificationEcran } from '@/lib/btp/outillage-regles'

// Données fictives et serveur simulé de l'écran Outillage et véhicules, pour l'écran actuel et pour le design final.

export const OBRA_A = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6b01'
export const OBRA_B = '3e4f5a6b-7c8d-4e9f-8a1b-2c3d4e5f6b02'
export const VIATURA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9f01'
export const DANS_VIATURA = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9f02'
export const EN_PANNE = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9f03'
export const LOT = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9f04'
export const AU_DEPOT = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9f05'
export const AU_POINT = '7c8d9e0f-1a2b-4c3d-8e4f-5a6b7c8d9f06'
export const POINT = '8d9e0f1a-2b3c-4d4e-9f5a-6b7c8d9e0f11'
export const MEMBRE = '2d3e4f5a-6b7c-4d8e-9f0a-1b2c3d4e5f31'

export const element = (id: string, nom: string, valeurs: Partial<OutilEcran> = {}): OutilEcran => ({
  id, type: 'outil', categorie: 'main', nom, reference: null, quantite: 1, chantierId: null, pointId: null, viaturaId: null,
  responsableId: null, etat: 'ok', notes: null, surPlaceDepuis: '2026-11-20', ...valeurs,
})

export const ligneVerifiee = (outilId: string, nom: string, valeurs: Partial<LigneVerifiee> = {}): LigneVerifiee => ({
  outilId, nom, type: 'outil', reference: null, attendus: 1, presents: 1, enPanne: false, remarque: null, ...valeurs,
})

export const verification = (valeurs: Partial<VerificationEcran> = {}): VerificationEcran => ({
  id: 'v1', chantierId: OBRA_A, chantierTitre: 'Obra Alfa', vendredi: '2026-11-20', le: '2026-11-20T16:00:00Z', par: 'Rui Exemplo',
  lignes: [ligneVerifiee(LOT, 'Escoras')], manquants: 0, enPanne: 0, observations: null, ...valeurs,
})

/** Société avec deux chantiers en cours, une viatura chargée, un point, et des outils partout. Un vendredi, 27/11/2026. */
export const contexteDeLaGestion = (valeurs: Partial<ContexteOutillage> = {}): ContexteOutillage => ({
  disponible: true, gestion: true, rattachement: 'aucun', aujourdhui: '2026-11-27', vendredi: '2026-11-27',
  chantiers: [
    { id: OBRA_A, titre: 'Obra Alfa', adresse: 'Rua A, Gaia', etat: 'a_faire', derniere: null },
    { id: OBRA_B, titre: 'Obra Beta', adresse: '', etat: 'sans_outils', derniere: null },
  ],
  lieux: [
    { id: OBRA_A, titre: 'Obra Alfa', statut: 'En cours', client: 'Cliente Um' },
    { id: OBRA_B, titre: 'Obra Beta', statut: 'En cours', client: '' },
  ],
  points: [{ id: POINT, nom: 'Estaleiro Norte', adresse: 'Rua Exemplo 1' }],
  pointsDisponibles: true,
  membres: [{ id: MEMBRE, nom: 'Rui Exemplo', poste: 'chef_chantier' }],
  outils: [
    element(VIATURA, 'Carrinha Um', { type: 'vehicule', categorie: null, reference: 'AA-00-BB', chantierId: OBRA_A }),
    element(DANS_VIATURA, 'Berbequim', { categorie: 'electroportatif', viaturaId: VIATURA }),
    element(EN_PANNE, 'Betoneira', { categorie: 'machines', chantierId: OBRA_A, etat: 'en_panne' }),
    element(LOT, 'Escoras', { categorie: 'coffrage', quantite: 4, chantierId: OBRA_A }),
    element(AU_DEPOT, 'Martelo', { reference: 'M-1' }),
    element(AU_POINT, 'Nível laser', { categorie: 'mesure', pointId: POINT }),
  ],
  verifications: [],
  ...valeurs,
})

export interface ServeurOutillage {
  /** Réponse à la lecture : un contexte, un refus (statut et code), ou une coupure de réseau. */
  lecture: ContexteOutillage | { refus: string; statut: number } | 'coupure'
  envoi: { statut: number; corps: Record<string, unknown> } | 'coupure'
  /** Corps de chaque envoi, dans l'ordre. */
  envois: Array<Record<string, unknown>>
  /** Adresse, en-têtes et cache de chaque requête, dans l'ordre. */
  requetes: Array<{ url: string; init?: RequestInit }>
  lectures: () => number
}

/** Remplace fetch : la route de l'outillage répond ce que dit l'objet rendu ; toute autre adresse rend une liste vide. */
export function simulerServeurOutillage(lecture: ServeurOutillage['lecture'] = contexteDeLaGestion()): ServeurOutillage {
  const serveur: ServeurOutillage = {
    lecture, envoi: { statut: 200, corps: {} }, envois: [], requetes: [],
    lectures: () => serveur.requetes.filter(requete => requete.init?.method !== 'POST').length,
  }
  const repondre = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
  const envoyer = (init: RequestInit) => {
    serveur.envois.push(JSON.parse(String(init.body)))
    if (serveur.envoi === 'coupure') throw new TypeError('Failed to fetch')
    return repondre(serveur.envoi.corps, serveur.envoi.statut)
  }
  const lire = () => {
    if (serveur.lecture === 'coupure') throw new TypeError('Failed to fetch')
    return 'refus' in serveur.lecture ? repondre({ error: serveur.lecture.refus }, serveur.lecture.statut) : repondre(serveur.lecture)
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (!String(url).startsWith('/api/btp/outillage')) return repondre({ data: [] })
    serveur.requetes.push({ url: String(url), init })
    return init?.method === 'POST' ? envoyer(init) : lire()
  }))
  return serveur
}
