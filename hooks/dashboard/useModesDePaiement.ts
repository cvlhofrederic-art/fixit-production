'use client'

import { useEffect, useState } from 'react'
import { messageRefusDocuments } from '@/lib/documents/messages-refus'
import { supabase } from '@/lib/supabase'
import type { Annonce } from './annonce'
import { apresLEnvoi, suivreLEnvoi } from './envoisDuProfil'

export interface PaymentMode {
  type: 'virement' | 'stripe' | 'cheque' | 'especes' | 'autre'
  iban?: string
  bic?: string
  titulaire?: string
  lien?: string
  ordre?: string
  description?: string
  actif: boolean
}

/** Corps de l'enregistrement : les modes et les deux cases partent toujours ensemble. */
export interface ReglagesDePaiement {
  paiement_modes: PaymentMode[]
  paiement_mention_devis: boolean
  paiement_mention_facture: boolean
}

const PAR_DEFAUT: ReglagesDePaiement = {
  paiement_modes: [
    { type: 'virement', iban: '', bic: '', titulaire: '', actif: false },
    { type: 'stripe', lien: '', actif: false },
    { type: 'cheque', ordre: '', actif: false },
    { type: 'especes', actif: false },
    { type: 'autre', description: '', actif: false },
  ],
  paiement_mention_devis: true,
  paiement_mention_facture: true,
}

const ADRESSE = '/api/artisan-payment-info'

export function formatIban(raw: string): string {
  return raw.replaceAll(/\s/g, '').replaceAll(/(.{4})/g, '$1 ').trim()
}

export function isValidIban(iban: string): boolean {
  return /^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban.replaceAll(/\s/g, ''))
}

/** Undefined : pas de session, rien n'a été lu. */
async function lireLesReglages(): Promise<ReglagesDePaiement | undefined> {
  const token = (await supabase.auth.getSession()).data.session?.access_token
  if (!token) return undefined
  const res = await fetch(ADRESSE, { headers: { Authorization: `Bearer ${token}` } })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const data = await res.json() as Partial<Record<keyof ReglagesDePaiement, unknown>>
  const modes = data.paiement_modes || PAR_DEFAUT.paiement_modes
  if (!Array.isArray(modes)) throw new TypeError('modes de paiement illisibles')
  return {
    paiement_modes: (modes as Array<PaymentMode | null>).filter((mode) => mode !== null),
    paiement_mention_devis: (data.paiement_mention_devis ?? true) as boolean,
    paiement_mention_facture: (data.paiement_mention_facture ?? true) as boolean,
  }
}

async function envoyerLesReglages(reglages: ReglagesDePaiement, isPt: boolean): Promise<Annonce> {
  try {
    const token = (await supabase.auth.getSession()).data.session?.access_token
    if (!token) return { type: 'error', text: isPt ? 'Sessão expirada' : 'Session expirée' }
    const res = await fetch(ADRESSE, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(reglages),
    })
    if (res.ok) return { type: 'success', text: isPt ? 'Informações de pagamento guardadas' : 'Informations de paiement enregistrées' }
    const refus = await res.json().catch(() => ({}))
    const motif = messageRefusDocuments({ message: refus.error || res.statusText, code: refus.code }, isPt)
    return { type: 'error', text: `${isPt ? 'Erro' : 'Erreur'}: ${motif}`, statut: refus.code ? undefined : res.status }
  } catch (e) {
    console.error('Payment info save failed:', e)
    return { type: 'error', text: isPt ? 'Erro ao guardar as informações de pagamento' : 'Erreur lors de la sauvegarde des informations de paiement' }
  }
}

/** Modes de paiement de la fiche, imprimés sur ses devis et ses factures : lecture, saisie et enregistrement. */
export function useModesDePaiement(artisanId: string | undefined, isPt: boolean) {
  const [reglages, setReglages] = useState(PAR_DEFAUT)
  /** Ce que portent les documents aujourd'hui ; null tant que rien n'a été lu. */
  const [enregistres, setEnregistres] = useState<ReglagesDePaiement | null>(null)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [loading, setLoading] = useState(true)
  const [illisible, setIllisible] = useState(false)
  const [lecture, setLecture] = useState(0)

  useEffect(() => {
    if (!artisanId) return
    let cancelled = false
    void (async () => {
      try {
        await apresLEnvoi(`paiement-${artisanId}`)
        const lus = await lireLesReglages()
        if (cancelled) return
        setIllisible(!lus)
        if (!lus) return
        setReglages(lus)
        setEnregistres(lus)
      } catch (e) {
        console.warn('Payment info load failed:', e)
        if (!cancelled) setIllisible(true)
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [artisanId, lecture])

  const modifier = (changements: Partial<ReglagesDePaiement>) => {
    setReglages((avant) => ({ ...avant, ...changements }))
    setSaved(false)
  }

  return {
    reglages, enregistres, saving, saved, loading, illisible, modifier,
    updateMode: (idx: number, patch: Partial<PaymentMode>) => modifier({
      paiement_modes: reglages.paiement_modes.map((mode, rang) => (rang === idx ? { ...mode, ...patch } : mode)),
    }),
    enregistrer: async (): Promise<Annonce> => {
      setSaving(true)
      const annonce = await suivreLEnvoi(`paiement-${artisanId}`, envoyerLesReglages(reglages, isPt))
      if (annonce.type === 'success') {
        setSaved(true)
        setEnregistres(reglages)
      }
      setSaving(false)
      return annonce
    },
    relire: () => {
      setLoading(true)
      setLecture((n) => n + 1)
    },
  }
}

export type PaiementDuPro = ReturnType<typeof useModesDePaiement>
