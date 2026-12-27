'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { apresDecision, corpsDeLaDemande, produitVide, type Decision, type ProduitSaisi, type SaisieDeDemande } from '@/lib/btp/demandes-de-prix'
import type { Country } from '@/lib/config/companyTypes'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import type { RFQ } from '@/lib/rfq-types'
import { supabase } from '@/lib/supabase'

/** Réponse du serveur à un envoi : fournisseurs inscrits, et e-mails réellement partis. */
export interface EnvoiReussi { rfq?: { id?: string }; fournisseurs?: number; envois?: number }

/** Refus du serveur ; `statut` 0 quand aucune réponse n'est arrivée. */
export interface RefusDeDemande { statut: number; code?: string; message?: string }

/** `en cours` : un envoi précédent attend encore sa réponse, celui-ci n'est pas parti. */
export type EchecDEnvoi = RefusDeDemande | 'sans session' | 'en cours'

export interface EntreeDemandesDePrix {
  /** Pays de la société : unités, catégories et fournisseurs interrogés. */
  pays: Country
  /** Lecture refusée par le serveur, avec le code de sa réponse. À garder stable : un autre relit la liste. */
  surRefusDeLecture?: (code?: string) => void
}

export interface DemandesDePrix {
  /** Toutes les demandes de la société, la plus récente d'abord. */
  demandes: RFQ[]
  enLecture: boolean
  /** Faux tant qu'aucune lecture n'a réussi : la liste est alors inconnue, pas vide. */
  lue: boolean
  /** La dernière lecture a échoué ; les demandes déjà lues restent. */
  echecDeLecture: RefusDeDemande | null
  relire: () => Promise<void>
  /** Demande en cours de saisie, gardée fenêtre fermée et après un échec. */
  saisie: SaisieDeDemande
  saisir: (champs: Partial<SaisieDeDemande>) => void
  ajouterProduit: () => void
  retirerProduit: (rang: number) => void
  modifierProduit: (rang: number, champ: keyof ProduitSaisi, valeur: string) => void
  /** Envoie la saisie. `reussi` est appelé dès la réponse, avant la relecture de la liste ; la saisie repart alors à vide. */
  envoyer: (reussi: (reponse: EnvoiReussi) => void) => Promise<EchecDEnvoi | null>
  enEnvoi: boolean
  /** Accepte ou refuse une offre. `reussie` est appelé dès la réponse, avant la relecture de la liste. */
  decider: (offreId: string, decision: Decision, reussie: () => void) => Promise<RefusDeDemande | 'en cours' | null>
  /** Offre dont la décision est en cours d'envoi. */
  enDecision: string | null
}

async function jetonDeSession(): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession()
  return session?.access_token ?? null
}

async function lireRefus(reponse: Response): Promise<RefusDeDemande> {
  const corps = await reponse.json().catch(() => null) as { code?: string; error?: string } | null
  return { statut: reponse.status, code: corps?.code, message: corps?.error }
}

const saisieVide = (pays: Country): SaisieDeDemande => ({ titre: '', message: '', produits: [produitVide(pays)] })

