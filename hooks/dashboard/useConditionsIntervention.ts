'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { authFetch } from '@/lib/api-client'
import {
  conditionsSansContenu, dateDuJourLocale, normaliserConditionsIntervention, type ConditionsIntervention,
} from '@/lib/conditions-intervention'
import {
  conditionsDepuisFormulaire, formulaireDepuisConditions, type FormulaireConditions,
} from '@/lib/conditions-intervention-formulaire'
import type { IssueConditions, ReponseEnregistrement } from '@/lib/conditions-intervention-messages'
import { supabase } from '@/lib/supabase'
import { apresLEnvoi, envoiEnCours, suivreLEnvoi } from './envoisDuProfil'

/**
 * Compte invité : dernière valeur enregistrée, par fiche, le temps de la session. Un écran se remonte à chaque passage et
 * la fiche de la société, reçue avec le tableau de bord, ne se recharge pas après un enregistrement. Le titulaire relit
 * toujours sa fiche (un co-gérant a pu la changer entre-temps).
 */
const derniersEnregistrements = new Map<string, ConditionsIntervention | null>()

/** Conditions d'un compte invité : celles qu'il vient d'enregistrer, à défaut celles reçues avec le tableau de bord. */
export function conditionsGardees(ficheId: string | undefined, recues: unknown): unknown {
  return ficheId && derniersEnregistrements.has(ficheId) ? derniersEnregistrements.get(ficheId) : recues
}

const cleDEnvoi = (ficheId: string) => `conditions-${ficheId}`

/** Code PostgreSQL « colonne inconnue » : migration 20261128q pas encore lancée, rien à relire. */
const COLONNE_ABSENTE = '42703'

interface EntreeConditions {
  /** Fiche qui reçoit les conditions (celle de la société pour un compte invité). */
  ficheId?: string
  /** Compte invité dans une société : conditions de la fiche de la société, reçues avec le tableau de bord. */
  conditionsDeLaSociete?: unknown
}

export interface ConditionsDuPro {
  formulaire: FormulaireConditions
  modifier: <K extends keyof FormulaireConditions>(cle: K, valeur: FormulaireConditions[K]) => void
  /** Faux tant que la valeur en base n'est pas connue : enregistrer un formulaire vide effacerait celle de la fiche. */
  pret: boolean
  lectureImpossible: boolean
  enregistrement: boolean
  aujourdhui: string
  /** Ce que donnerait la saisie ; null tant qu'un champ est à corriger. */
  apercu: ConditionsIntervention | null
  /** Dernières conditions lues ou enregistrées : celles que voient les clients. */
  enregistrees: ConditionsIntervention | null
  enregistrer: () => Promise<IssueConditions>
  relire: () => void
}

/** Conditions d'intervention d'un pro : lecture de la fiche, saisie et enregistrement. Les messages restent à l'écran. */
export function useConditionsIntervention({ ficheId, conditionsDeLaSociete }: EntreeConditions): ConditionsDuPro {
  const [formulaire, setFormulaire] = useState<FormulaireConditions>(() => formulaireDepuisConditions(null))
  const [enregistrees, setEnregistrees] = useState<ConditionsIntervention | null>(null)
  const [pret, setPret] = useState(false)
  const [lectureImpossible, setLectureImpossible] = useState(false)
  const [enregistrement, setEnregistrement] = useState(false)
  const [lecture, setLecture] = useState(0)
  const conditionsDeLaSocieteRef = useRef(conditionsDeLaSociete)
  useEffect(() => { conditionsDeLaSocieteRef.current = conditionsDeLaSociete }, [conditionsDeLaSociete])

  useEffect(() => {
    let annule = false
    const appliquer = (brut: unknown) => {
      if (annule) return
      const lues = normaliserConditionsIntervention(brut)
      setFormulaire(formulaireDepuisConditions(lues))
      setEnregistrees(lues)
      setLectureImpossible(false)
      setPret(true)
    }
    const attente = ficheId && envoiEnCours(cleDEnvoi(ficheId)) ? apresLEnvoi(cleDEnvoi(ficheId)) : null
    if (conditionsDeLaSocieteRef.current !== undefined) {
      const appliquerCellesDeLaSociete = () => appliquer(conditionsGardees(ficheId, conditionsDeLaSocieteRef.current))
      if (attente) void attente.then(appliquerCellesDeLaSociete)
      else appliquerCellesDeLaSociete()
      return () => { annule = true }
    }
    if (!ficheId) return
    void (async () => {
      try {
        if (attente) await attente
        const { data, error } = await supabase
          .from('profiles_artisan')
          .select('conditions_intervention')
          .eq('id', ficheId)
          .single()
        if (annule) return
        // Fiche illisible (droits, réseau) : le formulaire reste fermé plutôt que d'écraser ce qui est enregistré.
        if (error && error.code !== COLONNE_ABSENTE) {
          setLectureImpossible(true)
          return
        }
        appliquer(error ? null : (data as { conditions_intervention?: unknown } | null)?.conditions_intervention)
      } catch (error_) {
        console.error('[conditions] lecture impossible :', error_)
        if (!annule) setLectureImpossible(true)
      }
    })()
    return () => { annule = true }
  }, [ficheId, lecture])

  const aujourdhui = dateDuJourLocale()
  const apercu = useMemo(() => {
    const lu = conditionsDepuisFormulaire(formulaire, aujourdhui)
    return lu.ok ? lu.conditions : null
  }, [formulaire, aujourdhui])

  const envoyer = async (fiche: string): Promise<IssueConditions> => {
    const lu = conditionsDepuisFormulaire(formulaire, aujourdhui)
    if (!lu.ok) return { issue: 'saisie', erreur: lu.erreur }
    const valeur = conditionsSansContenu(lu.conditions) ? null : lu.conditions
    setEnregistrement(true)
    try {
      const token = (await supabase.auth.getSession()).data.session?.access_token
      if (!token) return { issue: 'session' }
      const res = await authFetch('/api/artisan-settings', token, {
        method: 'POST',
        body: JSON.stringify({ conditions_intervention: valeur }),
      })
      const corps = await res.json().catch(() => ({})) as ReponseEnregistrement
      // Une réponse « partielle » n'a pas enregistré les conditions : ce n'est pas un succès.
      if (!res.ok || corps.partial === true) return { issue: 'réponse', statut: res.status, corps }
      if (conditionsDeLaSocieteRef.current !== undefined) derniersEnregistrements.set(fiche, valeur)
      setEnregistrees(valeur)
      return { issue: 'enregistrées' }
    } catch (error_) {
      console.error('[conditions] enregistrement impossible :', error_)
      return { issue: 'réseau' }
    } finally {
      setEnregistrement(false)
    }
  }

  const enregistrer = async (): Promise<IssueConditions> => {
    if (!ficheId || !pret) return { issue: 'fermé' }
    return suivreLEnvoi(cleDEnvoi(ficheId), envoyer(ficheId))
  }

  return {
    formulaire, pret, lectureImpossible, enregistrement, aujourdhui, apercu, enregistrees, enregistrer,
    modifier: (cle, valeur) => setFormulaire((prev) => ({ ...prev, [cle]: valeur })),
    relire: () => setLecture((n) => n + 1),
  }
}
