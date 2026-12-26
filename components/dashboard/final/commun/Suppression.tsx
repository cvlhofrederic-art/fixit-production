'use client'

import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { COUPER } from './classes'
import { Fenetre } from './Fenetre'

interface SuppressionProps {
  /** Nom de l'écran, au-dessus du titre. */
  ecran: string
  titre: string
  /** Bouton rouge. */
  action: string
  /** Rend vrai une fois supprimé ; en cas de refus, la raison est déjà affichée. */
  supprimer: () => Promise<boolean>
  fermer: () => void
  /** Bouton « Annuler » à côté, quand la maquette en montre un. */
  avecAnnuler?: boolean
  children: ReactNode
}

/** Suppression à confirmer. Un refus laisse la fenêtre ouverte. */
export function Suppression({ ecran, titre, action, supprimer, fermer, avecAnnuler, children }: Readonly<SuppressionProps>) {
  const isPt = useLocale() === 'pt'
  const [refusee, setRefusee] = useState(false)
  const valider = async () => {
    if (await supprimer()) fermer()
    else setRefusee(true)
  }
  // Sans inviter à réessayer : le plus souvent autre chose y est rattaché, et le serveur le dit.
  const refus = isPt ? 'Nada foi eliminado.' : "Rien n'a été supprimé."
  return (
    <Fenetre suppression avecAnnuler={avecAnnuler} icone={Trash2} couleur="r" ecran={ecran} titre={titre} action={action} erreur={refusee ? refus : undefined} fermer={fermer} valider={valider}>
      <p className="dlg-p" style={COUPER}>{children}</p>
    </Fenetre>
  )
}
