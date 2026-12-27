'use client'

import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { RapportsDuCompte } from '@/hooks/dashboard/useRapports'
import { useLocale } from '@/lib/i18n/context'
import type { RapportIntervention } from '@/lib/rapports-intervention'
import { Fenetre } from '../commun/Fenetre'
import { enPhrase } from './lignes'

interface SupprimerRapportProps extends Pick<RapportsDuCompte, 'supprimer'> {
  rapport: RapportIntervention
  fermer: () => void
}

/** Confirmation avant de supprimer un rapport. */
export default function SupprimerRapport({ rapport: { id, rapportNumber }, supprimer, fermer }: Readonly<SupprimerRapportProps>) {
  const isPt = useLocale() === 'pt'
  const valider = async () => {
    // Un refus est déjà expliqué par un message : le rapport reste, et la fenêtre aussi pour un nouvel essai.
    if (!await supprimer(id)) return
    toast.success(isPt ? enPhrase('Relatório', rapportNumber, 'eliminado') : enPhrase('Rapport', rapportNumber, 'supprimé'))
    fermer()
  }
  const [celuiCi, article] = isPt ? ['Este relatório', 'O relatório'] : ['Ce rapport', 'Le rapport']
  const quoi = rapportNumber ? <>{article} <b>{rapportNumber}</b></> : celuiCi
  return (
    <Fenetre
      ecran={isPt ? 'Relatórios de obra' : 'Rapports de chantier'} titre={isPt ? 'Eliminar relatório' : 'Supprimer le rapport'} icone={Trash2} couleur="r"
      suppression action={isPt ? 'Eliminar' : 'Supprimer'} fermer={fermer} valider={valider}
    >
      <p className="dlg-p">
        {quoi}{' '}
        {isPt
          ? 'vai ser eliminado. As fotos associadas ficam na galeria, sem relatório.'
          : 'va être supprimé. Les photos associées restent dans la galerie, sans rapport.'}
      </p>
    </Fenetre>
  )
}
