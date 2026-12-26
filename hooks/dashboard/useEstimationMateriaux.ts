'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { buildDimsLabel, metiersDuCompte, ALL_TRADES_LIST, type MetiersDuCompte, type ProjectItem, type Trade } from '@/lib/btp/estimation-materiaux'
import { paysOuLangue } from '@/lib/btp/pays-societe'
import type { Country } from '@/lib/config/companyTypes'
import {
  getRecipesByCountry, searchRecipes, type ChantierProfile, type EstimationInput, type EstimationResult, type Geometry, type Recipe,
} from '@/lib/estimation-materiaux'
import { useLocale } from '@/lib/i18n/context'
import { supabase } from '@/lib/supabase'

/** Réglages du chantier que l'écran laisse changer. */
export type ProfilChantier = Pick<ChantierProfile, 'difficulty' | 'size' | 'workforceLevel'>

export interface EntreeEstimation {
  artisan?: ({ id?: string } & MetiersDuCompte) | null
  /** Super admin : tout le catalogue, quels que soient les métiers de la société. */
  isAdminOverride?: boolean
  /** Corps d'état imposés par l'appelant, avant ceux de la fiche. */
  allowedTrades?: Trade[]
  /** Pays de la fiche d'une société BTP : recettes et normes. Absent pour l'artisan, qui suit la langue. */
  pays?: Country
}

interface Extraction {
  items: Array<{ recipeId: string; geometry: Geometry; label?: string }>
  assumptions?: string[]
  questions?: string[]
}

export interface OptionsAnalyse {
  /** Corps d'état envoyés à la place de ceux de l'écran. */
  metiers?: Trade[]
  /** Garde ce qui est affiché tant que l'analyse n'a pas répondu, si elle échoue, si elle ne trouve rien ou si la liste a changé pendant ce temps. */
  prudente?: boolean
  /** Reprend dans les réglages ceux que l'analyse a lus dans la description et utilisés pour le calcul, sauf s'ils ont été changés pendant ce temps. */
  reprendReglages?: boolean
}

/** Fin d'une analyse : `trouves` compte les ouvrages repris. */
export type FinAnalyse = { etat: 'faite'; trouves: number } | { etat: 'liste-changee' | 'echec' }

export interface EchecEstimation {
  action: 'calcul' | 'analyse'
  /** Texte du serveur, ou du navigateur en cas de panne. */
  message: string
  /** Réponse du serveur, absente si elle n'est jamais arrivée. */
  statut?: number
}

const PROFIL_STANDARD: ProfilChantier = { difficulty: 'standard', size: 'moyen', workforceLevel: 'mixte' }
const profilComplet = (profil: ProfilChantier): ChantierProfile => ({ ...profil, complexShapes: false, isPistoletPainting: false })

class RefusServeur extends Error {
  constructor(message: string, readonly statut: number) { super(message) }
}

async function envoyer<R>(adresse: string, corps: unknown, messageParDefaut: string): Promise<R> {
  const { data: { session } } = await supabase.auth.getSession()
  const token = session?.access_token
  const res = await fetch(adresse, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(corps),
  })
  if (!res.ok) {
    const refus = await res.json().catch(() => ({ error: res.statusText })) as { error?: string }
    throw new RefusServeur(refus.error || messageParDefaut, res.status)
  }
  return await res.json() as R
}

const nouvelIdentifiant = (recette: string) => `${recette}-${crypto.randomUUID()}`

/**
 * Estimation des matériaux : ouvrages du chantier, calcul sur le serveur, description libre et copie de la liste. Rien
 * n'est enregistré : quitter l'écran efface tout. Partagé par l'écran actuel et celui du design final.
 */
