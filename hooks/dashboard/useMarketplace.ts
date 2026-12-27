'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchAuthentifie, jetonSession } from '@/lib/fetch-authentifie'
import type { EtatLecture } from '@/lib/marches/types'
import type { CreateListingPayload, MarketplaceDemande, MarketplaceListing } from '@/lib/marketplace-btp-types'
import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'

const ROUTE = '/api/marketplace-btp'

/** Annonces que la route rend au plus quand on ne lui en demande pas un autre nombre. */
export const LIMITE_PUBLIQUES = 50
/** Le plus que la route accepte de rendre : pour ses propres annonces, l'écran final les veut toutes. */
export const LIMITE_MIENNES = 100
/** Demandes lues au plus en une fois par l'écran final. */
export const LIMITE_DEMANDES = 500

interface EntreeMarketplace {
  artisan: Artisan
  orgRole: string
  /** Seulement les catégories ouvertes aux artisans indépendants. */
  aeOnly?: boolean
  /** Société BTP, écran d'origine : ses annonces ne se lisent pas. Stable d'un rendu à l'autre. */
  surRefus?: () => void
  /**
   * Écran final : un refus du serveur est un échec et garde ce qui était lu, une réponse en retard n'efface pas la dernière,
   * tous les pays sont lus, les annonces sont celles du compte connecté et leurs demandes se lisent dès l'arrivée.
   */
  ecranFinal?: boolean
}

type ReponseAnnonces = { listings?: MarketplaceListing[] }

const lireAnnonces = async (reponse: Response, exiger: boolean): Promise<MarketplaceListing[]> => {
  if (exiger && !reponse.ok) throw new Error(`Annonces non lues (${reponse.status})`)
  const data = await reponse.json() as ReponseAnnonces
  return data.listings ?? []
}

/** Une relecture ratée garde ce qui a déjà été lu. */
const apresEchec = (avant: EtatLecture): EtatLecture => (avant === 'ok' ? avant : 'echec')

/** Annonces publiques, et leurs deux filtres. */
function useAnnoncesPubliques({ artisan, aeOnly = false, ecranFinal = false }: EntreeMarketplace) {
  const [listings, setListings] = useState<MarketplaceListing[]>([])
  // Celles de la dernière lecture sans filtre ; `null` tant qu'il n'y en a pas eu.
  const [sansFiltre, setSansFiltre] = useState<MarketplaceListing[] | null>(null)
  const [loading, setLoading] = useState(false)
  const [lecture, setLecture] = useState<EtatLecture>('en-cours')
  const [filterCat, setFilterCat] = useState<string>('')
  const [filterType, setFilterType] = useState<string>('')
  const demande = useRef(0)
  const filtresLus = useRef<string | null>(null)

  // Le pays de la fiche ne filtre pas cette liste : les annonces d'avant sont toutes marquées « FR » et disparaîtraient.
  const artisanCountry = ecranFinal ? undefined : (artisan as unknown as { country?: string })?.country
  const loadListings = useCallback(async () => {
    demande.current += 1
    const rang = demande.current
    const perimee = () => ecranFinal && rang !== demande.current
    const filtres = `${filterCat}|${filterType}`
    setLoading(true)
    try {
      const params = new URLSearchParams()
      if (filterCat)  params.set('categorie', filterCat)
      if (filterType) params.set('type', filterType)
      if (aeOnly)     params.set('ae_only', 'true')
      if (artisanCountry) params.set('country', artisanCountry)
      const lues = await lireAnnonces(await fetch(`${ROUTE}?${params.toString()}`), ecranFinal)
      if (perimee()) return
      setListings(lues)
      if (!filterCat && !filterType) setSansFiltre(lues)
      filtresLus.current = filtres
      setLecture('ok')
    } catch (raison) {
      console.warn('[marketplace-btp] Annonces non chargées', raison)
      if (perimee()) return
      // La liste d'avant reste la bonne réponse si les filtres sont les mêmes ; sous d'autres filtres, elle ne l'est pas.
      if (filtresLus.current !== filtres) setLecture('echec')
    }
    setLoading(false)
  }, [filterCat, filterType, aeOnly, artisanCountry, ecranFinal])

  useEffect(() => { void loadListings() }, [loadListings])

  return { listings, sansFiltre, loading, lecture, loadListings, filterCat, setFilterCat, filterType, setFilterType, artisanCountry }
}

