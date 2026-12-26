'use client'

import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import type { ComptesEquipe } from '@/hooks/dashboard/useComptesEquipe'
import { useLocale } from '@/lib/i18n/context'
import { Fenetre } from '../commun/Fenetre'
import { ADRESSE_A_LA_LIGNE, deNom, particuleDe, type LigneCompte } from './lignes'
import { listeDouteuse, raisonDuRefus } from './refus'

interface SupprimerCompteProps {
  ligne: LigneCompte
  comptes: Pick<ComptesEquipe, 'supprimer' | 'relire'>
  supprime: () => void
  fermer: () => void
}

/** Suppression à confirmer. Un refus laisse la fenêtre ouverte et dit pourquoi. */
export default function SupprimerCompte({ ligne: { nom, email, compte }, comptes, supprime, fermer }: Readonly<SupprimerCompteProps>) {
  const isPt = useLocale() === 'pt'
  const [erreur, setErreur] = useState<string>()
  const valider = async () => {
    const reponse = await comptes.supprimer(compte)
    if (!reponse.reussi) {
      if (listeDouteuse(reponse)) comptes.relire()
      return setErreur(raisonDuRefus(reponse, isPt))
    }
    toast.success(isPt ? `Conta de ${nom} eliminada` : `Compte ${deNom(nom)} supprimé`)
    supprime()
  }
  const adresse = email && email !== nom ? ` (${email})` : ''
  return (
    <Fenetre
      suppression icone={Trash2} couleur="r" ecran={isPt ? 'Contas de utilizadores' : 'Comptes utilisateurs'} titre={isPt ? 'Eliminar conta' : 'Supprimer le compte'}
      action={isPt ? 'Eliminar' : 'Supprimer'} erreur={erreur} fermer={fermer} valider={valider}
    >
      <p className="dlg-p" style={ADRESSE_A_LA_LIGNE}>
        {isPt
          ? <>A conta de <b>{nom}</b>{adresse} vai ser eliminada. Esta pessoa perde o acesso à empresa; poderá convidá-la de novo.</>
          : <>Le compte {particuleDe(nom)}<b>{nom}</b>{adresse} va être supprimé. Cette personne perd l&apos;accès à la société ; vous pourrez l&apos;inviter de nouveau.</>}
      </p>
    </Fenetre>
  )
}
