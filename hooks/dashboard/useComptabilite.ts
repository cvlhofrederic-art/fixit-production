'use client'

import { useCallback, useEffect, useState } from 'react'
import { cleDate, lireDateLocale } from '@/lib/agenda/dates'
import type { Country } from '@/lib/config/companyTypes'
import { estimerIrc, PLAFOND_TAUX_REDUIT_IRC, tauxIrc } from '@/lib/fiscalite-pt'
import { montantHorsTaxe } from '@/lib/prix-client'
import { supabase } from '@/lib/supabase'
import type { TvaCountry } from '@/lib/tva-thresholds'
import type { Artisan, Booking } from '@/lib/types'

/** Dépense saisie dans la Comptabilité, TVA comprise, gardée par ce navigateur sous `fixit_expenses_<fiche>`. */
export interface Expense { id?: string; label?: string; amount?: number | string; category?: string; date?: string; notes?: string }

export type PeriodeComptable = 'mois' | 'trimestre' | 'annee'

export const MOIS = {
  fr: ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'],
  pt: ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'],
} as const

export const cleDesDepenses = (idFiche: string | undefined): string => `fixit_expenses_${idFiche}`

export const montantDe = ({ amount }: Pick<Expense, 'amount'>): number => Number.parseFloat(String(amount || 0))

const totalDes = (depenses: readonly Expense[]): number => depenses.reduce((s, e) => s + montantDe(e), 0)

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

