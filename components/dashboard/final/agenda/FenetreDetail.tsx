'use client'

import { useState, type ReactNode } from 'react'
import {
  Bell, CalendarDays, CalendarPlus, Check, CircleCheck, Euro, FilePlus, HardHat, MapPin, MessageCircle, MessagesSquare, Pencil, Phone, RotateCcw, Trash2, User, X,
  type LucideIcon,
} from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import type { StatutEvenement } from '@/lib/btp/agenda-regles'
import { classes, COUPER } from '../commun/classes'
import { Confirmation } from '../commun/Confirmation'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { ABSENT, euros, nomCourt } from '../commun/formats'
import type { Chantier } from '../commun/chantier'
import { dire, dureeEnMots, ETATS, heureEnMots, jourEnToutesLettres, rappelEnMots, type RendezVous } from './lignes'

/** Gestes de la fenêtre ; chacun rend sa réussite, et la fenêtre reste ouverte après un échec. */
export interface GestesDuDetail {
  modifier: () => void
  changerStatut: (statut: StatutEvenement) => Promise<boolean>
  supprimer: () => Promise<boolean>
  changerReservation: (statut: 'confirmed' | 'cancelled' | 'completed') => Promise<boolean>
  ecrire: () => void
  faireUnDevis: () => void
}

interface FenetreDetailProps {
  rendezVous: RendezVous
  chantier?: Chantier
  /** Ce compte modifie l'agenda. */
  modifiable: boolean
  gestes: GestesDuDetail
  fermer: () => void
  isPt: boolean
}

/** Tout ce que l'on sait d'un rendez-vous de la société, ou de la réservation d'un client, et ce qu'on peut en faire. */
export default function FenetreDetail({ rendezVous, chantier, modifiable, gestes, fermer, isPt }: Readonly<FenetreDetailProps>) {
  const { etat, type, icone: Icone, agenda, titre, evenement } = rendezVous
  const [enCours, setEnCours] = useState(false)
  // Un seul geste à la fois : un double clic ne l'envoie pas deux fois.
  const lancer = async (geste: () => Promise<boolean>) => {
    if (enCours) return
    setEnCours(true)
    try {
      if (await geste()) fermer()
    } finally {
      setEnCours(false)
    }
  }
  const actions = { rendezVous, gestes, lancer, enCours, isPt }
  return (
    <Fenetre icone={etat === 'pend' ? CalendarPlus : CalendarDays} couleur={etat === 'pend' ? 'b' : 'a'} ecran="Agenda" titre={<span style={COUPER}>{titre}</span>} fermer={() => { if (!enCours) fermer() }}>
      <div className="ag-det">
        <p className="ag-dst">
          <span className={`ag-es ${etat}`}>{dire(ETATS[etat], isPt)}</span>
          <span className="jn-ch">{Icone && <Icone className="i" aria-hidden="true" />} {type}</span>
          {agenda && <span className="jn-ch"><i className="ag-dot" style={{ background: agenda.couleur, flexShrink: 0 }} /><span>Agenda</span> <span style={COUPER}>{agenda.nom}</span></span>}
        </p>
        <dl className="dm-dl jn-dl">
          {renseignements(rendezVous, chantier, isPt).map(({ libelle, valeur, icone, teinte }) => (
            <div key={libelle}><Tuile icone={icone} teinte={teinte} grande /><dt>{libelle}</dt><dd>{valeur || ABSENT}</dd></div>
          ))}
        </dl>
        {evenement ? modifiable && <ActionsDuRendezVous {...actions} /> : <ActionsDeLaReservation {...actions} modifiable={modifiable} />}
      </div>
    </Fenetre>
  )
}

interface Renseignement { libelle: string; valeur: ReactNode; icone: LucideIcon; teinte: TeinteTuile }

function renseignements(rendezVous: RendezVous, chantier: Chantier | undefined, isPt: boolean): Renseignement[] {
  const { evenement, reservation, qui, telephone, adresse, notes } = rendezVous
  const prix = reservation?.price_ttc
  const liste: (Renseignement | false)[] = [
    { libelle: nomDeLaPersonne(!!evenement, isPt), valeur: qui, icone: User, teinte: 'v' },
    !!evenement && { libelle: isPt ? 'Obra ligada' : 'Chantier lié', valeur: chantier && [chantier.client, nomCourt(chantier.titre)].filter(Boolean).join(' · '), icone: HardHat, teinte: 'y' },
    !!evenement && { libelle: isPt ? 'Lembrete' : 'Rappel', valeur: rappelEnMots(evenement.rappelMinutes, isPt), icone: Bell, teinte: 'y' },
    { libelle: isPt ? 'Data e hora' : 'Date et heure', valeur: dateEtHeure(rendezVous, isPt), icone: CalendarDays, teinte: 'b' },
    evenement?.type !== 'rdv_telephone' && { libelle: isPt ? 'Morada' : 'Adresse', valeur: adresse, icone: MapPin, teinte: 'p' },
    { libelle: isPt ? 'Telefone' : 'Téléphone', valeur: telephone, icone: Phone, teinte: 't' },
    !!prix && prix > 0 && { libelle: isPt ? 'Montante' : 'Montant', valeur: euros(prix), icone: Euro, teinte: 'g' },
    { libelle: isPt ? 'Notas' : 'Notes', valeur: notes, icone: MessageCircle, teinte: 'a' },
  ]
  return liste.filter((un) => un !== false)
}

