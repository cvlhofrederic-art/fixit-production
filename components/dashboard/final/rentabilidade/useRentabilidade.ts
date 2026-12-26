import { useCallback, useEffect, useMemo, useState } from 'react'
import { useRefTaux } from '@/hooks/dashboard/useRentabiliteChantiers'
import { estLue } from '@/hooks/dashboard/usePainelBtp'
import type { FacturePainel } from '@/lib/btp/painel'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { useBTPData, useBTPSettings } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import { profilFiscal } from '@/lib/rentabilite/apres-impot'
import { chargesFixesDuMois, type CoutsHoraires } from '@/lib/rentabilite/chantiers'
import type { EntreeEcran } from '../commun/EcranFinal'
import { donneeOuManque, estManque, type Manque } from '../commun/manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useObrasDecrites } from '../commun/useObrasDecrites'
import {
  facturesARattacher, lignesDeRentabilite, totauxDe,
  type DepenseLue, type EmployeLu, type LigneRentabilite, type PointageLu, type SituationLue, type Totaux, type VueLue,
} from './lignes'

export type EntreeRentabilidade = EntreeEcran & Omit<EntreeFacturation, 'artisan'>

/** Heures de tous les chantiers par la vue de la base : elle les additionne toutes, là où la liste des pointages s'arrête à un maximum. */
function useVueDesHeures(utile: boolean) {
  const [lecture, setLecture] = useState<{ lignes: VueLue[] | null; repondu: boolean }>({ lignes: null, repondu: false })
  const lire = useCallback(async () => {
    try {
      const reponse = await fetchAuthentifie('/api/btp?table=rentabilite')
      if (!reponse.ok) throw new Error(`statut ${reponse.status}`)
      const { rentabilite } = await reponse.json() as { rentabilite?: unknown }
      if (!Array.isArray(rentabilite)) throw new TypeError('réponse sans liste')
      return rentabilite.filter((ligne): ligne is VueLue => ligne !== null && typeof ligne === 'object')
    } catch (erreur) {
      console.warn('[rentabilité] heures par chantier non lues, main-d\'œuvre partielle :', erreur)
      return null
    }
  }, [])
  const relire = useCallback(async () => setLecture({ lignes: await lire(), repondu: true }), [lire])
  useEffect(() => {
    if (!utile) return
    let abandonne = false
    void lire().then((lignes) => { if (!abandonne) setLecture({ lignes, repondu: true }) })
    return () => { abandonne = true }
  }, [utile, lire])
  return { vue: lecture.lignes, repondu: !utile || lecture.repondu, relire }
}

const AUCUNE_VUE: readonly VueLue[] = []

/** Listes de la société dont dépend le bénéfice d'un chantier. Un échec se dit sur l'écran, à la place de chaque chiffre. */
function useListes({ artisan, droits }: Pick<EntreeEcran, 'artisan' | 'droits'>) {
  const compte = artisan.user_id || artisan.id
  const options = { artisanId: compte, userId: compte, orgRole: 'pro_societe', autoImport: false, annoncerEchecs: false } as const
  const employes = useBTPData<EmployeLu>({ table: 'membres', ...options })
  const pointages = useBTPData<PointageLu>({ table: 'pointages', ...options })
  const depenses = useBTPData<DepenseLue>({ table: 'depenses', ...options })
  const situations = useBTPData<SituationLue>({ table: 'situations', ...options })
  const charges = useBTPData<unknown>({ table: 'charges_fixes', ...options })
  const heuresCoupees = droits.modifie('pointage') && pointages.coupee
  const { vue, repondu, relire: relireLaVue } = useVueDesHeures(heuresCoupees && droits.modifie('rentabilite'))
  const lectures = [employes, pointages, depenses, situations, charges]
  const chargesDuMois = useMemo(() => chargesFixesDuMois(charges.items), [charges.items])

  const { modifie } = droits
  return {
    enLecture: lectures.some(({ loading }) => loading) || !repondu,
    relire: () => Promise.all([...lectures.filter((lecture) => !estLue(lecture)).map(({ refresh }) => refresh()), ...(heuresCoupees && !vue ? [relireLaVue()] : [])]),
    employes: donneeOuManque(modifie('equipes'), estLue(employes), employes.items, employes.coupee),
    pointages: donneeOuManque(modifie('pointage'), estLue(pointages), pointages.items),
    pointagesCoupes: pointages.coupee,
    vue: donneeOuManque(modifie('rentabilite'), vue !== null, vue ?? AUCUNE_VUE),
    depenses: donneeOuManque(modifie('compta_btp'), estLue(depenses), depenses.items),
    depensesCoupees: depenses.coupee,
    situations: donneeOuManque(modifie('situations'), estLue(situations), situations.items, situations.coupee),
    chargesDuMois: donneeOuManque(modifie('comptabilite'), estLue(charges), chargesDuMois),
  }
}

