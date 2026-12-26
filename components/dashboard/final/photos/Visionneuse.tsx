'use client'

import { useLayoutEffect, useRef } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { garderLeFocusDans } from '@/components/dashboard/nouveau/garder-le-focus'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import { useLocale } from '@/lib/i18n/context'
import { rendreLeFocus } from '../commun/focus'
import type { LignePhoto } from './lignes'
import { useImageDePhoto } from './useImageDePhoto'

/** Photo en grand, sur toute la page. Un clic n'importe où ou Échap la referme. */
export default function Visionneuse({ ligne, fermer }: Readonly<{ ligne: LignePhoto; fermer: () => void }>) {
  const isPt = useLocale() === 'pt'
  const croix = useRef<HTMLButtonElement>(null)
  useFermetureParEchap(true, fermer)

  // Le focus va à la croix, puis revient à la photo de la grille. Derrière, la page ne défile pas.
  useLayoutEffect(() => {
    const depart = document.activeElement
    croix.current?.focus()
    const defilement = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = defilement
      rendreLeFocus(depart)
    }
  }, [])

  const { url, titre, dateEtHeure, position, rendezVous } = ligne
  const image = useImageDePhoto(url, titre)
  const details = [rendezVous?.nom ?? (isPt ? 'Não associada' : 'Non associée'), dateEtHeure, position].filter(Boolean)
  return createPortal(
    <div className="vfx" role="presentation" onClick={fermer} onKeyDown={garderLeFocusDans}>
      <div className="fo-lb" role="dialog" aria-modal="true" aria-label={titre}>
        <button type="button" className="fo-lbx" aria-label={isPt ? 'Fechar' : 'Fermer'} ref={croix}><X className="i" aria-hidden="true" /></button>
        {/* La rangée prend la hauteur du cadre, limitée à l'écran : sans cela, le bas d'une photo serait rogné. */}
        <div className={`fo-lbi ${image.cadre}`} style={{ gridTemplateRows: 'minmax(0, 1fr)' }}>{image.contenu}</div>
        <p><b>{titre}</b>{details.map((detail) => ` · ${detail}`)}</p>
      </div>
    </div>,
    document.body,
  )
}
