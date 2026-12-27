'use client'

import { useState, useEffect } from 'react'
import { supabase } from '@/lib/supabase'
import { ribAffiche, ribDuDocument, type InfosPaiement } from '@/lib/rib-profil'
import { ESCOMPTES } from '@/lib/btp/editeur-devis'
import type { DocumentInitial, LanguesDevis } from './types'

/** Coordonnées bancaires du profil, conditions de règlement et notes. */
export function useReglementDevis({ initialData, docType, langueDoc }: {
  initialData: DocumentInitial; docType: 'devis' | 'facture'; langueDoc: LanguesDevis['langueDoc']
}) {
  // RIB & coordonnées bancaires — chargés depuis le profil paramètres entreprise
  // (/api/artisan-payment-info) puis injectés dans le PDF V3 (au pied du document
  // sous les notes). Bug 04/05/2026 : avant, l'IBAN était hardcodé '' lors de la
  // génération PDF → rien ne s'affichait malgré le toggle « RIB ajouté
  // automatiquement ». Fix : fetch async au montage du form.
  // Les cases « Afficher sur les devis » et « Afficher sur les factures » du profil sont suivies (lib/rib-profil.ts).
  const [infosPaiement, setInfosPaiement] = useState<InfosPaiement | null>(null)
  const ribProfil = infosPaiement && ribDuDocument(infosPaiement, docType)
  const ribMasque = infosPaiement !== null && !ribAffiche(infosPaiement, docType)
  const profileIban = ribProfil?.iban ?? ''
  const profileBic = ribProfil?.bic ?? ''
  useEffect(() => {
    let cancelled = false
    void (async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        if (!session?.access_token) return
        const res = await fetch('/api/artisan-payment-info', {
          headers: { Authorization: `Bearer ${session.access_token}` },
        })
        if (!res.ok) return
        const data = await res.json() as InfosPaiement
        if (!cancelled) setInfosPaiement(data)
      } catch (e) {
        // Silent fail — le PDF se génère sans IBAN si l'API échoue.
        console.warn('[BTP form] Loading payment info failed:', e)
      }
    })()
    return () => { cancelled = true }
  }, [])

  // Modalités paiement
  const [paymentMode, setPaymentMode] = useState(initialData?.paymentMode || 'Virement bancaire')
  const [paymentDelay, setPaymentDelay] = useState((initialData as { paymentDelay?: string })?.paymentDelay || 'Comptant à réception')
  const [penaltyRate, setPenaltyRate] = useState((initialData as { penaltyRate?: string })?.penaltyRate || (langueDoc === 'pt' ? 'Taxa de juro legal em vigor' : "3 × taux d'intérêt légal en vigueur"))
  const [recoveryFee, setRecoveryFee] = useState((initialData as { recoveryFee?: string })?.recoveryFee || (langueDoc === 'pt' ? '40 € (apenas B2B)' : '40 € (BtoB uniquement)'))
  const [escompte, setEscompte] = useState((initialData as { escompte?: string })?.escompte || ESCOMPTES[0])

  // Notes
  const [notes, setNotes] = useState(initialData?.notes || '')

  return {
    ribLu: infosPaiement !== null, ribMasque, profileIban, profileBic, paymentMode, setPaymentMode, paymentDelay, setPaymentDelay,
    penaltyRate, setPenaltyRate, recoveryFee, setRecoveryFee, escompte, setEscompte, notes, setNotes,
  }
}
