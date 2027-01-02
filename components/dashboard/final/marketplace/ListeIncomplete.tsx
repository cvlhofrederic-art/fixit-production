'use client'

import { useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useLocale } from '@/lib/i18n/context'
import { EtatVide } from '../commun/EtatVide'
import { phraseDuManque, type Manque } from '../commun/manque'
import { refusEnMots } from './textes'

/** À la place d'une liste qui ne s'est pas lue. `relire` rend faux si elle échoue encore. */
export function ListeNonLue({ manque, relire }: Readonly<{ manque: Manque; relire: () => Promise<boolean> }>) {
  const isPt = useLocale() === 'pt'
  const [enCours, setEnCours] = useState(false)
  const reessayer = async () => {
    setEnCours(true)
    const relue = await relire()
    setEnCours(false)
    if (!relue) toast.error(refusEnMots(0, isPt))
  }
  return (
    <EtatVide carte titre={phraseDuManque(manque, isPt)}>
      <button type="button" className="btn" disabled={enCours} onClick={() => void reessayer()}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
    </EtatVide>
  )
}

/** Sous une liste dont le serveur n'a rendu que les plus récents. */
export function SuiteNonLue({ coupee }: Readonly<{ coupee: boolean }>) {
  const isPt = useLocale() === 'pt'
  return coupee && <p className="cap">{phraseDuManque('incomplète', isPt)}</p>
}
