import { useLayoutEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { classes, couperUnMotLong } from '../commun/classes'
import { compte } from '../commun/formats'
import type { RubriqueDuMenu } from './lignes'

const LONGUEUR_DU_NOM = 40
/** Même trait que la liste où un module va être lâché. */
const RUBRIQUE_VISEE: CSSProperties = { outline: '2px dashed var(--yellow)', outlineOffset: -4 }

interface CarteRubriqueProps {
  rubrique: RubriqueDuMenu
  isPt: boolean
  telephone: boolean
  /** La seule rubrique du menu ne se supprime pas : ses modules n'y seraient plus. */
  derniere: boolean
  /** Une rubrique glissée prendrait sa place. */
  visee: boolean
  /** Un module glissé s'y rangerait. */
  survolee: boolean
  enNommage: boolean
  nommer: () => void
  /** Rend le nom saisi, ou rien si la personne y renonce ; `auClavier` : elle attend de retrouver le nom. */
  nommee: (saisie: string | null, auClavier: boolean) => void
  plier: () => void
  supprimer: () => void
  /** Gestes de la carte où l'on lâche un module ou une rubrique. */
  depot: Pick<HTMLAttributes<HTMLElement>, 'onDragOver' | 'onDragLeave' | 'onDrop'>
  /** Gestes de l'en-tête par lequel la rubrique se déplace. */
  glisser: Pick<HTMLAttributes<HTMLElement>, 'onDragStart' | 'onDragEnd'>
  children: ReactNode
}

/** Une rubrique du menu : son en-tête, puis ses modules. */
export default function CarteRubrique({ visee, survolee, depot, children, ...enTete }: Readonly<CarteRubriqueProps>) {
  const { id, ouverte, teinte } = enTete.rubrique
  return (
    <article className={classes('card', 'md-cat', 'tom', `tom-${teinte}`, !ouverte && 'fechada')} data-md-catc={id} style={visee ? RUBRIQUE_VISEE : undefined} {...depot}>
      <EnTete {...enTete} />
      <div className={classes('md-list', survolee && 'over')} data-md-cat={id} hidden={!ouverte}>{children}</div>
    </article>
  )
}

type EnTeteProps = Omit<CarteRubriqueProps, 'visee' | 'survolee' | 'depot' | 'children'>

function EnTete({ rubrique, isPt, telephone, derniere, enNommage, nommer, nommee, plier, supprimer, glisser }: Readonly<EnTeteProps>) {
  const { id, nom, ouverte, auMenu } = rubrique
  const [reduire, developper] = isPt ? ['Reduzir', 'Desenvolver'] : ['Réduire', 'Déplier']
  const action = ouverte ? reduire : developper
  // « Compte » n'est pas dans le menu : elle n'y a pas de place à changer.
  const seDeplace = auMenu && !enNommage
  return (
    <header className="md-h" draggable={seDeplace} {...(seDeplace && glisser)}>
      {enNommage
        ? <NomEnCours nom={nom} isPt={isPt} nommee={nommee} />
        : <button className="md-nm" type="button" title={isPt ? 'Clique para mudar o nome' : 'Cliquez pour renommer'} style={couperUnMotLong(nom)} onClick={nommer}>{nom}</button>}
      <span className="md-n">{`(${nombreDeModules(rubrique, isPt)})`}</span>
      <span className="md-sp" />
      {/* Au doigt, on ne glisse pas une rubrique : la place revient à son nom. */}
      {auMenu && !telephone && <span className="md-g" title={isPt ? 'Arraste para mover a categoria' : 'Glissez pour déplacer la catégorie'} style={{ cursor: 'grab' }}>⠿</span>}
      <button className="md-ib" type="button" data-md-col={id} aria-expanded={ouverte} aria-label={`${action} ${nom}`} title={action} onClick={plier}>
        <ChevronDown className="i" aria-hidden="true" />
      </button>
      <BoutonSupprimer nom={nom} isPt={isPt} derniere={derniere} supprimer={supprimer} />
    </header>
  )
}

/** Actifs sur le total ; dans « Compte », l'interrupteur ne change rien au menu : le nombre seul. */
function nombreDeModules({ auMenu, modules }: RubriqueDuMenu, isPt: boolean): string {
  if (!auMenu) return isPt ? compte(modules.length, 'módulo', 'módulos', isPt) : compte(modules.length, 'module', 'modules', isPt)
  return `${modules.filter(({ actif }) => actif).length}/${modules.length} ${isPt ? 'ativos' : 'actifs'}`
}

function BoutonSupprimer({ nom, isPt, derniere, supprimer }: Readonly<Pick<CarteRubriqueProps, 'isPt' | 'derniere' | 'supprimer'> & { nom: string }>) {
  const action = isPt ? 'Eliminar a categoria' : 'Supprimer la catégorie'
  const refus = isPt ? 'Mantenha pelo menos uma categoria' : 'Gardez au moins une catégorie'
  return (
    <button
      className="md-ib md-x" type="button" disabled={derniere} title={derniere ? refus : action}
      aria-label={derniere ? `${action} ${nom} : ${refus}` : `${action} ${nom}`} onClick={supprimer}
    >✕</button>
  )
}

/** Entrée ou un clic ailleurs valide ; Échap garde l'ancien nom. */
function NomEnCours({ nom, isPt, nommee }: Readonly<Pick<CarteRubriqueProps, 'isPt' | 'nommee'> & { nom: string }>) {
  const [saisie, setSaisie] = useState(nom)
  const champ = useRef<HTMLInputElement>(null)
  // Il remplace le nom que l'on vient de toucher : le clavier y est attendu.
  useLayoutEffect(() => {
    champ.current?.focus()
    champ.current?.select()
  }, [])
  return (
    <input
      ref={champ} className="md-ren" type="text" maxLength={LONGUEUR_DU_NOM} value={saisie} aria-label={isPt ? 'Nome da categoria' : 'Nom de la catégorie'}
      onChange={(e) => setSaisie(e.target.value)} onBlur={() => nommee(saisie, false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); nommee(saisie, true) }
        else if (e.key === 'Escape') nommee(null, true)
      }}
    />
  )
}
