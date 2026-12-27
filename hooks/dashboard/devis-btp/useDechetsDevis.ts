'use client'

import { useState } from 'react'
import type { DocumentInitial, LanguesDevis } from './types'

/** Gestion des déchets du chantier : contenu, et section repliée ou non. */
export function useDechetsDevis({ initialData, langueDoc }: {
  initialData: DocumentInitial; langueDoc: LanguesDevis['langueDoc']
}) {
  // Gestion des déchets de chantier (loi AGEC, décret 2020-1817).
  // Art. D.541-45-1 C. env. impose 4 infos précises dans le devis BTP.
  // Pré-rempli avec defaults raisonnables — utilisateur affine selon chantier.
  const [dechetsChantier, setDechetsChantier] = useState<{
    nature: string
    quantiteEstimee: string
    unite: string
    installationNom: string
    installationAdresse: string
    modalitesTri: string
    coutGestion: string
  }>(() => {
    const init = (initialData as { dechetsChantier?: Record<string, string> })?.dechetsChantier || {}
    return {
      nature: init.nature || 'Inertes et non dangereux non inertes',
      quantiteEstimee: init.quantiteEstimee || '',
      unite: init.unite || 'm³',
      installationNom: init.installationNom || '',
      installationAdresse: init.installationAdresse || '',
      modalitesTri: init.modalitesTri || (langueDoc === 'pt' ? 'Triagem seletiva em obra (perigosos separados dos inertes e dos não perigosos)' : 'Tri sélectif sur chantier (dangereux séparés des inertes et non dangereux)'),
      coutGestion: init.coutGestion || (langueDoc === 'pt' ? 'Incluído na prestação' : 'Inclus dans la prestation'),
    }
  })
  const [dechetsExpanded, setDechetsExpanded] = useState<boolean>(false)

  return {
    dechetsChantier, setDechetsChantier, dechetsExpanded, setDechetsExpanded,
  }
}
