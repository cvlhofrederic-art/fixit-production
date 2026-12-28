'use client'

import { useState } from 'react'
import { dateDePaiementValide } from '@/lib/documents/date-paiement'
import { clePaiement, datePaiementDe, estPayee, jourDuSoldeParLesAcomptes, sousTypeFacture } from '@/lib/documents/paiement-facture'

export interface PaiementSaisi<T> {
  doc: T
  /** Jour du paiement, AAAA-MM-JJ. */
  date: string
}

export type OngletPaiement = 'acomptes' | 'finale'

/**
 * Jour refusé pour un acompte de la fenêtre : coché sans jour, ou jour hors bornes. Un acompte déjà payé dont on efface
 * le jour garde simplement celui qui est enregistré.
 */
function jourAcompteInvalide(acompte: object, jour: string | undefined, valide: (j: string) => boolean): boolean {
  if (jour === undefined) return false
  if (estPayee(acompte)) return jour !== '' && !valide(jour)
  return !valide(jour)
}

/** Acomptes à enregistrer : ceux cochés, et ceux déjà payés dont le jour a été corrigé. */
function acomptesAEnregistrer<T extends object>(acomptes: T[], jours: Record<string, string>): PaiementSaisi<T>[] {
  const choisis: PaiementSaisi<T>[] = []
  for (const acompte of acomptes) {
    const jour = jours[clePaiement(acompte)]
    if (jour === undefined) continue
    const inchange = jour === '' || jour === (datePaiementDe(acompte) ?? '')
    if (estPayee(acompte) && inchange) continue
    choisis.push({ doc: acompte, date: jour })
  }
  return choisis
}

/**
 * Paiements à enregistrer. Écran « date seule » ou « Facture finale » : la facture, si son jour a changé (et qu'il
 * est renseigné). Onglet Acomptes : les acomptes cochés et ceux dont le jour a été corrigé.
 */
function paiementsChoisis<T extends object>(
  ecranFinal: boolean,
  facture: T,
  jourFinal: string,
  jourEnregistre: string | null,
  acomptes: T[],
  jours: Record<string, string>,
  jourSoldeRetenu: string | null,
): PaiementSaisi<T>[] {
  if (!ecranFinal) {
    // Acomptes d'abord, puis la facture qu'ils soldent (case cochée) : un échec arrête avant elle.
    const solde = jourSoldeRetenu ? [{ doc: facture, date: jourSoldeRetenu }] : []
    return [...acomptesAEnregistrer(acomptes, jours), ...solde]
  }
  if (jourFinal === '' || jourFinal === jourEnregistre) return []
  return [{ doc: facture, date: jourFinal }]
}

/**
 * Texte sous la date : refus, jour à indiquer (aucun jour enregistré), jour du dernier acompte prérempli (l'information
 * du solde le dit déjà : pas de « date du jour par défaut »), ou aide par défaut.
 */
function texteAide(jourInvalide: boolean, jourAIndiquer: boolean, jourDuSoldePropose: boolean): string {
  if (jourInvalide) return 'dateInvalide'
  if (jourAIndiquer) return 'aideDateInconnue'
  return jourDuSoldePropose ? 'aideDateSolde' : 'aideDate'
}

interface EntreePaiement<T> {
  /** Document dont on a cliqué « Payée » : une facture (deux onglets) ou un acompte (le jour seulement). */
  facture: T
  /** Acomptes émis rattachés à la facture (lib/documents/paiement-facture.ts, acomptesDeLaFacture). */
  acomptes: T[]
  /** Jour du poste, AAAA-MM-JJ : valeur par défaut et borne haute des dates. */
  aujourdHui: string
  enregistrerPaiements: (paiements: PaiementSaisi<T>[]) => Promise<unknown> | void
}

/** Choix de la fenêtre « Payée » : quoi (acomptes, facture), quel jour, et ce qui peut s'enregistrer. Les règles sont en tête de PaiementFactureModal. */
export function usePaiementFacture<T extends object>({ facture, acomptes, aujourdHui, enregistrerPaiements }: EntreePaiement<T>) {
  // Acompte, ou document déjà payé (correction de son jour) : la date seule, sans onglets.
  const dateSeule = sousTypeFacture(facture) === 'acompte' || estPayee(facture)
  // Jour enregistré d'un document PAYÉ seulement : un document repassé « envoyé » peut garder un ancien paidAt.
  const jourEnregistre = estPayee(facture) ? datePaiementDe(facture) : null
  const [onglet, setOnglet] = useState<OngletPaiement>(() =>
    !dateSeule && acomptes.some(a => !estPayee(a)) ? 'acomptes' : 'finale')
  // Jours saisis, par acompte : coché (à payer) ou déjà payé (jour enregistré, corrigeable).
  const [jours, setJours] = useState<Record<string, string>>(() => {
    const initiaux: Record<string, string> = {}
    for (const a of acomptes) if (estPayee(a)) initiaux[clePaiement(a)] = datePaiementDe(a) ?? ''
    return initiaux
  })
  // Document payé sans jour connu (payé avant le 01/12/2026) : champ vide ; le jour du jour serait une date inventée.
  const sansJourConnu = estPayee(facture) && !jourEnregistre
  // Facture soldée par ses acomptes déjà ENREGISTRÉS (sans les cases cochées ici) : le jour du dernier est proposé à
  // l'ouverture sur l'onglet Facture finale, pas celui d'aujourd'hui.
  const jourSoldeEnregistre = dateSeule ? null : jourDuSoldeParLesAcomptes(facture, acomptes, {})
  const [jourFinal, setJourFinal] = useState(sansJourConnu ? '' : jourEnregistre ?? jourSoldeEnregistre ?? aujourdHui)
  const [solder, setSolder] = useState(true)
  const [enCours, setEnCours] = useState(false)

  const valide = (jour: string) => dateDePaiementValide(jour, aujourdHui)
  const ecranFinal = dateSeule || onglet === 'finale'
  const jourInvalide = ecranFinal
    ? jourFinal !== '' && !valide(jourFinal)
    : acomptes.some(a => jourAcompteInvalide(a, jours[clePaiement(a)], valide))
  // Facture réglée par ses propres acomptes (100 %, tous payés) : proposée payée au jour du dernier (voir en tête).
  // Onglet Acomptes : avec les cases cochées, enregistrées avec elle. Onglet Facture finale : paiements enregistrés seuls.
  const jourSolde = ecranFinal ? jourSoldeEnregistre : jourDuSoldeParLesAcomptes(facture, acomptes, jours)
  const choisis = paiementsChoisis(ecranFinal, facture, jourFinal, jourEnregistre, acomptes, jours, solder ? jourSolde : null)
  const paiements = !jourInvalide && choisis.length > 0 ? choisis : null
  const actif = paiements !== null && !enCours

  const enregistrer = async () => {
    if (!paiements || enCours) return
    setEnCours(true)
    try {
      await enregistrerPaiements(paiements)
    } finally {
      setEnCours(false)
    }
  }

  return {
    dateSeule, onglet, setOnglet, jours, setJours, jourFinal, setJourFinal, solder, setSolder,
    valide, ecranFinal, jourInvalide, jourSolde, paiements, actif, enregistrer,
    aide: texteAide(jourInvalide, ecranFinal && jourFinal === '', ecranFinal && jourSolde !== null && jourFinal === jourSolde),
  }
}
