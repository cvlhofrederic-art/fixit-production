import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { garderLeFocusDans } from '@/components/dashboard/nouveau/garder-le-focus'
import RentabiliteDevisModal from '@/components/dashboard/btp/RentabiliteDevisModal'
import { useFermetureParEchap } from '@/hooks/useFermetureParEchap'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { lignesApresRemiseGlobale } from '@/lib/remise-commerciale'
import { rendreLeFocus } from '../commun/focus'
import { mot } from './chiffres'

/** Main-d'œuvre chiffrée : la seule que l'analyse regarde. */
export const lignesAAnalyser = ({ lines }: Pick<EditeurDevisBtp, 'lines'>) => lines.filter(({ priceHT, qty }) => priceHT > 0 && qty > 0)

const VOILE: CSSProperties = {
  position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20, background: 'rgba(13, 13, 13, .42)',
}

/**
 * La fenêtre d'analyse pose son fond par une classe que `style jsx` ne rattache pas à son premier élément : sans ce voile, elle
 * s'écrit tout en bas de la page au lieu de passer devant.
 */
function Voile({ titre, fermer, children }: Readonly<{ titre: string; fermer: () => void; children: ReactNode }>) {
  const fenetre = useRef<HTMLDivElement>(null)
  useFermetureParEchap(true, fermer)
  useLayoutEffect(() => {
    const depart = document.activeElement
    fenetre.current?.focus()
    return () => rendreLeFocus(depart)
  }, [])
  return createPortal(
    <div role="presentation" style={VOILE} onKeyDown={garderLeFocusDans}>
      <div ref={fenetre} role="dialog" aria-modal="true" aria-label={titre} tabIndex={-1} style={{ outline: 'none' }}>{children}</div>
    </div>,
    document.body,
  )
}

/** Fenêtre d'analyse du formulaire actuel, sur le prix vraiment facturé : la remise du total est répartie sur les lignes. */
export function FenetreDeRentabilite({ ed }: Readonly<{ ed: EditeurDevisBtp }>) {
  if (!ed.showRentaModal) return null
  const { totaux } = ed
  const isPt = ed.locale === 'pt'
  const fermer = () => ed.setShowRentaModal(false)
  return (
    <Voile titre={mot(isPt, 'Rentabilidade', 'Rentabilité')} fermer={fermer}>
      <RentabiliteDevisModal
        items={lignesApresRemiseGlobale(lignesAAnalyser(ed), totaux.remise, totaux.baseRemise)} totalHT={totaux.totalHT} totalTTC={totaux.totalTTC}
        onClose={fermer} langue={isPt ? 'pt' : 'fr'}
      />
    </Voile>
  )
}