/** Annonces du compte, tous statuts confondus. */
function useMesAnnonces({ artisan, orgRole, surRefus, ecranFinal = false }: EntreeMarketplace) {
  const [myListings, setMyListings] = useState<MarketplaceListing[]>([])
  const [lectureMiennes, setLectureMiennes] = useState<EtatLecture>('en-cours')
  /** Écran final : compte connecté, celui dont les annonces sont lues. */
  const [compte, setCompte] = useState('')
  const demande = useRef(0)

  const lireLeCompte = useCallback(async (): Promise<boolean> => {
    demande.current += 1
    const rang = demande.current
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) throw new Error('Session absente')
      setCompte(session.user.id)
      const res = await fetchAuthentifie(`${ROUTE}?user_id=${session.user.id}&limit=${LIMITE_MIENNES}`)
      const lues = await lireAnnonces(res, true)
      if (rang !== demande.current) return true
      setMyListings(lues)
      setLectureMiennes('ok')
      return true
    } catch (err) {
      console.warn('[marketplace-btp] Mes annonces non chargées', err)
      setLectureMiennes(apresEchec)
      return false
    }
  }, [])

  const lireLaFiche = useCallback(async (): Promise<boolean> => {
    if (!artisan?.user_id) return false
    const societe = orgRole === 'pro_societe'
    // Société BTP : un refus du serveur (session expirée, limite de débit, panne) est dit, sinon il s'affiche comme
    // « aucune annonce ». Côté artisan, la réponse est lue comme avant (règle artisan / BTP).
    const direLeRefus = () => {
      setMyListings([])
      surRefus?.()
      return false
    }
    try {
      // « Mes annonces » exige le jeton de la session : la société BTP l'envoie. Côté artisan, l'appel d'origine est
      // conservé (règle artisan / BTP) ; le même défaut y reste, signalé.
      const url = `${ROUTE}?user_id=${artisan.user_id}`
      const res = await (societe ? fetchAuthentifie(url) : fetch(url))
      if (societe && !res.ok) return direLeRefus()
      setMyListings(await lireAnnonces(res, false))
      return true
    } catch (err) {
      if (societe) return direLeRefus()
      // Artisan : aucun message à l'écran, comme avant ; l'échec reste visible dans la console.
      console.warn('[marketplace-btp] Mes annonces non chargées', err)
      return false
    }
  }, [artisan, orgRole, surRefus])

  const loadMyListings = ecranFinal ? lireLeCompte : lireLaFiche
  useEffect(() => { void loadMyListings() }, [loadMyListings])

  /** Écran final : montre ce qui vient d'être enregistré, même si la relecture qui suit échoue. `null` : supprimée. */
  const changerMienne = useCallback((id: string, champs: Partial<MarketplaceListing> | null) => {
    setMyListings((avant) => avant.flatMap((annonce) => {
      if (annonce?.id !== id) return [annonce]
      return champs ? [{ ...annonce, ...champs }] : []
    }))
  }, [])

  return { myListings, lectureMiennes, loadMyListings, compte, changerMienne }
}

const plusRecenteDAbord = (a: MarketplaceDemande, b: MarketplaceDemande): number => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()

