import { Info, TriangleAlert } from 'lucide-react'

/** Phrase à lire dans une fenêtre, sans rien empêcher ; `alerte` : une valeur ou une règle à vérifier. */
export function Note({ alerte = false, children }: Readonly<{ alerte?: boolean; children: string }>) {
  const Icone = alerte ? TriangleAlert : Info
  return <p className="jn-nt"><Icone className="i" aria-hidden="true" /><span>{children}</span></p>
}
