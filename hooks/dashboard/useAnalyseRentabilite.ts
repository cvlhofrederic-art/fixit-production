'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ProductLine } from '@/lib/devis-types'
import { supabase } from '@/lib/supabase'

// Analyse de rentabilité d'un devis ou d'une facture : ce que la société a dans ses réglages, son équipe et ses charges fixes,
// les personnes du chantier, et l'envoi à /api/devis/analyser-rentabilite. Partagée par la fenêtre du formulaire actuel
// (components/dashboard/btp/RentabiliteDevisModal.tsx) et celle du design final : chacune garde ses textes et sa saisie.

export interface LigneAnalysee {
  description: string
  qty: number
  unit: string
  priceHT: number
  totalHT: number
  matched: boolean
  refPrestation?: string
  refPrixMoyen?: number
  refPrixMin?: number
  refPrixMax?: number
  ecartPct?: number
  verdict?: 'trop_bas' | 'ok' | 'trop_haut'
  matchScore?: number
}

export interface AnalyseResult {
  lignesAnalysees: LigneAnalysee[]
  totaux: {
    caHT: number
    coutMOBrut: number
    coutChargesPatronales: number
    coutMOTotal: number
    chargesFixesProrata: number
    coutTotal: number
    beneficeNet: number
    margePct: number
    heuresTotal: number
    coutHoraireMoyen: number
    chargesPatronalesPct: number
    chargesFixesMensuelles: number
  }
  stats: {
    nbLignes: number
    nbMatched: number
    nbTropBas: number
    nbOk: number
    nbTropHaut: number
    nbNonAnalysees: number
  }
  niveau: 'critique' | 'attention' | 'correct' | 'excellent'
  constat: string
}

export interface Membre {
  id: string
  nom?: string
  prenom?: string
  poste?: string
  type_contrat?: string
  /** Métier et spécialité de sa fiche d'employé. */
  type_compte?: string
  role_perso?: string
  /** Salaire brut d'une heure, avant les charges patronales. */
  cout_horaire?: number
  actif?: boolean
}

export interface ReglagesLus {
  statut_juridique?: string | null
  company_type?: string | null
  charges_patronales_pct?: number | null
  cout_horaire_moyen?: number | null
}

interface ChargeFixe { montant: number; frequence: string }

/** Une personne sans coût horaire dans sa fiche, ou une société sans équipe ni réglage, compte à ce prix. */
export const COUT_HORAIRE_PAR_DEFAUT = 25

/**
 * Ce qu'on sait d'une liste : lue, pas lue (panne, session expirée), fermée à ce compte, ou coupée par le serveur. Seule la
 * première donne les chiffres de la société.
 */
export type EtatDeLecture = 'lue' | 'non lue' | 'ferme' | 'incomplète'

interface Lecture<T> { etat: EtatDeLecture; valeur: T }

interface Donnees {
  settings: Lecture<ReglagesLus | null>
  membres: Lecture<Membre[]>
  charges_fixes: Lecture<ChargeFixe[]>
}
type Table = keyof Donnees

const RIEN_DE_LU: Donnees = {
  settings: { etat: 'non lue', valeur: null }, membres: { etat: 'non lue', valeur: [] }, charges_fixes: { etat: 'non lue', valeur: [] },
}

// Taux de charges patronales par défaut, d'après le statut juridique.
function detectChargesPatronales(statut: string | null | undefined): number {
  if (!statut) return 45
  const s = statut.toLowerCase()
  // Auto-entrepreneur, micro, EI : ~22 % (cotisations sur le chiffre d'affaires) ; SARL, SAS, SASU, EURL, SA : ~45 %.
  return s.includes('auto') || s.includes('micro') || s.includes('ei') || s.includes('entrepreneur individuel') ? 22 : 45
}

function parMois({ montant, frequence }: ChargeFixe): number {
  if (frequence === 'annuel') return montant / 12
  return frequence === 'trimestriel' ? montant / 3 : montant
}

