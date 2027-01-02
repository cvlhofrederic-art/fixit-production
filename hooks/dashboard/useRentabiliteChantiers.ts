'use client'

import { useEffect, useMemo, useState } from 'react'
import type { PaysObra } from '@/lib/btp/jours-feries'
import { documentsPourSynthese } from '@/lib/documents/liste-effective'
import { signalerPlafondsAtteints, useBTPSettings } from '@/lib/hooks/use-btp-data'
import { partDesChargesFixes, profilFiscal, resultatDuMoteur } from '@/lib/rentabilite/apres-impot'
import { caParChantier } from '@/lib/rentabilite/ca-chantier'
import {
  COUTS_HORAIRES_PAR_DEFAUT, chargesFixesDuMois, comptesDesChantiers, simulationSansChargesFixes, totauxDesChantiers,
  type Chantier, type ChantierFinancials, type CoutsHoraires, type Expense, type Membre, type Pointage, type Simulation, type Situation,
  type TotauxDesChantiers,
} from '@/lib/rentabilite/chantiers'
import { periodesFraisStructure, tauxFraisStructure } from '@/lib/rentabilite/periode-frais-structure'
import { loadRefTaux } from '@/lib/rentabilite/ref-taux'
import type { RefTaux, ResultatRentabilite } from '@/lib/rentabilite/types'
import type { Artisan } from '@/lib/types'

export interface SavedDoc {
  id: string; type: string; clientName?: string; totalTTC?: number; totalHT?: number
  status?: string; created_at?: string; chantier?: string
  /** Numéro de série ; sa présence distingue un document émis d'un brouillon (lib/documents/liste-effective.ts). */
  docNumber?: string
}

export interface EntreeRentabiliteChantiers {
  artisan: Artisan
  orgRole?: string
  /**
   * Devis et factures du tableau de bord. Pour un salarié invité d'une société, ce sont ceux de la SOCIÉTÉ, lus par
   * le serveur ; son propre stockage ne contient que ses brouillons.
   *
   * Jusqu'au 26/11/2026 cette prop ne changeait AUCUN chiffre : son consommateur retenait un document sur
   * `d.type === 'facture'` quand la mise en forme ne pose que `docType`, et sur `d.status === 'signé'` accentué,
   * qui n'est aucun statut réel. Le CA d'un chantier ne venait donc que des situations de travaux et du budget.
   * Le calcul vit maintenant dans `lib/rentabilite/ca-chantier.ts`, avec son banc et ses deux choix de fond
   * (factures seules, et un document imputé à un seul chantier ou à aucun).
   */
  savedDocuments?: readonly SavedDoc[]
  paysSociete: PaysObra
}

export interface RentabiliteChantiers {
  /** Tous les chantiers lus, annulés compris. */
  chantiers: Chantier[]
  /** Comptes des chantiers non annulés, sans charges fixes, le plus grand bénéfice d'abord. */
  financials: ChantierFinancials[]
  totals: TotauxDesChantiers
  /** Résultat du moteur (charges fixes, charges sociales, impôt), par chantier : vide tant que les taux ne sont pas lus. */
  resultats: Record<string, ResultatRentabilite>
  /** Charges fixes en % du CA que porte ce chantier ; 0 sans charges. */
  tauxFixesDe: (chantierId: string) => number
  coutsHoraires: CoutsHoraires
  saveCoutsHoraires: (couts: CoutsHoraires) => void
  selected: ChantierFinancials | null
  selectedId: string | null
  /** Ouvre un chantier, ou revient à la liste (null) ; `resetSim` remet le simulateur à zéro. */
  setSelectedId: (id: string | null) => void
  simJoursExtra: number
  setSimJoursExtra: (jours: number) => void
  simOuvriersExtra: number
  setSimOuvriersExtra: (ouvriers: number) => void
  simCoutExtra: number
  setSimCoutExtra: (surcout: number) => void
  resetSim: () => void
  simulated: Simulation | null
}