/** Cotisations sociales et impôt estimés sur l'année ouverte ; celles d'une société dépendent des salaires, pas du chiffre d'affaires. */
function chargesEstimees(isEntreprise: boolean, isPt: boolean, impotSociete: number, annualHT: number) {
  if (isEntreprise) return { cotisationsSociales: 0, impotRevenu: impotSociete }
  if (isPt) return { cotisationsSociales: annualHT * 0.70 * 0.214, impotRevenu: annualHT * 0.25 }
  // Versement libératoire de l'impôt, prestations de services (art. 151-0 CGI).
  return { cotisationsSociales: annualHT * 0.212, impotRevenu: annualHT * 0.017 }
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
  const lignes: ReadonlyArray<readonly [string, number]> = isPt ? [
    [`Volume de negócios c/ IVA ${periode}`, ttc], [`Volume de negócios s/ IVA ${periode}`, ht],
    ['IVA recolhido', collectee], ['IVA dedutível', deductible], ['Saldo IVA', collectee - deductible],
  ] : [
    [`CA TTC ${periode}`, ttc], [`CA HT ${periode}`, ht],
    ['TVA collectée', collectee], ['TVA déductible', deductible], ['Solde TVA', collectee - deductible],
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

/** Réglage « Activer la TVA automatiquement », et alerte de seuil envoyée une fois par ouverture. */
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
    if (tvaCheckDone || annualHT === 0 || sansSeuil) return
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

interface EntreeComptabilite {
  bookings: Booking[]
  artisan: Artisan
  orgRole?: string
  isPt: boolean
  /** Pays de la fiche d'une société BTP (lib/btp/pays-societe.ts) ; absent (artisan) : celui de la langue de l'écran. */
  pays?: Country
}

/** Vrai si ce texte contient la recherche ; une recherche vide laisse tout passer. */
const contient = (texte: string | undefined, recherche: string): boolean => (texte || '').toLowerCase().includes(recherche.toLowerCase())

/** Chiffres, dépenses et réglages de l'écran Comptabilité & Fiscalité, d'après les interventions terminées de l'Agenda. */
export function useComptabilite({ bookings, artisan, orgRole, isPt, pays }: EntreeComptabilite) {
  const currentYear = new Date().getFullYear()
  const currentMonth = new Date().getMonth()
  // Pays fiscal : celui de la fiche de la société, sinon celui de la langue.
  const paysDeLaLangue: Country = isPt ? 'PT' : 'FR'
  const fiscalitePt = (pays || (artisan as unknown as { country?: string })?.country || paysDeLaLangue) === 'PT'
  const tvaCountry: TvaCountry = fiscalitePt ? 'PT' : 'FR'
  const isEntreprise = orgRole === 'pro_societe'
  // Textes qui citent le droit : ceux du pays pour une société, dans la langue de l'écran ; l'artisan garde ceux de sa langue.
  const paysFiscal: Country = isEntreprise ? tvaCountry : paysDeLaLangue
  const diviseurTtc = fiscalitePt ? 1.23 : 1.2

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
  /** Ce jour est dans la période choisie. */
  const dansLaPeriode = (jour: Date): boolean => {
    if (jour.getFullYear() !== selectedYear) return false
    if (selectedPeriod === 'mois') return jour.getMonth() === selectedMonth
    return selectedPeriod === 'annee' || trimestreDe(jour.getMonth()) === getQuarter()
  }

  const terminees = bookings.filter((b) => b.status === 'completed' && b.booking_date)
  const completedFiltered = terminees.filter((b) => dansLaPeriode(lireDateLocale(b.booking_date as string)))
  const chiffreAffaires = completedFiltered.reduce((s, b) => s + (b.price_ttc || 0), 0)
  const chiffreAffairesHT = completedFiltered.reduce((s, b) => s + montantHorsTaxe(b, artisan), 0)
  const tvaCollectee = chiffreAffaires - chiffreAffairesHT

  const filteredExpenses = expenses.filter((e) => dansLaPeriode(lireDateLocale(e.date ?? '')))
  const totalExpenses = totalDes(filteredExpenses)
  const resultatNet = chiffreAffairesHT - totalExpenses

  /** Interventions terminées d'un mois, ou d'un trimestre, d'une année. */
  const termineesEn = (annee: number, rang: number, rangDuMois: (mois: number) => number = (mois) => mois) => terminees.filter((b) => {
    const jour = lireDateLocale(b.booking_date as string)
    return jour.getFullYear() === annee && rangDuMois(jour.getMonth()) === rang
  })
  /** Chiffre d'affaires TTC de chaque mois de l'année choisie. */
  const caParMois = Array.from({ length: 12 }, (_, m) => termineesEn(selectedYear, m).reduce((s, b) => s + (b.price_ttc || 0), 0))
  const horsTaxeParTrimestre = (annee: number) => [0, 1, 2, 3].map((q) => termineesEn(annee, q, trimestreDe).reduce((s, b) => s + montantHorsTaxe(b, artisan), 0))
  const quarterData = horsTaxeParTrimestre(selectedYear)
  const annualHT = quarterData.reduce((s, v) => s + v, 0)

  /** Dépenses d'une catégorie sur l'année choisie. */
  const totalDeLaCategorie = (categorie: string): number =>
    totalDes(expenses.filter((e) => e.category === categorie && e.date && lireDateLocale(e.date).getFullYear() === selectedYear))

  const { cotisationsSociales, impotRevenu } = chargesEstimees(isEntreprise, isPt, impotDeLaSociete(annualHT - totalExpenses, selectedYear, tvaCountry), annualHT)

  // Société portugaise : régime normal d'IVA, le seuil de l'art. 53.º ne la concerne pas, aucune alerte à créer.
  const tva = useTvaDuCompte(annualHT, tvaCountry, isEntreprise && fiscalitePt)

  const [revenusSearch, setRevenusSearch] = useState('')
  const [revenusFilter, setRevenusFilter] = useState('all')
  const [depensesSearch, setDepensesSearch] = useState('')
  const [depensesFilter, setDepensesFilter] = useState('all')

  const filteredRevenus = completedFiltered.filter((b) => {
    const clientName = b.notes?.match(/Client:\s*([^|.]+)/)?.[1]?.trim()
    const matchSearch = !revenusSearch || contient(clientName, revenusSearch) || contient(b.services?.name, revenusSearch)
    return matchSearch && (revenusFilter === 'all' || revenusFilter === 'completed')
  })
  const searchedExpenses = filteredExpenses.filter((e) => {
    const matchSearch = !depensesSearch || contient(e.label, depensesSearch) || contient(e.notes, depensesSearch)
    return matchSearch && (depensesFilter === 'all' || e.category === depensesFilter)
  })

  // TVA deductible from expenses
  const tvaDeductible = filteredExpenses.reduce((s, e) => {
    const amount = montantDe(e)
    return s + (amount - amount / diviseurTtc)
  }, 0)
  const tvaCreditDebit = tvaCollectee - tvaDeductible

  // Année en cours, quelle que soit celle choisie : ce que Léa reçoit, et l'année que sa route écrit à l'IA.
  const trimestresDeLAnnee = horsTaxeParTrimestre(currentYear)
  const annualHTDeLAnnee = trimestresDeLAnnee.reduce((s, v) => s + v, 0)
  const annualCA = terminees.filter((b) => lireDateLocale(b.booking_date as string).getFullYear() === currentYear).reduce((s, b) => s + (b.price_ttc || 0), 0)
  const depensesDeLAnnee = totalDes(expenses.filter((e) => e.date && lireDateLocale(e.date).getFullYear() === currentYear))

  const telechargerLaTva = () => telechargerCsv(
    `tva-${periodeDuFichier}.csv`,
    fichierDeLaTva({ ttc: chiffreAffaires, ht: chiffreAffairesHT, collectee: tvaCollectee, deductible: tvaDeductible }, periodeChoisie, isPt),
  )

  return {
    currentYear, currentMonth, isEntreprise, paysFiscal, tvaCountry,
    selectedYear, setSelectedYear, selectedPeriod, setSelectedPeriod, selectedMonth, setSelectedMonthC, getQuarter, periodeChoisie,
    ...depenses, filteredExpenses, totalExpenses, totalDeLaCategorie,
    completedFiltered, chiffreAffaires, chiffreAffairesHT, tvaCollectee, resultatNet, caParMois, quarterData, annualHT,
    cotisationsSociales, impotRevenu, tvaDeductible, tvaCreditDebit, telechargerLaTva,
    ...tva,
    revenusSearch, setRevenusSearch, revenusFilter, setRevenusFilter, filteredRevenus,
    depensesSearch, setDepensesSearch, depensesFilter, setDepensesFilter, searchedExpenses,
    annualHTDeLAnnee, annualCA, depensesDeLAnnee, trimestresDeLAnnee,
  }
}
