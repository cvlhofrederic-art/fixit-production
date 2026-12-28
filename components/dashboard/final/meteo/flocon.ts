import { createLucideIcon } from 'lucide-react'

/** Flocon du design final : celui de la bibliothèque a été redessiné depuis, avec des branches de plus. */
export const Flocon = createLucideIcon('flocon', [
  ['path', { d: 'M2 12h20', key: 'horizontale' }],
  ['path', { d: 'M12 2v20', key: 'verticale' }],
  ['path', { d: 'm20 16-4-4 4-4', key: 'droite' }],
  ['path', { d: 'm4 8 4 4-4 4', key: 'gauche' }],
  ['path', { d: 'm16 4-4 4-4-4', key: 'haut' }],
  ['path', { d: 'm8 20 4-4 4 4', key: 'bas' }],
])
