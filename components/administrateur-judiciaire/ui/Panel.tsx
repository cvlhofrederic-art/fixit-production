import type { ReactNode } from 'react'
import { Icon } from '@/components/administrateur-judiciaire/ui/Icon'

export interface PanelProps {
  title?: ReactNode
  sub?: ReactNode
  icon?: string
  /** Contenu aligné à droite de l'en-tête. */
  right?: ReactNode
  children?: ReactNode
  /** Corps sans marge intérieure (classe flush). */
  flush?: boolean
  /**
   * Sur téléphone, contenu de droite renvoyé sous le titre quand celui-ci manquerait de place (classe
   * vfx-entete-a-la-ligne, aj-correctifs.css). Réservé aux en-têtes que visent les décisions du 22/11/2026, du 26/11/2026,
   * du 28/11/2026 (« Échéances prioritaires » et « Rapprochement ») et du 22/12/2026 (onglets de « Lots & copropriétaires »), liste gardée par
   * tests/administrateur-judiciaire/correctifs-entetes-affichage.test.tsx.
   */
  controlesALaLigne?: boolean
  /**
   * Avec controlesALaLigne, sur téléphone : le titre reste sur une ligne, le contenu de droite passe dessous dès qu'il ne
   * tient pas à côté (classe vfx-titre-une-ligne). Réservé à l'en-tête « Rapprochement » (décision du 02/12/2026, #911 point 1).
   */
  titreUneLigne?: boolean
}

/** Classes de l'en-tête, selon les deux réglages de téléphone ci-dessus. */
const classesEntete = (controlesALaLigne?: boolean, titreUneLigne?: boolean): string =>
  ['panel-head', controlesALaLigne && 'vfx-entete-a-la-ligne', controlesALaLigne && titreUneLigne && 'vfx-titre-une-ligne']
    .filter(Boolean)
    .join(' ')

/** Panneau à en-tête facultatif (affiché seulement si title ou right est fourni). */
export function Panel({ title, sub, icon, right, children, flush, controlesALaLigne, titreUneLigne }: Readonly<PanelProps>) {
  return (
    <div
      className="panel"
      style={{
        marginBottom: 16,
      }}
    >
      {(title || right) && (
        <div className={classesEntete(controlesALaLigne, titreUneLigne)}>
          {icon && (
            <div className="h-ico">
              <Icon name={icon} />
            </div>
          )}
          <div>
            {title && <h3>{title}</h3>}
            {sub && <div className="sub">{sub}</div>}
          </div>
          {right && <div className="right">{right}</div>}
        </div>
      )}
      <div className={`panel-body ${flush ? 'flush' : ''}`}>{children}</div>
    </div>
  )
}
