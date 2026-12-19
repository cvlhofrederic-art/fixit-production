/**
 * Constat F1 du test d'intrusion simulé du 18/12/2026. La migration 20261219_profiles_artisan_lecture_comptes.sql retire
 * aux comptes connectés (rôle authenticated) la lecture des colonnes privées de profiles_artisan : une requête du
 * navigateur qui en demande une, ou `*` (sélection vide après une écriture comprise), échoue alors en entier (42501).
 * Ce test parcourt le code exécuté dans le navigateur (app hors app/api, components, hooks, lib : fichiers qui importent
 * le client `supabase` de @/lib/supabase) et vérifie chaque requête sur profiles_artisan.
 * Exécution réelle de la migration : profiles_artisan_lecture_comptes.execution.test.ts.
 */
import { readdirSync, readFileSync } from 'fs'
import { join, posix } from 'path'
import { describe, expect, it } from 'vitest'
import * as fichePublique from '@/lib/fiche-publique'
import { COLONNES_PROFILES_ARTISAN_PRIVEES, COLONNES_PROFILES_ARTISAN_PRODUCTION } from '../helpers/colonnes-profiles-artisan'

const RACINE = process.cwd()
/** Colonnes privées que les écrans du compte lisent encore (réponse automatique, assurance et activité des devis). */
const GARDEES = ['auto_reply_message', 'insurance_number', 'type_activite']
const RETIREES = COLONNES_PROFILES_ARTISAN_PRIVEES.filter((c) => !GARDEES.includes(c))

// Lecture déjà en échec en production avant la migration : elle demande referral_notifications_enabled, colonne absente
// de la table (42703), et le parrainage s'affiche vide. La faire passer par /api/referral/stats est un correctif à part.
const LECTURES_DEJA_EN_ECHEC = [
  'components/dashboard/SettingsSection.tsx : referral_code, credit_mois_gratuits, total_parrainages_reussis, referral_notifications_enabled',
]

function fichiersDuNavigateur(): string[] {
  const fichiers: string[] = []
  const parcourir = (dossier: string) => {
    for (const entree of readdirSync(join(RACINE, dossier), { withFileTypes: true })) {
      const chemin = posix.join(dossier, entree.name)
      if (entree.isDirectory()) {
        if (chemin !== 'app/api') parcourir(chemin)
      } else if (/\.tsx?$/.test(entree.name)) {
        fichiers.push(chemin)
      }
    }
  }
  for (const dossier of ['app', 'components', 'hooks', 'lib']) parcourir(dossier)
  return fichiers.filter((f) => /import\s*\{[^}]*\bsupabase\b[^}]*\}\s*from\s*'@\/lib\/supabase'/.test(readFileSync(join(RACINE, f), 'utf8')))
}

/**
 * Sélections des requêtes sur profiles_artisan d'un fichier : du `.from('profiles_artisan')` à la requête suivante
 * (`.from(`, `await `, `const `, `return `). Une chaîne littérale ou une constante de lib/fiche-publique.ts ; `*` pour
 * une sélection vide. Une écriture sans `.select` ne relit rien.
 */
function lectures(fichier: string): Array<{ lieu: string; colonnes: string[] }> {
  const source = readFileSync(join(RACINE, fichier), 'utf8')
  return [...source.matchAll(/\.from\(\s*['"]profiles_artisan['"]\s*\)/g)].flatMap((debut) => {
    const suite = source.slice((debut.index ?? 0) + debut[0].length)
    const fin = suite.search(/\.from\(|\bawait\s|\bconst\s|\breturn\s/)
    const requete = fin === -1 ? suite : suite.slice(0, fin)
    return [...requete.matchAll(/\.select\(([^)]*)\)/g)].map((m) => {
      const argument = m[1].trim()
      const litteral = /^(['"`])([^'"`]*)\1$/.exec(argument)
      const texte = argument === '' ? '*' : litteral ? litteral[2] : (fichePublique as Record<string, unknown>)[argument]
      if (typeof texte !== 'string') throw new Error(`${fichier} : sélection non lue (${argument})`)
      return { lieu: `${fichier} : ${texte}`, colonnes: texte.trim() === '*' ? ['*'] : fichePublique.colonnesSelection(texte) }
    })
  })
}

describe('requêtes du navigateur sur profiles_artisan après la migration 20261219', () => {
  const toutes = fichiersDuNavigateur().flatMap(lectures)

  it('le parcours trouve les lectures connues (tableau de bord, espace mobile, formulaires, PDF, validation automatique)', () => {
    const fichiers = new Set(toutes.map((l) => l.lieu.split(' : ')[0]))
    for (const f of ['app/(commun)/pro/dashboard/page.tsx', 'app/(commun)/pro/mobile/page.tsx', 'components/DevisFactureForm.tsx',
      'lib/pdf/download-saved-devis.ts', 'lib/agenda/validation-automatique.ts', 'app/fr/artisan/[id]/page.tsx']) {
      expect(fichiers).toContain(f)
    }
    expect(toutes).toContainEqual({ lieu: 'app/(commun)/pro/dashboard/page.tsx : ' + fichePublique.SELECT_PROPRE_FICHE, colonnes: [...fichePublique.COLONNES_PROPRE_FICHE] })
  })

  it('aucune ne demande la fiche entière ni une colonne retirée aux comptes connectés', () => {
    const fautives = toutes
      .filter((l) => !LECTURES_DEJA_EN_ECHEC.includes(l.lieu))
      .filter((l) => l.colonnes.some((c) => c === '*' || RETIREES.includes(c)))
    expect(fautives.map((l) => l.lieu)).toEqual([])
  })

  it('l’exception connue échoue déjà en production : elle demande une colonne absente de la table', () => {
    for (const lieu of LECTURES_DEJA_EN_ECHEC) {
      const lecture = toutes.find((l) => l.lieu === lieu)
      expect(lecture).toBeDefined()
      expect(lecture?.colonnes.filter((c) => !COLONNES_PROFILES_ARTISAN_PRODUCTION.includes(c))).toEqual(['referral_notifications_enabled'])
    }
  })

  it('le RIB des PDF BTP passe par /api/artisan-payment-info, jamais par la fiche', () => {
    const source = readFileSync(join(RACINE, 'lib/pdf/download-saved-devis.ts'), 'utf8')
    expect(source).not.toMatch(/paiement_modes/)
    expect(source).toMatch(/await chargerRibProfil\(\)/)
  })
})
