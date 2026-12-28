'use client'

import { useId, useLayoutEffect, useRef, type ReactNode } from 'react'
import {
  BadgeCheck, Banknote, Building2, CalendarDays, Camera, ChevronDown, MessageCircle, Pencil, Receipt, Recycle, ShieldCheck, User,
  Wallet, type LucideIcon,
} from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { classes } from '../commun/classes'
import { Statut, Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { animer } from '../commun/mouvement'
import { useCadre, type CleDeSection, type EtatDeSection } from './cadre'

/** Icône, couleur, et repli : une section facultative ou d'ordinaire déjà remplie se montre repliée. */
const REPERES: Readonly<Record<Exclude<CleDeSection, 'lignes'>, readonly [icone: LucideIcon, teinte: TeinteTuile, repliable?: true]>> = {
  type: [Receipt, 'y'],
  objet: [Pencil, 'a'],
  entreprise: [Building2, 'm', true],
  assurance: [ShieldCheck, 't', true],
  client: [User, 'v'],
  document: [CalendarDays, 'b'],
  phases: [Wallet, 'g'],
  paiement: [Banknote, 'g'],
  garanties: [BadgeCheck, 't', true],
  notes: [MessageCircle, 'b', true],
  joints: [Camera, 'p', true],
  dechets: [Recycle, 'g', true],
}

/** Étiquette d'état d'une section. */
export function EtatSection({ etat }: Readonly<{ etat: EtatDeSection }>) {
  const isPt = useLocale() === 'pt'
  if (etat === null) return <Statut ton="mute">{isPt ? 'Facultativo' : 'Facultatif'}</Statut>
  if (etat) return <Statut ton="ok">{isPt ? 'Completo' : 'Complet'}</Statut>
  return <Statut ton="warn">{isPt ? 'A completar' : 'À compléter'}</Statut>
}

interface SectionProps {
  cle: Exclude<CleDeSection, 'lignes'>
  titre: string
  /** Section repliable : ce qu'elle contient, en une ligne. */
  resume?: ReactNode
  /** Facultative, mais remplie en partie : elle se lit quand même sur un document émis. */
  entamee?: boolean
  children: ReactNode
}

/** Le contenu d'une section qui se déplie descend à sa place ; à l'ouverture de l'éditeur, il y est déjà. */
function useDepliage(depliee: boolean) {
  const corps = useRef<HTMLDivElement>(null)
  const avant = useRef(depliee)
  useLayoutEffect(() => {
    if (depliee && !avant.current) {
      animer(corps.current, [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 260 })
    }
    avant.current = depliee
  }, [depliee])
  return corps
}

const rienDeRempli = (lecture: boolean, isPt: boolean): string => {
  if (lecture) return isPt ? 'Por indicar' : 'Non renseigné'
  return isPt ? 'Por preencher' : 'À remplir'
}

/**
 * Section de la colonne de gauche : onglet jaune, état, et repli quand elle est repliable. Sur un document émis, une section
 * repliable, facultative et vide ne s'affiche pas : il n'y a rien à lire.
 */
export function Section({ cle, titre, resume, entamee = false, children }: Readonly<SectionProps>) {
  const isPt = useLocale() === 'pt'
  const { etats, lecture, ouverte, basculer } = useCadre()
  const [Icone, teinte, repliable] = REPERES[cle]
  const depliee = !repliable || ouverte(cle)
  const corps = useDepliage(depliee)
  const etat = etats[cle]
  const id = useId()
  const onglet = <h2 className="oc-h" id={`${id}-titre`}><Icone className="i" aria-hidden="true" />{titre}</h2>
  if (!repliable) {
    return (
      <section className={`card oc-sec tom-${teinte}`} data-sec={cle}>
        {onglet}
        {!lecture && <span className="oc-se"><EtatSection etat={etat} /></span>}
        {children}
      </section>
    )
  }
  if (lecture && etat === null && !entamee) return null
  return (
    <section className={classes('card oc-sec', `tom-${teinte}`, 'dobra', !depliee && 'fechada')} data-sec={cle}>
      {onglet}
      <div
        className="oc-dob" role="button" tabIndex={0} aria-expanded={depliee} aria-controls={`${id}-contenu`}
        // Le titre est dans l'onglet, hors du bouton : sans lui, on n'entendrait que « À remplir ».
        id={id} aria-labelledby={`${id}-titre ${id}`} onClick={() => basculer(cle)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          // Touche restée enfoncée : la section s'ouvrirait et se fermerait sans fin.
          if (!e.repeat) basculer(cle)
        }}
      >
        <Tuile icone={Icone} teinte={teinte} />
        <span className="oc-dr">{resume || <span>{rienDeRempli(lecture, isPt)}</span>}</span>
        {!lecture && <span><EtatSection etat={etat} /></span>}
        <ChevronDown className="i chv" aria-hidden="true" />
      </div>
      <div className="oc-corpo" id={`${id}-contenu`} ref={corps}>{children}</div>
    </section>
  )
}