/** Demandes reçues sur ces annonces. */
function useDemandesRecues(myListings: readonly MarketplaceListing[], lectureMiennes: EtatLecture, ecranFinal: boolean) {
  const [demandes, setDemandes] = useState<MarketplaceDemande[]>([])
  const [lectureDemandes, setLectureDemandes] = useState<EtatLecture>('en-cours')
  const demandeEnCours = useRef(0)

  /** Écran d'origine : une lecture par annonce. */
  const loadDemandes = useCallback(async (): Promise<boolean> => {
    if (!myListings.length) return true
    try {
      const token = await jetonSession()
      const all: MarketplaceDemande[] = []
      await Promise.allSettled(myListings.map(async l => {
        const res = await fetch(`${ROUTE}/${l.id}/demande`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
        const d = await res.json()
        if (d.demandes) all.push(...d.demandes.map((x: MarketplaceDemande) => ({ ...x, listing: l })))
      }))
      all.sort(plusRecenteDAbord)
      setDemandes(all)
      return true
    } catch (raison) {
      console.warn('[marketplace-btp] Demandes non chargées', raison)
      return false
    }
  }, [myListings])

  // Un texte, pas un tableau : une relecture des mêmes annonces ne redemande rien.
  const cle = myListings.flatMap((annonce) => (annonce?.id ? [annonce.id] : [])).join(',')
  /** Écran final : toutes en une fois ; la base ne rend au vendeur que celles de ses annonces. */
  const lireLesDemandes = useCallback(async (): Promise<boolean> => {
    demandeEnCours.current += 1
    const rang = demandeEnCours.current
    if (!cle) {
      setDemandes([])
      setLectureDemandes('ok')
      return true
    }
    const { data, error } = await supabase.from('marketplace_demandes').select('*').in('listing_id', cle.split(','))
      .order('created_at', { ascending: false }).limit(LIMITE_DEMANDES)
    if (rang !== demandeEnCours.current) return true
    if (error) {
      console.warn('[marketplace-btp] Demandes non lues', error.message)
      setLectureDemandes(apresEchec)
      return false
    }
    setDemandes(data ?? [])
    setLectureDemandes('ok')
    return true
  }, [cle])
  /** Écran final : montre la réponse qui vient d'être enregistrée, même si la relecture qui suit échoue. */
  const changerDemande = useCallback((id: string, status: MarketplaceDemande['status']) => {
    setDemandes((avant) => avant.map((demande) => (demande?.id === id ? { ...demande, status } : demande)))
  }, [])

  const aLire = ecranFinal && lectureMiennes === 'ok'
  useEffect(() => { if (aLire) void lireLesDemandes() }, [aLire, lireLesDemandes])

  return { demandes, lectureDemandes, loadDemandes: ecranFinal ? lireLesDemandes : loadDemandes, changerDemande }
}

const envoyer = (adresse: string, method: 'POST' | 'PUT' | 'PATCH' | 'DELETE', corps?: unknown): Promise<Response> =>
  fetchAuthentifie(`${ROUTE}${adresse}`, { method, body: corps === undefined ? undefined : JSON.stringify(corps) })

/** Publie une annonce, ou modifie celle dont l'identifiant est donné. `null` sans session : rien n'est parti. */
const enregistrerAnnonce = async (saisie: Partial<CreateListingPayload>, id?: string): Promise<Response | null> => {
  if (!await jetonSession()) return null
  return id ? envoyer(`/${id}`, 'PUT', saisie) : envoyer('', 'POST', saisie)
}

const changerStatut = (id: string, status: string): Promise<Response> => envoyer(`/${id}`, 'PUT', { status })
const supprimerAnnonce = (id: string): Promise<Response> => envoyer(`/${id}`, 'DELETE')

/** Écrit au vendeur d'une annonce. `null` sans session : rien n'est parti. */
const envoyerDemande = async (id: string, demande: Partial<MarketplaceDemande>): Promise<Response | null> => {
  if (!await jetonSession()) return null
  return envoyer(`/${id}/demande`, 'POST', demande)
}

/** Réponse du vendeur à une demande, avec le texte automatique qui l'accompagne. */
const repondre = ({ id, listing_id }: Pick<MarketplaceDemande, 'id' | 'listing_id'>, status: 'accepted' | 'rejected', isPt: boolean): Promise<Response> =>
  envoyer(`/${listing_id}/demande`, 'PATCH', { demande_id: id, status, reponse_vendeur: reponseAutomatique(status, isPt) })

function reponseAutomatique(status: 'accepted' | 'rejected', isPt: boolean): string {
  if (status === 'accepted') return isPt ? 'Pedido aceite. Entraremos em contacto.' : 'Demande acceptée. Nous vous contacterons.'
  return isPt ? 'Lamentamos, não está disponível.' : 'Désolé, non disponible.'
}

/** Marketplace : annonces publiques et leurs filtres, annonces du compte, demandes reçues, et ce que l'écran enregistre. */
export function useMarketplace(entree: EntreeMarketplace) {
  const publiques = useAnnoncesPubliques(entree)
  const miennes = useMesAnnonces(entree)
  const recues = useDemandesRecues(miennes.myListings, miennes.lectureMiennes, entree.ecranFinal ?? false)
  return { ...publiques, ...miennes, ...recues, enregistrerAnnonce, changerStatut, supprimerAnnonce, envoyerDemande, repondre }
}
