import { ArrowLeft, CircleCheck, ClipboardList, RefreshCw, X } from 'lucide-react'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import { Tuile } from '../commun/Etiquettes'
import { ABSENT, accorder, POINT } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { CarteOrdre, LigneDeLOrdre } from './CarteOrdre'
import type { GestesDesOrdres } from './morceaux'
import { combien, ETAPES_SUIVIES, ranger, type EtapeSuivie, type Ordre } from './ordre'
import type { OrdresLus } from './useOrdres'

interface PanneauProps {
  ordres: readonly Ordre[]
  lecture: EtatLecture
  /** Le serveur n'en rend que cent : les compteurs ne sont plus des totaux. */
  coupes: boolean
  filtre: EtapeSuivie | undefined
  filtrer: (etape?: EtapeSuivie) => void
  relire: () => void
  /** Vers les conversations, au téléphone. */
  retour: () => void
  gestes: GestesDesOrdres
  lectureSeule: boolean
  maintenant: Date
  isPt: boolean
}

interface ListeLue extends Pick<OrdresLus, 'lecture' | 'coupes'> { ordres: readonly Ordre[] }

/** Quand aucun ordre n'attend de réponse, ou que rien n'est lu ; « tout est traité » seulement si tous les ordres sont connus. */
export function resumeDesOrdres({ ordres, lecture, coupes }: ListeLue, isPt: boolean): string | undefined {
  if (combien(ordres, 'en_attente') > 0) return undefined
  if (coupes) return phraseDuManque('incomplète', isPt)
  if (ordres.length > 0) return isPt ? 'está tudo respondido' : 'tout est traité'
  if (lecture === 'en cours') return isPt ? 'A carregar…' : 'Chargement…'
  if (lecture === 'en échec') return phraseDuManque('non lue', isPt)
  return isPt ? 'Nenhuma ordem de serviço por agora' : "Aucun ordre de service pour l'instant"
}

function phraseDEntete(liste: ListeLue, isPt: boolean): string {
  const attendent = combien(liste.ordres, 'en_attente')
  const mots = isPt
    ? accorder(attendent, 'ordem espera a sua resposta', 'ordens esperam a sua resposta', true)
    : accorder(attendent, 'ordre attend votre réponse', 'ordres attendent votre réponse', false)
  return resumeDesOrdres(liste, isPt) ?? [`${attendent} ${mots}`, liste.coupes && phraseDuManque('incomplète', isPt)].filter(Boolean).join(POINT)
}

/** Les ordres de service reçus : ce qui attend une réponse d'abord, le suivi ensuite. */
export function PanneauOrdres({ ordres, lecture, coupes, filtre, filtrer, relire, retour, gestes, lectureSeule, maintenant, isPt }: Readonly<PanneauProps>) {
  const incomplet = coupes ? phraseDuManque('incomplète', isPt) : undefined
  return (
    <section className="os-p">
      <header className="os-h">
        <button type="button" className="icon-btn mg-bk" aria-label={isPt ? 'Voltar às conversas' : 'Retour aux conversations'} onClick={retour}><ArrowLeft className="i" aria-hidden="true" /></button>
        <Tuile icone={ClipboardList} teinte="y" grande />
        <div className="os-ht">
          <h2>{isPt ? 'Ordens de serviço' : 'Ordres de service'}</h2>
          <p>{phraseDEntete({ ordres, lecture, coupes }, isPt)}</p>
        </div>
      </header>
      <div className="os-k" role="group" aria-label={isPt ? 'Filtrar por etapa' : 'Filtrer par étape'}>
        {ETAPES_SUIVIES.map(({ id, plusieurs, icone: Icone, teinte }) => (
          <button
            key={id} type="button" className={`os-kt tom tom-${teinte}${filtre === id ? ' on' : ''}`} aria-pressed={filtre === id} title={incomplet}
            onClick={() => filtrer(filtre === id ? undefined : id)}
          >
            <span className="os-kn"><b>{ordres.length === 0 && lecture !== 'faite' ? ABSENT : combien(ordres, id)}</b><Icone className="i" aria-hidden="true" /></span>
            <span>{isPt ? plusieurs.pt : plusieurs.fr}</span>
          </button>
        ))}
      </div>
      <div className="os-b">
        {ordres.length === 0
          ? <SansOrdre lecture={lecture} relire={relire} isPt={isPt} />
          : <ListeDesOrdres ordres={ordres} coupes={coupes} filtre={filtre} filtrer={filtrer} gestes={gestes} lectureSeule={lectureSeule} maintenant={maintenant} isPt={isPt} />}
      </div>
    </section>
  )
}

