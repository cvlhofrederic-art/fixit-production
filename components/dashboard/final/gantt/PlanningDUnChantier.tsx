'use client'

import type { ReactNode, RefObject } from 'react'
import { CalendarDays, ChevronLeft, ChevronRight, CircleCheck, ClockAlert, HardHat, ListChecks, Plus, Timer } from 'lucide-react'
import { libelleJoursTravail } from '@/lib/btp/calendrier-obra'
import type { StatutTache } from '@/lib/btp/taches-gantt'
import { useLocale } from '@/lib/i18n/context'
import { Avatar } from '../commun/Avatar'
import { classes, COUPER } from '../commun/classes'
import { Statut, Tuile } from '../commun/Etiquettes'
import { compte, joursEntre, nomCourt } from '../commun/formats'
import { Barre, couleur, EnTeteDesSemaines, FondDeFrise, Frise, LigneDeFrise } from '../commun/Frise'
import { echelleDesSemaines, enStyle, jourDecale, periodesChomees, placeDans, type Echelle } from '../commun/echelle'
import { phraseDuManque, type Manque } from '../commun/manque'
import { metierDe } from '../commun/metiers'
import { bulleDe, cleDeLaTache, cleDuChantier, libelleDeLaTache, libelleDuChantier } from './bulles'
import {
  enPourcent, estDatee, jourChome, periode, statutDe, tachesFermees, tempsEcoule, travauxRealises, verdictDe, type ChantierDate, type Tache, type TacheDatee,
} from './lignes'

/** Semaines montrées au moins. */
const SEMAINES = 4
/** Jusqu'à tant de semaines, chaque jour a son initiale ; au-delà, l'en-tête n'écrit qu'une semaine sur deux, puis sur quatre. */
const AVEC_LES_JOURS = 6
const UNE_SUR_DEUX = 9
const UNE_SUR_QUATRE = 18
/** Aujourd'hui se montre avant le début ou après la fin, s'il en est à moins de trois semaines. */
const PROCHE = 21
/** Pastilles de l'équipe ; les autres se comptent. */
const PASTILLES = 5
/** Le délai devient orange dans la dernière semaine. */
const DERNIERE_SEMAINE = 7

interface PlanningProps {
  chantier: ChantierDate
  taches: readonly Tache[]
  /** Pourquoi les tâches manquent ; « aucune tâche » serait alors faux. */
  manque?: Manque
  equipe: readonly { id: string; nom: string }[]
  aujourdhui: Date
  carte: RefObject<HTMLElement | null>
  /** Chantier d'avant (-1) ou d'après (1), en boucle ; absent s'il n'y en a pas d'autre. */
  tourner?: (sens: number) => void
  /** Montre ce chantier dans l'écran Chantiers ; absent si ce compte ne l'ouvre pas. */
  ouvrirChantier?: (id: string) => void
  /** Ouvre la fenêtre « Nouvelle tâche » ; absent en lecture seule. */
  planifier?: () => void
}

/** Un seul chantier à sa propre échelle, semaine par semaine : où il en est, et chacune de ses tâches. */
export default function PlanningDUnChantier({ chantier, taches, manque, equipe, aujourdhui, carte, tourner, ouvrirChantier, planifier }: Readonly<PlanningProps>) {
  const isPt = useLocale() === 'pt'
  const datees = taches.filter(estDatee)
  const echelle = echelleDe(chantier, datees, aujourdhui)
  const { semaines } = echelle
  const maintenant = new Date()
  const montrerAujourdhui = maintenant >= echelle.debut && maintenant < jourDecale(echelle.debut, echelle.jours)
  return (
    <article className="card pg-card pg-so" ref={carte}>
      <header className="pg-um">
        <Titre chantier={chantier} tourner={tourner} isPt={isPt} />
        <Reperes chantier={chantier} equipe={equipe} aujourdhui={aujourdhui} ouvrirChantier={ouvrirChantier} isPt={isPt} />
        <Mesures chantier={chantier} taches={taches} isPt={isPt} />
      </header>
      <Frise
        libelle={isPt ? 'Tarefas da obra, semana a semana' : 'Tâches du chantier, semaine par semaine'} colonne={isPt ? 'Tarefa' : 'Tâche'} classe={classeDe(semaines.length)}
        enTete={<EnTeteDesSemaines semaines={semaines} aujourdhui={aujourdhui} jours={semaines.length <= AVEC_LES_JOURS} />}
        fond={<FondDeFrise echelle={echelle} separations={semaines} chomes={periodesChomees(echelle, jourChome(chantier))} />}
        maintenant={montrerAujourdhui ? placeDans(echelle, maintenant) : undefined} bulleDe={(cle) => bulleDe(cle, [chantier], taches, isPt)}
        suite={taches.length === 0 && <AucuneTache manque={manque} planifier={planifier} isPt={isPt} />}
      >
        <LigneDeFrise classe="pg-ro" nom={<><span className="pg-on">{isPt ? 'A obra' : 'Le chantier'}</span><b className="pg-v">{`${tempsEcoule(chantier)}%`}</b></>}>
          <Barre
            classe="pg-bo" cle={cleDuChantier(chantier.id)} echelle={echelle} debut={chantier.debut} fin={chantier.fin} teinte={chantier.couleur}
            part={tempsEcoule(chantier)} libelle={libelleDuChantier(chantier, isPt)}
          />
          <span className="pg-j" style={{ left: enStyle(placeDans(echelle, jourDecale(chantier.fin, 1))) }} />
        </LigneDeFrise>
        {datees.map((tache) => <LigneDeLaTache key={tache.id} tache={tache} echelle={echelle} isPt={isPt} />)}
      </Frise>
      <Legende isPt={isPt} />
    </article>
  )
}

