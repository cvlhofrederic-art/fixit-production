import { ArrowLeft, CalendarDays, CalendarPlus, Check, ChevronLeft, ChevronRight, Clock, Flag, MapPin, MessageCircle, Phone, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourEnBref } from '../agenda/lignes'
import { Avatar } from '../commun/Avatar'
import { COUPER, couperUnMotLong } from '../commun/classes'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { ABSENT } from '../commun/formats'
import { jourDeReception, quand } from './dates'
import { BoutonsDeLOrdre, EtiquetteUrgence, JourNonTravaille, quandEnMots, type GestesDesOrdres } from './morceaux'
import { ETAPES_SUIVIES, rangDeLEtape, urgenceEnMots, type Ordre } from './ordre'
import { creneauEnMots, DUREE_DE_DEPART } from './textes'

interface FicheProps {
  ordre: Ordre
  /** Les ordres de la liste, dans son ordre, pour passer de l'un à l'autre. */
  serie: readonly Ordre[]
  /** Heures libres le jour demandé ; vide si l'agenda ne se lit pas ou si le jour est passé. */
  heures: readonly string[]
  heureChoisie: string
  choisirHeure: (heure: string) => void
  accepterPour: (ordre: Ordre, heure: string) => void
  telephone: string
  gestes: GestesDesOrdres
  tous: () => void
  lectureSeule: boolean
  maintenant: Date
  isPt: boolean
}

/** Tout l'ordre sur un écran, et le créneau à choisir. */
export function FicheOrdre(props: Readonly<FicheProps>) {
  const { ordre, serie, telephone, tous, gestes, maintenant, isPt } = props
  return (
    <section className="os-p">
      <header className="os-fh">
        <button type="button" className="btn btn-sm" onClick={tous}><ArrowLeft className="i" aria-hidden="true" /><span>{isPt ? 'Todas as ordens' : 'Tous les ordres'}</span></button>
        {ordre.reference && <span className="ref">{ordre.reference}</span>}
        <Voisins ordre={ordre} serie={serie} montrer={gestes.montrer} isPt={isPt} />
      </header>
      <article className="os-f" data-ordre={ordre.id}>
        <div className="os-fx">
          <div className="os-c1">
            <div className="os-ct"><h2 style={couperUnMotLong(ordre.titre)}>{ordre.titre}</h2></div>
            <EtiquetteUrgence ordre={ordre} isPt={isPt} />
          </div>
          <p className="os-cl"><Avatar nom={ordre.client} className="mg-av" /><span className="c2" style={couperUnMotLong(ordre.client)}><b>{ordre.client}</b><small>Pro</small></span></p>
          {ordre.description && <p className="os-d" style={COUPER}>{ordre.description}</p>}
        </div>
        <Avancement ordre={ordre} maintenant={maintenant} isPt={isPt} />
        <dl className="jn-dl os-dl">
          <Detail icone={MapPin} teinte="p" nom={isPt ? 'Local' : 'Adresse'}>{ordre.adresse || ABSENT}</Detail>
          <Detail icone={CalendarDays} teinte="a" nom={nomDeLaDate(ordre, isPt)}>{quandEnMots(ordre, isPt)}<JourNonTravaille ordre={ordre} isPt={isPt} /></Detail>
          <Detail icone={Flag} teinte={ordre.urgence === 'urgente' ? 'r' : 'a'} nom={isPt ? 'Prioridade' : 'Priorité'}>{urgenceEnMots(ordre.urgence, isPt)}</Detail>
          {telephone
            ? <Detail icone={Phone} teinte="t" nom={isPt ? 'Telefone' : 'Téléphone'}><a href={`tel:${telephone.replaceAll(/\s/g, '')}`}>{telephone}</a></Detail>
            : <Detail icone={Clock} teinte="y" nom={isPt ? 'Recebida' : 'Reçu'}>{ordre.recu ? quand(ordre.recu, maintenant, isPt) : ABSENT}</Detail>}
        </dl>
        <ChoixDeLHeure {...props} />
        <Gestes {...props} />
      </article>
    </section>
  )
}

const nomDeLaDate = ({ etape }: Ordre, isPt: boolean): string => {
  if (etape === 'en_attente') return isPt ? 'Data pretendida' : 'Date souhaitée'
  return isPt ? 'Intervenção' : 'Intervention'
}

function Detail({ icone, teinte, nom, children }: Readonly<{ icone: LucideIcon; teinte: TeinteTuile; nom: string; children: ReactNode }>) {
  return <div><Tuile icone={icone} teinte={teinte} grande /><dt>{nom}</dt><dd>{children}</dd></div>
}

function Voisins({ ordre, serie, montrer, isPt }: Readonly<{ ordre: Ordre; serie: readonly Ordre[]; montrer: (ordre: Ordre) => void; isPt: boolean }>) {
  const rang = serie.findIndex(({ id }) => id === ordre.id)
  if (rang < 0 || serie.length < 2) return null
  const vers = (voisin: Ordre | undefined, Icone: LucideIcon, mots: string) => (
    <button type="button" className="icon-btn sm" disabled={!voisin} aria-label={mots} title={mots} onClick={() => voisin && montrer(voisin)}><Icone className="i" aria-hidden="true" /></button>
  )
  return (
    <span className="os-nv">
      {vers(serie[rang - 1], ChevronLeft, isPt ? 'Anterior' : 'Précédent')}
      <span>{rang + 1} {isPt ? 'de' : 'sur'} {serie.length}</span>
      {vers(serie[rang + 1], ChevronRight, isPt ? 'Seguinte' : 'Suivant')}
    </span>
  )
}

