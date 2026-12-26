import { CalendarDays, CalendarOff, Check, Eye, MessagesSquare, Trash2, X } from 'lucide-react'
import { dateDeCle, joursEntre } from '@/lib/agenda/dates'
import type { RappelAgenda } from '@/lib/btp/rappels-agenda'
import { Appeler, VoirSurLaCarte, type ContenuBulle, type FicheBulle } from '../commun/Bulle'
import type { Chantier } from '../commun/chantier'
import { COUPER } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { ficheDuChantier } from '../commun/ficheDuChantier'
import { compteInsecable, jourMois, nomCourt } from '../commun/formats'
import { estManque } from '../commun/manque'
import { dire, dureeEnMots, ETATS, horaireEnMots, jourEnBref, jourRelatif, motifEnMots, rappelEnMots, type ElementChantier, type RendezVous } from './lignes'
import type { AbsenceDuJour, DonneesAgenda } from './useDonneesAgenda'

/** Rendez-vous montrés dans une case du mois ; les suivants se lisent dans la bulle de « +2 ». */
export const VISIBLES_DANS_LE_MOIS = 4

const COULEUR_D_UNE_ABSENCE = '#BE185D'

/** Ce que l'écran permet depuis une bulle ; absent si ce compte ne peut pas le faire. */
export interface GestesDesBulles {
  /** Ouvre la fenêtre d'un rendez-vous. */
  montrer: (cle: string) => void
  ecrire: (reservation: string) => void
  repondre?: (reservation: string, accepter: boolean) => void
  supprimerAbsence?: (absence: AbsenceDuJour) => void
  voirChantier?: (id: string) => void
}

type Donnees = Pick<DonneesAgenda, 'isPt' | 'aujourdhui' | 'chantierDe' | 'rendezVousDe' | 'absenceDe' | 'jourDe' | 'rappels'>

export const cleDuRappel = (rappel: RappelAgenda): string => {
  const id = rappel.genre === 'evenement' ? rappel.evenement.id : rappel.chantier.chantierId
  return `rappel:${id}:${rappel.a.getTime()}`
}

export function ficheDuRendezVous(rendezVous: RendezVous, donnees: Donnees, gestes: GestesDesBulles): FicheBulle {
  const { isPt, aujourdhui, chantierDe } = donnees
  const { cle, icone, couleur, titre, type, agenda, etat, date, duree, qui, telephone, adresse, notes, evenement, reservation } = rendezVous
  const chantier = chantierDe(evenement?.chantierId)
  const { ton, ...mots } = ETATS[etat]
  const contact = evenement ? 'Contact' : 'Client'
  const contacto = evenement ? 'Contacto' : 'Cliente'
  return {
    cle, icone: icone ?? CalendarDays, couleur, titre: <span style={COUPER}>{titre}</span>,
    detail: <><span>{type}</span>{agenda && <><i className="bl-pt" style={{ background: agenda.couleur }} /><span style={COUPER}>{agenda.nom}</span></>}</>,
    quand: (
      <>
        {date && <b>{jourRelatif(date, aujourdhui, isPt)}</b>}<span>{horaireEnMots(rendezVous, isPt)}</span>
        {duree && <small>{dureeEnMots(duree)}</small>}<Statut ton={ton}>{dire(mots, isPt)}</Statut>
      </>
    ),
    lignes: [
      { libelle: isPt ? contacto : contact, valeur: qui, action: reservation && <Ecrire ecrire={() => gestes.ecrire(reservation.id)} isPt={isPt} /> },
      { libelle: isPt ? 'Telefone' : 'Téléphone', valeur: telephone, action: telephone && <Appeler numero={telephone} /> },
      { libelle: isPt ? 'Morada' : 'Adresse', valeur: adresse, action: /\d/.test(adresse) && <VoirSurLaCarte adresse={adresse} /> },
    ],
    informations: [
      { libelle: isPt ? 'Cliente' : 'Client', valeur: chantier && chantier.client !== qui && chantier.client },
      { libelle: isPt ? 'Obra' : 'Chantier', valeur: chantier && <>{chantier.numero && <><b className="ref">{chantier.numero}</b>{' '}</>}<span>{nomCourt(chantier.titre)}</span></> },
      { libelle: isPt ? 'Lembrete' : 'Rappel', valeur: evenement && rappelEnMots(evenement.rappelMinutes, isPt) },
      { libelle: isPt ? 'Notas' : 'Notes', valeur: notes },
    ],
    actions: <ActionsDuRendezVous rendezVous={rendezVous} gestes={gestes} isPt={isPt} />,
  }
}

const Ecrire = ({ ecrire, isPt }: Readonly<{ ecrire: () => void; isPt: boolean }>) => (
  <button type="button" className="bl-a" aria-label={isPt ? 'Enviar mensagem' : 'Envoyer un message'} onClick={ecrire}><MessagesSquare className="i" aria-hidden="true" /></button>
)

