'use client'

import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { EcranFinal, EnLecture, EnTeteEcran } from '../commun/EcranFinal'
import { PhotoEnGrand } from '../commun/PhotoEnGrand'
import { useSecondClicEcarte } from '../commun/secondClic'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { Conversations, type Genre } from './Conversations'
import { FenetreAccepter } from './FenetreAccepter'
import { FenetreDocument } from './FenetreDocument'
import { FenetreNouvelle } from './FenetreNouvelle'
import { PartieDroite } from './PartieDroite'
import { cleDuContact } from './useEcritures'
import { useEcranDesMessages, type EcranDesMessages, type EntreeMessages } from './useEcranDesMessages'
import { useMaintenant } from './useMaintenant'
import type { Vue } from './useVues'

/** Au téléphone, la feuille ne montre qu'une partie à la fois : elle la reconnaît à ces classes. */
function classeDeLaVue(vue: Vue | undefined): string | false {
  if (!vue) return false
  return vue.genre === 'conversation' ? 'tem-conv' : 'tem-os'
}

/** Comme dans la maquette, le bouton de Fixy monte au-dessus du champ d'une conversation. */
const HAUTEUR_DU_CHAMP = 104

export default function MensagensFinal(props: Readonly<EntreeMessages>) {
  const { rubrique, aller, degagerLeBas } = props
  const isPt = useLocale() === 'pt'
  const ecran = useEcranDesMessages(props, isPt)
  const { lectureSeule, vues: { actuelle, ouvrir, remplacer }, messagerie, ordres } = ecran
  const [genre, setGenre] = useState<Genre>('tous')
  const [cherche, setCherche] = useState('')
  const ecarterLeSecondClic = useSecondClicEcarte(actuelle?.genre)
  const patienceEpuisee = usePatienceEpuisee()
  const lu = (messagerie.lectureListe !== 'en cours' || messagerie.conversations.length > 0) && ordres.lecture !== 'en cours'
  const pret = lu || patienceEpuisee
  const maintenant = useMaintenant()
  const enConversation = actuelle?.genre === 'conversation'
  useEffect(() => {
    degagerLeBas(enConversation ? HAUTEUR_DU_CHAMP : 0)
    return () => degagerLeBas(0)
  }, [enConversation, degagerLeBas])

  const nouvelle = !lectureSeule && (
    <button type="button" className="btn btn-y" onClick={() => ecran.ouvrirFenetre({ genre: 'nouvelle' })}><Plus className="i" aria-hidden="true" />{isPt ? 'Nova conversa' : 'Nouvelle conversation'}</button>
  )
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Mensagens' : 'Messages'} sousTitre={isPt ? 'Conversas e ordens de serviço' : 'Conversations et ordres de service'}
        rubrique={rubrique} aller={aller} lectureSeule={lectureSeule} actions={nouvelle}
      />
      {!pret && <EnLecture />}
      {pret && (
        <div className={classes('card chat mg mg2', classeDeLaVue(actuelle))} role="presentation" onClickCapture={ecarterLeSecondClic}>
          <Conversations
            conversations={messagerie.conversations} lecture={messagerie.lectureListe} relire={() => void messagerie.relireConversations()}
            ordres={ordres} ouverte={actuelle?.genre === 'conversation' ? cleDuContact(actuelle.contact) : undefined}
            ouvrir={ecran.ouvrirConversation} ouvrirOrdres={() => (actuelle ? remplacer({ genre: 'ordres' }) : ouvrir({ genre: 'ordres' }))}
            genre={genre} changerGenre={setGenre} cherche={cherche} chercher={setCherche} maintenant={maintenant} isPt={isPt}
          />
          <div className="chat-r"><PartieDroite ecran={ecran} maintenant={maintenant} /></div>
        </div>
      )}
      <FenetreDeLEcran ecran={ecran} documentsEnregistres={props.documentsEnregistres} />
    </EcranFinal>
  )
}

function FenetreDeLEcran({ ecran, documentsEnregistres }: Readonly<{ ecran: EcranDesMessages } & Pick<EntreeMessages, 'documentsEnregistres'>>) {
  const { isPt, fenetre, fermer, envois, aAccepter, creneaux, heureDe, clients, estPro, ecrireAuClient } = ecran
  /** La fenêtre ne se ferme que si c'est enregistré ; sinon elle garde la saisie et dit pourquoi. */
  const fermerSiFait = (refus: string | undefined): string | undefined => {
    if (refus === undefined) fermer()
    return refus
  }
  if (aAccepter) {
    return (
      <FenetreAccepter
        ordre={aAccepter} creneaux={creneaux} heureChoisie={heureDe(aAccepter)} autreHeure={fenetre?.genre === 'accepter' && fenetre.autreHeure} fermer={fermer} isPt={isPt}
        accepter={async (ordre, heure, duree) => fermerSiFait(await envois.accepter(ordre, heure, duree))}
      />
    )
  }
  if (fenetre?.genre === 'nouvelle') return <FenetreNouvelle source={clients} estPro={estPro} choisir={ecrireAuClient} fermer={fermer} isPt={isPt} />
  if (fenetre?.genre === 'document') {
    const { contact } = fenetre
    return (
      <FenetreDocument
        contact={contact.contact_name} documentsEnregistres={documentsEnregistres} fermer={fermer} isPt={isPt}
        envoyer={async (document) => fermerSiFait(await envois.envoyerDocument(contact, document))}
      />
    )
  }
  return fenetre?.genre === 'photo' ? <PhotoEnGrand url={fenetre.url} titre={fenetre.titre} fermer={fermer} /> : null
}
