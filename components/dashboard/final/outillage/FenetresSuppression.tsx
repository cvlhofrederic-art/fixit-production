'use client'

import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ActionsOutillage, ResultatOutillage } from '@/hooks/dashboard/useOutillage'
import { nombreA } from '@/lib/btp/outillage-ecran'
import { contenuDe, emplacementDe, type PointOutillage } from '@/lib/btp/outillage-emplacements'
import type { OutilEcran } from '@/lib/btp/outillage-regles'
import { contenuLaisseSurPlace } from '@/lib/btp/outillage-textes'
import { Fenetre } from '../commun/Fenetre'
import { apostropheDroite } from '../commun/formats'
import { messageDuRefus, nomDeLEcran, nomDuLieu, type Lieux } from './lignes'

interface ConfirmationProps {
  titre: string
  envoyer: () => Promise<ResultatOutillage | null>
  /** Message une fois que c'est fait. */
  fait: string
  isPt: boolean
  fermer: () => void
  children: ReactNode
}

function Confirmation({ titre, envoyer, fait, isPt, fermer, children }: Readonly<ConfirmationProps>) {
  const [erreur, setErreur] = useState('')
  const valider = async () => {
    const resultat = await envoyer()
    if (!resultat) return
    if (!resultat.ok) {
      setErreur(messageDuRefus(resultat.code, isPt))
      return
    }
    toast.success(fait)
    fermer()
  }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={titre} icone={Trash2} couleur="r" suppression action={isPt ? 'Eliminar' : 'Supprimer'}
      erreur={erreur} fermer={fermer} valider={valider}
    >
      <p className="dlg-p">{children}</p>
    </Fenetre>
  )
}

interface SuppressionProps {
  lieux: Lieux
  fermer: () => void
}

/** Un outil ou un véhicule quitte l'inventaire ; les vérifications passées le citent encore. */
export function SupprimerElement({ element, lieux, retirer, fermer }: Readonly<SuppressionProps & Pick<ActionsOutillage, 'retirer'> & { element: OutilEcran }>) {
  const { contexte, isPt } = lieux
  const vehicule = element.type === 'vehicule'
  // Les outils d'un véhicule supprimé restent là où il était.
  const reste = vehicule ? contenuLaisseSurPlace(contenuDe(contexte.outils, element.id).length, nomDuLieu(emplacementDe(element), lieux), isPt) : ''
  return (
    <Confirmation
      titre={isPt ? 'Eliminar' : 'Supprimer'} envoyer={() => retirer(element.id)} fait={`${element.nom} ${isPt ? 'eliminado' : 'supprimé'}`} isPt={isPt} fermer={fermer}
    >
      <b>{element.nom}</b> {isPt ? 'vai ser eliminado do inventário.' : "va être supprimé de l'inventaire."}{reste && ` ${apostropheDroite(reste)}`}
    </Confirmation>
  )
}

/** Un point de chantier supprimé rend à l'entrepôt ce qui s'y trouvait. */
export function SupprimerPoint({ point, lieux, supprimerPoint, fermer }: Readonly<SuppressionProps & Pick<ActionsOutillage, 'supprimerPoint'> & { point: PointOutillage }>) {
  const { contexte, parId, isPt } = lieux
  const occupe = nombreA({ type: 'point', id: point.id }, contexte.outils, parId) > 0
  return (
    <Confirmation
      titre={isPt ? 'Eliminar ponto de obra' : 'Supprimer le point de chantier'} envoyer={() => supprimerPoint(point.id)}
      fait={isPt ? 'Ponto de obra eliminado' : 'Point de chantier supprimé'} isPt={isPt} fermer={fermer}
    >
      <b>{point.nom}</b> {isPt ? 'vai ser eliminado.' : 'va être supprimé.'}
      {occupe && (isPt ? ' As ferramentas que lá estão passam para o Armazém.' : " Les outils qui s'y trouvent passent à l'Entrepôt.")}
    </Confirmation>
  )
}