export interface Rentabilidade {
  /** Tout est lu, ou le serveur tarde trop : l'écran s'affiche, ce qui manque se dit. */
  pret: boolean
  /** Les chantiers de la société, ou pourquoi ils manquent : sans eux, l'écran n'a rien à montrer. */
  chantiers: number | Manque
  chantiersCoupes: boolean
  lignes: readonly LigneRentabilite[]
  totaux: Totaux
  aRattacher: number
  /** Objectif de marge réglé dans la Comptabilité IA ; null s'il n'y en a pas. */
  objectif: number | null
  /** La liste des documents vient de ce navigateur : la base ne répond pas. */
  surLaCopie: boolean
  /** Pays de la société : c'est lui qui dit l'impôt. */
  pays: 'FR' | 'PT'
  /** Lit de nouveau ce qui n'est pas arrivé. */
  relire: () => void
}

/** Comptes de chaque chantier de la société, d'après ses vraies données. Rien ne s'écrit ici. */
export function useRentabilidade(entree: EntreeRentabilidade, coutsHoraires: CoutsHoraires): Rentabilidade {
  const { artisan, droits, documents: tous } = entree
  const isPt = useLocale() === 'pt'
  const patienceEpuisee = usePatienceEpuisee()
  const documents = useMemo(() => (tous as unknown as Array<FacturePainel | null>).filter((document) => document !== null), [tous])
  const { lues, repondu, surLaCopie } = useFacturation(entree, patienceEpuisee)
  const obras = useObrasDecrites({ artisan, droits, documents })
  const listes = useListes({ artisan, droits })
  const { settings, loading: reglagesEnLecture, error: reglagesEnEchec, refresh: relireLesReglages } = useBTPSettings(artisan)
  const refTaux = useRefTaux()
  const pays = paysDeLaSociete(artisan, isPt)

  const { aujourdhui, toutesLesObras } = obras
  const chantiersCoupes = toutesLesObras === 'incomplète'
  const chantiers = useMemo(() => [...obras.chantiers.values()], [obras.chantiers])
  const reglagesLus = !reglagesEnLecture && !reglagesEnEchec
  const objectif = reglagesLus && settings.objectif_marge_pct > 0 ? settings.objectif_marge_pct : null
  const facturesLues = donneeOuManque(droits.ouvre('factures'), lues, documents)
  const { employes, pointages, pointagesCoupes, vue, depenses, depensesCoupees, situations, chargesDuMois } = listes

  const lignes = useMemo(() => lignesDeRentabilite({
    chantiers, chantiersCoupes, documents: facturesLues, situations, employes, vue, chargesDuMois, objectif, coutsHoraires, pays, aujourdhui,
    depenses: estManque(depenses) ? depenses : { lignes: depenses, coupee: depensesCoupees },
    pointages: estManque(pointages) ? pointages : { lignes: pointages, coupee: pointagesCoupes },
    fiscalite: donneeOuManque(true, reglagesLus && refTaux.length > 0, { profil: profilFiscal(settings, pays), refTaux }),
  }), [
    chantiers, chantiersCoupes, facturesLues, situations, employes, vue, chargesDuMois, objectif, coutsHoraires, pays, aujourdhui,
    depenses, depensesCoupees, pointages, pointagesCoupes, reglagesLus, refTaux, settings,
  ])
  const totaux = useMemo(() => totauxDe(lignes, chantiersCoupes), [lignes, chantiersCoupes])
  const aRattacher = useMemo(() => facturesARattacher({ chantiers, chantiersCoupes, documents: facturesLues }), [chantiers, chantiersCoupes, facturesLues])

  const relire = () => {
    void obras.relire()
    void listes.relire()
    if (reglagesEnEchec) void relireLesReglages()
    if (!lues) entree.relireDocuments()
  }
  return {
    pret: patienceEpuisee || (repondu && !obras.enLecture && !listes.enLecture && !reglagesEnLecture),
    chantiers: estManque(toutesLesObras) && !chantiersCoupes ? toutesLesObras : chantiers.length,
    chantiersCoupes, lignes, totaux, aRattacher, objectif, surLaCopie, pays, relire,
  }
}
