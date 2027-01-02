'use client'

import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { classes } from './classes'
import { glisserPastille } from './pastille'
import { useDefilement } from './ZoneQuiDefile'

export interface Choix<T extends string> {
  id: T
  libelle: ReactNode
  desactive?: boolean
  /** Au survol, ce qu'il faut faire pour l'ouvrir. */
  titre?: string
}

interface OngletsProps<T extends string> {
  /** Nom du groupe, lu par un lecteur d'écran. */
  libelle: string
  choix: readonly Choix<T>[]
  actif: T
  onChoisir: (id: T) => void
  /**
   * - `ecran` : onglets sous l'en-tête d'un écran ;
   * - `partie` : onglets sous ses indicateurs ;
   * - `vue` : deux ou trois vues d'une même liste ;
   * - `boutons` : deux parties d'un écran, en boutons séparés (Assurances) ;
   * - `affichage` : réglage d'un graphique ou d'une carte, qui ne change pas de contenu.
   */
  genre?: 'ecran' | 'partie' | 'vue' | 'boutons' | 'affichage'
  /**
   * `fp-tabs` : dans la fenêtre d'un paiement, avec ses marges ; `se-sub` : un choix sous les onglets d'un écran ;
   * `mg-tabs` : au-dessus de la liste des conversations.
   */
  classe?: 'fp-tabs' | 'se-sub' | 'mg-tabs'
}

const PAS: Readonly<Record<string, number>> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }

/** Onglets et sélecteurs du design final : la pastille blanche glisse d'un choix à l'autre. */
export function Onglets<T extends string>({ libelle, choix, actif, onChoisir, genre = 'vue', classe }: Readonly<OngletsProps<T>>) {
  const groupe = useRef<HTMLDivElement>(null)
  const precedent = useRef(actif)
  const onglets = genre !== 'affichage'
  const boutons = genre === 'boutons'
  // Au téléphone, des onglets trop larges défilent.
  const fondu = useDefilement(groupe) === 'suite'

  useLayoutEffect(() => {
    const ancien = precedent.current
    precedent.current = actif
    if (!groupe.current || ancien === actif) return
    const boutonDe = (id: T) => groupe.current?.querySelectorAll<HTMLElement>(':scope>button')[choix.findIndex((c) => c.id === id)]
    glisserPastille(groupe.current, boutonDe(ancien), boutonDe(actif))
  })

  // Onglets : les flèches passent d'un onglet à l'autre, Tab sort du groupe.
  const auClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    // Alt ou Cmd + flèche : page précédente du navigateur.
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const libres = choix.filter((c) => !c.desactive)
    const rang = libres.findIndex((c) => c.id === actif)
    const pas = PAS[e.key]
    const vers = pas ? libres[(rang + pas + libres.length) % libres.length] : { Home: libres[0], End: libres[libres.length - 1] }[e.key]
    if (!vers) return
    e.preventDefault()
    e.currentTarget.querySelectorAll<HTMLElement>(':scope>button')[choix.indexOf(vers)]?.focus()
    onChoisir(vers.id)
  }

  return (
    <div
      className={classes(boutons ? 'sg-tabs' : 'tog3', genre === 'ecran' && 'se-tabs', genre === 'partie' && 'bo-tabs', classe, fondu && 'ax-scr')}
      role={onglets ? 'tablist' : 'group'} aria-label={libelle}
      ref={groupe} onKeyDown={onglets ? auClavier : undefined}
    >
      {choix.map(({ id, libelle: nom, desactive, titre }) => {
        const choisi = id === actif
        const tabIndex = choisi ? 0 : -1
        const attributs = onglets ? { role: 'tab', 'aria-selected': choisi, tabIndex } : { 'aria-pressed': choisi }
        return (
          <button key={id} type="button" className={classes(boutons && 'btn', choisi && 'on')} disabled={desactive} title={titre} onClick={() => onChoisir(id)} {...attributs}>
            {nom}
          </button>
        )
      })}
    </div>
  )
}
