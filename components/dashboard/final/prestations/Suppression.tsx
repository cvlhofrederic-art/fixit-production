'use client'

import { useState, type ReactNode } from 'react'
import { Trash2 } from 'lucide-react'
import type { ResultatEnregistrement } from '@/hooks/dashboard/usePrestationsBtp'
import { useLocale } from '@/lib/i18n/context'
import { Fenetre } from '../commun/Fenetre'
import { NON_ENREGISTRE } from '../commun/stockage'
import { VUES } from './lignes'

interface SuppressionProps {
  titre: string
  /** Bouton rouge. */
  action: string
  supprimer: () => ResultatEnregistrement | Promise<ResultatEnregistrement>
  fermer: () => void
  children: ReactNode
}

/** Suppression à confirmer. La fenêtre ne reste ouverte que si le navigateur n'a pas pu enregistrer : un refus s'explique lui-même. */
export default function Suppression({ titre, action, supprimer, fermer, children }: Readonly<SuppressionProps>) {
  const langue = useLocale() === 'pt' ? 'pt' : 'fr'
  const [erreur, setErreur] = useState<string>()
  const valider = async () => {
    const resultat = await supprimer()
    if (!resultat.ok && resultat.raison === 'stockage') setErreur(NON_ENREGISTRE[langue])
    else fermer()
  }
  return (
    <Fenetre
      suppression avecAnnuler icone={Trash2} couleur="r" ecran={VUES.prest[langue]} titre={titre}
      action={action} erreur={erreur} fermer={fermer} valider={valider}
    >
      <p className="dlg-p">{children}</p>
    </Fenetre>
  )
}
