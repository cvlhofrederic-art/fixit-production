import { CalendarDays, Check, FileText, MapPin, Play, Receipt, X, type LucideIcon } from 'lucide-react'
import { dateDeCle } from '@/lib/agenda/dates'
import { jourEnBref } from '../agenda/lignes'
import { couperUnMotLong } from '../commun/classes'
import { Statut } from '../commun/Etiquettes'
import { ABSENT, POINT } from '../commun/formats'
import { echeance } from './dates'
import { ETAPES_SUIVIES, etapeEnMots, jourNonTravaille, rangDeLEtape, urgenceEnMots, type Ordre } from './ordre'
import type { Action } from './useEcritures'

/** Ce que les cartes, les lignes et la fiche savent faire d'un ordre. */
export interface GestesDesOrdres {
  /** Ordre dont une action attend la réponse du serveur. */
  enCours: ReadonlySet<string>
  montrer: (ordre: Ordre) => void
  /** Ouvre la fenêtre d'acceptation, sur la saisie de l'heure quand aucune heure proposée ne va. */
  accepter: (ordre: Ordre, autreHeure?: boolean) => void
  agir: (ordre: Ordre, action: Action) => void
  converser: (ordre: Ordre) => void
  /** Absents si ce compte n'établit pas de devis ou de factures. */
  chiffrer?: (ordre: Ordre) => void
  facturer?: (ordre: Ordre) => void
}

interface Bouton { cle: Cle; icone: LucideIcon; plein?: boolean; mots: string; jaune?: boolean; faire: () => void }
const MOTS = {
  accepter: { pt: 'Aceitar', fr: 'Accepter' },
  refuser: { pt: 'Recusar', fr: 'Refuser' },
  demarrer: { pt: 'Iniciar', fr: 'Démarrer' },
  terminer: { pt: 'Concluir', fr: 'Terminer' },
  facturer: { pt: 'Faturar', fr: 'Facturer' },
  devis: { pt: 'Orçamento', fr: 'Devis' },
}
type Cle = keyof typeof MOTS

/** Gestes possibles à cette étape, le principal d'abord. */
function boutonsDe(ordre: Ordre, { accepter, agir, chiffrer, facturer }: GestesDesOrdres, isPt: boolean): Bouton[] {
  const bouton = (cle: Cle, icone: LucideIcon, faire: () => void, plus: Pick<Bouton, 'jaune' | 'plein'> = {}): Bouton => ({ cle, icone, faire, mots: MOTS[cle][isPt ? 'pt' : 'fr'], ...plus })
  const devis = chiffrer ? [bouton('devis', FileText, () => chiffrer(ordre))] : []
  if (ordre.etape === 'en_attente') {
    return [bouton('accepter', Check, () => accepter(ordre), { jaune: true }), bouton('refuser', X, () => agir(ordre, 'refuse'))]
  }
  if (ordre.etape === 'accepte') return [bouton('demarrer', Play, () => agir(ordre, 'en_cours'), { jaune: true, plein: true }), ...devis]
  if (ordre.etape === 'en_cours') return [bouton('terminer', Check, () => agir(ordre, 'termine'), { jaune: true }), ...devis]
  if (ordre.etape === 'refuse') return []
  const facture = facturer ? [bouton('facturer', Receipt, () => facturer(ordre), { jaune: true })] : []
  return [...facture, ...devis]
}

interface BoutonsProps {
  ordre: Ordre
  gestes: GestesDesOrdres
  /** Dans la ligne du suivi, seulement le geste principal. */
  principal?: boolean
  /** Dans la fiche, de grande taille. */
  grands?: boolean
  isPt: boolean
}

/**
 * Pendant l'envoi, `aria-disabled` : grisé par `disabled`, le bouton perdrait le clavier. Le second clic d'un double clic ne
 * compte pas : le serveur a pu répondre entre les deux, et « Démarrer » est devenu « Terminer ».
 */
export function BoutonsDeLOrdre({ ordre, gestes, principal = false, grands = false, isPt }: Readonly<BoutonsProps>) {
  const boutons = boutonsDe(ordre, gestes, isPt)
  const taille = grands ? 'btn' : 'btn btn-sm'
  const attend = gestes.enCours.has(ordre.id)
  return boutons.slice(0, principal ? 1 : undefined).map(({ cle, icone: Icone, plein, mots, jaune, faire }) => (
    <button key={cle} type="button" className={jaune ? `${taille} btn-y` : taille} aria-disabled={attend || undefined} onClick={(e) => { if (!attend && e.detail < 2) faire() }}>
      <Icone className="i" fill={plein ? 'currentColor' : undefined} aria-hidden="true" /><span>{mots}</span>
    </button>
  ))
}

/** Avancement en quatre temps ; rien pour un ordre refusé. */
export function Etapes({ ordre, isPt }: Readonly<{ ordre: Ordre; isPt: boolean }>) {
  const rang = rangDeLEtape(ordre.etape)
  if (rang < 0) return null
  const { teinte } = ETAPES_SUIVIES[rang]
  return (
    <span className="os-st" role="img" aria-label={etapeEnMots(ordre.etape, isPt)}>
      {ETAPES_SUIVIES.map(({ id }, i) => <i key={id} className={i <= rang ? `tom tom-${teinte}` : undefined} />)}
    </span>
  )
}

/** « Mer 23/12 · 09:00 » ; un tiret sans date. */
export const quandEnMots = ({ date, heure }: Ordre, isPt: boolean): string => {
  const jour = date ? jourEnBref(dateDeCle(date), isPt) : ''
  return [jour, heure].filter(Boolean).join(POINT) || ABSENT
}

/** Seulement ce qui presse : une priorité ordinaire ne se dit pas. */
export function EtiquetteUrgence({ ordre: { urgence }, isPt }: Readonly<{ ordre: Ordre; isPt: boolean }>) {
  if (urgence !== 'urgente' && urgence !== 'haute') return null
  return <Statut ton={urgence === 'urgente' ? 'bad' : 'warn'}>{urgenceEnMots(urgence, isPt)}</Statut>
}

/** Jour férié ou week-end demandé, tant que l'ordre attend une réponse. */
export function JourNonTravaille({ ordre, isPt }: Readonly<{ ordre: Ordre; isPt: boolean }>) {
  const mots = ordre.etape === 'en_attente' ? jourNonTravaille(ordre, isPt) : ''
  return mots && <span className="os-fe">{mots}</span>
}

/** Adresse et date, sous le texte d'une carte. */
export function LieuEtDate({ ordre, maintenant, isPt }: Readonly<{ ordre: Ordre; maintenant: Date; isPt: boolean }>) {
  const { adresse, date, etape } = ordre
  return (
    <div className="os-is">
      {adresse && <span className="os-i p" style={couperUnMotLong(adresse)}><MapPin className="i" aria-hidden="true" /><span>{adresse}</span></span>}
      {date && (
        <span className="os-i a">
          <CalendarDays className="i" aria-hidden="true" />
          <span>{quandEnMots(ordre, isPt)}{etape === 'en_attente' && `${POINT}${echeance(date, maintenant, isPt)}`}</span>
          <JourNonTravaille ordre={ordre} isPt={isPt} />
        </span>
      )}
    </div>
  )
}
