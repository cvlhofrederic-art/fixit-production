'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import { cleDate, lireDateLocale } from '@/lib/agenda/dates'
import type { Country } from '@/lib/config/companyTypes'
import { documentsPourSynthese, type DocumentLisible } from '@/lib/documents/liste-effective'
import { regimeDeTva, ventesDesFactures, ventesDesRendezVous, type VenteComptable } from '@/lib/documents/ventes-comptables'
import { estimerIrc, PLAFOND_TAUX_REDUIT_IRC, tauxIrc } from '@/lib/fiscalite-pt'
import { auCentime } from '@/lib/money'
import { nouveauDocumentAvecTva, tauxTvaCatalogue } from '@/lib/prix-client'
import { supabase } from '@/lib/supabase'
import type { TvaCountry } from '@/lib/tva-thresholds'
import type { Artisan, Booking } from '@/lib/types'
import { useLectureDeLEcran, type EtatLecture } from './useLectureDocuments'

/** Dépense saisie dans la Comptabilité, TVA comprise, gardée par ce navigateur sous `fixit_expenses_<fiche>`. */
export interface Expense { id?: string; label?: string; amount?: number | string; category?: string; date?: string; notes?: string }

export type PeriodeComptable = 'mois' | 'trimestre' | 'annee'

export const MOIS = {
  fr: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'],
  pt: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
} as const

export const cleDesDepenses = (idFiche: string | undefined): string => `fixit_expenses_${idFiche}`

export const montantDe = ({ amount }: Pick<Expense, 'amount'>): number => Number.parseFloat(String(amount || 0))

/** Au centime, et jamais « -0,00 € » : une facture et son avoir laissent un reste infime, que l'écran prendrait pour un crédit de TVA. */
const sansPoussiere = (montant: number): number => auCentime(montant) || 0

const totalDes = (depenses: readonly Expense[]): number => sansPoussiere(depenses.reduce((s, e) => s + montantDe(e), 0))

const trimestreDe = (mois: number): number => Math.floor(mois / 3)

// ── Pays et impôt ────────────────────────────────────────────────────────────

/** Taux normal du pays, celui que l'on retire d'une dépense saisie TTC : 20 % en France, 23 % au Portugal continental. */
export const tauxNormal = (pays: Country): number => (pays === 'PT' ? 0.23 : 0.2)

/** IS en France : 15 % jusqu'à 42 500 € de résultat, 25 % au-delà. */
const BAREME_IS = { reduit: 0.15, general: 0.25, plafond: 42500 }

/** Taux de l'impôt d'une société, et le résultat jusqu'où le taux réduit s'applique. */
export const baremeDeLImpot = (annee: number, pays: Country) =>
  (pays === 'PT' ? { ...tauxIrc(annee), plafond: PLAFOND_TAUX_REDUIT_IRC } : BAREME_IS)

/** Impôt estimé d'une société : IRC au Portugal (lib/fiscalite-pt.ts), IS en France. */
export function impotDeLaSociete(resultat: number, annee: number, pays: Country): number {
  if (pays === 'PT') return estimerIrc(resultat, annee)
  const { reduit, general, plafond } = BAREME_IS
  return Math.min(Math.max(resultat, 0), plafond) * reduit + Math.max(resultat - plafond, 0) * general
}

/**
 * Cotisations sociales et impôt estimés d'une année, les mêmes dans tous les onglets ; celles d'une société dépendent des
 * salaires, pas du chiffre d'affaires. Une année qui n'a que des avoirs n'a pas de cotisations à rendre.
 */
export function chargesEstimees(isEntreprise: boolean, isPt: boolean, impotSociete: number, annualHT: number) {
  if (isEntreprise) return { cotisationsSociales: 0, impotRevenu: impotSociete }
  const recettes = Math.max(annualHT, 0)
  // Portugal : 21,4 % du rendimento relevante, 70 % des prestations de services.
  if (isPt) return { cotisationsSociales: recettes * 0.70 * 0.214, impotRevenu: recettes * 0.25 }
  // Versement libératoire de l'impôt, prestations de services (art. 151-0 CGI).
  return { cotisationsSociales: recettes * 0.212, impotRevenu: recettes * 0.017 }
}

// ── Fichier de la TVA ────────────────────────────────────────────────────────

export interface MontantsDeTva {
  ttc: number
  ht: number
  collectee: number
  deductible: number
}

