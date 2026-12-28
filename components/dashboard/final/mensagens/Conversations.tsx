import { ChevronRight, ClipboardList, RefreshCw } from 'lucide-react'
import type { EtatLecture } from '@/hooks/dashboard/useLectureDocuments'
import type { Conversation } from '@/hooks/dashboard/useMessagerie'
import { Avatar } from '../commun/Avatar'
import { Recherche } from '../commun/BarreOutils'
import { classes } from '../commun/classes'
import { Tuile } from '../commun/Etiquettes'
import { accorder, INSECABLE, POINT } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { Onglets } from '../commun/Onglets'
import { apercuDe } from './apercu'
import { heureCourte, lireInstant } from './dates'
import { CONVERSATIONS_AU_PLUS } from './limites'
import { combien } from './ordre'
import { resumeDesOrdres } from './PanneauOrdres'
import { correspond } from './recherche'
import { cleDuContact } from './useEcritures'
import type { OrdresLus } from './useOrdres'

export type Genre = 'tous' | Conversation['contact_type']

interface ConversationsProps {
  conversations: readonly Conversation[]
  lecture: EtatLecture
  relire: () => void
  ordres: OrdresLus
  /** Contact de la conversation ouverte (`cleDuContact`) ; vide quand les ordres de service sont à droite. */
  ouverte: string | undefined
  ouvrir: (conversation: Conversation) => void
  ouvrirOrdres: () => void
  genre: Genre
  changerGenre: (genre: Genre) => void
  cherche: string
  chercher: (texte: string) => void
  maintenant: Date
  isPt: boolean
}

/** Colonne de gauche : l'entrée des ordres de service, puis les conversations. */
export function Conversations(props: Readonly<ConversationsProps>) {
  const { conversations, ordres, ouverte, ouvrirOrdres, genre, changerGenre, cherche, chercher, isPt } = props
  const nonLus = (lequel: Genre) => conversations.reduce((somme, { contact_type: type, unread_count: n }) => somme + (lequel === 'tous' || type === lequel ? n || 0 : 0), 0)
  const onglet = (id: Genre, nom: string) => ({ id, libelle: <>{nom}<NonLus nombre={nonLus(id)} isPt={isPt} /></> })
  const invite = isPt ? 'Pesquisar uma conversa…' : 'Rechercher une conversation…'
  return (
    <div className="chat-l">
      <Recherche libelle={invite} invite={invite} valeur={cherche} onChanger={chercher} />
      <button type="button" className={ouverte ? 'mg-os0' : 'mg-os0 on'} onClick={ouvrirOrdres}>
        <Tuile icone={ClipboardList} teinte="y" grande />
        <span className="c2"><b>{isPt ? 'Ordens de serviço' : 'Ordres de service'}</b><small title={ordres.coupes ? phraseDuManque('incomplète', isPt) : undefined}>{compteDesOrdres(ordres, isPt)}</small></span>
        <ChevronRight className="i chv" aria-hidden="true" />
      </button>
      <Onglets
        libelle={isPt ? 'Tipo de conversa' : 'Type de conversation'} classe="mg-tabs" actif={genre} onChoisir={changerGenre}
        choix={[onglet('tous', isPt ? 'Todos' : 'Tous'), onglet('particulier', isPt ? 'Particular' : 'Particulier'), onglet('pro', 'Pro')]}
      />
      <Liste {...props} />
    </div>
  )
}

/** « 2 à traiter · 2 en suivi ». */
function compteDesOrdres(liste: OrdresLus, isPt: boolean): string {
  const attendent = combien(liste.ordres, 'en_attente')
  const suivis = combien(liste.ordres, 'accepte', 'en_cours')
  const comptes = [
    attendent > 0 && `${attendent} ${isPt ? 'a responder' : 'à traiter'}`,
    suivis > 0 && `${suivis} ${isPt ? 'em andamento' : 'en suivi'}`,
  ].filter(Boolean)
  return comptes.join(POINT) || (resumeDesOrdres(liste, isPt) ?? '')
}

