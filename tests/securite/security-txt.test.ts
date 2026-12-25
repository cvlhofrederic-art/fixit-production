// @vitest-environment node
// tests/securite/security-txt.test.ts — public/.well-known/security.txt (RFC 9116), point de contact pour signaler une
// faille (constat I11 du test d'intrusion simulé du 18/12/2026).
//
// Servi tel quel par les assets statiques de Cloudflare (public/ copié par OpenNext dans .open-next/assets, servis
// avant le Worker) ; public/_headers lui donne « text/plain; charset=utf-8 » (RFC 9116, section 3). Le middleware ne
// le voit pas : son matcher exclut .well-known (vérifié dans csp-politique-unique.test.ts).

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONTACT_EMAIL } from '@/lib/constants'

const texte = readFileSync(join(process.cwd(), 'public/.well-known/security.txt'), 'utf8')
const lignes = texte.split(/\r?\n/).filter((l) => l.trim() !== '' && !l.startsWith('#'))
const champs = (nom: string) => lignes.filter((l) => l.startsWith(`${nom}: `)).map((l) => l.slice(nom.length + 2))

describe('security.txt (RFC 9116)', () => {
  it('texte ASCII, chaque ligne « Champ: valeur »', () => {
    expect([...texte].every((c) => c === '\n' || c === '\r' || (c >= ' ' && c <= '~'))).toBe(true)
    for (const l of lignes) expect(l, l).toMatch(/^[A-Za-z-]+: \S/)
  })

  it('Contact : adresse de contact déjà publiée par le site (mentions légales)', () => {
    expect(champs('Contact')).toEqual([`mailto:${CONTACT_EMAIL}`])
    expect(readFileSync(join(process.cwd(), 'app/fr/mentions-legales/page.tsx'), 'utf8')).toContain(CONTACT_EMAIL)
  })

  // Date de rédaction du fichier, à reporter ici à chaque renouvellement : le test ne lit pas l'horloge, pour ne pas
  // passer au rouge sur une PR sans rapport le jour de l'échéance (le renouvellement se suit hors des tests).
  const REDIGE_LE = Date.parse('2026-12-19T00:00:00Z')
  const UN_AN = 365 * 24 * 60 * 60 * 1000

  it('Expires : présent une seule fois, date ISO en UTC, moins d’un an après la rédaction (RFC 9116)', () => {
    const expires = champs('Expires')
    expect(expires).toHaveLength(1)
    expect(expires[0]).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/)
    expect(Date.parse(expires[0])).toBeGreaterThan(REDIGE_LE)
    expect(Date.parse(expires[0])).toBeLessThanOrEqual(REDIGE_LE + UN_AN)
  })

  it('Preferred-Languages et Canonical', () => {
    expect(champs('Preferred-Languages')).toEqual(['fr, pt, en'])
    expect(champs('Canonical')).toEqual(['https://vitfix.io/.well-known/security.txt'])
  })

  it('public/_headers : servi en text/plain avec charset=utf-8', () => {
    const regles = readFileSync(join(process.cwd(), 'public/_headers'), 'utf8').split(/\r?\n/)
    const debut = regles.indexOf('/.well-known/security.txt')
    expect(debut).toBeGreaterThan(-1)
    expect(regles[debut + 1]).toBe('  Content-Type: text/plain; charset=utf-8')
  })
})
