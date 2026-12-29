// tests/lib/peut-modifier-fiche-de-mon-profil.test.ts
//
// Mon profil d'un compte invité d'une société BTP (salarié sans fiche à lui) : la fiche affichée est celle de la
// société, que le serveur n'écrit qu'avec le module `settings` en FULL (peutModifierFicheSociete,
// lib/btp/fiche-societe.ts). Jusqu'au 07/12/2026, l'interrupteur « Validation automatique des RDV », puis toute la page,
// se modifiaient pour tous les invités, et chaque enregistrement du comptable ou d'un salarié de terrain finissait en
// refus. Le tableau de bord met la page en lecture seule selon peutModifierFicheDeMonProfil (lib/permissions.ts) : ce
// test en fixe la règle, et vérifie qu'appliquée aux mêmes droits elle répond comme celle du serveur, pour chaque
// rôle, avec et sans dérogation du gérant.
import { describe, expect, it } from 'vitest'
import { getEffectivePermissions, peutModifierFicheDeMonProfil, PRO_TEAM_ROLES, type AccessLevel } from '@/lib/permissions'
import { peutModifierFicheSociete } from '@/lib/btp/fiche-societe'

const derogation = (niveau: AccessLevel) => [{ module_id: 'settings', access_level: niveau }]

describe('peutModifierFicheDeMonProfil', () => {
  it('artisan, gérant titulaire, invité qui a sa propre fiche : toujours, même sans aucun droit lu', () => {
    expect(peutModifierFicheDeMonProfil(false, {})).toBe(true)
    expect(peutModifierFicheDeMonProfil(false, { settings: 'NONE' })).toBe(true)
  })

  it('invité de la société : seulement avec settings en FULL', () => {
    expect(peutModifierFicheDeMonProfil(true, { settings: 'FULL' })).toBe(true)
    expect(peutModifierFicheDeMonProfil(true, { settings: 'READ' })).toBe(false)
    expect(peutModifierFicheDeMonProfil(true, { settings: 'NONE' })).toBe(false)
    expect(peutModifierFicheDeMonProfil(true, {})).toBe(false)
  })

  it.each([
    ['GERANT', true],
    ['SECRETAIRE', true],
    ['COMPTABLE', false],
    ['CONDUCTEUR_TRAVAUX', false],
    ['CHEF_CHANTIER', false],
    ['OUVRIER', false],
  ] as const)('droits par défaut du rôle %s → %s', (role, attendu) => {
    expect(peutModifierFicheDeMonProfil(true, getEffectivePermissions(role))).toBe(attendu)
  })

  it('dérogation du gérant : elle ouvre (comptable) ou ferme (secrétaire) le réglage', () => {
    expect(peutModifierFicheDeMonProfil(true, getEffectivePermissions('COMPTABLE', derogation('FULL')))).toBe(true)
    expect(peutModifierFicheDeMonProfil(true, getEffectivePermissions('SECRETAIRE', derogation('READ')))).toBe(false)
  })

  const NIVEAUX = ['aucune', 'FULL', 'READ', 'NONE'] as const
  const CAS_SERVEUR = PRO_TEAM_ROLES.flatMap((role) => NIVEAUX.map((niveau) => ({ role, niveau })))

  it.each(CAS_SERVEUR)('même règle que le serveur sur les mêmes droits : $role, dérogation settings $niveau', ({ role, niveau }) => {
    const permissions = getEffectivePermissions(role, niveau === 'aucune' ? [] : derogation(niveau))
    const serveur = peutModifierFicheSociete({ societeId: 'societe-essai', titulaire: false, roleEquipe: role, permissions, email: '' })
    expect(peutModifierFicheDeMonProfil(true, permissions)).toBe(serveur)
  })
})
