import type { ComponentProps, CSSProperties, ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { ProTeamRole } from '@/lib/permissions'
import { classes } from './classes'
import { POINT } from './formats'

/** Bouton dont la classe, le nom et la couleur viennent de l'étiquette ; le reste (clic, `disabled`, `ref`…) lui est transmis. */
type AttributsBouton = Omit<ComponentProps<'button'>, 'type' | 'className' | 'style' | 'title' | 'aria-label'>

/** `ok` réussi, `info` prévu ou envoyé, `warn` à surveiller, `bad` refusé ou en retard, `yel` en cours, `mute` neutre. */
export type TonStatut = 'ok' | 'info' | 'warn' | 'bad' | 'yel' | 'mute'

interface StatutProps {
  ton: TonStatut
  /** Prend la place du point de couleur. */
  icone?: LucideIcon
  /** Explication montrée au survol. */
  titre?: string
  children: ReactNode
}

/** État d'un document, d'un chantier ou d'un compte : un mot, sur la couleur de son sens. */
export function Statut({ ton, icone: Icone, titre, children }: Readonly<StatutProps>) {
  return (
    <span className={Icone ? `st st-ic ${ton}` : `st ${ton}`} title={titre}>
      {Icone && <Icone className="i" aria-hidden="true" />}
      {children}
    </span>
  )
}

export type Urgence = 'late' | 'soon' | 'mid' | 'ok'

/** Dépassée, proche (7 jours), à moyen terme (21 jours) ou lointaine. */
export function urgenceDe(jours: number, retard = jours < 0): Urgence {
  if (retard) return 'late'
  if (jours <= 7) return 'soon'
  return jours <= 21 ? 'mid' : 'ok'
}

interface EcheanceProps {
  /** Jours du calendrier qui restent, négatif si la date est passée. */
  jours: number
  /** En retard dès que la date est passée, sauf pour un chantier : il lui faut un jour ouvré perdu. */
  retard?: boolean
  /** La date n'engage plus rien : chantier terminé ou annulé, appel d'offres déjà remis. */
  reglee?: boolean
  /** L'échéance en toutes lettres : « Se termine dans 23 jours ». Montrée au survol, et lue après la date. */
  titre?: string
  children: ReactNode
}

/** Date limite, ou jours qui restent, sur la couleur de son urgence. */
export function Echeance({ jours, retard, reglee = false, titre, children }: Readonly<EcheanceProps>) {
  return (
    <span className="due">
      <b className={`dz-${reglee ? 'done' : urgenceDe(jours, retard)}`} title={titre}>{children}</b>
      {titre && <span className="ax-sr">{POINT}{titre}</span>}
    </span>
  )
}

interface CategorieProps {
  teinte: 'amber' | 'blue' | 'green' | 'grey' | 'pink' | 'teal' | 'violet' | 'yellow'
  titre?: string
  children: ReactNode
}

/** Famille d'un élément (type de client, de facture, de contrat, de dépense), quand la couleur ne dit ni bien ni mal. */
export function Categorie({ teinte, titre, children }: Readonly<CategorieProps>) {
  return <span className={`bdg t-${teinte}`} title={titre}>{children}</span>
}

const COULEURS_DES_ROLES: Readonly<Record<ProTeamRole, string>> = {
  GERANT: 'pgr', CONDUCTEUR_TRAVAUX: 'pd', CHEF_CHANTIER: 'pe', SECRETAIRE: 'pa', COMPTABLE: 'pc', OUVRIER: 'po',
}

/** Rôle d'un compte (`CHEF_CHANTIER`) ou d'une fiche d'employé (`chef_chantier`). */
export type RoleEquipe = ProTeamRole | Lowercase<ProTeamRole>

/** Rôle d'une personne, ou son nom dans la couleur de son rôle. */
export function Role({ type, children }: Readonly<{ type: RoleEquipe; children: ReactNode }>) {
  return <span className={`papel ${COULEURS_DES_ROLES[type.toUpperCase() as ProTeamRole]}`}>{children}</span>
}

const COULEURS_DES_CONTRATS = {
  cdi: 'ok', cdd: 'amb', interim: 'vio', apprenti: 'pink', stage: 'pink', independant: 'info', gerant: 'dark',
} as const

/** Contrat d'une fiche d'employé ; `gerant` pour un associé-gérant, qui n'a pas de contrat de travail. */
export type TypeDeContrat = keyof typeof COULEURS_DES_CONTRATS

/** Contrat de travail d'une personne. */
export function Contrat({ type, children }: Readonly<{ type: TypeDeContrat; children: ReactNode }>) {
  return <span className={`etq c-${COULEURS_DES_CONTRATS[type]}`}>{children}</span>
}

interface EtiquetteChantierProps extends AttributsBouton {
  /** Couleur du chantier, la même dans tout l'espace. */
  couleur: string
  /** Nom complet, quand la place peut manquer : sur une photo. */
  titre?: string
}

/** Chantier d'une photo ou d'un pointage : un clic l'ouvre. */
export function EtiquetteChantier({ couleur, titre, children, ...attributs }: Readonly<EtiquetteChantierProps>) {
  const style: CSSProperties & { '--co': string } = { '--co': couleur }
  return <button {...attributs} type="button" className="ob-tag" style={style} title={titre}><i /><span>{children}</span></button>
}

/** Nombre d'éléments, à côté du titre d'une carte. `alerte` : dans un onglet, demandes qui attendent une réponse. */
export function Compteur({ alerte = false, children }: Readonly<{ alerte?: boolean; children: ReactNode }>) {
  return <span className={alerte ? 'kcount k-warn' : 'kcount'}>{children}</span>
}

/**
 * Teintes des tuiles et des filtres. Un corps d'état garde la sienne partout : `a` maçonnerie et façade, `b` plomberie,
 * `g` étanchéité, `m` rénovation générale, `p` peinture, `t` couverture, `v` menuiserie et isolation, `y` électricité.
 * `r` (suppression, urgence) n'a sa couleur que dans une fenêtre, un ordre de service, une assurance ou le détail d'un
 * chantier en perte ; ailleurs, `Statut` ou `Echeance`.
 */
export type TeinteTuile = 'a' | 'b' | 'g' | 'm' | 'p' | 't' | 'v' | 'y' | 'r'

interface TuileProps {
  icone: LucideIcon
  /** Facultative pour un corps d'état : la feuille reconnaît son icône (mur, gouttes, éclair, rouleau…). */
  teinte?: TeinteTuile
  /** À côté du titre d'une carte. */
  grande?: boolean
}

/** Icône sur un carré de couleur, devant un nom. */
export function Tuile({ icone: Icone, teinte, grande = false }: Readonly<TuileProps>) {
  return (
    <span className={classes('svc-ic', teinte && `tom tom-${teinte}`, grande && 'gr')}>
      <Icone className="i" aria-hidden="true" />
    </span>
  )
}

interface BoutonActionProps extends Omit<AttributsBouton, 'children'> {
  icone: LucideIcon
  /** Ce que fait le bouton, montré au survol : « Télécharger ». */
  libelle: string
  /** Ce qu'il touche, ajouté au nom lu par un lecteur d'écran : « Télécharger RAP-2026-001 ». */
  objet?: string
  /** Supprime ou annule : icône rouge. */
  danger?: boolean
}

/** Action d'une ligne de tableau ou d'une fiche, réduite à son icône. */
export function BoutonAction({ icone: Icone, libelle, objet, danger = false, ...attributs }: Readonly<BoutonActionProps>) {
  return (
    <button {...attributs} type="button" className={danger ? 'oc-ib del' : 'oc-ib'} title={libelle} aria-label={objet ? `${libelle} ${objet}` : libelle}>
      <Icone className="i" aria-hidden="true" />
    </button>
  )
}
