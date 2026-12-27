'use client'

import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useLocale } from '@/lib/i18n/context'
import { couperUnMotLong } from '../commun/classes'
import { Fenetre } from '../commun/Fenetre'
import { NON_ENREGISTRE } from '../commun/stockage'
import { entreGuillemets, type LigneReference } from './lignes'
import { nomDeLEcran } from './messages'

interface RetirerReferenceProps {
  ligne: LigneReference
  /** Faux : le navigateur n'a rien changé. */
  retirer: (id: string) => boolean
  apres: () => void
  fermer: () => void
}

/** Confirmation avant de retirer une référence de la liste ; sa photo, elle, reste sur le serveur. */
export default function RetirerReference({ ligne: { id, titre }, retirer, apres, fermer }: Readonly<RetirerReferenceProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<string>()
  const nom = entreGuillemets(titre, isPt)
  const valider = () => {
    if (!id || !retirer(id)) { setErreur(NON_ENREGISTRE[isPt ? 'pt' : 'fr']); return }
    toast.success(isPt ? 'Referência retirada' : 'Référence retirée')
    fermer()
    apres()
  }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Retirar a referência' : 'Retirer la référence'} icone={Trash2} couleur="r"
      suppression avecAnnuler action={isPt ? 'Retirar da lista' : 'Retirer de la liste'} erreur={erreur} fermer={fermer} valider={valider}
    >
      <p className="dlg-p" style={couperUnMotLong(titre)}>
        {isPt ? `A obra ${nom} sai da sua lista de referências. A fotografia continua guardada no servidor.` : `Le chantier ${nom} quitte votre liste de références. Sa photo reste gardée sur le serveur.`}
      </p>
    </Fenetre>
  )
}
