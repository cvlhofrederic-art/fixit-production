import type { ComponentProps, ReactNode } from 'react'
import { classes } from './classes'

interface CarteProps extends Omit<ComponentProps<'article'>, 'title'> {
  titre: string
  /** Grand titre, comme celui des graphiques. */
  fort?: boolean
  /** Phrase sous le titre. */
  sousTitre?: ReactNode
  /** À droite du titre : lien, onglets, étiquette ou boutons. */
  droite?: ReactNode
}

/** Carte titrée d'un écran du design final. */
export function Carte({ titre, fort = false, sousTitre, droite, className, children, ...article }: Readonly<CarteProps>) {
  const enTete = <h2 className={classes('card-t', fort && 'strong')}>{titre}</h2>
  return (
    <article {...article} className={classes('card', className)}>
      <div className="card-h">
        {sousTitre ? <div>{enTete}<p className="cap">{sousTitre}</p></div> : enTete}
        {droite}
      </div>
      {children}
    </article>
  )
}