function nomDeLaPersonne(deLaSociete: boolean, isPt: boolean): string {
  if (!deLaSociete) return isPt ? 'Cliente' : 'Client'
  return isPt ? 'Cliente ou interlocutor' : 'Client ou interlocuteur'
}

/** « Mer 23/12/2026 · 16:00 (1 h) » */
function dateEtHeure(rendezVous: RendezVous, isPt: boolean): string {
  const { date, duree } = rendezVous
  const heure = heureEnMots(rendezVous, isPt) + (duree ? ` (${dureeEnMots(duree)})` : '')
  return date ? `${jourEnToutesLettres(dateDeCle(date), isPt)} · ${heure}` : heure
}

interface ActionsProps {
  rendezVous: RendezVous
  gestes: GestesDuDetail
  lancer: (geste: () => Promise<boolean>) => Promise<void>
  enCours: boolean
  isPt: boolean
}

function ActionsDuRendezVous({ rendezVous: { evenement }, gestes, lancer, enCours, isPt }: Readonly<ActionsProps>) {
  const [aSupprimer, setASupprimer] = useState(false)
  const passerA = (statut: StatutEvenement) => () => { void lancer(() => gestes.changerStatut(statut)) }
  if (aSupprimer) {
    return (
      <Confirmation
        question={isPt ? 'Eliminar esta marcação? Desaparece da agenda de toda a empresa.' : "Supprimer ce rendez-vous ? Il disparaît de l'agenda de toute la société."}
        action={isPt ? 'Eliminar' : 'Supprimer'} confirmer={() => lancer(gestes.supprimer)} annuler={() => setASupprimer(false)}
      />
    )
  }
  return (
    <div className="ag-db">
      <Bouton icone={Pencil} disabled={enCours} onClick={gestes.modifier}>{isPt ? 'Editar' : 'Modifier'}</Bouton>
      {evenement?.statut === 'prevu' ? (
        <>
          <Bouton icone={CircleCheck} classe="btn-ok" disabled={enCours} onClick={passerA('fait')}>{isPt ? 'Marcar como feito' : 'Marquer comme fait'}</Bouton>
          <Bouton icone={X} classe="del" disabled={enCours} onClick={passerA('annule')}>{isPt ? 'Anular' : 'Annuler'}</Bouton>
        </>
      ) : <Bouton icone={RotateCcw} disabled={enCours} onClick={passerA('prevu')}>{isPt ? 'Voltar a previsto' : 'Remettre prévu'}</Bouton>}
      <Bouton icone={Trash2} classe="del" disabled={enCours} onClick={() => setASupprimer(true)}>{isPt ? 'Eliminar' : 'Supprimer'}</Bouton>
    </div>
  )
}

function ActionsDeLaReservation({ rendezVous: { etat }, gestes, lancer, enCours, isPt, modifiable }: Readonly<ActionsProps & { modifiable: boolean }>) {
  const [aAnnuler, setAAnnuler] = useState(false)
  const passerA = (statut: 'confirmed' | 'cancelled' | 'completed') => () => { void lancer(() => gestes.changerReservation(statut)) }
  if (aAnnuler) {
    return (
      <Confirmation
        question={isPt ? 'Anular esta reserva já aceite?' : 'Annuler cette réservation déjà acceptée ?'}
        action={isPt ? 'Anular a reserva' : 'Annuler la réservation'} confirmer={() => lancer(() => gestes.changerReservation('cancelled'))} annuler={() => setAAnnuler(false)}
      />
    )
  }
  return (
    <div className="ag-db">
      <Bouton icone={MessagesSquare} disabled={enCours} onClick={gestes.ecrire}>{isPt ? 'Mensagens' : 'Messages'}</Bouton>
      {(etat === 'pend' || etat === 'conf') && <Bouton icone={FilePlus} disabled={enCours} onClick={gestes.faireUnDevis}>{isPt ? 'Transformar em orçamento' : 'Transformer en devis'}</Bouton>}
      {modifiable && etat === 'pend' && (
        <>
          <Bouton icone={Check} classe="btn-ok" disabled={enCours} onClick={passerA('confirmed')}>{isPt ? 'Aceitar' : 'Accepter'}</Bouton>
          <Bouton icone={X} classe="del" disabled={enCours} onClick={passerA('cancelled')}>{isPt ? 'Recusar' : 'Refuser'}</Bouton>
        </>
      )}
      {modifiable && etat === 'conf' && (
        <>
          <Bouton icone={CircleCheck} classe="btn-ok" disabled={enCours} onClick={passerA('completed')}>{isPt ? 'Marcar como feito' : 'Marquer comme fait'}</Bouton>
          <Bouton icone={X} classe="del" disabled={enCours} onClick={() => setAAnnuler(true)}>{isPt ? 'Anular' : 'Annuler'}</Bouton>
        </>
      )}
    </div>
  )
}

function Bouton({ icone: Icone, classe, disabled, onClick, children }: Readonly<{ icone: LucideIcon; classe?: string; disabled: boolean; onClick: () => void; children: ReactNode }>) {
  return <button type="button" className={classes('btn btn-sm', classe)} disabled={disabled} onClick={onClick}><Icone className="i" aria-hidden="true" />{children}</button>
}