/** Le chantier et ses tâches entières, et aujourd'hui s'il en est proche. */
function echelleDe({ debut, fin }: ChantierDate, taches: readonly TacheDatee[], aujourdhui: Date) {
  const premier = new Date(Math.min(debut.getTime(), ...taches.map((tache) => tache.debut.getTime())))
  const dernier = new Date(Math.max(fin.getTime(), ...taches.map((tache) => tache.fin.getTime())))
  const bientot = aujourdhui < premier && joursEntre(aujourdhui, premier) < PROCHE
  const finiDepuisPeu = aujourdhui > dernier && joursEntre(dernier, aujourdhui) < PROCHE
  return echelleDesSemaines(bientot ? aujourdhui : premier, finiDepuisPeu ? aujourdhui : dernier, SEMAINES)
}

function classeDe(semaines: number): string | undefined {
  const espacees = semaines > UNE_SUR_DEUX && 's2'
  return classes('um', semaines <= AVEC_LES_JOURS && 'dd', semaines > UNE_SUR_QUATRE ? 's4' : espacees)
}

function Titre({ chantier, tourner, isPt }: Readonly<Pick<PlanningProps, 'chantier' | 'tourner'> & { isPt: boolean }>) {
  const { numero, titre, client, adresse } = chantier
  const { icone, teinte } = metierDe(titre)
  const lieu = titre.split(' · ').slice(1).join(' · ') || adresse
  return (
    <div className="pg-u1">
      <Tuile icone={icone} teinte={teinte} grande />
      <div className="pg-ut" style={COUPER}>
        {/* La feuille grise le premier <span>, celui du numéro : seul, le nom n'en a pas. */}
        <h2>{numero ? <><span>{numero}</span><span>{nomCourt(titre)}</span></> : nomCourt(titre)}</h2>
        <p>{client && <span>{client}</span>}{client && lieu && ' · '}{lieu && <span>{lieu}</span>}</p>
      </div>
      {tourner && (
        <div className="pg-un">
          <button className="icon-btn sm" type="button" aria-label={isPt ? 'Obra anterior' : 'Chantier précédent'} onClick={() => tourner(-1)}><ChevronLeft className="i" aria-hidden="true" /></button>
          <button className="icon-btn sm" type="button" aria-label={isPt ? 'Obra seguinte' : 'Chantier suivant'} onClick={() => tourner(1)}><ChevronRight className="i" aria-hidden="true" /></button>
        </div>
      )}
    </div>
  )
}

function delaiDe(chantier: ChantierDate, aujourdhui: Date, isPt: boolean): { ton: 'r' | 'a' | 'g'; texte: string } {
  const { enRetard, debut, joursPerdus, joursOuvres, joursRestants } = chantier
  const jours = (n: number) => compte(n, isPt ? 'dia' : 'jour', isPt ? 'dias' : 'jours', isPt)
  if (enRetard) return { ton: 'r', texte: `${libelleJoursTravail(joursPerdus, joursOuvres, isPt)} ${isPt ? 'de atraso' : 'de retard'}` }
  const ton = joursRestants <= DERNIERE_SEMAINE ? 'a' : 'g'
  if (debut > aujourdhui) return { ton, texte: `${isPt ? 'começa daqui a' : 'démarre dans'} ${jours(joursEntre(aujourdhui, debut))}` }
  if (joursRestants < 0) return { ton, texte: isPt ? 'prazo terminado' : 'délai dépassé' }
  if (isPt) return { ton, texte: `${joursRestants === 1 ? 'falta' : 'faltam'} ${jours(joursRestants)}` }
  return { ton, texte: `reste ${jours(joursRestants)}` }
}