/** Où en est l'ordre : quatre temps, avec les dates que l'on connaît. */
function Avancement({ ordre, maintenant, isPt }: Readonly<{ ordre: Ordre; maintenant: Date; isPt: boolean }>) {
  const rang = rangDeLEtape(ordre.etape)
  if (rang < 0) return <p className="os-nao"><X className="i" aria-hidden="true" /><span>{isPt ? 'Ordem recusada' : 'Ordre refusé'}</span></p>
  return (
    <ol className="os-ps">
      {ETAPES_SUIVIES.map((etape, i) => {
        const Icone = i < rang ? Check : etape.icone
        const mots = i === 0 && rang > 0 ? { pt: 'Recebida', fr: 'Reçu' } : etape.un
        return (
          <li key={etape.id} className={classeDuTemps(i, rang, etape.teinte)} aria-current={i === rang ? 'step' : undefined}>
            <span className="os-pn"><Icone className="i" aria-hidden="true" /></span>
            <b>{isPt ? mots.pt : mots.fr}</b>
            <small>
              {i === 0 && ordre.recu && <span>{rang === 0 && (isPt ? 'recebida ' : 'reçu ')}{jourDeReception(ordre.recu, maintenant, isPt)}</span>}
              {i === 1 && rang > 0 && ordre.date && <>{jourEnBref(dateDeCle(ordre.date), isPt)}{ordre.heure && <><br />{ordre.heure}</>}</>}
            </small>
          </li>
        )
      })}
    </ol>
  )
}

function classeDuTemps(i: number, rang: number, teinte: TeinteTuile): string {
  if (i < rang) return 'tom tom-g ok'
  return i === rang ? `tom tom-${teinte} on` : `tom tom-${teinte}`
}

function ChoixDeLHeure({ ordre, heures, heureChoisie, choisirHeure, gestes, lectureSeule, isPt }: Readonly<FicheProps>) {
  if (heures.length === 0) return null
  return (
    <div className="os-qd">
      <h4 className="fc-h"><Tuile icone={CalendarDays} teinte="v" /><span>{isPt ? 'Vagas livres na agenda' : "Créneaux libres dans l'agenda"}</span></h4>
      <div className="os-vg">
        {heures.map((heure) => (
          <button key={heure} type="button" className={heure === heureChoisie ? 'os-vl on' : 'os-vl'} aria-pressed={heure === heureChoisie} disabled={lectureSeule} onClick={() => choisirHeure(heure)}>
            <b>{jourEnBref(dateDeCle(ordre.date), isPt)}</b><span>{heure}</span><small>{isPt ? 'dia pedido' : 'jour demandé'}</small>
          </button>
        ))}
        {!lectureSeule && (
          <button type="button" className="os-vl" onClick={() => gestes.accepter(ordre, true)}>
            <b>{isPt ? 'Outra hora' : 'Autre heure'}</b><span><CalendarPlus className="i" aria-hidden="true" /></span><small>{isPt ? 'à escolha' : 'à choisir'}</small>
          </button>
        )}
      </div>
    </div>
  )
}

function Gestes({ ordre, heures, heureChoisie, accepterPour, gestes, lectureSeule, isPt }: Readonly<FicheProps>) {
  const attend = gestes.enCours.has(ordre.id)
  const parCreneau = heures.length > 0 && !lectureSeule
  return (
    <div className="os-a os-fa">
      {parCreneau && (
        <>
          <button type="button" className="btn btn-y" aria-disabled={attend || undefined} title={creneauEnMots(heureChoisie, DUREE_DE_DEPART, isPt)} onClick={() => { if (!attend) accepterPour(ordre, heureChoisie) }}>
            <Check className="i" aria-hidden="true" /><span>{isPt ? 'Aceitar para' : 'Accepter pour'} {jourEnBref(dateDeCle(ordre.date), isPt)}, {heureChoisie}</span>
          </button>
          <button type="button" className="btn" aria-disabled={attend || undefined} onClick={() => { if (!attend) gestes.agir(ordre, 'refuse') }}><X className="i" aria-hidden="true" /><span>{isPt ? 'Recusar' : 'Refuser'}</span></button>
        </>
      )}
      {!parCreneau && !lectureSeule && <BoutonsDeLOrdre ordre={ordre} gestes={gestes} grands isPt={isPt} />}
      <button type="button" className="btn" onClick={() => gestes.converser(ordre)}>
        <MessageCircle className="i" aria-hidden="true" /><span>{motDeLaConversation(lectureSeule, isPt)}</span>
      </button>
    </div>
  )
}

function motDeLaConversation(lectureSeule: boolean, isPt: boolean): string {
  if (lectureSeule) return isPt ? 'Abrir a conversa' : 'Ouvrir la conversation'
  return isPt ? 'Responder' : 'Répondre'
}
