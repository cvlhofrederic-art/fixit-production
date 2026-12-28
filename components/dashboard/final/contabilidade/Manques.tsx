import { RefreshCw } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { phraseDuManque, type Manque } from '../commun/manque'

interface ManquesProps {
  manque: Manque
  relire: () => void
}

/** À la place d'une liste absente : pourquoi, et de quoi la redemander si le serveur n'a pas répondu. */
export function ListeAbsente({ manque, relire }: Readonly<ManquesProps>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="vazio" role="status">
      <p>{phraseDuManque(manque, isPt)}</p>
      {manque === 'non lue' && (
        <button type="button" className="btn btn-sm mt" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      )}
    </div>
  )
}
