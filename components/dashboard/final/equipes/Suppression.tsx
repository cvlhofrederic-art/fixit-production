'use client'

import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Fenetre } from '../commun/Fenetre'

interface SuppressionProps {
  titre: string
  /** Bouton rouge. */
  action: string
  /** Rend vrai une fois supprimé ; en cas de refus, la raison est déjà affichée. */
  supprimer: () => Promise<boolean>
  fermer: () => void
  children: ReactNode
}

/** Suppression à confirmer, d'une personne, d'une équipe ou d'un document. Un refus laisse la fenêtre ouverte. */
export default function Suppression({ titre, action, supprimer, fermer, children }: Readonly<SuppressionProps>) {
  const isPt = useLocale() === 'pt'
  const [refusee, setRefusee] = useState(false)
  const valider = async () => {
    if (await supprimer()) fermer()
    else setRefusee(true)
  }
  // Sans inviter à réessayer : le plus souvent autre chose y est rattaché, et le serveur le dit.
  const refus = isPt ? 'Nada foi eliminado.' : "Rien n'a été supprimé."
  return (
    <Fenetre suppression icone={Trash2} couleur="r" ecran={isPt ? 'Equipas' : 'Équipes'} titre={titre} action={action} erreur={refusee ? refus : undefined} fermer={fermer} valider={valider}>
      <p className="dlg-p">{children}</p>
    </Fenetre>
  )
}
