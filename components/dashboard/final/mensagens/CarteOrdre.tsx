import type { ReactNode } from 'react'
import { MessageCircle } from 'lucide-react'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { POINT } from '../commun/formats'
import { recuIlYA } from './dates'
import { BoutonsDeLOrdre, Etapes, EtiquetteUrgence, LieuEtDate, quandEnMots, type GestesDesOrdres } from './morceaux'
import { etapeEnMots, type Ordre } from './ordre'

interface OrdreProps {
  ordre: Ordre
  /** Absents en lecture seule : ni bouton ni fenêtre, mais la fiche et la conversation s'ouvrent. */
  gestes: GestesDesOrdres
  lectureSeule: boolean
  isPt: boolean
}

function teinteDeLaCarte({ etape, urgence }: Ordre): 'm' | 'r' | 'a' | 'y' {
  if (etape === 'refuse') return 'm'
  if (urgence === 'urgente') return 'r'
  return urgence === 'haute' ? 'a' : 'y'
}

function Titre({ ordre, montrer }: Readonly<{ ordre: Ordre; montrer: (ordre: Ordre) => void }>) {
  return <h3 style={couperUnMotLong(ordre.titre)}><button type="button" className="os-ab" onClick={() => montrer(ordre)}>{ordre.titre}</button></h3>
}

function OuvrirLaConversation({ ordre, converser, isPt }: Readonly<{ ordre: Ordre; converser: (ordre: Ordre) => void; isPt: boolean }>) {
  const mots = isPt ? 'Abrir a conversa' : 'Ouvrir la conversation'
  return (
    <button type="button" className="btn btn-sm os-ms" title={mots} aria-label={`${mots}${POINT}${ordre.client}`} onClick={() => converser(ordre)}>
      <MessageCircle className="i" aria-hidden="true" />
    </button>
  )
}

/** Un ordre en entier : dans la liste de ceux qui attendent une réponse, ou à sa place dans une conversation. */
export function CarteOrdre({ ordre, gestes, lectureSeule, maintenant, dansLeFil = false, isPt }: Readonly<OrdreProps & { maintenant: Date; dansLeFil?: boolean }>) {
  const { icone, teinte } = ordre.metier
  return (
    <article className={`os-c tom tom-${teinteDeLaCarte(ordre)}`} data-ordre={ordre.id}>
      <div className="os-c1">
        <Tuile icone={icone} teinte={teinte} grande />
        <div className="os-ct">
          <Titre ordre={ordre} montrer={gestes.montrer} />
          <p style={couperUnMotLong(ordre.client)}><span>{ordre.client}</span>{ordre.recu && <>{POINT}<span className="nb">{recuIlYA(ordre.recu, maintenant, isPt)}</span></>}</p>
        </div>
        <EtiquetteUrgence ordre={ordre} isPt={isPt} />
      </div>
      {ordre.description && <p className="os-d" style={COUPER}>{ordre.description}</p>}
      <LieuEtDate ordre={ordre} maintenant={maintenant} isPt={isPt} />
      {dansLeFil && ordre.etape !== 'en_attente' && <div className="os-pr"><Etapes ordre={ordre} isPt={isPt} /><b>{etapeEnMots(ordre.etape, isPt)}</b></div>}
      <Pied>
        {!lectureSeule && <BoutonsDeLOrdre ordre={ordre} gestes={gestes} isPt={isPt} />}
        {!dansLeFil && <OuvrirLaConversation ordre={ordre} converser={gestes.converser} isPt={isPt} />}
      </Pied>
    </article>
  )
}

const Pied = ({ children }: Readonly<{ children: ReactNode }>) => <div className="os-a">{children}</div>

/** Un ordre du suivi, sur une ligne. */
export function LigneDeLOrdre({ ordre, gestes, lectureSeule, isPt }: Readonly<OrdreProps>) {
  const { icone, teinte } = ordre.metier
  return (
    <article className="os-r" data-ordre={ordre.id}>
      <Tuile icone={icone} teinte={teinte} />
      <div className="os-ct">
        <Titre ordre={ordre} montrer={gestes.montrer} />
        <p style={couperUnMotLong(ordre.client)}><span>{ordre.client}</span></p>
        <div className="os-pr"><Etapes ordre={ordre} isPt={isPt} /><b>{etapeEnMots(ordre.etape, isPt)}</b><span className="os-dt">{quandEnMots(ordre, isPt)}</span></div>
      </div>
      <Pied>
        {!lectureSeule && <BoutonsDeLOrdre ordre={ordre} gestes={gestes} principal isPt={isPt} />}
        <OuvrirLaConversation ordre={ordre} converser={gestes.converser} isPt={isPt} />
      </Pied>
    </article>
  )
}