const moyenne = (membres: readonly Membre[]): number => membres.reduce((s, m) => s + (m.cout_horaire || COUT_HORAIRE_PAR_DEFAUT), 0) / membres.length

/** Rien si le serveur refuse : la liste n'est pas lue, elle n'est pas vide. */
async function lireTable<T extends Table>(table: T, headers: HeadersInit): Promise<Partial<Donnees>> {
  const reponse = await fetch(`/api/btp?table=${table}`, { headers })
  if (!reponse.ok) return {}
  const corps = await reponse.json() as Record<string, unknown> & { restreint?: boolean; plafondsAtteints?: Record<string, number> }
  const etat = ((): EtatDeLecture => {
    if (corps.restreint) return 'ferme'
    return corps.plafondsAtteints?.[table] === undefined ? 'lue' : 'incomplète'
  })()
  return { [table]: { etat, valeur: corps[table] ?? RIEN_DE_LU[table].valeur } }
}

const jetonDeSession = async (): Promise<string | undefined> => (await supabase.auth.getSession()).data?.session?.access_token

/** Durée du chantier, et valeurs retenues par la fenêtre ; une valeur absente est laissée au serveur. */
export interface ReglagesDeLAnalyse {
  joursChantier: number
  heuresParJour: number
  coutHoraire?: number
  chargesPatronalesPct?: number
  chargesFixesMensuelles?: number
}

export type ReponseDeLAnalyse =
  | { ok: true; resultat: AnalyseResult }
  | { ok: false; raison: 'vide' | 'personne' | 'session' }
  /** `statut` absent : le serveur n'a pas répondu. */
  | { ok: false; raison: 'envoi'; statut?: number; message?: string }

interface EntreeDeLAnalyse {
  items: ProductLine[]
  corpsMetier?: string
  /** Rien ne se lit tant que la fenêtre n'est pas ouverte. */
  ouverte?: boolean
  /** Réglages vus avec le pays de la société ; sans cela, ceux de la base tels quels. */
  corriger?: (reglages: ReglagesLus | null) => ReglagesLus | null
}