/** Lignes du fichier que l'on remet au comptable ; `periode` : celle des montants, en mots. */
export function fichierDeLaTva({ ttc, ht, collectee, deductible }: MontantsDeTva, periode: string, isPt: boolean): string {
  const solde = sansPoussiere(collectee - deductible)
  const lignes: ReadonlyArray<readonly [string, number]> = isPt ? [
    [`Volume de negócios c/ IVA ${periode}`, ttc], [`Volume de negócios s/ IVA ${periode}`, ht],
    ['IVA recolhido', collectee], ['IVA dedutível', deductible], ['Saldo IVA', solde],
  ] : [
    [`CA TTC ${periode}`, ttc], [`CA HT ${periode}`, ht],
    ['TVA collectée', collectee], ['TVA déductible', deductible], ['Solde TVA', solde],
  ]
  return [isPt ? 'Período,Montante' : 'Période,Montant', ...lignes.map(([nom, montant]) => `${nom},${montant.toFixed(2)}`)].join('\n')
}

/** Enregistre un fichier CSV sur l'ordinateur. */
export function telechargerCsv(nom: string, contenu: string): void {
  const url = URL.createObjectURL(new Blob([contenu], { type: 'text/csv;charset=utf-8' }))
  const lien = document.createElement('a')
  lien.href = url
  lien.download = nom
  document.body.appendChild(lien)
  lien.click()
  lien.remove()
  URL.revokeObjectURL(url)
}

// ── Dépenses saisies ─────────────────────────────────────────────────────────

const saisieVide = () => ({ label: '', amount: '', category: 'materiel', date: cleDate(new Date()), notes: '' })

/** Dépenses saisies ici, et le formulaire qui en ajoute une. */
function useDepensesSaisies(idFiche: string | undefined) {
  const cle = cleDesDepenses(idFiche)
  const [expenses, setExpenses] = useState<Expense[]>(() => {
    if (globalThis.window === undefined) return []
    try {
      return JSON.parse(localStorage.getItem(cle) || '[]')
    } catch (erreur) {
      console.warn('[compta] dépenses illisibles dans ce navigateur :', erreur)
      return []
    }
  })
  const [showAddExpense, setShowAddExpense] = useState(false)
  const [expenseForm, setExpenseForm] = useState(saisieVide)

  const enregistrer = (updated: Expense[], geste: string) => {
    setExpenses(updated)
    try { localStorage.setItem(cle, JSON.stringify(updated)) } catch (e) { console.warn(`[storage] ${geste}`, e) }
  }
  const saveExpense = () => {
    if (!expenseForm.label || !expenseForm.amount) return
    enregistrer([...expenses, { ...expenseForm, id: Date.now().toString(), amount: Number.parseFloat(expenseForm.amount) }], 'saveExpense')
    setShowAddExpense(false)
    setExpenseForm(saisieVide())
  }
  const deleteExpense = (id: string) => enregistrer(expenses.filter((e) => e.id !== id), 'deleteExpense')

  return { expenses, showAddExpense, setShowAddExpense, expenseForm, setExpenseForm, saveExpense, deleteExpense }
}

// ── Réglage et seuil de TVA ──────────────────────────────────────────────────

/** Jeton de la session ouverte ; absent, rien n'est demandé au serveur. */
const jetonDeSession = async (): Promise<string | undefined> => (await supabase.auth.getSession()).data.session?.access_token

/** Réglage « Activer la TVA automatiquement », et alerte de seuil envoyée une fois par ouverture ; `sansSeuil` : rien à vérifier, ou pas encore. */
function useTvaDuCompte(annualHT: number, tvaCountry: TvaCountry, sansSeuil: boolean) {
  const [tvaAutoActivate, setTvaAutoActivate] = useState(false)
  const [tvaTogglingLoading, setTvaTogglingLoading] = useState(false)
  const [tvaCheckDone, setTvaCheckDone] = useState(false)

  // Charger les settings TVA une fois au montage
  useEffect(() => {
    const loadTvaSettings = async () => {
      try {
        const jeton = await jetonDeSession()
        if (!jeton) return
        const res = await fetch('/api/tva/settings', { headers: { Authorization: `Bearer ${jeton}` } })
        if (res.ok) {
          const data = await res.json()
          setTvaAutoActivate(data.tva_auto_activate ?? false)
        }
      } catch (e) { console.warn('[compta] TVA settings error:', e) }
    }
    void loadTvaSettings()
  }, [])

  // Vérifier le seuil TVA et créer une notification si nécessaire (run une seule fois par session)
  useEffect(() => {
    if (tvaCheckDone || annualHT <= 0 || sansSeuil) return
    const checkTva = async () => {
      try {
        const jeton = await jetonDeSession()
        if (!jeton) return
        setTvaCheckDone(true)
        await fetch('/api/tva/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}` },
          body: JSON.stringify({ ca_ht: annualHT, country: tvaCountry }),
        })
      } catch (e) { console.warn('[compta] TVA check error:', e) }
    }
    void checkTva()
  }, [annualHT, tvaCountry, tvaCheckDone, sansSeuil])

  const toggleTvaAutoActivate = useCallback(async (value: boolean) => {
    setTvaTogglingLoading(true)
    try {
      const jeton = await jetonDeSession()
      if (!jeton) return
      const res = await fetch('/api/tva/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jeton}` },
        body: JSON.stringify({ tva_auto_activate: value }),
      })
      if (res.ok) setTvaAutoActivate(value)
    } catch (e) {
      console.warn('[compta] TVA toggle error:', e)
    } finally {
      setTvaTogglingLoading(false)
    }
  }, [])

  return { tvaAutoActivate, tvaTogglingLoading, toggleTvaAutoActivate }
}

