'use client'

import type { Ref } from 'react'
import { CircleCheck, LocateFixed, MapPin, Play, ShieldCheck, Square, Timer, TriangleAlert, UserX } from 'lucide-react'
import { formatDistance, libelleBoutonChantier, messageNonRelie, noticePointage } from '@/components/dashboard/btp/pointage/textes'
import {
  messageAucunChantierAffecte, messagePageOuverte, messagePointagesOublies, messageSansPositionGps,
} from '@/components/dashboard/btp/pointage/textesPointer'
import { usePointer, type EntreePointer, type Pointer as EtatPointer } from '@/components/dashboard/btp/pointage/usePointer'
import { methodeConnue } from '@/lib/btp/pointages-indicateurs'
import type { ChantierDuTelephone } from '@/lib/btp/pointage-regles'
import { classes } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, POINT } from '../commun/formats'
import { phrase } from './lignes'
import MesPointages from './MesPointages'
import { EtiquetteMethode } from './Methode'
import TelephoneEnPoche from './TelephoneEnPoche'

interface PointerProps extends EntreePointer {
  /**
   * Faux pendant que le gérant regarde un autre onglet : rien ne s'affiche, mais le pointage automatique continue. Démonté,
   * il manquerait une arrivée ou un départ.
   */
  visible?: boolean
  /** « CH-001 », par identifiant ; un salarié ne les reçoit pas. */
  numeros?: ReadonlyMap<string, string>
  /** Premier bloc affiché : ce qui s'ajoute au-dessus se mesure sur lui. */
  repere?: Ref<HTMLDivElement>
}

const SANS_NUMERO: ReadonlyMap<string, string> = new Map()

/** Pointer ses heures : tout seul dans le rayon d'un chantier, ou à la main. Le pointage lui-même est dans usePointer. */
export default function Pointer({ visible = true, numeros = SANS_NUMERO, repere, ...entree }: Readonly<PointerProps>) {
  const pointer = usePointer(entree)
  if (!visible) return null
  const { contexte, isPt } = entree
  // Appli Android : le téléphone en poche en est retiré, l'information ne l'annonce pas.
  const notice = noticePointage(isPt, !pointer.arrierePlan.retireIci)
  return (
    <>
      <div className="rh-not" ref={repere}>
        <ShieldCheck className="i" aria-hidden="true" />
        <p><b>{notice.titre}</b>{phrase(notice.points.join(' '))}</p>
      </div>
      {contexte.rattachement === 'relie'
        ? <Relie pointer={pointer} contexte={contexte} numeros={numeros} isPt={isPt} />
        : <NonRelie texte={messageNonRelie(contexte.rattachement, contexte.gerant, isPt)} isPt={isPt} />}
    </>
  )
}

function NonRelie({ texte, isPt }: Readonly<{ texte: string; isPt: boolean }>) {
  return (
    <article className="card rh-sem">
      <span className="rh-ic"><UserX className="i" aria-hidden="true" /></span>
      <div><b>{isPt ? 'Registo de ponto indisponível' : 'Pointage indisponible'}</b><p>{phrase(texte)}</p></div>
    </article>
  )
}

interface PartieProps {
  pointer: EtatPointer
  contexte: EntreePointer['contexte']
  numeros: ReadonlyMap<string, string>
  isPt: boolean
}

function Relie(props: Readonly<PartieProps>) {
  const { pointer, contexte, isPt } = props
  return (
    <>
      {contexte.pointagesOublies.length > 0 && (
        <div className="rh-al"><TriangleAlert className="i" aria-hidden="true" /><span>{phrase(messagePointagesOublies(contexte.pointagesOublies, isPt))}</span></div>
      )}
      <div className="rh-g">
        <EnCours {...props} />
        <Automatique pointer={pointer} isPt={isPt} />
        <TelephoneEnPoche arrierePlan={pointer.arrierePlan} isPt={isPt} />
        <MesChantiers {...props} />
      </div>
      <MesPointages pointer={pointer} historique={contexte.historique} numeros={props.numeros} isPt={isPt} />
    </>
  )
}

function EnCours({ pointer, numeros, isPt }: Readonly<PartieProps>) {
  const { enCours, chrono, actionManuelle, terminer } = pointer
  if (!enCours) return null
  const numero = numeros.get(enCours.chantierId ?? '')
  return (
    <article className="card rh-cur">
      <div className="card-h">
        <h2 className="card-t">{isPt ? 'Registo em curso' : 'Pointage en cours'}</h2>
        <span className="st ok"><Timer className="i" aria-hidden="true" /><span data-crono="">{chrono}</span></span>
      </div>
      <div className="rh-cur-b">
        <div>{numero && <><b className="ref">{numero}</b>{' '}</>}{enCours.chantierNom || ABSENT}</div>
        <p>{`${isPt ? 'Chegada às' : 'Arrivée à'} ${enCours.heureArrivee.slice(0, 5)} ·`} <EtiquetteMethode methode={methodeConnue(enCours.mode)} isPt={isPt} /></p>
      </div>
      <button type="button" className="btn btn-y" disabled={actionManuelle} onClick={terminer}>
        <Square className="i" aria-hidden="true" />{isPt ? 'Terminar o registo' : 'Terminer le pointage'}
      </button>
    </article>
  )
}