const ARRIVEE = { pt: 'As novas ordens de serviço aparecem aqui.', fr: 'Les nouveaux ordres de service arrivent ici.' }

function SansOrdre({ lecture, relire, isPt }: Readonly<Pick<PanneauProps, 'lecture' | 'relire' | 'isPt'>>) {
  if (lecture === 'en cours') return <p className="vazio" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  if (lecture === 'en échec') {
    return (
      <div className="os-vz">
        <Tuile icone={ClipboardList} teinte="y" grande />
        <b>{isPt ? 'Ordens de serviço não carregadas' : 'Ordres de service non chargés'}</b>
        <button type="button" className="btn btn-sm" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
      </div>
    )
  }
  return (
    <div className="os-vz">
      <Tuile icone={ClipboardList} teinte="y" grande />
      <b>{isPt ? 'Nenhuma ordem de serviço por agora' : "Aucun ordre de service pour l'instant"}</b>
      <small>{isPt ? ARRIVEE.pt : ARRIVEE.fr}</small>
    </div>
  )
}

function RienIci({ filtre, coupes, isPt }: Readonly<Pick<PanneauProps, 'filtre' | 'coupes' | 'isPt'>>) {
  const tout = isPt ? 'Está tudo respondido' : 'Tout est traité'
  const deLaListe = isPt ? 'Nenhuma ordem por responder nesta lista' : 'Aucun ordre à traiter dans cette liste'
  const traite = coupes ? deLaListe : tout
  const rien = isPt ? 'Nada nesta etapa' : 'Rien à cette étape'
  return (
    <div className="os-vz">
      <Tuile icone={CircleCheck} teinte="g" grande />
      <b>{!filtre || filtre === 'en_attente' ? traite : rien}</b>
      <small>{isPt ? ARRIVEE.pt : ARRIVEE.fr}</small>
    </div>
  )
}

function ListeDesOrdres({ ordres, coupes, filtre, filtrer, gestes, lectureSeule, maintenant, isPt }: Readonly<Omit<PanneauProps, 'lecture' | 'relire' | 'retour'>>) {
  const { aTraiter, suivi } = ranger(ordres, filtre)
  const etape = ETAPES_SUIVIES.find(({ id }) => id === filtre)?.plusieurs
  const vide = filtre === undefined || filtre === 'en_attente' ? aTraiter.length === 0 : suivi.length === 0
  return (
    <>
      {etape && (
        <div className="os-so">
          <span>{isPt ? 'A mostrar:' : 'Affichés :'} <b>{(isPt ? etape.pt : etape.fr).toLowerCase()}</b></span>
          <button type="button" className="btn btn-sm" onClick={() => filtrer()}><X className="i" aria-hidden="true" /><span>{isPt ? 'Mostrar todas' : 'Tout afficher'}</span></button>
        </div>
      )}
      {vide && <RienIci filtre={filtre} coupes={coupes} isPt={isPt} />}
      {aTraiter.length > 0 && (
        <div className="os-g">
          {aTraiter.map((ordre) => <CarteOrdre key={ordre.id} ordre={ordre} gestes={gestes} lectureSeule={lectureSeule} maintenant={maintenant} isPt={isPt} />)}
        </div>
      )}
      {suivi.length > 0 && (
        <>
          {!filtre && <h4 className="os-h4">{isPt ? 'Acompanhamento' : 'Suivi'}</h4>}
          <div className="os-rl">{suivi.map((ordre) => <LigneDeLOrdre key={ordre.id} ordre={ordre} gestes={gestes} lectureSeule={lectureSeule} isPt={isPt} />)}</div>
        </>
      )}
    </>
  )
}