// ── Écran partagé par l'artisan et la société ────────────────────────────────

export interface DocumentsDeLaPage {
  /** Devis et factures de la page ; absents ou vides : ceux de ce navigateur (lib/documents/liste-effective.ts). */
  savedDocuments?: readonly DocumentLisible[]
  /** Où en est leur lecture en base ; absente : elle est faite. */
  lectureDocuments?: EtatLecture
  /** Redemande ceux dont la lecture a échoué. */
  relireDocuments?: () => void
}

interface EntreeComptabilite extends DocumentsDeLaPage {
  bookings: Booking[]
  artisan: Artisan
  orgRole?: string
  isPt: boolean
  /** Pays de la fiche d'une société BTP (lib/btp/pays-societe.ts) ; absent (artisan) : celui de la langue de l'écran. */
  pays?: Country
}

/** Vrai si ce texte contient la recherche ; une recherche vide laisse tout passer. */
const contient = (texte: string | undefined, recherche: string): boolean => (texte || '').toLowerCase().includes(recherche.toLowerCase())

const rienARelire = () => {}
const AUCUNE_VENTE: readonly VenteComptable[] = []

/** Ventes de l'écran : les factures émises, et les rendez-vous terminés seulement quand on sait qu'il n'y a aucune facture. */
function useVentes(
  { bookings, artisan, savedDocuments, lectureDocuments = 'faite', relireDocuments = rienARelire }: Omit<EntreeComptabilite, 'isPt'>, pays: Country, estSociete: boolean,
) {
  const lecture = useLectureDeLEcran(lectureDocuments, relireDocuments)
  const factures = useMemo(
    () => ventesDesFactures(documentsPourSynthese(savedDocuments, artisan?.id, false), pays, estSociete),
    [savedDocuments, artisan?.id, pays, estSociete],
  )
  const rendezVous = useMemo(() => ventesDesRendezVous(bookings, artisan), [bookings, artisan])
  const parFactures = factures.length > 0 || lecture === 'en cours'
  return { lecture, parFactures, ventes: parFactures ? factures : rendezVous }
}

const totalDe = (ventes: readonly VenteComptable[], montant: 'ht' | 'ttc'): number => sansPoussiere(ventes.reduce((s, vente) => s + vente[montant], 0))

/** La TVA est-elle facturée ce jour-là ? Une société, toujours. Un artisan : ses factures le disent ; sans facture, le réglage de ses documents. */
function useRegimeDeTva(isEntreprise: boolean, artisan: Artisan, factures: readonly VenteComptable[]): (jour: string) => boolean {
  return useMemo(
    () => (isEntreprise ? () => true : regimeDeTva(factures, nouveauDocumentAvecTva(artisan) || tauxTvaCatalogue(artisan) > 0)),
    [isEntreprise, artisan, factures],
  )
}