function Automatique({ pointer, isPt }: Readonly<Pick<PartieProps, 'pointer' | 'isPt'>>) {
  const { auto, autoActif, autoProposee, autoPossible, texteAuto, annonces } = pointer
  const enMarche = auto.statut === 'actif'
  // Le bouton « Activer » dit déjà « Désactivé » ; l'arrivée ou la sortie en vue dit déjà que le suivi marche.
  const etatDit = autoProposee && ((autoPossible && auto.statut === 'arrete') || (enMarche && annonces.length > 0))
  const Etat = enMarche ? CircleCheck : LocateFixed
  return (
    <article className="card">
      <div className="card-h">
        <h2 className="card-t">{isPt ? 'Registo automático' : 'Pointage automatique'}</h2>
        {autoActif && <Statut ton="ok">{isPt ? 'Ativo' : 'Actif'}</Statut>}
      </div>
      {autoProposee && <p className="cap">{phrase(messagePageOuverte(isPt))}</p>}
      {!etatDit && <p className={classes('rh-st', enMarche && 'ok')}><Etat className="i" aria-hidden="true" /><span>{phrase(texteAuto)}</span></p>}
      {autoProposee && annonces.map((annonce) => <Annonce key={annonce.cle} {...annonce} />)}
      {autoProposee && <Marche demarrer={auto.demarrer} arreter={auto.arreter} actif={autoActif} possible={autoPossible} isPt={isPt} />}
      {autoProposee && auto.envoiEnCours && <p className="cap" role="status">{isPt ? 'A registar…' : 'Enregistrement…'}</p>}
    </article>
  )
}

/** Ce que la détection vient de voir ; un refus du serveur se dit aussi à un lecteur d'écran : l'heure n'est pas notée. */
function Annonce({ cle, ton, texte }: Readonly<EtatPointer['annonces'][number]>) {
  const Repere = ton === 'warn' ? TriangleAlert : LocateFixed
  return <p className="rh-st" role={cle === 'avis' ? 'alert' : undefined}><Repere className="i" aria-hidden="true" /><span>{phrase(texte)}</span></p>
}

interface MarcheProps {
  demarrer: () => void
  arreter: () => void
  actif: boolean
  possible: boolean
  isPt: boolean
}

function Marche({ demarrer, arreter, actif, possible, isPt }: Readonly<MarcheProps>) {
  if (actif) {
    return <button type="button" className="btn" onClick={arreter}><Square className="i" aria-hidden="true" />{isPt ? 'Parar o registo automático' : 'Arrêter le pointage automatique'}</button>
  }
  return (
    <button type="button" className="btn btn-y" onClick={demarrer} disabled={!possible}>
      <Play className="i" aria-hidden="true" />{isPt ? 'Ativar o registo automático' : 'Activer le pointage automatique'}
    </button>
  )
}

function MesChantiers({ pointer, contexte, numeros, isPt }: Readonly<PartieProps>) {
  return (
    <article className="card">
      <div className="card-h"><h2 className="card-t">{isPt ? 'As minhas obras em curso' : 'Mes chantiers en cours'}</h2></div>
      {contexte.chantiers.length === 0
        ? <p className="vazio">{phrase(messageAucunChantierAffecte(isPt))}</p>
        : <ul className="rh-obras">{contexte.chantiers.map((chantier) => <MonChantier key={chantier.id} chantier={chantier} numero={numeros.get(chantier.id)} pointer={pointer} isPt={isPt} />)}</ul>}
    </article>
  )
}

interface MonChantierProps extends Pick<PartieProps, 'pointer' | 'isPt'> {
  chantier: ChantierDuTelephone
  numero?: string
}

function MonChantier({ chantier, numero, pointer, isPt }: Readonly<MonChantierProps>) {
  const { localise, distance, surPlace, actif } = pointer.situationDe(chantier)
  const rayon = `${isPt ? 'raio' : 'rayon'} ${chantier.rayonM} m`
  const dansLeRayon = isPt ? 'dentro do raio' : 'dans le rayon'
  const situation = [distance !== null && formatDistance(distance, isPt), localise ? rayon : messageSansPositionGps(isPt), surPlace && dansLeRayon]
  const libelle = libelleBoutonChantier(actif, isPt)
  return (
    <li>
      <div>
        {numero && <><b className="ref">{numero}</b>{' '}</>}{chantier.titre}
        <small>{chantier.adresse || ABSENT}</small>
        <small>{situation.filter(Boolean).join(POINT)}</small>
      </div>
      {actif && <Statut ton="ok">{libelle}</Statut>}
      {!actif && (
        <button type="button" className="btn btn-sm" disabled={pointer.actionManuelle} aria-label={`${libelle} ${chantier.titre}`} onClick={() => pointer.pointerIci(chantier.id)}>
          <MapPin className="i" aria-hidden="true" />{libelle}
        </button>
      )}
    </li>
  )
}
