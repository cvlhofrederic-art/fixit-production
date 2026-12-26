'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import {
  bilanDesChantiers, chiffrerLesChantiers, coutMensuelDuGerant, postesDuChantier, simulerChantier, totalMensuelDesAnciensFrais, totalMensuelDesCharges,
  type ChargeFixe, type LigneRentabilite, type MembreCompta,
} from '@/lib/btp/compta-btp'
import { avecLesContasDeLObra } from '@/lib/btp/contas-obra'
import type { DepenseObra } from '@/lib/btp/rentabilite-obra'
import { signalerChargementImpossible, signalerEcritureRefusee, signalerPlafondsAtteints, type BTPSettings } from '@/lib/hooks/use-btp-data'
import { supabase } from '@/lib/supabase'

const ECHEC_FRAIS_FIXE = 'Le frais fixe n\'a pas été enregistré. Réessayez dans un instant.'
const SUPPRESSION_FRAIS_FIXE_IMPOSSIBLE = 'Le frais fixe n\'a pas été supprimé. Réessayez dans un instant.'
const ID_DU_MESSAGE = 'btp-ecriture-charges_fixes'

async function entetes(autres: Record<string, string> = {}): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession()
  const jeton = data?.session?.access_token
  return jeton ? { ...autres, Authorization: `Bearer ${jeton}` } : autres
}

const lire = async (table: string): Promise<Response> => fetch(`/api/btp?table=${table}`, { headers: await entetes() })

const ecrireUneCharge = async (corps: Record<string, unknown>): Promise<Response> => fetch('/api/btp', {
  method: 'POST',
  headers: await entetes({ 'Content-Type': 'application/json' }),
  body: JSON.stringify({ table: 'charges_fixes', ...corps }),
})

/** Lignes de la vue de rentabilité, telles que la base les rend, sans les contas d'obra. */
export interface VueRentabilite {
  lignes: LigneRentabilite[]
  /** Le compte n'a pas le droit de les voir : la liste vide ne dit rien des chantiers. */
  restreinte: boolean
  /** Le serveur s'est arrêté aux 100 premiers chantiers. */
  coupee: boolean
}

async function lireLaVue(): Promise<VueRentabilite | null> {
  try {
    const reponse = await lire('rentabilite')
    if (!reponse.ok) throw new Error(`HTTP ${reponse.status}`)
    const corps = await reponse.json()
    if (!Array.isArray(corps.rentabilite)) throw new TypeError('réponse sans liste')
    signalerPlafondsAtteints(corps)
    const lignes: LigneRentabilite[] = corps.rentabilite
    return { lignes, restreinte: corps.restreint === true && lignes.length === 0, coupee: typeof corps.plafondsAtteints?.rentabilite === 'number' }
  } catch (err) {
    console.warn('[btp] rentabilité des chantiers non chargée :', err)
    signalerChargementImpossible()
    return null
  }
}

/**
 * Vue de rentabilité pour le design final : `null` tant qu'elle n'est pas lue, `enLecture` pendant qu'on l'attend. Un échec
 * est annoncé, garde ce qui était lu, et se rattrape par `relire`.
 */
export function useVueRentabilite(): { vue: VueRentabilite | null; enLecture: boolean; relire: () => Promise<void> } {
  const [vue, setVue] = useState<VueRentabilite | null>(null)
  const [enLecture, setEnLecture] = useState(true)
  const recevoir = useCallback((lue: VueRentabilite | null) => {
    if (lue) setVue(lue)
    setEnLecture(false)
  }, [])
  useEffect(() => {
    let abandonne = false
    void lireLaVue().then((lue) => { if (!abandonne) recevoir(lue) })
    return () => { abandonne = true }
  }, [recevoir])
  const relire = useCallback(async () => {
    setEnLecture(true)
    recevoir(await lireLaVue())
  }, [recevoir])
  return { vue, enLecture, relire }
}

/** Jours de retard et ouvriers en plus essayés sur un chantier ; rien n'est enregistré. */
export function useSimulateurDeChantier(
  chantier: { benefice: number; ca: number; perteParJour: number; joursPointes: number } | null,
  reglages: Pick<BTPSettings, 'cout_horaire_ouvrier' | 'charges_patronales_pct'>,
) {
  const [jours, setJours] = useState(0)
  const [ouvriers, setOuvriers] = useState(0)
  return { jours, setJours, ouvriers, setOuvriers, resultat: chantier && simulerChantier(chantier, { jours, ouvriers }, reglages) }
}

/**
 * Comptabilité intelligente du BTP, écran d'avant le design final : ses quatre listes lues ensemble, ses totaux, son
 * simulateur, l'ajout et la suppression d'un frais fixe. Les réglages viennent de l'écran, qui les lit selon la fiche.
 */