function ActionsDuRendezVous({ rendezVous: { cle, etat, id }, gestes: { montrer, repondre }, isPt }: Readonly<{ rendezVous: RendezVous; gestes: GestesDesBulles; isPt: boolean }>) {
  if (etat !== 'pend' || !repondre) {
    return <button type="button" className="btn" onClick={() => montrer(cle)}><Eye className="i" aria-hidden="true" />{isPt ? 'Abrir a marcação' : 'Ouvrir le rendez-vous'}</button>
  }
  return (
    <>
      <button type="button" className="btn btn-ok" onClick={() => repondre(id, true)}><Check className="i" aria-hidden="true" />{isPt ? 'Aceitar' : 'Accepter'}</button>
      <button type="button" className="btn del" onClick={() => repondre(id, false)}><X className="i" aria-hidden="true" />{isPt ? 'Recusar' : 'Refuser'}</button>
      <button type="button" className="btn" onClick={() => montrer(cle)}>{isPt ? 'Abrir' : 'Ouvrir'}</button>
    </>
  )
}

/** Le motif, ou le chantier accepté qui bloque ces jours. */
export const titreDeLAbsence = ({ motif, description }: AbsenceDuJour, isPt: boolean): string => (motif || !description ? motifEnMots(motif, isPt) : description)

/** « 24/12 au 26/12 », ou le jour seul. */
export function periodeDeLAbsence({ debut, fin }: AbsenceDuJour, isPt: boolean): string {
  if (debut === fin) return jourEnBref(dateDeCle(debut), isPt)
  return `${jourMois(dateDeCle(debut))} ${isPt ? 'a' : 'au'} ${jourMois(dateDeCle(fin))}`
}

export const joursDAbsence = (debut: string, fin: string, isPt: boolean): string =>
  compteInsecable(joursEntre(debut, fin) + 1, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)

function ficheDeLAbsence(absence: AbsenceDuJour, isPt: boolean, supprimer: GestesDesBulles['supprimerAbsence']): FicheBulle {
  const { id, motif, description, debut, fin } = absence
  return {
    cle: `absence:${id}`, icone: CalendarOff, couleur: COULEUR_D_UNE_ABSENCE, titre: <span style={COUPER}>{titreDeLAbsence(absence, isPt)}</span>,
    detail: <span>{isPt ? 'Ausência' : 'Absence'}</span>,
    quand: <><b>{periodeDeLAbsence(absence, isPt)}</b><small>{joursDAbsence(debut, fin, isPt)}</small></>,
    informations: [{ libelle: isPt ? 'Descrição' : 'Détail', valeur: motif && description }],
    actions: supprimer && (
      <button type="button" className="btn del" onClick={() => supprimer(absence)}><Trash2 className="i" aria-hidden="true" />{isPt ? 'Eliminar a ausência' : "Supprimer l'absence"}</button>
    ),
  }
}

/** Contenu de chaque bulle de l'écran, d'après sa clé : un rendez-vous, un chantier, une absence, un rappel ou toute une journée. */
export function contenuDesBulles(donnees: Donnees, gestes: GestesDesBulles) {
  const { isPt, chantierDe, rendezVousDe, absenceDe, jourDe, rappels } = donnees
  const duChantier = (id: string, moment: 'debut' | 'fin', cle = id): FicheBulle[] => {
    const chantier: Chantier | undefined = chantierDe(id)
    return chantier ? [{ ...ficheDuChantier(chantier, { isPt, moment, voir: gestes.voirChantier }), cle }] : []
  }
  const duJalon = ({ cle, genre, jalon }: ElementChantier) => duChantier(jalon.chantierId, genre === 'debut_chantier' ? 'debut' : 'fin', cle)
  const duRendezVous = (rendezVous: RendezVous | undefined): FicheBulle[] => (rendezVous ? [ficheDuRendezVous(rendezVous, donnees, gestes)] : [])
  const deLAbsence = (jour: string): FicheBulle[] => {
    const absence = absenceDe(jour)
    return absence ? [ficheDeLAbsence(absence, isPt, gestes.supprimerAbsence)] : []
  }
  const deLaJournee = (jour: string): FicheBulle[] => {
    const { chantiers, rendezVous } = jourDe(jour)
    return [...deLAbsence(jour), ...chantiers.flatMap(duJalon), ...rendezVous.flatMap(duRendezVous)]
  }
  const duRappel = (cle: string): FicheBulle[] => {
    const rappel = estManque(rappels) ? undefined : rappels.find((un) => cleDuRappel(un) === cle)
    if (!rappel) return []
    return rappel.genre === 'evenement' ? duRendezVous(rendezVousDe(`e:${rappel.evenement.id}`)) : duChantier(rappel.chantier.chantierId, 'fin')
  }

  const fichesDe = (cle: string): FicheBulle[] => {
    const rang = cle.indexOf(':')
    const reste = cle.slice(rang + 1)
    switch (cle.slice(0, rang)) {
      case 'e': case 'r': return duRendezVous(rendezVousDe(cle))
      case 'attente': return duRendezVous(rendezVousDe(`r:${reste}`))
      case 'd': return duChantier(reste, 'debut')
      case 'f': case 'fin': return duChantier(reste, 'fin')
      case 'absence': return deLAbsence(reste)
      case 'jour': return deLaJournee(reste)
      case 'reste': return jourDe(reste).rendezVous.slice(VISIBLES_DANS_LE_MOIS).flatMap(duRendezVous)
      case 'rappel': return duRappel(cle)
      default: return []
    }
  }
  return (cle: string): ContenuBulle | undefined => {
    const fiches = fichesDe(cle)
    if (fiches.length === 0) return undefined
    const jour = /^(?:jour|reste):(.+)$/.exec(cle)?.[1]
    return { fiches, titre: jour ? jourEnBref(dateDeCle(jour), isPt) : '' }
  }
}