/** Chiffres, dépenses et réglages de l'écran Comptabilité & Fiscalité, d'après les factures émises (lib/documents/ventes-comptables.ts). */
export function useComptabilite({ isPt, ...entree }: EntreeComptabilite) {
  const { artisan, orgRole, pays } = entree
  const currentYear = new Date().getFullYear()
  const currentMonth = new Date().getMonth()
  // Pays fiscal : celui de la fiche de la société, sinon celui de la langue.
  const paysDeLaLangue: Country = isPt ? 'PT' : 'FR'
  const fiscalitePt = (pays || (artisan as unknown as { country?: string })?.country || paysDeLaLangue) === 'PT'
  const tvaCountry: TvaCountry = fiscalitePt ? 'PT' : 'FR'
  const isEntreprise = orgRole === 'pro_societe'
  // Textes qui citent le droit : ceux du pays pour une société, dans la langue de l'écran ; l'artisan garde ceux de sa langue.
  const paysFiscal: Country = isEntreprise ? tvaCountry : paysDeLaLangue

  const [selectedYear, setSelectedYear] = useState(currentYear)
  const [selectedPeriod, setSelectedPeriod] = useState<PeriodeComptable>('mois')
  const [selectedMonth, setSelectedMonthC] = useState(currentMonth)
  const depenses = useDepensesSaisies(artisan?.id)
  const { expenses } = depenses

  const getQuarter = () => trimestreDe(selectedMonth)
  // La période choisie, celle des montants : écrite dans les titres et le CSV de TVA, puis dans le nom du fichier.
  const [periodeChoisie, periodeDuFichier] = {
    mois: [`${MOIS[isPt ? 'pt' : 'fr'][selectedMonth]} ${selectedYear}`, `${selectedYear}-${String(selectedMonth + 1).padStart(2, '0')}`],
    trimestre: [`T${getQuarter() + 1} ${selectedYear}`, `${selectedYear}-T${getQuarter() + 1}`],
    annee: [`${selectedYear}`, `${selectedYear}`],
  }[selectedPeriod]
  const dernierMois = { mois: selectedMonth, trimestre: getQuarter() * 3 + 2, annee: 11 }[selectedPeriod]
  /** Ce jour est dans la période choisie. */
  const dansLaPeriode = (jour: Date): boolean => {
    if (jour.getFullYear() !== selectedYear) return false
    if (selectedPeriod === 'mois') return jour.getMonth() === selectedMonth
    return selectedPeriod === 'annee' || trimestreDe(jour.getMonth()) === getQuarter()
  }

  const { lecture, parFactures, ventes } = useVentes(entree, tvaCountry, isEntreprise)
  const ventesDeLaPeriode = ventes.filter(({ jour }) => dansLaPeriode(lireDateLocale(jour)))
  const chiffreAffaires = totalDe(ventesDeLaPeriode, 'ttc')
  const chiffreAffairesHT = totalDe(ventesDeLaPeriode, 'ht')
  const tvaCollectee = chiffreAffaires - chiffreAffairesHT

  const factureLaTva = useRegimeDeTva(isEntreprise, artisan, parFactures ? ventes : AUCUNE_VENTE)
  /**
   * Ce qu'une dépense coûte : son prix hors taxe à qui récupère la TVA, compté comme dans le nouveau design
   * (lib/btp/contabilidade.ts) ; le prix payé à un artisan qui ne la facture pas ce jour-là. Sans date, c'est aujourd'hui.
   */
  const coutDe = (e: Expense): number =>
    (factureLaTva(e.date || cleDate(new Date())) ? auCentime(montantDe(e) / (1 + tauxNormal(tvaCountry))) : montantDe(e))
  const chargesDes = (depensesVoulues: readonly Expense[]): number => totalDes(depensesVoulues.map((e) => ({ amount: coutDe(e) })))

  const filteredExpenses = expenses.filter((e) => dansLaPeriode(lireDateLocale(e.date ?? '')))
  const totalExpenses = chargesDes(filteredExpenses)
  const resultatNet = chiffreAffairesHT - totalExpenses

  const ventesDeLAnnee = (annee: number) => ventes.filter(({ jour }) => lireDateLocale(jour).getFullYear() === annee)
  /** Ventes d'un mois, ou d'un trimestre, d'une année. */
  const ventesEn = (annee: number, rang: number, rangDuMois: (mois: number) => number = (mois) => mois) =>
    ventesDeLAnnee(annee).filter(({ jour }) => rangDuMois(lireDateLocale(jour).getMonth()) === rang)
  /** Chiffre d'affaires TTC de chaque mois de l'année choisie. */
  const caParMois = Array.from({ length: 12 }, (_, m) => totalDe(ventesEn(selectedYear, m), 'ttc'))
  const annualHT = totalDe(ventesDeLAnnee(selectedYear), 'ht')

  const depensesDe = (annee: number) => expenses.filter((e) => e.date && lireDateLocale(e.date).getFullYear() === annee)
  /** Dépenses d'une catégorie sur l'année choisie. */
  const totalDeLaCategorie = (categorie: string): number => totalDes(depensesDe(selectedYear).filter((e) => e.category === categorie))

  /** Résultat de toute l'année choisie, celui de l'impôt estimé, quelle que soit la période ouverte. */
  const resultatFiscal = annualHT - chargesDes(depensesDe(selectedYear))
  const { cotisationsSociales, impotRevenu } = chargesEstimees(isEntreprise, isPt, impotDeLaSociete(resultatFiscal, selectedYear, tvaCountry), annualHT)

  // Année en cours, quelle que soit celle choisie : ce que Léa reçoit, l'année que sa route écrit à l'IA, et celle du seuil de TVA.
  const trimestresDeLAnnee = [0, 1, 2, 3].map((q) => totalDe(ventesEn(currentYear, q, trimestreDe), 'ht'))
  const annualHTDeLAnnee = totalDe(ventesDeLAnnee(currentYear), 'ht')
  const annualCA = totalDe(ventesDeLAnnee(currentYear), 'ttc')
  const depensesDeLAnnee = chargesDes(depensesDe(currentYear))
  const horsTvaCetteAnnee = depensesDeLAnnee < totalDes(depensesDe(currentYear))
  /** Dépenses que Léa reçoit : ce qu'elles coûtent, comme dans les totaux ; hors taxe, sa note le dit. */
  const depensesPourLea = expenses.map((e) => {
    const cout = coutDe(e)
    return cout === montantDe(e) ? e : { ...e, amount: cout, notes: [isPt ? 'valor sem IVA' : 'montant hors taxe', e.notes].filter(Boolean).join(' · ') }
  })

  // Société portugaise : régime normal d'IVA, le seuil de l'art. 53.º ne la concerne pas, aucune alerte à créer. Ni société, ni
  // artisan qui facture déjà la TVA : « vous devez facturer la TVA » y serait faux. L'alerte reste enregistrée : elle attend
  // que toutes les factures soient lues.
  const dejaAssujetti = isEntreprise ? parFactures : factureLaTva(cleDate(new Date()))
  const tva = useTvaDuCompte(annualHTDeLAnnee, tvaCountry, lecture !== 'faite' || dejaAssujetti || (isEntreprise && fiscalitePt))

  const [revenusSearch, setRevenusSearch] = useState('')
  const [etatChoisi, setRevenusFilter] = useState('all')
  // Un rendez-vous est toujours encaissé : un autre état, choisi quand il y avait des factures, viderait la liste sans se montrer.
  const revenusFilter = parFactures || etatChoisi === 'encaissee' ? etatChoisi : 'all'
  const [depensesSearch, setDepensesSearch] = useState('')
  const [depensesFilter, setDepensesFilter] = useState('all')

  const filteredRevenus = ventesDeLaPeriode.filter(({ piece, client, travaux, etat }) =>
    [piece, client, travaux].some((mots) => contient(mots, revenusSearch)) && (revenusFilter === 'all' || revenusFilter === etat))
  const searchedExpenses = filteredExpenses.filter((e) => {
    const matchSearch = !depensesSearch || contient(e.label, depensesSearch) || contient(e.notes, depensesSearch)
    return matchSearch && (depensesFilter === 'all' || e.category === depensesFilter)
  })

  /** TVA des dépenses que l'on récupère. */
  const tvaDeductible = sansPoussiere(totalDes(filteredExpenses) - totalExpenses)
  const tvaCreditDebit = sansPoussiere(tvaCollectee - tvaDeductible)

  const telechargerLaTva = () => telechargerCsv(
    `tva-${periodeDuFichier}.csv`,
    fichierDeLaTva({ ttc: chiffreAffaires, ht: chiffreAffairesHT, collectee: tvaCollectee, deductible: tvaDeductible }, periodeChoisie, isPt),
  )

  return {
    currentYear, currentMonth, isEntreprise, paysFiscal, tvaCountry,
    selectedYear, setSelectedYear, selectedPeriod, setSelectedPeriod, selectedMonth, setSelectedMonthC, getQuarter, periodeChoisie,
    ...depenses, filteredExpenses, totalExpenses, totalDeLaCategorie,
    lecture, parFactures, ventes, ventesDeLaPeriode, ventesDeLAnnee,
    chiffreAffaires, chiffreAffairesHT, tvaCollectee, resultatNet, caParMois, annualHT, resultatFiscal,
    cotisationsSociales, impotRevenu, tvaDeductible, tvaCreditDebit, telechargerLaTva,
    ...tva,
    revenusSearch, setRevenusSearch, revenusFilter, setRevenusFilter, filteredRevenus,
    depensesSearch, setDepensesSearch, depensesFilter, setDepensesFilter, searchedExpenses,
    annualHTDeLAnnee, annualCA, depensesDeLAnnee, horsTvaCetteAnnee, depensesPourLea, trimestresDeLAnnee,
    // À la fin de l'année choisie, puis de la période : un artisan passe à la TVA en cours d'année.
    tvaFacturee: factureLaTva(`${selectedYear}-12-31`),
    tvaFactureeSurLaPeriode: factureLaTva(`${selectedYear}-${String(dernierMois + 1).padStart(2, '0')}-31`),
  }
}