function Reperes({ chantier, equipe, aujourdhui, ouvrirChantier, isPt }: Readonly<Pick<PlanningProps, 'chantier' | 'equipe' | 'aujourdhui' | 'ouvrirChantier'> & { isPt: boolean }>) {
  const delai = delaiDe(chantier, aujourdhui, isPt)
  const autres = equipe.length - PASTILLES
  const noms = equipe.map(({ nom }) => nom).join(', ')
  return (
    <div className="pg-u2">
      <span className="pg-tag ct-b"><CalendarDays className="i" aria-hidden="true" />{periode(chantier.debut, chantier.fin)}</span>
      <span className={`pg-tag ct-${delai.ton}`}><Timer className="i" aria-hidden="true" />{delai.texte}</span>
      {equipe.length > 0 && (
        <span className="pg-eq" title={noms}>
          {equipe.slice(0, PASTILLES).map(({ id, nom }) => <Avatar key={id} nom={nom} />)}
          {autres > 0 && <em>{`+${autres}`}</em>}
          <span className="ax-sr">{`${isPt ? 'Equipa: ' : 'Équipe : '}${noms}`}</span>
        </span>
      )}
      {ouvrirChantier && (
        <button className="btn btn-sm" type="button" onClick={() => ouvrirChantier(chantier.id)}><HardHat className="i" aria-hidden="true" />{isPt ? 'Abrir a obra' : 'Ouvrir le chantier'}</button>
      )}
    </div>
  )
}

function Mesures({ chantier, taches, isPt }: Readonly<{ chantier: ChantierDate; taches: readonly Tache[]; isPt: boolean }>) {
  const realises = travauxRealises(taches)
  const verdict = verdictDe(chantier, realises)
  return (
    <div className="pg-u3">
      <Mesure libelle={isPt ? 'Tempo decorrido' : 'Temps écoulé'} part={tempsEcoule(chantier)} ton="n" />
      {realises !== null && <Mesure libelle={isPt ? 'Trabalho feito' : 'Travaux réalisés'} part={Math.round(realises)} ton={verdict?.ton ?? 'y'} />}
      {verdict && <Statut ton={verdict.ton}>{isPt ? verdict.pt : verdict.fr}</Statut>}
    </div>
  )
}

const Mesure = ({ libelle, part, ton }: Readonly<{ libelle: string; part: number; ton: string }>) => (
  <div className={`pg-md ${ton}`}><div><span>{libelle}</span><b>{enPourcent(part)}</b></div><i><u style={{ width: `${part}%` }} /></i></div>
)

const ICONES: Readonly<Partial<Record<StatutTache, ReactNode>>> = {
  terminé: <CircleCheck className="i" aria-hidden="true" />, en_retard: <ClockAlert className="i" aria-hidden="true" />,
}

function LigneDeLaTache({ tache, echelle, isPt }: Readonly<{ tache: TacheDatee; echelle: Echelle; isPt: boolean }>) {
  const { id, nom, responsable, avancement, statut, debut, fin } = tache
  const intitule = (
    <>
      <i className="pg-dot" style={couleur(tache.couleur)} /><span className="pg-tn">{nom}</span>
      {responsable && <span className="pg-re" title={responsable}><Avatar nom={responsable} /></span>}
      <b className="pg-v">{ICONES[statut]}{`${avancement}%`}</b>
    </>
  )
  return (
    <LigneDeFrise classe={`pg-rt ${statutDe(tache).classe}`} nom={intitule}>
      <Barre classe="pg-bt" cle={cleDeLaTache(id)} echelle={echelle} debut={debut} fin={fin} teinte={tache.couleur} part={avancement} libelle={libelleDeLaTache(tache, isPt)} />
    </LigneDeFrise>
  )
}

function AucuneTache({ manque, planifier, isPt }: Readonly<Pick<PlanningProps, 'manque' | 'planifier'> & { isPt: boolean }>) {
  const aucune = isPt ? 'Nenhuma tarefa planeada nesta obra' : 'Aucune tâche planifiée sur ce chantier'
  const origine = isPt ? 'As tarefas saem das linhas do orçamento.' : 'Les tâches viennent des lignes du devis.'
  return (
    <div className="pg-0">
      <Tuile icone={ListChecks} teinte="y" grande />
      <div>
        <b>{manque ? phraseDuManque(manque, isPt) : aucune}</b>
        <small>{manque === 'ferme' ? tachesFermees(isPt) : origine}</small>
      </div>
      {planifier && <button className="btn btn-y" type="button" onClick={planifier}><Plus className="i" aria-hidden="true" />{isPt ? 'Planear uma tarefa' : 'Planifier une tâche'}</button>}
    </div>
  )
}

const Legende = ({ isPt }: Readonly<{ isPt: boolean }>) => (
  <div className="legend pg-leg">
    <span><i className="lg-ob" />{isPt ? 'Obra · % do tempo decorrido' : 'Chantier · % du temps écoulé'}</span>
    <span><i className="lg-tf2" />{isPt ? 'Tarefa · % feita' : 'Tâche · % réalisé'}</span>
    <span><i className="lg now" />{isPt ? 'Hoje' : "Aujourd'hui"}</span>
    <span><i className="lg ms" />{isPt ? 'Fim da obra' : 'Fin du chantier'}</span>
    <span><i className="lg fds" />{isPt ? 'Fim de semana e feriado' : 'Week-end et jour férié'}</span>
  </div>
)
