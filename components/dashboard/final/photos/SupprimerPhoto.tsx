'use client'

import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { PhotosDuCompte } from '@/hooks/dashboard/usePhotosChantier'
import { useLocale } from '@/lib/i18n/context'
import { Fenetre } from '../commun/Fenetre'
import type { LignePhoto } from './lignes'
import { messageDuRefus, nomDeLEcran } from './messages'

interface SupprimerPhotoProps extends Pick<PhotosDuCompte, 'supprimer'> {
  ligne: LignePhoto
  relire: () => Promise<void>
  fermer: () => void
}

/** Confirmation avant de supprimer une photo ; dit de quel rapport elle disparaît. */
export default function SupprimerPhoto({ ligne: { id, titre, rapport }, supprimer, relire, fermer }: Readonly<SupprimerPhotoProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<string>()
  const valider = async () => {
    setErreur(undefined)
    const issue = await supprimer(id)
    if (issue === 'introuvable') void relire()
    if (issue !== 'fait') { setErreur(messageDuRefus(issue, isPt)); return }
    toast.success(isPt ? 'Foto eliminada' : 'Photo supprimée')
    // La carte peut quitter la grille : relire d'abord, pour que la fenêtre rende le focus à un bouton qui existe encore.
    await relire()
    fermer()
  }
  const suite = rapport ? disparition(rapport.numero, isPt) : ''
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Eliminar a foto' : 'Supprimer la photo'} icone={Trash2} couleur="r"
      suppression action={isPt ? 'Eliminar' : 'Supprimer'} erreur={erreur} fermer={fermer} valider={valider}
    >
      <p className="dlg-p">
        {isPt ? `A foto «${titre}» vai ser eliminada${suite}. Esta ação não pode ser anulada.` : `La photo «\u00a0${titre}\u00a0» va être supprimée${suite}. Cette action est irréversible.`}
      </p>
    </Fenetre>
  )
}

function disparition(numero: string, isPt: boolean): string {
  if (!numero) return isPt ? ' e deixa de aparecer no seu relatório' : " et n'apparaîtra plus dans son rapport"
  return `${isPt ? ' e deixa de aparecer no relatório' : " et n'apparaîtra plus dans le rapport"} ${numero}`
}
