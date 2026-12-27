'use client'

import { useState } from 'react'
import { FileText, Pencil } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { LONGUEUR_DU_DETAIL, motifAEnvoyer, MOTIFS_DE_REFUS } from './motifs'

interface FenetreRefusProps {
  numero: string
  /** Rend vrai une fois le refus enregistré ; sinon la raison est déjà affichée. */
  refuser: (motif: string) => Promise<boolean>
  fermer: () => void
}

/** « Refusé » : le client a dit non, et pourquoi. Fermer la fenêtre n'envoie rien. */
export function FenetreRefus({ numero, refuser, fermer }: Readonly<FenetreRefusProps>) {
  const isPt = useLocale() === 'pt'
  const [motif, setMotif] = useState<string>(isPt ? MOTIFS_DE_REFUS[0].pt : MOTIFS_DE_REFUS[0].fr)
  const [detail, setDetail] = useState('')
  const valider = async () => { if (await refuser(motifAEnvoyer(motif, detail))) fermer() }
  return (
    <Fenetre
      icone={FileText} couleur="b" ecran={isPt ? 'Orçamentos' : 'Devis'} titre={<>{isPt ? 'Recusado' : 'Refusé'} · <span className="nb">{numero}</span></>}
      action={isPt ? 'Marcar como recusado' : 'Marquer comme refusé'} fermer={fermer} valider={valider}
    >
      <Champ
        genre="liste" libelle={isPt ? 'Motivo da recusa' : 'Motif du refus'} icone={Pencil} couleur="a" required value={motif}
        onChange={(e) => setMotif(e.target.value)}
      >
        {MOTIFS_DE_REFUS.map(({ fr, pt }) => <option key={fr}>{isPt ? pt : fr}</option>)}
      </Champ>
      <Champ
        libelle={isPt ? 'Detalhe (opcional)' : 'Détail (facultatif)'} icone={Pencil} couleur="a" type="text" maxLength={LONGUEUR_DU_DETAIL}
        value={detail} onChange={(e) => setDetail(e.target.value)}
      />
    </Fenetre>
  )
}