/** Date du jour (AAAA-MM-JJ) à l'heure du navigateur : l'UTC donnait encore la veille entre minuit et 1 h ou 2 h. */
function today(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Clé du navigateur où chaque compte garde ses coûts horaires. */
export const cleCoutsHoraires = (artisanId: string | undefined): string => `fixit_couts_horaires_${artisanId}`

/** Taux d'impôt et de charges sociales de la base ; vide tant qu'ils ne sont pas lus. */
export function useRefTaux(): RefTaux[] {
  const [refTaux, setRefTaux] = useState<RefTaux[]>([])
  useEffect(() => {
    loadRefTaux().then(setRefTaux).catch(console.error)
  }, [])
  return refTaux
}

// Charges fixes de la société (onglet « Frais fixes » de la Comptabilité IA), ramenées au mois. Jusqu'au 29/11/2026
// cette lecture partait sans jeton (la route répondait 401) et prenait la réponse pour un tableau alors que la route
// renvoie { charges_fixes: [...] } : la quote-part n'entrait jamais dans le moteur. La ligne « Charges fixes »
// (« Encargos fixos ») restait à 0 et le bénéfice du moteur (« Ce chantier t'a rapporté », « Esta obra rendeu-lhe ») était
// surévalué de la quote-part, moins l'impôt qu'elle fait économiser.
async function lireChargesFixes(): Promise<number> {
  try {
    const { supabase } = await import('@/lib/supabase')
    const { data: sess } = await supabase.auth.getSession()
    const authH: Record<string, string> = sess?.session?.access_token ? { Authorization: `Bearer ${sess.session.access_token}` } : {}
    const res = await fetch('/api/btp?table=charges_fixes', { headers: authH })
    if (!res.ok) {
      console.warn(`[rentabilite] charges fixes non lues (HTTP ${res.status}) : quote-part comptée à 0`)
      return 0
    }
    const corps = (await res.json()) as { charges_fixes?: unknown } | null
    if (!Array.isArray(corps?.charges_fixes)) {
      console.warn('[rentabilite] réponse des charges fixes sans liste charges_fixes : quote-part comptée à 0')
      return 0
    }
    return chargesFixesDuMois(corps.charges_fixes)
  } catch (error_) {
    console.warn('[rentabilite] lecture des charges fixes impossible : quote-part comptée à 0', error_)
    return 0
  }
}

/**
 * Charges fixes du mois ; null tant que leur lecture n'a pas répondu : le moteur attend, pour ne pas montrer un instant
 * un bénéfice calculé sans elles. Une lecture ratée compte 0 (avertissement en console).
 */
function useChargesFixesOuZero(): number | null {
  const [chargesFixesMensuel, setChargesFixesMensuel] = useState<number | null>(null)
  useEffect(() => {
    let demonte = false
    void lireChargesFixes().then((mensuel) => { if (!demonte) setChargesFixesMensuel(mensuel) })
    return () => { demonte = true }
  }, [])
  return chargesFixesMensuel
}

/** Coûts horaires de l'écran d'avant le design final : chaque frappe s'enregistre. */
function useCoutsHorairesALaFrappe(artisanId: string | undefined) {
  const [coutsHoraires, setCoutsHoraires] = useState<CoutsHoraires>(() => {
    try {
      const saved = localStorage.getItem(cleCoutsHoraires(artisanId))
      return saved ? JSON.parse(saved) : { ...COUTS_HORAIRES_PAR_DEFAUT }
    } catch { return { ...COUTS_HORAIRES_PAR_DEFAUT } }
  })
  const saveCoutsHoraires = (c: CoutsHoraires) => {
    setCoutsHoraires(c)
    localStorage.setItem(cleCoutsHoraires(artisanId), JSON.stringify(c))
  }
  return { coutsHoraires, saveCoutsHoraires }
}

/** Lignes de travaux d'une situation : `travaux`, ou `lignes` sous son ancien nom. */
function travauxDe({ travaux, lignes }: Record<string, unknown>) {
  if (Array.isArray(travaux)) return travaux
  if (!lignes) return []
  return (lignes as Record<string, unknown>[]).map((ligne) => ({
    poste: ligne.poste || '', quantite: Number(ligne.quantite) || 0, unite: ligne.unite || '',
    prixUnit: Number(ligne.prix_unit || ligne.prixUnit) || 0, avancement: Number(ligne.avancement) || 0,
  }))
}

/** Corps d'une réponse ; null si la route refuse. */
const corpsDe = async (reponse: Response) => (reponse.ok ? reponse.json() : null)

/** Les cinq listes du serveur ; une liste vide ou refusée laisse la place à celle, ancienne, de ce navigateur. */
function useListesDesChantiers(artisan: Artisan) {
  const [chantiers, setChantiers] = useState<Chantier[]>([])
  const [pointages, setPointages] = useState<Pointage[]>([])
  const [membres, setMembres] = useState<Membre[]>([])
  const [expenses, setExpenses] = useState<Expense[]>([])
  const [situations, setSituations] = useState<Situation[]>([])

  useEffect(() => {
    if (!artisan?.id) return
    const load = (key: string) => {
      try { return JSON.parse(localStorage.getItem(key) || '[]') } catch { return [] }
    }
    async function fetchData() {
      try {
        const { supabase } = await import('@/lib/supabase')
        const { data: sess } = await supabase.auth.getSession()
        const authH: Record<string, string> = sess?.session?.access_token ? { Authorization: `Bearer ${sess.session.access_token}` } : {}
        const [chRes, mbRes, dpRes, ptRes, sitRes] = await Promise.all([
          fetch('/api/btp?table=chantiers', { headers: authH }),
          fetch('/api/btp?table=membres', { headers: authH }),
          fetch('/api/btp?table=depenses', { headers: authH }),
          fetch('/api/btp?table=pointages', { headers: authH }),
          fetch('/api/btp?table=situations', { headers: authH }),
        ])
        const ch = await corpsDe(chRes)
        const mb = await corpsDe(mbRes)
        const dp = await corpsDe(dpRes)
        const pt = await corpsDe(ptRes)
        const sit = await corpsDe(sitRes)
        // Liste coupée par la route (au-delà de 500 pointages, 200 chantiers…) : la rentabilité est incomplète, on le dit.
        for (const reponse of [ch, mb, dp, pt, sit]) signalerPlafondsAtteints(reponse)
        if (ch?.chantiers?.length) setChantiers(ch.chantiers.map((c: Record<string, unknown>) => ({
          id: c.id, titre: c.titre || c.title || '', client: c.client || '',
          adresse: c.adresse || c.address || '', dateDebut: c.date_debut || c.dateDebut || '',
          dateFin: c.date_fin || c.dateFin || '', budget: String((c.budget as string | number | null) || '0'),
          statut: c.statut || c.status || 'En cours', description: c.description || '',
          equipe: c.equipe || '', createdAt: c.created_at || '',
          codePostal: c.code_postal || c.codePostal || '', joursTravail: c.jours_travail ?? c.joursTravail,
        })))
        else setChantiers(load(`fixit_chantiers_${artisan.id}`))
        if (mb?.membres?.length) setMembres(mb.membres.map((m: Record<string, unknown>) => ({
          id: m.id, prenom: m.prenom || '', nom: m.nom || '', telephone: m.telephone || '',
          email: m.email || '', typeCompte: m.type_compte || m.typeCompte || 'ouvrier',
          rolePerso: m.role_perso || m.rolePerso || '', equipeId: m.equipe_id || '', createdAt: m.created_at || '',
        })))
        else setMembres(load(`fixit_membres_${artisan.id}`))
        if (dp?.depenses?.length) setExpenses(dp.depenses.map((d: Record<string, unknown>) => ({
          id: d.id, label: d.label || '', amount: d.amount || 0, category: d.category || '',
          date: d.date || '', notes: d.notes || '', chantier_id: d.chantier_id || '', chantierId: d.chantier_id || '',
        })))
        else setExpenses(load(`fixit_expenses_${artisan.id}`))
        if (pt?.pointages?.length) setPointages(pt.pointages.map((p: Record<string, unknown>) => ({
          id: p.id, employe: p.employe || '', poste: p.poste || '', chantier: p.chantier || '',
          chantier_id: p.chantier_id || '',
          date: p.date || '', heureArrivee: p.heure_arrivee || '', heureDepart: p.heure_depart || '',
          pauseMinutes: p.pause_minutes || 0, heuresTravaillees: p.heures_travaillees || 0, notes: p.notes || '',
        })))
        else setPointages(load(`pointage_${artisan.id}`))
        if (sit?.situations?.length) setSituations(sit.situations.map((s: Record<string, unknown>) => ({
          id: s.id, chantier: s.chantier || '', chantier_id: s.chantier_id || '',
          client: s.client || '', numero: s.numero || 0, date: s.date || '',
          montantMarche: s.montant_marche || s.montantMarche || 0,
          travaux: travauxDe(s),
          statut: s.statut || '',
        })))
        else setSituations(load(`situations_${artisan.id}`))
      } catch {
        setChantiers(load(`fixit_chantiers_${artisan.id}`))
        setPointages(load(`pointage_${artisan.id}`))
        setMembres(load(`fixit_membres_${artisan.id}`))
        setExpenses(load(`fixit_expenses_${artisan.id}`))
        setSituations(load(`situations_${artisan.id}`))
      }
      // (Les devis et factures sont calculés hors de cet effet : voir `documents` plus bas.)
    }
    void fetchData()
  }, [artisan?.id])

  return { chantiers, pointages, membres, expenses, situations }
}

/** Écran Rentabilité d'avant le design final : ses lectures, son calcul (sans charges fixes) et son simulateur. */
export function useRentabiliteChantiers({ artisan, orgRole, savedDocuments, paysSociete }: EntreeRentabiliteChantiers): RentabiliteChantiers {
  const isV5 = orgRole === 'pro_societe'
  const { settings } = useBTPSettings(orgRole === 'pro_societe' ? artisan : undefined) // société BTP : pays et forme de sa fiche
  const refTaux = useRefTaux()
  const chargesFixesMensuel = useChargesFixesOuZero()
  const { coutsHoraires, saveCoutsHoraires } = useCoutsHorairesALaFrappe(artisan?.id)
  const { chantiers, pointages, membres, expenses, situations } = useListesDesChantiers(artisan)
  /**
   * Devis et factures : la liste du tableau de bord si elle est arrivée (celle de la SOCIÉTÉ pour un salarié
   * invité), le stockage du navigateur sinon. Hors de l'effet qui charge les données BTP, délibérément : placé
   * dedans, il courait avec lui — deux exécutions coexistent pour un salarié, et celle du montage, qui ne voit
   * qu'une liste vide, pouvait se résoudre en dernier et remettre le chiffre d'affaires à zéro.
   *
   * `avecBrouillons: false` : un brouillon n'entre pas dans un chiffre d'affaires.
   */
  const documents = useMemo(
    // Règle n° 1 : seule une société BTP bascule de source ; côté artisan, lecture inchangée (cf. le même
    // conditionnement dans StatsRevenusSection).
    () => documentsPourSynthese<SavedDoc>(isV5 ? savedDocuments : undefined, artisan?.id, false),
    [isV5, savedDocuments, artisan?.id],
  )

  // ── Sélection chantier + simulateur ────────────────────────────────────────
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [simJoursExtra, setSimJoursExtra] = useState(0)
  const [simOuvriersExtra, setSimOuvriersExtra] = useState(0)
  const [simCoutExtra, setSimCoutExtra] = useState(0)

  const resetSim = () => { setSimJoursExtra(0); setSimOuvriersExtra(0); setSimCoutExtra(0) }

  // ── CA facturé par chantier, en une seule passe ────────────────────────────
  // C'est ce qui permet de n'imputer un document qu'à UN seul chantier, ou à aucun : un client qui a deux
  // chantiers et une facture non rattachée verrait sinon cette facture comptée en entier sur chacun des deux, et
  // le CA de la période des charges fixes (`periodesFixes` plus bas) doublerait d'autant. Détail dans
  // lib/rentabilite/ca-chantier.ts.
  //
  // Les chantiers annulés sont écartés AVANT le décompte par client, comme ils le sont de `financials` : sinon un
  // chantier annulé rendrait « ambigu » un client qui n'en a plus qu'un seul.
  const chantiersRetenus = useMemo(() => chantiers.filter(ch => ch.statut !== 'Annulé'), [chantiers])
  const caDesDocuments = useMemo(() => caParChantier(documents, chantiersRetenus), [documents, chantiersRetenus])

  const financials = useMemo(() => comptesDesChantiers({
    chantiers: chantiersRetenus, pointages, membres, expenses, situations,
    caDesDocuments: caDesDocuments.parChantier, coutsHoraires, pays: paysSociete, aujourdhui: today(),
  }), [chantiersRetenus, pointages, membres, expenses, situations, caDesDocuments, coutsHoraires, paysSociete])

  // ── Charges fixes : période de chaque obra et taux de frais de structure ────
  // Décision de Frédéric du 29/11/2026 (« méthode pro ») : chaque obra porte sur son CA le taux de frais de structure
  // de SA période. Cette période couvre les 12 mois qui se terminent à sa fin, ou part de la première obra si
  // l'historique est plus jeune. Le taux vaut les charges fixes de ces mois ÷ le CA produit pendant ces mois. Avant :
  // un seul mois de charges, réparti sur le CA de tout l'historique. Détail : lib/rentabilite/periode-frais-structure.ts.
  const periodesFixes = useMemo(() => periodesFraisStructure(financials.map(f => ({
    id: f.chantier.id, statut: f.chantier.statut, dateDebut: f.chantier.dateDebut, dateFin: f.chantier.dateFin,
    createdAt: f.chantier.createdAt, ca: f.caTotal,
  })), today()), [financials])
  const tauxFixesDe = (chantierId: string): number => {
    const periode = periodesFixes.get(chantierId)
    return periode ? tauxFraisStructure(chargesFixesMensuel ?? 0, periode) * 100 : 0
  }

  const resultats = useMemo<Record<string, ResultatRentabilite>>(() => {
    if (refTaux.length === 0 || chargesFixesMensuel === null) return {}
    const contexte = { profil: profilFiscal(settings, paysSociete), refTaux, date: new Date() }
    return Object.fromEntries(financials.map(f => {
      const partFixe = partDesChargesFixes(f.caTotal, f.joursReel, periodesFixes.get(f.chantier.id), chargesFixesMensuel)
      return [f.chantier.id, resultatDuMoteur({
        id: f.chantier.id, ca: f.caTotal, prix: Number.parseFloat(f.chantier.budget) || 0,
        mainOeuvre: f.coutMainOeuvre, materiaux: f.coutMateriaux, frais: f.coutCarburant + f.coutPeages + f.coutAutres,
      }, partFixe, contexte)]
    }))
  }, [refTaux, financials, chargesFixesMensuel, periodesFixes, settings, paysSociete])

  const selected = financials.find(f => f.chantier.id === selectedId) || null
  const simulated = useMemo(
    () => (selected ? simulationSansChargesFixes(selected, { jours: simJoursExtra, ouvriers: simOuvriersExtra, surcout: simCoutExtra }, coutsHoraires) : null),
    [selected, simJoursExtra, simOuvriersExtra, simCoutExtra, coutsHoraires],
  )
  const totals = useMemo(() => totauxDesChantiers(financials), [financials])

  return {
    chantiers, financials, totals, resultats, tauxFixesDe, coutsHoraires, saveCoutsHoraires, selected, selectedId, setSelectedId,
    simJoursExtra, setSimJoursExtra, simOuvriersExtra, setSimOuvriersExtra, simCoutExtra, setSimCoutExtra, resetSim, simulated,
  }
}
