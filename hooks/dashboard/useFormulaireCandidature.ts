'use client'

import { useState, type FormEvent } from 'react'
import { envoyerCandidature } from '@/lib/marches/envoyer-candidature'

interface EntreeFormulaire {
  ficheId: string | undefined
  marcheId: string | undefined
  isSociete: boolean
  isPt: boolean
  /** Candidature enregistrée. */
  apresEnvoi: () => void
}

/** Formulaire « Candidater » de l'écran de l'artisan et de l'écran d'origine de la société. */
export function useFormulaireCandidature({ ficheId, marcheId, isSociete, isPt, apresEnvoi }: EntreeFormulaire) {
  const [showBidForm, setShowBidForm] = useState(false)
  const [bidPrice, setBidPrice] = useState('')
  const [bidTimeline, setBidTimeline] = useState('')
  const [bidDescription, setBidDescription] = useState('')
  const [bidMaterials, setBidMaterials] = useState(false)
  const [bidGuarantee, setBidGuarantee] = useState('')
  const [bidEffectif, setBidEffectif] = useState('')
  const [bidSubmitting, setBidSubmitting] = useState(false)
  const [bidError, setBidError] = useState('')
  const [bidSuccess, setBidSuccess] = useState(false)

  const vider = () => {
    setBidPrice('')
    setBidTimeline('')
    setBidDescription('')
    setBidMaterials(false)
    setBidGuarantee('')
    setBidEffectif('')
  }

  const handleSubmitBid = async (e: FormEvent) => {
    e.preventDefault()
    if (!marcheId || !ficheId) return
    setBidError('')
    setBidSubmitting(true)
    setBidSuccess(false)
    try {
      const refus = await envoyerCandidature(isSociete, ficheId, marcheId, {
        price: Number.parseFloat(bidPrice),
        timeline: bidTimeline,
        description: bidDescription,
        materials_included: bidMaterials,
        guarantee: bidGuarantee || null,
        effectif: bidEffectif ? Number.parseInt(bidEffectif) : null,
      })
      if (refus !== null) throw new Error(refus || (isPt ? 'Erro ao enviar a candidatura' : 'Submission failed'))
      setBidSuccess(true)
      vider()
      apresEnvoi()
      setTimeout(() => {
        setShowBidForm(false)
        setBidSuccess(false)
      }, 2500)
    } catch (err) {
      setBidError((err instanceof Error && err.message) || (isPt ? 'Erro ao enviar' : 'Erreur lors de l\'envoi'))
    } finally {
      setBidSubmitting(false)
    }
  }

  const fermerLeFormulaire = () => {
    setShowBidForm(false)
    setBidError('')
    setBidSuccess(false)
  }

  return {
    showBidForm, setShowBidForm, bidPrice, setBidPrice, bidTimeline, setBidTimeline, bidDescription, setBidDescription,
    bidMaterials, setBidMaterials, bidGuarantee, setBidGuarantee, bidEffectif, setBidEffectif,
    bidSubmitting, bidError, setBidError, bidSuccess, handleSubmitBid, fermerLeFormulaire,
  }
}