export function useAnalyseRentabilite({ items, corpsMetier, ouverte = true, corriger }: EntreeDeLAnalyse) {
  const [donnees, setDonnees] = useState<Donnees>(RIEN_DE_LU)
  const [lecture, setLecture] = useState<'première' | 'nouvelle' | 'faite'>('première')
  const [echecLecture, setEchecLecture] = useState<'session' | 'panne' | null>(null)
  const [essai, setEssai] = useState(0)
  // Qui n'est pas du chantier, et non qui en est : toute l'équipe est cochée au départ, une personne arrivée depuis aussi.
  const [decoches, setDecoches] = useState<ReadonlySet<string>>(new Set())
  const [loading, setLoading] = useState(false)
  const [analyse, setAnalyse] = useState<{ corps: string; resultat: AnalyseResult } | null>(null)

  useEffect(() => {
    if (!ouverte) return
    let cancelled = false
    async function lire() {
      try {
        const token = await jetonDeSession()
        const headers = { Authorization: `Bearer ${token}` }
        const lues = token ? await Promise.all([lireTable('settings', headers), lireTable('membres', headers), lireTable('charges_fixes', headers)]) : []
        if (cancelled) return
        // Une liste déjà lue, que le serveur refuse cette fois, garde ses valeurs.
        setDonnees((avant) => Object.assign({}, avant, ...lues))
        setEchecLecture(token ? null : 'session')
      } catch (e) {
        console.error('[RentaDevis] bootstrap error', e)
        if (!cancelled) setEchecLecture('panne')
      }
      if (!cancelled) setLecture('faite')
    }
    void lire()
    return () => { cancelled = true }
  }, [ouverte, essai])

  const relire = useCallback(() => {
    setLecture('nouvelle')
    setEssai((n) => n + 1)
  }, [])

  const reglagesLus = donnees.settings.valeur
  const settings = useMemo(() => (corriger ? corriger(reglagesLus) : reglagesLus), [corriger, reglagesLus])
  const statutJuridique = settings?.statut_juridique || settings?.company_type || null
  const chargesPatronalesAuto = settings?.charges_patronales_pct ?? detectChargesPatronales(statutJuridique)
  const membres = useMemo(() => donnees.membres.valeur.filter((m) => m.actif !== false), [donnees.membres.valeur])
  const chargesFixesMensuelles = Math.round(donnees.charges_fixes.valeur.reduce((somme, charge) => somme + parMois(charge), 0))

  const selectedMembreIds = useMemo(() => new Set(membres.map((m) => m.id).filter((id) => !decoches.has(id))), [membres, decoches])
  /** Moyenne des personnes cochées ; sans personne, celle de l'équipe, le réglage de la société, puis la valeur par défaut. */
  const coutHoraireSelected = useMemo(() => {
    const selected = membres.filter((m) => selectedMembreIds.has(m.id))
    if (selected.length > 0) return moyenne(selected)
    if (membres.length > 0) return Math.round(moyenne(membres) * 10) / 10
    return settings?.cout_horaire_moyen || COUT_HORAIRE_PAR_DEFAUT
  }, [membres, selectedMembreIds, settings])

  function toggleMembre(id: string) {
    setDecoches((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  function corpsDe({ joursChantier, heuresParJour, coutHoraire, chargesPatronalesPct, chargesFixesMensuelles: fixes }: ReglagesDeLAnalyse): string {
    return JSON.stringify({
      items: items.map((i) => ({ description: i.description, qty: i.qty, unit: i.unit, priceHT: i.priceHT, totalHT: i.totalHT })),
      nbPersonnes: selectedMembreIds.size > 0 ? selectedMembreIds.size : 1,
      joursChantier,
      heuresParJour,
      corpsMetier: corpsMetier || undefined,
      coutHoraireOverride: coutHoraire === undefined ? undefined : Math.round(coutHoraire * 100) / 100,
      chargesPatronalesPctOverride: chargesPatronalesPct,
      chargesFixesMensuellesOverride: fixes,
    })
  }

  async function analyser(reglages: ReglagesDeLAnalyse): Promise<ReponseDeLAnalyse> {
    if (!items.length) return { ok: false, raison: 'vide' }
    if (membres.length > 0 && selectedMembreIds.size === 0) return { ok: false, raison: 'personne' }
    setLoading(true)
    let statut: number | undefined
    try {
      const token = await jetonDeSession()
      if (!token) return { ok: false, raison: 'session' }
      const body = corpsDe(reglages)
      const res = await fetch('/api/devis/analyser-rentabilite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body,
      })
      statut = res.status
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        throw new Error(j.error || `HTTP ${res.status}`)
      }
      const resultat = (await res.json()) as AnalyseResult
      setAnalyse({ corps: body, resultat })
      return { ok: true, resultat }
    } catch (err) {
      return { ok: false, raison: 'envoi', statut, message: err instanceof Error ? err.message : undefined }
    } finally {
      setLoading(false)
    }
  }

  return {
    // Lecture
    /** Première lecture en cours : rien à montrer encore. */
    enLecture: lecture === 'première',
    enRelecture: lecture === 'nouvelle',
    echecLecture, relire,
    etats: { settings: donnees.settings.etat, membres: donnees.membres.etat, charges_fixes: donnees.charges_fixes.etat },
    /** Réglages enregistrés par la société ; rien si elle n'en a pas, ou s'ils ne sont pas lus. */
    reglagesLus,
    statutJuridique, chargesPatronalesAuto, membres, chargesFixesMensuelles,
    // Personnes du chantier
    selectedMembreIds, toggleMembre, coutHoraireSelected,
    // Analyse
    loading, analyser, result: analyse?.resultat ?? null,
    /** Le résultat affiché répond-il encore à ces choix, à cette équipe et à ces lignes ? */
    estAJour: (reglages: ReglagesDeLAnalyse) => analyse !== null && analyse.corps === corpsDe(reglages),
  }
}

export type AnalyseRentabilite = ReturnType<typeof useAnalyseRentabilite>