/** Demandes de prix aux fournisseurs : liste, saisie, envoi et décision sur une offre. Partagé par l'écran actuel et le design final. */
export function useDemandesDePrix({ pays, surRefusDeLecture }: EntreeDemandesDePrix): DemandesDePrix {
  const [demandes, setDemandes] = useState<RFQ[]>([])
  const [enLecture, setEnLecture] = useState(true)
  const [lue, setLue] = useState(false)
  const [echecDeLecture, setEchecDeLecture] = useState<RefusDeDemande | null>(null)
  const [saisie, setSaisie] = useState(() => saisieVide(pays))
  const [enEnvoi, setEnEnvoi] = useState(false)
  const [enDecision, setEnDecision] = useState<string | null>(null)
  // Ici et non dans la fenêtre ou le détail, qui peuvent se fermer pendant l'envoi : un second appui n'envoie rien.
  const envoiEnCours = useRef(false)
  const decisionEnCours = useRef(false)
  const derniereLecture = useRef(0)

  const relire = useCallback(async () => {
    // Deux lectures peuvent se croiser : seule la dernière demandée compte.
    derniereLecture.current += 1
    const rang = derniereLecture.current
    const perimee = () => rang !== derniereLecture.current
    setEnLecture(true)
    try {
      const jeton = await jetonDeSession()
      if (!jeton) {
        setEchecDeLecture({ statut: 401 })
        return
      }
      const reponse = await fetch('/api/rfq', { headers: { Authorization: `Bearer ${jeton}` } })
      const lu = await reponse.json()
      if (perimee()) return
      if (!lu.rfqs) {
        setEchecDeLecture({ statut: reponse.status, code: lu.code, message: lu.error })
        surRefusDeLecture?.(lu.code)
        return
      }
      setDemandes(lu.rfqs)
      setLue(true)
      setEchecDeLecture(null)
    } catch (e) {
      console.error('[RFQSection] loadRFQs error', e)
      if (!perimee()) setEchecDeLecture({ statut: 0 })
    } finally {
      if (!perimee()) setEnLecture(false)
    }
  }, [surRefusDeLecture])

  useEffect(() => { void relire() }, [relire])

  const saisir = (champs: Partial<SaisieDeDemande>) => setSaisie((avant) => ({ ...avant, ...champs }))
  const changerLesProduits = (changer: (produits: ProduitSaisi[]) => ProduitSaisi[]) => setSaisie((avant) => ({ ...avant, produits: changer(avant.produits) }))
  const ajouterProduit = () => changerLesProduits((produits) => [...produits, produitVide(pays)])
  const retirerProduit = (rang: number) => changerLesProduits((produits) => produits.filter((_, i) => i !== rang))
  const modifierProduit = (rang: number, champ: keyof ProduitSaisi, valeur: string) => (
    changerLesProduits((produits) => produits.map((produit, i) => (i === rang ? { ...produit, [champ]: valeur } : produit))))

  const envoyer: DemandesDePrix['envoyer'] = async (reussi) => {
    if (envoiEnCours.current) return 'en cours'
    envoiEnCours.current = true
    setEnEnvoi(true)
    try {
      const jeton = await jetonDeSession()
      if (!jeton) return 'sans session'
      const reponse = await fetch('/api/rfq', {
        method: 'POST',
        headers: { Authorization: `Bearer ${jeton}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(corpsDeLaDemande(saisie, pays)),
      })
      if (!reponse.ok) return await lireRefus(reponse)
      reussi(await reponse.json())
      setSaisie(saisieVide(pays))
      await relire()
      return null
    } catch (e) {
      console.error('[demandes de prix] envoi sans réponse :', e)
      return { statut: 0 }
    } finally {
      envoiEnCours.current = false
      setEnEnvoi(false)
    }
  }

  // La table des offres n'accorde que la lecture au compte : la décision passe par le serveur.
  const decider: DemandesDePrix['decider'] = async (offreId, decision, reussie) => {
    if (decisionEnCours.current) return 'en cours'
    decisionEnCours.current = true
    setEnDecision(offreId)
    try {
      const reponse = await fetchAuthentifie('/api/rfq', { method: 'PATCH', body: JSON.stringify({ offer_id: offreId, status: decision }) })
      if (!reponse.ok) return await lireRefus(reponse)
      reussie()
      // Gardé même si la relecture échoue : l'offre décidée ne se propose plus.
      setDemandes((avant) => apresDecision(avant, offreId, decision))
      await relire()
      return null
    } catch (e) {
      console.error('[demandes de prix] décision sans réponse :', e)
      return { statut: 0 }
    } finally {
      decisionEnCours.current = false
      setEnDecision(null)
    }
  }

  return {
    demandes, enLecture, lue, echecDeLecture, relire, saisie, saisir, ajouterProduit, retirerProduit, modifierProduit,
    envoyer, enEnvoi, decider, enDecision,
  }
}
