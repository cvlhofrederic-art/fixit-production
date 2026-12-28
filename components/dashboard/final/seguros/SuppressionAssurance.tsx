import { toast } from 'sonner'
import type { ActionsSeguros } from '@/hooks/dashboard/useSegurosEcran'
import type { SeguroEcran } from '@/lib/btp/seguros-regles'
import { INSECABLE } from '../commun/formats'
import { Suppression } from '../commun/Suppression'
import { messageDuRefus, nomDeLEcran, typeEtCible, type Noms } from './textes'

interface SuppressionAssuranceProps {
  seguro: SeguroEcran
  noms: Noms
  supprimer: ActionsSeguros['supprimer']
  fini: () => void
  fermer: () => void
}

export default function SuppressionAssurance({ seguro, noms, supprimer, fini, fermer }: Readonly<SuppressionAssuranceProps>) {
  const { isPt } = noms
  const envoyer = async () => {
    const resultat = await supprimer(seguro.id)
    if (resultat.ok) {
      toast.success(isPt ? 'Seguro apagado' : 'Assurance supprimée')
      fini()
    } else toast.error(messageDuRefus(resultat.code, isPt))
    return resultat.ok
  }
  const nom = typeEtCible(seguro, noms)
  // Sans numéro de police, c'est l'assurance elle-même que la question nomme.
  const nommee = seguro.numeroPolice ? <><b>{seguro.numeroPolice}</b> ({nom})</> : <b>{nom}</b>
  return (
    <Suppression
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Apagar o seguro' : "Supprimer l'assurance"} action={isPt ? 'Apagar' : 'Supprimer'}
      avecAnnuler supprimer={envoyer} fermer={fermer}
    >
      {isPt ? 'Apagar a apólice' : 'Supprimer la police'} {nommee}{isPt ? '? Esta ação não pode ser anulada.' : `${INSECABLE}? Cette action est irréversible.`}
    </Suppression>
  )
}
