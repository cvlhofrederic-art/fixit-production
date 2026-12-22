// tests/lib/durees-cache-envois.test.ts
//
// Durée de cache de chaque envoi des fichiers d'un compte que sa suppression efface (relecture adverse du 28/11/2026) :
// la page publique de suppression du compte annonce qu'une copie d'un fichier effacé peut rester en cache 24 heures au
// plus (offre FREE de Supabase : ni Smart CDN, ni purge). Chaque appel .upload( de app/api et de lib/storage pose donc
// cacheControl, à DUREE_CACHE_DEPOT (une heure) ou à DUREE_CACHE_IMAGE_ARTISAN (24 heures) ; sans elle, c'est la valeur
// par défaut de @supabase/storage-js, qu'une mise à jour pourrait allonger en silence, et /api/artisan-photos, les pièces
// d'inscription et le suivi GPS n'en posaient aucune. Seuls les envois des cabinets de syndic (app/api/syndic/, données
// des cabinets, jamais effacées avec un compte) en sont dispensés.

import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DUREE_CACHE_DEPOT } from '@/lib/storage/dossiers-depot'
import { DUREE_CACHE_IMAGE_ARTISAN } from '@/lib/storage/images-artisan'

const CONSTANTES: Readonly<Record<string, string>> = { DUREE_CACHE_DEPOT, DUREE_CACHE_IMAGE_ARTISAN }

/** Envois des fichiers d'un compte : un nouvel envoi hors de app/api/syndic/ doit se classer ici. */
const ENVOIS_ATTENDUS = [
  'app/api/artisan-photos/route.ts',
  // Documents d'obra pour l'équipe (18/12/2026), déposés depuis l'écran Obras.
  'app/api/btp/documents-obra/route.ts',
  'app/api/btp/documents-salaries/route.ts',
  'app/api/pro/register/finalize-artisan/route.ts',
  'app/api/pro/register/finalize/route.ts',
  'app/api/tracking/update/route.ts',
  'app/api/upload/route.ts',
  // Justificatifs des contas BTP (04/12/2026), déposés pour les deux routes de app/api/btp/contas.
  'lib/storage/contas-btp.ts',
  'lib/storage/images-artisan.ts',
]

/** Arguments de chaque appel .upload( d'un source, jusqu'à sa parenthèse fermante. */
function appelsUpload(source: string): string[] {
  const appels: string[] = []
  for (let debut = source.indexOf('.upload('); debut !== -1; debut = source.indexOf('.upload(', debut + 1)) {
    const ouverture = debut + '.upload'.length
    let profondeur = 0
    let fin = ouverture
    for (; fin < source.length; fin += 1) {
      if (source[fin] === '(') profondeur += 1
      if (source[fin] === ')') profondeur -= 1
      if (profondeur === 0) break
    }
    appels.push(source.slice(ouverture + 1, fin))
  }
  return appels
}

const sources = (dossier: string): string[] => (readdirSync(join(process.cwd(), dossier), { recursive: true }) as string[])
  .map((chemin) => `${dossier}/${chemin.replaceAll('\\', '/')}`)
  .filter((chemin) => /\.(ts|tsx)$/.test(chemin))

const envois = [...sources('app/api'), ...sources('lib/storage')]
  .filter((chemin) => !chemin.startsWith('app/api/syndic/'))
  .flatMap((chemin) => appelsUpload(readFileSync(join(process.cwd(), chemin), 'utf8')).map((args) => ({ chemin, args })))

describe('durée de cache des envois des fichiers d’un compte', () => {
  it('les envois connus, et eux seuls', () => {
    expect([...new Set(envois.map((e) => e.chemin))].sort((a, b) => a.localeCompare(b))).toEqual(ENVOIS_ATTENDUS)
    // Deux envois dans le suivi GPS : l'entrée d'index, puis la session.
    expect(envois.filter((e) => e.chemin === 'app/api/tracking/update/route.ts')).toHaveLength(2)
  })

  it('chaque envoi pose cacheControl, à une durée nommée de 24 heures au plus', () => {
    for (const { chemin, args } of envois) {
      const nom = /cacheControl:\s*([A-Z_]+)\b/.exec(args)?.[1] ?? '(aucune)'
      expect(Object.keys(CONSTANTES), `${chemin} : cacheControl ${nom}`).toContain(nom)
    }
    for (const [nom, duree] of Object.entries(CONSTANTES)) expect(Number(duree), nom).toBeLessThanOrEqual(86_400)
    expect(DUREE_CACHE_DEPOT).toBe('3600')
    expect(DUREE_CACHE_IMAGE_ARTISAN).toBe('86400')
  })
})