function NonLus({ nombre, isPt }: Readonly<{ nombre: number; isPt: boolean }>) {
  if (nombre <= 0) return null
  const mots = isPt ? accorder(nombre, 'não lida', 'não lidas', true) : accorder(nombre, 'non lu', 'non lus', false)
  return <em className="mg-nl" title={`${nombre} ${mots}`}>{nombre}</em>
}

function Liste({ conversations, lecture, relire, ordres: { ordres }, ouverte, ouvrir, genre, cherche, maintenant, isPt }: Readonly<ConversationsProps>) {
  const montrees = conversations.map((conversation) => ({ conversation, apercu: apercuDe(conversation, ordres, isPt) }))
    .filter(({ conversation: { contact_type: type, contact_name: nom }, apercu }) => (genre === 'tous' || type === genre) && correspond(`${nom ?? ''} ${apercu.texte}`, cherche))
  const parType = (type: Conversation['contact_type']) => conversations.filter(({ contact_type: le }) => le === type).length
  const coupee = Math.max(parType('particulier'), parType('pro')) >= CONVERSATIONS_AU_PLUS
  return (
    <div className="conv-l">
      {montrees.map(({ conversation, apercu: { icone: Icone, texte, ordre } }) => {
        const actif = ouverte === cleDuContact(conversation)
        const { id, contact_name: nom, unread_count: nonLus, last_message_at: date } = conversation
        const instant = lireInstant(date)
        return (
          <button key={id} type="button" className={classes('conv mg-c', actif && 'on', nonLus > 0 && 'nl')} aria-current={actif || undefined} onClick={() => ouvrir(conversation)}>
            <Avatar nom={nom || 'Contact'} className="mg-av" />
            <span className="conv-t">
              <b><span className="mg-n">{nom || 'Contact'}</span><span className="mg-hr">{instant && heureCourte(instant, maintenant, isPt)}</span></b>
              <span className="mg-l2">
                {Icone && <i className={ordre ? 'mg-tg' : 'mg-tg f'}><Icone className="i" aria-hidden="true" /></i>}
                <small>{texte}</small>
                <NonLus nombre={nonLus} isPt={isPt} />
              </span>
            </span>
          </button>
        )
      })}
      {montrees.length === 0 && <SansConversation vide={conversations.length === 0} filtree={cherche.trim() !== '' || genre !== 'tous'} lecture={lecture} relire={relire} isPt={isPt} />}
      {conversations.length > 0 && lecture === 'en échec' && (
        <p className="cap" role="status">{isPt ? 'Lista não atualizada.' : 'Liste non actualisée.'}{' '}<Reessayer relire={relire} isPt={isPt} /></p>
      )}
      {coupee && (
        <p className="cap">{phraseDuManque('incomplète', isPt)}{isPt
          ? `: as ${CONVERSATIONS_AU_PLUS} conversas mais recentes de cada tipo.`
          : `${INSECABLE}: les ${CONVERSATIONS_AU_PLUS} conversations les plus récentes de chaque type.`}</p>
      )}
    </div>
  )
}

const Reessayer = ({ relire, isPt }: Readonly<{ relire: () => void; isPt: boolean }>) => (
  <button type="button" className="btn btn-sm" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
)

interface SansConversationProps {
  /** Aucune conversation du tout, et non rien pour cette recherche. */
  vide: boolean
  filtree: boolean
  lecture: EtatLecture
  relire: () => void
  isPt: boolean
}

function SansConversation({ vide, filtree, lecture, relire, isPt }: Readonly<SansConversationProps>) {
  if (vide && lecture === 'en cours') return <p className="vazio" role="status">{isPt ? 'A carregar…' : 'Chargement…'}</p>
  if (vide && lecture === 'en échec') {
    return (
      <p className="vazio" role="status">
        {isPt ? 'Conversas não carregadas.' : 'Conversations non chargées.'}{' '}
        <Reessayer relire={relire} isPt={isPt} />
      </p>
    )
  }
  if (vide || !filtree) return <p className="vazio">{isPt ? 'Nenhuma conversa por agora' : "Aucune conversation pour l'instant"}</p>
  return <p className="vazio" role="status">{isPt ? 'Nenhuma conversa' : 'Aucune conversation'}</p>
}
