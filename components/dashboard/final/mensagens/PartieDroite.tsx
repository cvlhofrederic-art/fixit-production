import type { Message } from '@/hooks/dashboard/useMessagerie'
import { FicheOrdre } from './FicheOrdre'
import { Fil } from './Fil'
import { ranger, type Ordre } from './ordre'
import { PanneauOrdres } from './PanneauOrdres'
import type { EcranDesMessages } from './useEcranDesMessages'
import { cleDuContact, type Contact } from './useEcritures'

const AUCUN: readonly Message[] = []

/** À droite de la liste, ou à sa place au téléphone : une conversation, la fiche d'un ordre, ou tous les ordres de service. */
export function PartieDroite({ ecran, maintenant }: Readonly<{ ecran: EcranDesMessages; maintenant: Date }>) {
  const { isPt, vues: { actuelle, remplacer }, enFiche, ordres, filtre, filtrer, gestes, lectureSeule } = ecran
  if (actuelle?.genre === 'conversation') return <FilOuvert ecran={ecran} contact={actuelle.contact} ville={actuelle.ville} maintenant={maintenant} />
  if (enFiche) return <Fiche ecran={ecran} ordre={enFiche} maintenant={maintenant} />
  return (
    <PanneauOrdres
      ordres={ordres.ordres} lecture={ordres.lecture} coupes={ordres.coupes} relire={() => void ordres.relire()} filtre={filtre} filtrer={filtrer}
      retour={() => remplacer()} gestes={gestes} lectureSeule={lectureSeule} maintenant={maintenant} isPt={isPt}
    />
  )
}

function FilOuvert({ ecran, contact, ville, maintenant }: Readonly<{ ecran: EcranDesMessages; contact: Contact; ville?: string; maintenant: Date }>) {
  const { isPt, compte, pays, messagerie, vues, brouillons, envois, gestes, lectureSeule, ouvrirFenetre, voirRendezVous } = ecran
  const { id } = contact
  const cle = cleDuContact(contact)
  // Le temps que le hook ouvre cette conversation, ses messages sont encore ceux de la précédente.
  const messages = id && messagerie.ouverte?.id === id ? messagerie.messages : AUCUN
  return (
    // Sans conversation connue, c'est la liste qui dit s'il y en a une.
    <Fil
      contact={contact} ville={ville} messages={messages} lecture={id ? messagerie.lectureFil : messagerie.lectureListe}
      relire={() => {
        if (id) void messagerie.relireMessages(id)
        else void messagerie.relireConversations()
      }}
      compte={compte} pays={pays} gestes={gestes} lectureSeule={lectureSeule} maintenant={maintenant} isPt={isPt}
      agrandir={(url, titre) => ouvrirFenetre({ genre: 'photo', url, titre })} voirRendezVous={voirRendezVous}
      brouillon={brouillons.lire(cle)} ecrire={(texte) => brouillons.ecrire(cle, texte)} envoyer={() => envois.envoyerTexte(contact)} envoiEnCours={envois.partVers(contact)}
      envoyerDocument={() => ouvrirFenetre({ genre: 'document', contact })} retour={() => vues.remplacer()}
    />
  )
}

function Fiche({ ecran, ordre, maintenant }: Readonly<{ ecran: EcranDesMessages; ordre: Ordre; maintenant: Date }>) {
  const { isPt, ordres, filtre, creneaux, heureDe, choisirHeure, envois, clients, gestes, vues, lectureSeule } = ecran
  // L'ordre a changé d'étape : le filtre le cacherait à ses propres voisins.
  const { aTraiter, suivi } = ranger(ordres.ordres, ordre.etape === filtre ? filtre : undefined)
  return (
    <FicheOrdre
      ordre={ordre} serie={[...aTraiter, ...suivi]} heures={ordre.etape === 'en_attente' ? creneaux.heures : []} heureChoisie={heureDe(ordre)}
      choisirHeure={(heure) => choisirHeure(ordre, heure)} accepterPour={envois.accepterPour}
      telephone={clients?.clients.find(({ id }) => id === ordre.contactId)?.telephone ?? ''}
      gestes={gestes} tous={vues.tousLesOrdres} lectureSeule={lectureSeule} maintenant={maintenant} isPt={isPt}
    />
  )
}
