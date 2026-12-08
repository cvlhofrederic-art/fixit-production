// tests/lib/peut-changer-validation-auto.test.ts
//
// « Validation automatique des RDV » de Mon profil pour un compte invité d'une société BTP (salarié sans fiche à lui) :
// le serveur n'écrit ce réglage sur la fiche de la société qu'avec le module `settings` en FULL
// (peutModifierFicheSociete, lib/btp/fiche-societe.ts). Jusqu'au 07/12/2026, l'interrupteur était proposé à tous les
// invités, et un clic du comptable ou d'un salarié de terrain finissait en refus. Le tableau de bord le cache désormais
// selon peutChangerValidationAuto (lib/permissions.ts) : ce test en fixe la règle, et vérifie qu'appliquée aux mêmes
// droits elle répond comme celle du serveur, pour chaque rôle, avec et sans dérogation du gérant.
import { describe, expect, it } from 'vitest'
import { getEffectivePermissions, peutChangerValidationAuto, PRO_TEAM_ROLES, type AccessLevel } from '@/lib/permissions'
import { peutModifierFicheSociete } from '@/lib/btp/fiche-societe'

const derogation = (niveau: AccessLevel) => [{ module_id: 'settings', access_level: niveau }]

describe('peutChangerValidationAuto', () => {
  it('artisan, gérant titulaire, invité qui a sa propre fiche : toujours, même sans aucun droit lu', () => {
    expect(peutChangerValidationAuto(false, {})).toBe(true)
    expect(peutChangerValidationAuto(false, { settings: 'NONE' })).toBe(true)
  })

  it('invité de la société : seulement avec settings en FULL', () => {
    expect(peutChangerValidationAuto(true, { settings: 'FULL' })).toBe(true)
    expect(peutChangerValidationAuto(true, { settings: 'READ' })).toBe(false)
    expect(peutChangerValidationAuto(true, { settings: 'NONE' })).toBe(false)
    expect(peutChangerValidationAuto(true, {})).toBe(false)
  })

  it.each([
    ['GERANT', true],
    ['SECRETAIRE', true],
    ['COMPTABLE', false],
    ['CONDUCTEUR_TRAVAUX', false],
    ['CHEF_CHANTIER', false],
    ['OUVRIER', false],
  ] as const)('droits par défaut du rôle %s → %s', (role, attendu) => {
    expect(peutChangerValidationAuto(true, getEffectivePermissions(role))).toBe(attendu)
  })

  it('dérogation du gérant : elle ouvre (comptable) ou ferme (secrétaire) le réglage', () => {
    expect(peutChangerValidationAuto(true, getEffectivePermissions('COMPTABLE', derogation('FULL')))).toBe(true)
    expect(peutChangerValidationAuto(true, getEffectivePermissions('SECRETAIRE', derogation('READ')))).toBe(false)
  })

  const NIVEAUX = ['aucune', 'FULL', 'READ', 'NONE'] as const
  const CAS_SERVEUR = PRO_TEAM_ROLES.flatMap((role) => NIVEAUX.map((niveau) => ({ role, niveau })))

  it.each(CAS_SERVEUR)('même règle que le serveur sur les mêmes droits : $role, dérogation settings $niveau', ({ role, niveau }) => {
    const permissions = getEffectivePermissions(role, niveau === 'aucune' ? [] : derogation(niveau))
    const serveur = peutModifierFicheSociete({ societeId: 'societe-essai', titulaire: false, roleEquipe: role, permissions, email: '' })
    expect(peutChangerValidationAuto(true, permissions)).toBe(serveur)
  })
})
