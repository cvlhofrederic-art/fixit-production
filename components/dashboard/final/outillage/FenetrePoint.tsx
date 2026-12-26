'use client'

import { useState } from 'react'
import { MapPin } from 'lucide-react'
import { toast } from 'sonner'
import type { ActionsOutillage } from '@/hooks/dashboard/useOutillage'
import { saisieDuPoint } from '@/lib/btp/outillage-ecran'
import { LIMITES_POINT, type PointOutillage } from '@/lib/btp/outillage-emplacements'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { messageDuRefus, nomDeLEcran } from './lignes'

export const POINT_VIDE = { nom: '', adresse: '' }
export type SaisieDuPoint = typeof POINT_VIDE

interface FenetrePointProps {
  /** Point à modifier ; absent : un nouveau point. */
  point?: PointOutillage
  /** Saisie d'un nouveau point, gardée par l'écran quand la fenêtre se ferme. */
  nouveau: SaisieDuPoint
  setNouveau: (saisie: SaisieDuPoint) => void
  enregistrerPoint: ActionsOutillage['enregistrerPoint']
  fermer: () => void
}

/** Fenêtre d'un point de chantier : un lieu de la société, avec le nom et l'adresse de son choix. */
export default function FenetrePoint({ point, nouveau, setNouveau, enregistrerPoint, fermer }: Readonly<FenetrePointProps>) {
  const isPt = useLocale() === 'pt'
  const [modifie, setModifie] = useState(point && { nom: point.nom, adresse: point.adresse ?? '' })
  const [sansNom, setSansNom] = useState(false)
  const [erreur, setErreur] = useState('')
  const saisie = modifie ?? nouveau
  const modifier = (champs: Partial<SaisieDuPoint>) => {
    setSansNom(false)
    setErreur('')
    if (point) setModifie({ ...saisie, ...champs })
    else setNouveau({ ...saisie, ...champs })
  }

  const valider = async () => {
    const saisi = saisieDuPoint(saisie.nom, saisie.adresse)
    if (!saisi) {
      setSansNom(true)
      setErreur(isPt ? 'Indique o nome do ponto de obra.' : 'Indiquez le nom du point de chantier.')
      return
    }
    const resultat = await enregistrerPoint(point ?? null, saisi)
    if (!resultat) return
    if (!resultat.ok) {
      setErreur(messageDuRefus(resultat.code, isPt))
      return
    }
    if (!point) setNouveau(POINT_VIDE)
    const enregistre = isPt ? 'Ponto de obra guardado' : 'Point de chantier enregistré'
    const ajoute = isPt ? 'Ponto de obra adicionado' : 'Point de chantier ajouté'
    toast.success(point ? enregistre : ajoute)
    fermer()
  }

  const textes = isPt
    ? { nouveau: 'Novo ponto de obra', modifier: 'Editar ponto de obra', ajouter: 'Adicionar', enregistrer: 'Guardar' }
    : { nouveau: 'Nouveau point de chantier', modifier: 'Modifier le point de chantier', ajouter: 'Ajouter', enregistrer: 'Enregistrer' }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={point ? textes.modifier : textes.nouveau} icone={MapPin} couleur="p"
      action={point ? textes.enregistrer : textes.ajouter} erreur={erreur} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <Champ
          libelle={isPt ? 'Nome' : 'Nom'} icone={MapPin} couleur="p" required maxLength={LIMITES_POINT.nom} enErreur={sansNom}
          value={saisie.nom} onChange={(e) => modifier({ nom: e.target.value })}
        />
        <Champ
          libelle={isPt ? 'Morada' : 'Adresse'} icone={MapPin} couleur="p" maxLength={LIMITES_POINT.adresse}
          value={saisie.adresse} onChange={(e) => modifier({ adresse: e.target.value })}
        />
      </div>
    </Fenetre>
  )
}
