'use client'

import { useMemo, useState } from 'react'
import { Gift } from 'lucide-react'
import { useParrainage, type LectureParrainage } from '@/hooks/dashboard/useParrainage'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { rendreLeFocus } from '../commun/focus'
import type { Manque } from '../commun/manque'
import CommentCaMarche from './CommentCaMarche'
import IndicateursParrainage from './IndicateursParrainage'
import LienDeParrainage, { Reessayer } from './LienDeParrainage'
import { inviteesDe, PLAFOND, type Invitee } from './lignes'
import ListeDesInvitees from './ListeDesInvitees'

/** Écran Parrainage du design final : le lien de la société, ce qu'il a rapporté et les entreprises inscrites avec lui. */
export default function ParrainageFinal({ rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { history, loading, lectures, relire, stats, copied, copier, messages, shareWhatsApp } = useParrainage({ isSociete: true })
  const lien = { copied, copier, messages, shareWhatsApp }
  const [enRelecture, setEnRelecture] = useState(false)
  const invitees = useMemo(() => inviteesDe(history, isPt), [history, isPt])
  const reessayer = async () => {
    if (enRelecture) return
    setEnRelecture(true)
    await relire()
    setEnRelecture(false)
    // Le bouton part avec la phrase qu'il accompagnait.
    requestAnimationFrame(() => rendreLeFocus(null))
  }
  const relecture = { relire: () => void reessayer(), enRelecture }
  const contenu = () => {
    if (loading) return <EnLecture />
    // Les deux lectures doivent le dire : pour les chiffres seuls, le serveur répond pareil quand sa base est en panne.
    if (lectures.stats === 'sans fiche' && lectures.history === 'sans fiche') {
      return <EtatVide carte icone={Gift} titre={isPt ? 'O link pertence à conta da empresa' : 'Le lien appartient au compte de la société'} />
    }
    return (
      <>
        <LienDeParrainage {...lien} {...relecture} stats={stats} />
        <IndicateursParrainage chiffres={stats} invitees={listeOuManque(lectures.history, invitees)} />
        <CommentCaMarche />
        {lectures.history === 'lue' ? <ListeDesInvitees invitees={invitees} /> : (
          <EtatVide carte icone={Gift} titre={isPt ? 'Lista não carregada' : 'Liste non chargée'}><Reessayer relire={relecture.relire} enCours={enRelecture} /></EtatVide>
        )}
      </>
    )
  }
  return (
    <EcranFinal pret={!loading}>
      <EnTeteEcran
        titre={isPt ? 'Referenciação de empresas' : "Parrainage d'entreprises"} sousTitre={isPt ? 'Programa B2B' : 'Programme B2B'}
        rubrique={rubrique} aller={aller}
      />
      {contenu()}
    </EcranFinal>
  )
}

/** Au plafond du serveur, il peut y en avoir d'autres : ce n'est plus un total. */
function listeOuManque(lecture: LectureParrainage, invitees: readonly Invitee[]): readonly Invitee[] | Manque {
  if (lecture !== 'lue') return 'non lue'
  return invitees.length >= PLAFOND ? 'incomplète' : invitees
}