export function useComptaBtp(settings: BTPSettings) {
  const [vue, setVue] = useState<LigneRentabilite[]>([])
  const [loading, setLoading] = useState(true)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [chargesFixes, setChargesFixes] = useState<ChargeFixe[]>([])
  const [membres, setMembres] = useState<MembreCompta[]>([])
  // Dépenses des obras (29/11/2026) : la vue de rentabilité ne sépare que les matériaux ; gasolina et portagens se
  // comptent ici, obra par obra, depuis les dépenses rattachées (chantier_id).
  const [depenses, setDepenses] = useState<DepenseObra[]>([])
  /** Liste des dépenses lue (et visible pour ce compte) : sinon gasolina et portagens sont inconnues, pas nulles. */
  const [depensesLues, setDepensesLues] = useState(false)
  /**
   * Rentabilité par obra avec les contas qui lui sont rattachées (06/12/2026, lib/btp/contas-obra.ts) : la vue SQL ne
   * lit que les dépenses saisies, la lecture des dépenses rend aussi les contas d'obra. Dépenses non lues : la vue seule.
   */
  const data = useMemo(
    () => (depensesLues ? vue.map(d => avecLesContasDeLObra(d, depenses)) : vue),
    [vue, depenses, depensesLues],
  )

  useEffect(() => {
    async function load() {
      try {
        const [rentaRes, membresRes, chargesRes, depensesRes] = await Promise.all(['rentabilite', 'membres', 'charges_fixes', 'depenses'].map(lire))
        if (rentaRes.ok) {
          const j = await rentaRes.json()
          setVue(j.rentabilite || [])
          signalerPlafondsAtteints(j) // au-delà de 100 chantiers, la rentabilité affichée est incomplète : on le dit
        }
        if (membresRes.ok) {
          const j = await membresRes.json()
          setMembres(j.membres || [])
          signalerPlafondsAtteints(j)
        }
        if (chargesRes.ok) {
          const j = await chargesRes.json()
          setChargesFixes(j.charges_fixes || [])
        }
        if (depensesRes.ok) {
          const j = await depensesRes.json()
          setDepenses(j.depenses || [])
          // Liste vide et restreinte : le compte ne voit pas les dépenses (droit), ce n'est pas « aucune dépense ».
          setDepensesLues(j.restreint !== true || (j.depenses?.length ?? 0) > 0)
          signalerPlafondsAtteints(j) // au-delà de 500 dépenses, gasolina et portagens des vieilles obras manquent : on le dit
        }
        // Une liste non chargée s'afficherait vide comme si elle l'était : on le dit.
        if (!rentaRes.ok || !membresRes.ok || !chargesRes.ok || !depensesRes.ok) signalerChargementImpossible()
      } catch (err) {
        console.warn('[btp] compta BTP non chargée :', err)
        signalerChargementImpossible()
      }
      setLoading(false)
    }
    void load()
  }, [])

  const selected = useMemo(() => data.find(d => d.chantier_id === selectedId) || null, [data, selectedId])
  const postesDe = useCallback((d: LigneRentabilite) => postesDuChantier(d, depensesLues ? depenses : null), [depenses, depensesLues])

  // ── Calculs globaux ───────────────────────────────────────────────────────
  const fraisFixes = useMemo(() => totalMensuelDesAnciensFrais(settings.frais_fixes_mensuels), [settings.frais_fixes_mensuels])
  const totalFixesMensuel = useMemo(() => totalMensuelDesCharges(chargesFixes), [chargesFixes])
  const salairePatronCharge = useMemo(() => coutMensuelDuGerant(settings), [settings])
  const coutFixeMensuel = fraisFixes + salairePatronCharge + (settings.amortissements_mensuels || 0)
  const chantierProfits = useMemo(() => chiffrerLesChantiers(data), [data])
  const totals = useMemo(
    () => bilanDesChantiers({ lignes: data, chantiers: chantierProfits, fraisFixes, gerant: salairePatronCharge, reglages: settings }),
    [data, chantierProfits, fraisFixes, salairePatronCharge, settings],
  )
  const simulateur = useSimulateurDeChantier(selected && {
    benefice: selected.benefice_net, ca: selected.ca_reel, perteParJour: selected.perte_par_jour_retard, joursPointes: selected.nb_jours_pointes,
  }, settings)

  // ── Frais fixes ───────────────────────────────────────────────────────────
  const fetchChargesFixes = async () => {
    try {
      const res = await lire('charges_fixes')
      if (res.ok) {
        const j = await res.json()
        setChargesFixes(j.charges_fixes || [])
      } else {
        signalerChargementImpossible()
      }
    } catch (err) {
      console.warn('[btp] frais fixes non rechargés :', err)
      signalerChargementImpossible()
    }
  }

  /** Ajoute un frais fixe : true s'il est enregistré. Sinon (refus du serveur, coupure réseau) le formulaire garde la saisie. */
  const addChargeFix = async (label: string, montant: number, frequence: string, categorie: string): Promise<boolean> => {
    if (!label || !montant) return false
    try {
      const res = await ecrireUneCharge({ action: 'insert', data: { label, montant, frequence, categorie } })
      // Frais refusé par le serveur (montant négatif…) : la raison s'affiche au lieu d'un échec silencieux.
      if (!res.ok) await signalerEcritureRefusee(res, ECHEC_FRAIS_FIXE, ID_DU_MESSAGE)
      await fetchChargesFixes()
      return res.ok
    } catch (err) {
      console.error('[btp] frais fixe non enregistré :', err)
      toast.error(ECHEC_FRAIS_FIXE, { id: ID_DU_MESSAGE })
      return false
    }
  }

  const removeChargeFix = async (id: string) => {
    try {
      const res = await ecrireUneCharge({ action: 'delete', id })
      // Suppression refusée : le frais reste affiché (il est toujours en base) et la raison s'affiche.
      if (!res.ok) {
        await signalerEcritureRefusee(res, SUPPRESSION_FRAIS_FIXE_IMPOSSIBLE, ID_DU_MESSAGE)
        return
      }
      setChargesFixes(prev => prev.filter(c => c.id !== id))
    } catch (err) {
      console.error('[btp] frais fixe non supprimé :', err)
      toast.error(SUPPRESSION_FRAIS_FIXE_IMPOSSIBLE, { id: ID_DU_MESSAGE })
    }
  }

  return {
    data, loading, membres, chargesFixes, selected, selectedId, setSelectedId, postesDe, simulateur,
    fraisFixes, totalFixesMensuel, salairePatronCharge, coutFixeMensuel, chantierProfits, totals, addChargeFix, removeChargeFix,
  }
}
