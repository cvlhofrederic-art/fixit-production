// tests/helpers/entetes-workflows.ts — en-têtes qu'envoie la commande curl d'un workflow GitHub Actions
// (.github/workflows/*.yml) vers une route de production, variables d'environnement remplacées par une valeur de test.
// Sert à appeler une route exactement comme son appelant réel : le format des en-têtes (« Bearer », x-cron-secret,
// x-cron-key) reste celui que la route accepte (test d'intrusion du 18/12/2026, F12).

import { readFileSync } from 'fs'
import { join } from 'path'

/** En-têtes « -H "Nom: valeur" » de la commande curl qui vise cette adresse (lignes continuées par « \ »). */
export function entetesDuCurl(workflow: string, adresse: string): string[] {
  const lignes = readFileSync(join(process.cwd(), '.github/workflows', workflow), 'utf-8').replace(/\r\n/g, '\n').split('\n')
  const debut = lignes.findIndex((ligne) => ligne.includes(`${adresse} `))
  if (debut === -1) return []
  const commande = [lignes[debut]]
  for (let i = debut; i + 1 < lignes.length && lignes[i].trimEnd().endsWith('\\'); i++) commande.push(lignes[i + 1])
  return [...commande.join('\n').matchAll(/-H "([^"]+)"/g)].map((m) => m[1])
}

/** Les mêmes en-têtes en objet, « ${VAR} » ou « $VAR » remplacé par valeurs[VAR] (chaîne vide si inconnue). */
export function entetesDuWorkflow(workflow: string, adresse: string, valeurs: Record<string, string>): Record<string, string> {
  const entetes: Record<string, string> = {}
  for (const brut of entetesDuCurl(workflow, adresse)) {
    const deuxPoints = brut.indexOf(':')
    entetes[brut.slice(0, deuxPoints).trim()] = brut
      .slice(deuxPoints + 1)
      .trim()
      .replace(/\$\{?(\w+)\}?/g, (_m, nom: string) => valeurs[nom] ?? '')
  }
  return entetes
}