export function useEstimationMateriaux({ artisan, isAdminOverride = false, allowedTrades, pays }: EntreeEstimation) {
  const isPt = useLocale() === 'pt'
  const country = paysOuLangue(pays, isPt)
  // Isolation stricte : seulement les recettes du pays, jamais celles de l'autre.
  const countryRecipes = useMemo(() => getRecipesByCountry(country), [country])

  const [projectName, setProjectName] = useState('')
  const [items, setItems] = useState<ProjectItem[]>([])
  // La dernière liste connue, pour une réponse qui arrive après un changement.
  const derniers = useRef(items)
  const changerItems = useCallback((suivants: ProjectItem[]) => {
    derniers.current = suivants
    setItems(suivants)
  }, [])

  const [query, setQuery] = useState('')
  const [selectedRecipeId, setSelectedRecipeId] = useState<string | null>(null)
  const [editingItem, setEditingItem] = useState<ProjectItem | null>(null)

  const [profil, setProfil] = useState(PROFIL_STANDARD)
  // Les derniers réglages connus, pour la même raison.
  const derniersReglages = useRef(profil)
  const reglerProfil = useCallback((suivant: ProfilChantier) => {
    derniersReglages.current = suivant
    setProfil(suivant)
  }, [])
  const changerProfil = useCallback((changes: Partial<ProfilChantier>) => reglerProfil({ ...derniersReglages.current, ...changes }), [reglerProfil])

  const [computing, setComputing] = useState(false)
  const [calcul, setCalcul] = useState<{ result: EstimationResult; items: ProjectItem[]; profil: ProfilChantier } | null>(null)
  const [echec, setEchec] = useState<EchecEstimation | null>(null)

  const [iaText, setIaText] = useState('')
  const [iaAssumptions, setIaAssumptions] = useState<string[]>([])
  const [iaQuestions, setIaQuestions] = useState<string[]>([])
  const [iaAnalyzing, setIaAnalyzing] = useState(false)

  const [selectedTrades, setSelectedTrades] = useState<Trade[]>([])
  const metiersFiche = useMemo(() => metiersDuCompte({
    categories: artisan?.categories, specialite: artisan?.specialite, naf_code: artisan?.naf_code,
  }), [artisan?.categories, artisan?.specialite, artisan?.naf_code])
  /** Corps d'état auxquels le compte est limité ; aucun : tout le catalogue. */
  const metiersPermis = useMemo<Trade[] | undefined>(() => {
    if (isAdminOverride) return undefined
    return allowedTrades?.length ? allowedTrades : metiersFiche
  }, [isAdminOverride, allowedTrades, metiersFiche])
  const effectiveTrades = selectedTrades.length > 0 ? selectedTrades : metiersPermis

  const toggleTrade = useCallback((metier: Trade) => setSelectedTrades((avant) => (
    avant.includes(metier) ? avant.filter((m) => m !== metier) : [...avant, metier])), [])
  const clearTrades = useCallback(() => setSelectedTrades([]), [])

  /** Recettes du pays dans ces corps d'état : toutes sans recherche. */
  const recettesTrouvees = useMemo(() => {
    const trouvees = query.trim() ? searchRecipes(query, country) : countryRecipes
    if (!effectiveTrades?.length) return trouvees
    const permis = new Set(effectiveTrades)
    return trouvees.filter((r) => permis.has(r.trade))
  }, [query, country, countryRecipes, effectiveTrades])

  const selectedRecipe = useMemo<Recipe | null>(
    () => countryRecipes.find((r) => r.id === selectedRecipeId) ?? null, [selectedRecipeId, countryRecipes])

  const openParam = useCallback((recipeId: string, editing: ProjectItem | null = null) => {
    setSelectedRecipeId(recipeId)
    setEditingItem(editing)
  }, [])
  const closeParam = useCallback(() => {
    setSelectedRecipeId(null)
    setEditingItem(null)
  }, [])

  const saveItem = useCallback((geometry: Geometry, label?: string) => {
    if (!selectedRecipe) return
    const dimsLabel = buildDimsLabel(selectedRecipe, geometry, isPt)
    changerItems(editingItem
      ? derniers.current.map((it) => (it.uid === editingItem.uid ? { ...it, geometry, label, dimsLabel, parAnalyse: false } : it))
      : [...derniers.current, {
          uid: nouvelIdentifiant(selectedRecipe.id), recipeId: selectedRecipe.id, recipeName: selectedRecipe.name,
          recipeTrade: selectedRecipe.trade, geometry, label, dimsLabel,
        }])
    setCalcul(null)
    closeParam()
  }, [selectedRecipe, editingItem, closeParam, isPt, changerItems])

  const removeItem = useCallback((uid: string) => {
    changerItems(derniers.current.filter((i) => i.uid !== uid))
    setCalcul(null)
  }, [changerItems])

  /** Retire tous les ouvrages et ce qui en vient. Le nom du projet, les réglages et le texte décrit restent. */
  const vider = useCallback(() => {
    changerItems([])
    setCalcul(null)
    setEchec(null)
    setIaAssumptions([])
    setIaQuestions([])
    closeParam()
  }, [changerItems, closeParam])

  const noterEchec = (action: EchecEstimation['action'], e: unknown) => setEchec({
    action, message: e instanceof Error ? e.message : String(e), statut: e instanceof RefusServeur ? e.statut : undefined,
  })

  /** Calcule les ouvrages du chantier. Rend vrai une fois le résultat reçu. */
  const compute = async (): Promise<boolean> => {
    if (items.length === 0) return false
    setComputing(true)
    setEchec(null)
    setCalcul(null)
    try {
      const demande: EstimationInput = {
        projectName: projectName.trim() || undefined,
        items: items.map((i) => ({ recipeId: i.recipeId, geometry: i.geometry, label: i.label })),
        chantierProfile: profilComplet(profil),
      }
      const result = await envoyer<EstimationResult>(
        '/api/estimation/compute', { ...demande, country }, isPt ? 'Erro ao calcular' : 'Erreur de calcul')
      setCalcul({ result, items, profil })
      return true
    } catch (e) {
      noterEchec('calcul', e)
      return false
    } finally {
      setComputing(false)
    }
  }

  /** Ouvrages trouvés par l'analyse, du pays seulement. */
  const ouvragesTrouves = (extraits: Extraction['items']): ProjectItem[] => extraits.flatMap(({ recipeId, geometry, label }) => {
    const recette = countryRecipes.find((r) => r.id === recipeId)
    if (!recette) return []
    return [{
      uid: nouvelIdentifiant(recette.id), recipeId: recette.id, recipeName: recette.name, recipeTrade: recette.trade,
      geometry, label, dimsLabel: buildDimsLabel(recette, geometry, isPt), parAnalyse: true,
    }]
  })

  /** Lit la description, remplace les ouvrages du chantier par ceux qu'elle contient, et les calcule. */
  const analyzeWithIA = async (options: OptionsAnalyse = {}): Promise<FinAnalyse> => {
    const description = iaText.trim()
    if (!description) return { etat: 'echec' }
    setIaAnalyzing(true)
    setEchec(null)
    if (!options.prudente) {
      setCalcul(null)
      setIaAssumptions([])
      setIaQuestions([])
    }
    try {
      const { extraction, result } = await envoyer<{ extraction: Extraction; result: EstimationResult | null }>(
        '/api/estimation/ai-extract-and-compute', {
          description,
          projectName: projectName.trim() || undefined,
          profileFallback: profilComplet(profil),
          country,
          // Société BTP : hypothèses, questions et messages dans la langue de l'écran, quel que soit le pays des recettes.
          ...(pays ? { locale: isPt ? 'pt' : 'fr' } : {}),
          trades: options.metiers ?? effectiveTrades,
        }, isPt ? 'Erro da IA' : 'Erreur IA')
      if (options.prudente && derniers.current !== items) return { etat: 'liste-changee' }
      const trouves = ouvragesTrouves(extraction.items)
      setIaAssumptions(extraction.assumptions || [])
      setIaQuestions(extraction.questions || [])
      if (options.prudente && trouves.length === 0) return { etat: 'faite', trouves: 0 }
      const { difficulty, size, workforceLevel } = result?.chantierProfile ?? profilComplet(profil)
      const calcule = options.reprendReglages ? { difficulty, size, workforceLevel } : profil
      if (options.reprendReglages && derniersReglages.current === profil) reglerProfil(calcule)
      changerItems(trouves)
      setCalcul(result && { result, items: trouves, profil: calcule })
      return { etat: 'faite', trouves: trouves.length }
    } catch (e) {
      noterEchec('analyse', e)
      return { etat: 'echec' }
    } finally {
      setIaAnalyzing(false)
    }
  }

  return {
    isPt, country, countryRecipes,
    projectName, setProjectName,
    query, setQuery, recettesTrouvees,
    availableTrades: metiersPermis ?? ALL_TRADES_LIST, effectiveTrades, selectedTrades, toggleTrade, clearTrades,
    selectedRecipe, editingItem, openParam, closeParam,
    items, saveItem, removeItem, vider,
    profil, changerProfil,
    computing, compute, echec,
    /** Dernier résultat reçu, tant que la liste des ouvrages n'a pas changé. */
    result: calcul?.result ?? null,
    /** Vrai si ce résultat correspond aux ouvrages et aux réglages affichés. */
    aJour: calcul !== null && calcul.items === items && calcul.profil === profil,
    iaText, setIaText, iaAssumptions, iaQuestions, iaAnalyzing, analyzeWithIA,
  }
}

export type EstimationMateriaux = ReturnType<typeof useEstimationMateriaux>
