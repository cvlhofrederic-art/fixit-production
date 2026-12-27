import { useState, type CSSProperties, type DragEvent } from 'react'
import { IconeModule } from '@/components/dashboard/nouveau/IconeModule'
import type { RepereDeDepot } from '@/lib/btp/organisation-menu'
import { classes } from '../commun/classes'
import type { ModuleDuMenu } from './lignes'

/** Bouton à retrouver après un déplacement : la ligne a changé de place, le clavier reste dessus. */
export type CommandeDePlace = 'monter' | 'descendre' | 'place'

interface LigneModuleProps {
  ligne: ModuleDuMenu
  /** Place dans sa rubrique, à partir de 1. */
  place: number
  total: number
  isPt: boolean
  telephone: boolean
  glissee: boolean
  /** Le module glissé se rangerait juste avant ou juste après cette ligne. */
  repere?: RepereDeDepot['pos']
  monter: () => void
  descendre: () => void
  placer: (place: number, garderLeClavier: boolean) => void
  allumer: (actif: boolean) => void
  glisser: { onDragStart: (e: DragEvent) => void; onDragEnd: () => void; onDragOver: (e: DragEvent) => void }
}

/** La maquette cache les flèches au téléphone ; gardées, elles se serrent et les noms longs passent à la ligne, leurs seuls longs mots coupés. */
const FLECHE_AU_TELEPHONE: CSSProperties = { width: 24 }
const FLECHES_COLLEES: CSSProperties = { width: 24, marginRight: -6 }
const NOM_AU_TELEPHONE: CSSProperties = { whiteSpace: 'normal', overflowWrap: 'break-word', hyphens: 'auto', hyphenateLimitChars: '10 4 4' }
const NOM_SANS_NOTE: CSSProperties = { ...NOM_AU_TELEPHONE, lineHeight: 1.2 }

const REPERES: Readonly<Record<RepereDeDepot['pos'], CSSProperties>> = {
  above: { boxShadow: 'inset 0 2px 0 var(--yellow)' },
  below: { boxShadow: 'inset 0 -2px 0 var(--yellow)' },
}

/** Sous le nom du module, ce qui explique sa présence ou son absence au menu. */
function precision({ verrouille, ferme }: ModuleDuMenu, isPt: boolean): string | undefined {
  if (ferme) return isPt ? 'Fechado pelas suas permissões' : 'Fermé par vos droits'
  if (verrouille) return isPt ? 'Sempre ativo' : 'Toujours actif'
  return undefined
}

function etatDeLInterrupteur({ verrouille, actif }: ModuleDuMenu, isPt: boolean): string {
  if (verrouille) return isPt ? 'Não pode ser desativado' : 'Ne peut pas être désactivé'
  if (actif) return isPt ? 'Ativo' : 'Actif'
  return isPt ? 'Inativo' : 'Inactif'
}

/** Un module : poignée, icône, nom, flèches, numéro de place et interrupteur. */
export default function LigneModule({
  ligne, place, total, isPt, telephone, glissee, repere, monter, descendre, placer, allumer, glisser,
}: Readonly<LigneModuleProps>) {
  const { nom, actif, verrouille } = ligne
  const note = precision(ligne, isPt)
  const nomAuTelephone = note ? NOM_AU_TELEPHONE : NOM_SANS_NOTE
  return (
    <div className={classes('md-r', !actif && 'off', glissee && 'dragging')} data-md={ligne.id} draggable style={repere && REPERES[repere]} {...glisser}>
      <span className="md-g" aria-hidden="true">⠿</span>
      <span className="ic"><IconeModule id={ligne.id} className="i" /></span>
      <span className="md-l">
        <b style={telephone ? nomAuTelephone : undefined}>{nom}</b>
        {note && <small>{note}</small>}
      </span>
      <button
        className="md-ib" type="button" data-commande="monter" disabled={place === 1} onClick={monter}
        aria-label={`${isPt ? 'Subir' : 'Monter'} ${nom}`} title={isPt ? 'Subir' : 'Monter'} style={telephone ? FLECHES_COLLEES : undefined}
      >▲</button>
      <button
        className="md-ib" type="button" data-commande="descendre" disabled={place === total} onClick={descendre}
        aria-label={`${isPt ? 'Descer' : 'Descendre'} ${nom}`} title={isPt ? 'Descer' : 'Descendre'} style={telephone ? FLECHE_AU_TELEPHONE : undefined}
      >▼</button>
      <NumeroDePlace nom={nom} place={place} total={total} isPt={isPt} placer={placer} />
      <label className="sw" title={etatDeLInterrupteur(ligne, isPt)}>
        <input
          type="checkbox" checked={actif} disabled={verrouille} onChange={(e) => allumer(e.target.checked)}
          aria-label={`${isPt ? 'Módulo ativo:' : 'Module actif :'} ${nom}`}
        />
        <i />
      </label>
    </div>
  )
}

/** Entrée valide et garde le clavier dans le champ ; en sortir valide aussi ; Échap rend le numéro d'avant. */
function NumeroDePlace({ nom, place, total, isPt, placer }: Readonly<Pick<LigneModuleProps, 'place' | 'total' | 'isPt' | 'placer'> & { nom: string }>) {
  const [saisie, setSaisie] = useState<string | null>(null)
  const valider = (garderLeClavier: boolean) => {
    if (saisie === null) return
    setSaisie(null)
    const voulue = Number.parseInt(saisie, 10)
    if (!Number.isNaN(voulue) && voulue !== place) placer(voulue, garderLeClavier)
  }
  return (
    <input
      className="md-pos" type="number" min={1} max={total} data-commande="place" value={saisie ?? place}
      aria-label={`${isPt ? 'Posição do módulo' : 'Place du module'} ${nom}`}
      title={isPt ? 'Escreva um número e confirme para mover' : 'Tapez un numéro et validez pour déplacer'}
      onChange={(e) => setSaisie(e.target.value)} onClick={(e) => e.currentTarget.select()} onBlur={() => valider(false)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') valider(true)
        else if (e.key === 'Escape') setSaisie(null)
      }}
      onDragStart={(e) => { e.preventDefault(); e.stopPropagation() }}
    />
  )
}
