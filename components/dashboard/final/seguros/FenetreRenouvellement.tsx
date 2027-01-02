'use client'

import { useState } from 'react'
import { CalendarDays, ShieldCheck } from 'lucide-react'
import type { ActionsSeguros } from '@/hooks/dashboard/useSegurosEcran'
import { versRenouvellement } from '@/lib/btp/seguros-ecran'
import { echeanceSuivante, type SeguroEcran } from '@/lib/btp/seguros-regles'
import { dateCourte } from '@/lib/btp/seguros-textes'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { POINT } from '../commun/formats'
import { ChampPrime } from './ChampPrime'
import { ContexteDeLaPolice } from './ContexteDeLaPolice'
import type { SaisieGardee } from './FenetreAssurance'
import { cibleDe, messageDuRefus, nomDeLEcran, nomDuType, phraseDeLaFaute, primeProposee, type Noms } from './textes'
import { useSuiteDeLEnvoi } from './useSuiteDeLEnvoi'

interface FenetreRenouvellementProps {
  seguro: SeguroEcran
  aujourdhui: string
  saisie: Pick<SaisieGardee, 'echeance' | 'prime'>
  changer: (champs: SaisieGardee) => void
  noms: Noms
  renouveler: ActionsSeguros['renouveler']
  fini: () => void
  fermer: () => void
}

/** Renouvellement : l'échéance avance, proposée à l'anniversaire suivant, et la prime peut changer. */
export default function FenetreRenouvellement({ seguro, aujourdhui, saisie, changer, noms, renouveler, fini, fermer }: Readonly<FenetreRenouvellementProps>) {
  const { isPt } = noms
  const [faute, setFaute] = useState<'echeance' | 'prime'>()
  const { refus, effacerLeRefus, conclure } = useSuiteDeLEnvoi(fini, isPt)
  const { echeance = echeanceSuivante(seguro.echeance, aujourdhui), prime = primeProposee(seguro.prime) } = saisie
  const modifier = (champs: SaisieGardee) => {
    setFaute(undefined)
    effacerLeRefus()
    changer(champs)
  }

  const valider = async () => {
    const lu = versRenouvellement(seguro, echeance, prime)
    if ('refus' in lu) {
      setFaute(lu.refus)
      return
    }
    conclure(await renouveler(seguro.id, lu.renouvellement), `${isPt ? 'Seguro renovado até' : "Assurance renouvelée jusqu'au"} ${dateCourte(echeance)}`)
  }

  const police = seguro.numeroPolice && `${POINT}${isPt ? 'apólice n.º' : 'police n°'} ${seguro.numeroPolice}`
  const phrases = { echeance: messageDuRefus('echeance_non_repoussee', isPt), prime: phraseDeLaFaute('prime', isPt) }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={isPt ? 'Renovar o seguro' : "Renouveler l'assurance"} icone={ShieldCheck} couleur="t"
      avecAnnuler action={isPt ? 'Renovar' : 'Renouveler'} erreur={faute ? phrases[faute] : refus} fermer={fermer} valider={valider}
    >
      <ContexteDeLaPolice vehicule={seguro.categorie === 'vehicule'} titre={nomDuType(seguro.typeAssurance, isPt)} detail={`${cibleDe(seguro, noms)}${police ?? ''}`} />
      <Champ
        libelle={isPt ? 'Nova data de renovação' : 'Nouvelle date de renouvellement'} type="date" icone={CalendarDays} couleur="b" required
        enErreur={faute === 'echeance'} value={echeance} onChange={(e) => modifier({ echeance: e.target.value })}
      />
      <p className="cap">{isPt ? 'Proposta: a próxima data de aniversário da apólice.' : 'Proposition : la prochaine date anniversaire de la police.'}</p>
      <ChampPrime valeur={prime} changer={(valeur) => modifier({ prime: valeur })} enErreur={faute === 'prime'} isPt={isPt} />
    </Fenetre>
  )
}
