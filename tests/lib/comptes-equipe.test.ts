/** Règles des comptes utilisateurs d'une société BTP (lib/btp/comptes-equipe.ts, lib/btp/modules-des-autorisations.ts). */
import { describe, expect, it } from 'vitest'
import { compteModifie, gestesPermis, repriseDuCompte, rolesInvitables, statutDuCompte, type CompteEquipe } from '@/lib/btp/comptes-equipe'
import { modulesDuRole, RUBRIQUES_DES_AUTORISATIONS } from '@/lib/btp/modules-des-autorisations'
import { ALL_PRO_MODULES, getDefaultPermission, PRO_TEAM_ROLES } from '@/lib/permissions'

const compte = (role: string, autres: Partial<CompteEquipe> = {}) => ({
  id: 'c', email: 'c@exemplo.example', role, accepted_at: '2026-12-01T09:00:00Z', is_active: true, job_title: null, permission_overrides: [], ...autres,
}) as unknown as CompteEquipe
const TITULAIRE = { gerant: true, titulaire: true, email: 'titular@exemplo.example' }
const CO_GERANT = { gerant: true, titulaire: false, email: 'socio@exemplo.example' }
const TOUT = { modifier: 'tout', activer: true, supprimer: true }
const RIEN = { modifier: null, activer: false, supprimer: false }

describe('gestesPermis', () => {
  it.each(PRO_TEAM_ROLES.filter((role) => role !== 'GERANT'))('%s : le titulaire et un autre gérant peuvent tout', (role) => {
    expect([gestesPermis(compte(role), TITULAIRE), gestesPermis(compte(role), CO_GERANT)]).toEqual([TOUT, TOUT])
  })
  it('un gérant : le titulaire seul, sans ses modules, et la suppression tant qu’il n’est pas arrivé', () => {
    expect(gestesPermis(compte('GERANT'), TITULAIRE)).toEqual({ modifier: 'categorie', activer: true, supprimer: false })
    expect(gestesPermis(compte('GERANT', { accepted_at: null }), TITULAIRE)).toEqual({ modifier: 'categorie', activer: true, supprimer: true })
    expect(gestesPermis(compte('GERANT', { accepted_at: null }), CO_GERANT)).toEqual(RIEN)
  })
  it('sa propre ligne, quelle que soit la casse de l’adresse : le titulaire y change sa catégorie, les autres rien', () => {
    expect(gestesPermis(compte('GERANT'), { ...TITULAIRE, email: ' C@Exemplo.example' })).toEqual({ ...RIEN, modifier: 'categorie' })
    expect(gestesPermis(compte('OUVRIER'), { ...CO_GERANT, email: 'c@exemplo.example' })).toEqual(RIEN)
  })
  it('pas gérant, ou adresse inconnue : rien', () => {
    expect(gestesPermis(compte('OUVRIER'), { gerant: false, titulaire: false, email: 'x@exemplo.example' })).toEqual(RIEN)
    expect(gestesPermis(compte('OUVRIER'), { gerant: true, titulaire: true })).toEqual(RIEN)
  })
  it('« Gérant » ne se propose qu’au titulaire', () => {
    expect(rolesInvitables(TITULAIRE)).toEqual(PRO_TEAM_ROLES)
    expect(rolesInvitables(CO_GERANT)).toEqual(PRO_TEAM_ROLES.filter((role) => role !== 'GERANT'))
  })
})

describe('statut et reprise', () => {
  it('désactivé l’emporte ; sans acceptation, en attente', () => {
    expect([compte('OUVRIER'), compte('OUVRIER', { accepted_at: null }), compte('OUVRIER', { accepted_at: null, is_active: false })].map(statutDuCompte)).toEqual(['actif', 'attente', 'desactive'])
  })
  it('la reprise ne garde que les niveaux changés, et la catégorie si elle l’est', () => {
    const depart = compte('OUVRIER', { job_title: 'Pintor' })
    const niveaux = Object.fromEntries(ALL_PRO_MODULES.map((id) => [id, getDefaultPermission('OUVRIER', id)]))
    expect(repriseDuCompte(depart, niveaux, 'Pintor ')).toBeNull()
    expect(repriseDuCompte(depart, { ...niveaux, devis: 'FULL' }, 'Pintor')).toEqual({ niveaux: { devis: 'FULL' } })
    expect(repriseDuCompte(depart, niveaux, '')).toEqual({ niveaux: {}, categorie: '' })
  })
})

describe('compteModifie', () => {
  const derogations = [{ module_id: 'devis', access_level: 'READ' }, { module_id: 'contas', access_level: 'NONE' }]
  const avant = compte('OUVRIER', { job_title: 'Pintor', permission_overrides: derogations })
  it.each([
    ['rien, ou un simple changement d’ordre', { permission_overrides: [...derogations].reverse(), last_login_at: '2026-12-23T09:00:00Z' }, false],
    ['le rôle', { role: 'COMPTABLE' }, true], ['la catégorie', { job_title: 'Servente' }, true], ['un droit', { permission_overrides: derogations.slice(1) }, true],
  ])('%s', (_, champs, attendu) => {
    expect(compteModifie(avant, { ...avant, ...champs } as CompteEquipe)).toBe(attendu)
  })
})

describe('modules des autorisations', () => {
  it('chaque module réglable une seule fois, et rien d’autre', () => {
    const ranges = RUBRIQUES_DES_AUTORISATIONS.flatMap(({ modules }) => modules)
    expect([...ranges].sort((a, b) => a.localeCompare(b))).toEqual([...ALL_PRO_MODULES].sort((a, b) => a.localeCompare(b)))
    expect(RUBRIQUES_DES_AUTORISATIONS.find(({ id }) => id === 'cat-compte')?.modules).toEqual(['materiaux', 'bibliotheque', 'settings'])
  })
  it('conducteur et chef d’équipe ont les mêmes droits par défaut : une seule rangée les dit', () => {
    for (const niveau of ['FULL', 'READ', 'NONE'] as const) expect(modulesDuRole('CONDUCTEUR_TRAVAUX', niveau)).toEqual(modulesDuRole('CHEF_CHANTIER', niveau))
  })
})
