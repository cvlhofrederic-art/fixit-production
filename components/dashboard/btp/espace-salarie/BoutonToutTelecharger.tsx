'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Download } from 'lucide-react'
import { messageDocumentsSalaries } from '@/lib/btp/espace-salarie'
import { telechargerTout, toutTelechargerDisponible } from './api-documents'

// « Tout télécharger » : tous les documents d'une fiche et/ou de l'entreprise en une seule archive ZIP, rangée par
// rubrique (Fiches de paie, Contrat de travail, Documents de l'entreprise…). Un seul document : lui seul, sans archive.
// Absent de l'appli Vitfix Pro (voir api-documents.ts) : chaque document s'y télécharge par son bouton.

/** Morceau de nom d'archive sûr sur tous les systèmes (« Mes_documents_Ana_Costa_2026-12-04 »). */
export function morceauDeNom(texte: string): string {
  return texte.normalize('NFC').replace(/[\\/:*?"<>|\p{Cc}\p{Cf}]+/gu, '').trim().replace(/\s+/g, '_').slice(0, 60)
}

interface Props {
  /** Fiches (identifiants) et/ou « entreprise ». */
  cibles: readonly string[]
  /** Nom de l'archive, sans extension ni date (la date du jour est ajoutée). */
  nomArchive: string
  isPt: boolean
  /** Après un téléchargement réussi (les documents de la fiche du salarié sont alors notés comme reçus). */
  onTelecharge?: () => void
}

export function BoutonToutTelecharger({ cibles, nomArchive, isPt, onTelecharge }: Props) {
  const [progression, setProgression] = useState<{ faits: number; total: number } | null>(null)

  const lancer = async () => {
    setProgression({ faits: 0, total: 0 })
    const jour = new Date()
    const date = `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, '0')}-${String(jour.getDate()).padStart(2, '0')}`
    const resultat = await telechargerTout(cibles, {
      nomArchive: `${morceauDeNom(nomArchive) || 'documents'}_${date}`,
      isPt,
      onProgression: (faits, total) => setProgression({ faits, total }),
    })
    setProgression(null)
    if (!resultat.ok) { toast.error(messageDocumentsSalaries(resultat.code, isPt)); return }
    if (resultat.telecharges === 0) { toast.info(isPt ? 'Ainda não há documentos para descarregar.' : 'Aucun document à télécharger pour l’instant.'); return }
    if (resultat.echecs.length > 0) {
      toast.warning(isPt
        ? `${resultat.telecharges} documento(s) descarregado(s). Não foi possível ler: ${resultat.echecs.join(', ')}.`
        : `${resultat.telecharges} document(s) téléchargé(s). Illisible(s) : ${resultat.echecs.join(', ')}.`)
    } else {
      toast.success(isPt ? `${resultat.telecharges} documento(s) descarregado(s).` : `${resultat.telecharges} document(s) téléchargé(s).`)
    }
    onTelecharge?.()
  }

  if (!toutTelechargerDisponible()) return null
  const occupe = progression !== null
  let libelle = isPt ? 'Descarregar tudo' : 'Tout télécharger'
  if (occupe) {
    libelle = progression.total > 0
      ? `${isPt ? 'A descarregar' : 'Téléchargement'} ${progression.faits}/${progression.total}…`
      : (isPt ? 'A preparar…' : 'Préparation…')
  }
  return (
    <button type="button" className="v5-btn v5-btn-sm" disabled={occupe} aria-busy={occupe} onClick={() => { void lancer() }}>
      <Download size={12} /> {libelle}
    </button>
  )
}
