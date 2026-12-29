'use client'

import { Download } from 'lucide-react'
import { useToutTelecharger, type EntreeToutTelecharger } from '@/hooks/dashboard/useDocumentsSalarie'

// « Tout télécharger » : tous les documents d'une fiche et/ou de l'entreprise en une seule archive ZIP, rangée par
// rubrique (Fiches de paie, Contrat de travail, Documents de l'entreprise…). Un seul document : lui seul, sans archive.
// Absent de l'appli Vitfix Pro (voir api-documents.ts) : chaque document s'y télécharge par son bouton.

export function BoutonToutTelecharger(props: EntreeToutTelecharger) {
  const { isPt } = props
  const { disponible, progression, lancer } = useToutTelecharger(props)

  if (!disponible) return null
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
