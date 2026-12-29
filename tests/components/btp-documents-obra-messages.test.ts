// @vitest-environment node
// tests/components/btp-documents-obra-messages.test.ts — chaque code de refus que les routes des documents d'obra
// peuvent rendre à l'écran Obras a son propre message, en français et en portugais (18/12/2026) : jamais le message
// par défaut « Une erreur est survenue ». Les codes sont relevés dans le code des routes : un code ajouté plus tard sans
// message fait échouer ce test. Seules exceptions : l'erreur du serveur et un chemin refusé (aucune action possible
// pour l'utilisateur), qui gardent le message par défaut.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { messageDocumentsObra } from '@/components/dashboard/btp/documents-obra/messages'

const SOURCES = [
  'app/api/btp/documents-obra/route.ts',
  'app/api/btp/documents-obra/[id]/route.ts',
  'lib/btp/documents-obra-serveur.ts',
]
/** Codes rendus par des fonctions partagées (périmètre du compte, taille annoncée) et par le client (réseau). */
const PARTAGES = ['societe_non_resolue', 'perimetre_illisible', 'envoi_trop_lourd', 'reseau']
const SANS_MESSAGE_PROPRE = new Set(['erreur_serveur', 'chemin_invalide'])

function codesDesRoutes(): string[] {
  const codes = new Set<string>(PARTAGES)
  for (const fichier of SOURCES) {
    const source = readFileSync(path.join(process.cwd(), fichier), 'utf8')
    for (const [, code] of source.matchAll(/refus\(\d{3}, '([a-z_]+)'/g)) codes.add(code)
  }
  return [...codes].filter(code => !SANS_MESSAGE_PROPRE.has(code)).sort()
}

describe('messages des documents d’obra pour l’équipe', () => {
  const codes = codesDesRoutes()

  it('le relevé trouve les codes des routes', () => {
    expect(codes.length).toBeGreaterThanOrEqual(18)
    for (const code of ['non_authentifie', 'acces_refuse', 'type_refuse', 'fichier_trop_lourd', 'migration_requise', 'trop_de_demandes', 'introuvable']) {
      expect(codes).toContain(code)
    }
  })

  it.each(codes)('%s : un message propre, en français et en portugais', (code) => {
    const defaut = { fr: messageDocumentsObra('code_inconnu', false), pt: messageDocumentsObra('code_inconnu', true) }
    expect(messageDocumentsObra(code, false)).not.toBe(defaut.fr)
    expect(messageDocumentsObra(code, true)).not.toBe(defaut.pt)
    // Portugais d'Europe : aucune espace avant la ponctuation, aucun tiret long.
    expect(messageDocumentsObra(code, true)).not.toMatch(/\s[:;!?]|—/)
  })

  it('erreur du serveur, chemin refusé, code inconnu : le message par défaut', () => {
    expect(messageDocumentsObra('erreur_serveur', false)).toBe('Une erreur est survenue. Réessayez.')
    expect(messageDocumentsObra('chemin_invalide', true)).toBe('Ocorreu um erro. Tente novamente.')
    expect(messageDocumentsObra(null, true)).toBe('Ocorreu um erro. Tente novamente.')
  })
})
