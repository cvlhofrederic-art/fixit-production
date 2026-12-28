import { useState } from 'react'
import type { AnnonceLue } from '@/lib/marketplace/annonces'
import type { DemandeEnSaisie } from './FenetreContacter'
import { annonceAModifier, estTouchee, type AnnonceEnSaisie } from './saisie'

type Brouillons<T> = Readonly<Record<string, T>>
const sans = <T,>(id: string, { [id]: _parti, ...reste }: Brouillons<T>): Brouillons<T> => reste

/** Ce qui se tape : tenu par l'écran, un formulaire ou une fenêtre quittés sans envoyer se retrouvent au retour. */
export function useSaisies(vide: () => AnnonceEnSaisie) {
  const [nouvelle, setNouvelle] = useState(vide)
  const [modifications, setModifications] = useState<Brouillons<AnnonceEnSaisie>>({})
  const [modifieeId, setModifieeId] = useState('')
  const [messages, setMessages] = useState<Brouillons<DemandeEnSaisie>>({})
  const oublier = (id: string) => setModifications((avant) => sans(id, avant))
  return {
    saisie: modifications[modifieeId] ?? nouvelle,
    changer: (changer: (avant: AnnonceEnSaisie) => AnnonceEnSaisie) => {
      if (modifications[modifieeId]) setModifications((avant) => (avant[modifieeId] ? { ...avant, [modifieeId]: changer(avant[modifieeId]) } : avant))
      else setNouvelle(changer)
    },
    modifier: (annonce: AnnonceLue) => {
      setModifieeId(annonce.id)
      setModifications((avant) => (estTouchee(avant[annonce.id]) ? avant : { ...avant, [annonce.id]: annonceAModifier(annonce) }))
    },
    /** Passe à la nouvelle annonce ; la modification en cours attend son retour. */
    ecrireUneNouvelle: () => setModifieeId(''),
    /** Ce qui a été tapé pendant l'envoi n'est pas parti : cela reste. */
    terminer: (envoyee: AnnonceEnSaisie) => {
      const id = envoyee.origine?.id
      if (id) setModifications((avant) => (avant[id] === envoyee ? sans(id, avant) : avant))
      else setNouvelle((avant) => (avant === envoyee ? vide() : avant))
    },
    oublier,
    message: (id: string): DemandeEnSaisie | undefined => messages[id],
    ecrire: (id: string, message: DemandeEnSaisie) => setMessages((avant) => ({ ...avant, [id]: message })),
    messageParti: (id: string, envoye: DemandeEnSaisie) => setMessages((avant) => (avant[id] === envoye ? sans(id, avant) : avant)),
  }
}
export type Saisies = ReturnType<typeof useSaisies>
