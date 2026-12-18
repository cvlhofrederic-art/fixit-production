import type { ReactNode } from 'react'

export interface PageHeadProps {
  title?: ReactNode
  lede?: ReactNode
  actions?: ReactNode
  eyebrow?: ReactNode
  /** Classe ajoutée à « page-head » (correctif propre à un écran) ; sans elle, l'en-tête est inchangé. */
  className?: string
}

/** En-tête d'écran : surtitre, titre h1, chapeau et zone d'actions. */
export function PageHead({ title, lede, actions, eyebrow, className }: Readonly<PageHeadProps>) {
  return (
    <div className={className ? `page-head ${className}` : 'page-head'}>
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        {lede && <div className="lede">{lede}</div>}
      </div>
      {actions && <div className="actions">{actions}</div>}
    </div>
  )
}
