import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { resumeDocumentPro, type DocumentPro } from '@/lib/messagerie-pro'
import { avisDAcceptation, avisDeLAction, dejaEnCours, refusDeLAction, refusDuDocument, refusDuMessage } from './avis'
import type { Ordre } from './ordre'
import { DUREE_DE_DEPART, type Duree } from './textes'
import type { useBrouillons } from './useBrouillons'
import { eclairer } from './useDefilement'
import { cleDuContact, type Action, type Contact, type useEcritures } from './useEcritures'
import { useEnvoisDeLaPage } from './useEnvoisDeLaPage'

interface EntreeGestes {
  ecritures: ReturnType<typeof useEcritures>
  brouillons: ReturnType<typeof useBrouillons>
  /** La conversation d'un client vient de naître avec son premier message. */
  nommer: (contact: Contact, conversationId: string) => void
  /** L'agenda de la page a changé : un ordre accepté ou refusé touche son rendez-vous. */
  relireReservations: () => void
  isPt: boolean
}

const cleDuMessage = (contact: Contact): string => `message ${cleDuContact(contact)}`

/**
 * Gestes de l'écran, un seul envoi à la fois par contact et par ordre. Chacun dit ce qui s'est passé, même si l'on a changé
 * de conversation ou d'écran entre-temps.
 */
export function useGestes({ ecritures, brouillons, nommer, relireReservations, isPt }: Readonly<EntreeGestes>) {
  const { enCours, unSeul } = useEnvoisDeLaPage()
  const present = useRef(true)
  useEffect(() => {
    present.current = true
    return () => { present.current = false }
  }, [])
  /** Le texte va dans la fenêtre ; si elle est partie avec l'écran, il se dit quand même. */
  const pourLaFenetre = (texte: string): string => {
    if (!present.current) toast.error(texte)
    return texte
  }

  const envoyerTexte = (contact: Contact) => {
    const cle = cleDuContact(contact)
    const texte = brouillons.lire(cle)
    void unSeul(cleDuMessage(contact), async () => {
      const { issue, conversationId } = await ecritures.envoyer(contact, texte)
      if (issue !== 'envoyé') {
        toast.error(refusDuMessage(issue, isPt), { description: contact.contact_name || undefined })
        return
      }
      brouillons.effacerLeParti(cle, texte)
      if (!contact.id && conversationId) nommer(contact, conversationId)
    })
  }

  const envoyerDocument = async (contact: Contact, document: DocumentPro): Promise<string | undefined> => {
    const langue = isPt ? 'pt' : 'fr'
    const envoi = await unSeul(`document ${cleDuContact(contact)}`, () => ecritures.envoyer(contact, resumeDocumentPro(document, langue), { document }))
    if (!envoi) return dejaEnCours('document', isPt)
    if (envoi.issue !== 'envoyé') return pourLaFenetre(refusDuDocument(envoi.issue, isPt))
    toast.success(isPt ? `Documento enviado: ${document.reference}` : `Document envoyé : ${document.reference}`)
    return undefined
  }

  const agir = (ordre: Ordre, action: Action) => {
    void unSeul(ordre.id, async () => {
      const issue = await ecritures.agir(ordre.id, action)
      if (issue === 'faite') toast.success(avisDeLAction(action, isPt))
      else toast.error(refusDeLAction(issue, isPt))
      eclairer(ordre.id)
      if (action === 'refuse') relireReservations()
    })
  }

  /** Rend ce qu'il faut dire si rien n'est enregistré ; `undefined` si l'ordre est accepté, ou déjà traité ailleurs. */
  const accepter = async (ordre: Ordre, heure: string, duree: Duree): Promise<string | undefined> => {
    const issue = await unSeul(ordre.id, () => ecritures.agir(ordre.id, 'accepte', { arrival_time: heure, duration_hours: String(duree.minutes / 60) }))
    if (issue === undefined) return dejaEnCours('ordre', isPt)
    if (issue === 'refusée' || issue === 'incertaine') return pourLaFenetre(refusDeLAction(issue, isPt))
    if (issue === 'faite') toast.success(avisDAcceptation(ordre, heure, duree, isPt))
    else toast.error(refusDeLAction(issue, isPt))
    eclairer(ordre.id)
    relireReservations()
    return undefined
  }

  /** Depuis la fiche, sans fenêtre où le dire. */
  const accepterPour = (ordre: Ordre, heure: string) => {
    void accepter(ordre, heure, DUREE_DE_DEPART).then((refus) => { if (refus && present.current) toast.error(refus) })
  }

  return { enCours, envoyerTexte, envoyerDocument, agir, accepter, accepterPour, partVers: (contact: Contact) => enCours.has(cleDuMessage(contact)) }
}
