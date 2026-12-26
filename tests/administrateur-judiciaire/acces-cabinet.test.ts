/**
 * Accès réservé au cabinet (point 1 de sécurité de la fiche du 02/12/2026) : règle pure
 * (lib/administrateur-judiciaire/acces-cabinet.ts), sans base ni secret.
 * - lecture de la liste fermée AJ_CABINETS_AUTORISES : identifiants séparés par des virgules, validés ; absente ou vide
 *   = personne ;
 * - décision : super administrateur vérifié (isSuperAdmin, jamais en « vue en tant que ») ; titulaire (rôle « syndic »)
 *   dont l'identifiant est dans la liste ; collaborateur (syndic_*) avec UNE ligne active de syndic_team_members dont
 *   le cabinet est égal à app_metadata.cabinet_id et figure dans la liste ; tout autre compte refusé, avec un motif.
 * Données fictives seulement.
 */
import { describe, expect, it } from 'vitest'
import {
  VARIABLE_CABINETS_AJ,
  decisionAccesAJ,
  lireCabinetsAutorisesAJ,
  type EntreeDecisionAccesAJ,
} from '@/lib/administrateur-judiciaire/acces-cabinet'

const CAB = '00000000-0000-4000-8000-00000000000a'
const AUTRE_CAB = '00000000-0000-4000-8000-00000000000b'
const MEMBRE = '00000000-0000-4000-8000-0000000000c1'
const ADMIN = '00000000-0000-4000-8000-0000000000d1'

const LISTE = lireCabinetsAutorisesAJ(CAB)

const compte = (id: string, app_metadata: Record<string, unknown>) => ({ id, app_metadata })

const decider = (e: Partial<EntreeDecisionAccesAJ> & Pick<EntreeDecisionAccesAJ, 'compte'>) =>
  decisionAccesAJ({ superAdminVerifie: false, cabinetsAutorises: LISTE, lignesActives: [], ...e })

describe('lireCabinetsAutorisesAJ — liste fermée des cabinets', () => {
  it('nom de la variable lue côté serveur', () => {
    expect(VARIABLE_CABINETS_AJ).toBe('AJ_CABINETS_AUTORISES')
  })

  it.each([undefined, null, '', '   ', ',', ' , \n'])('valeur absente ou vide (%j) : liste vide, personne', (valeur) => {
    expect(lireCabinetsAutorisesAJ(valeur).size).toBe(0)
  })

  it('identifiants séparés par des virgules, rognés, mis en minuscules, sans doublon', () => {
    const liste = lireCabinetsAutorisesAJ(` ${CAB.toUpperCase()} ,${AUTRE_CAB}\n, ${CAB}`)
    expect([...liste].sort()).toEqual([CAB, AUTRE_CAB])
  })

  it('écarte toute entrée qui n’est pas un identifiant valide (fermé par défaut)', () => {
    const liste = lireCabinetsAutorisesAJ(`cabinet-pilote, 12345, ${CAB} ${AUTRE_CAB}, ${CAB.slice(0, -1)}, *`)
    expect(liste.size).toBe(0)
    expect([...lireCabinetsAutorisesAJ(`pas-un-id,${AUTRE_CAB}`)]).toEqual([AUTRE_CAB])
  })
})

describe('decisionAccesAJ — super administrateur', () => {
  it('vérifié (isSuperAdmin) : autorisé même avec une liste vide, son cabinet est son identifiant', () => {
    expect(decider({ compte: compte(ADMIN, { role: 'super_admin' }), superAdminVerifie: true, cabinetsAutorises: new Set() }))
      .toEqual({ acces: 'autorise', cabinetId: ADMIN, profil: 'super_admin' })
  })

  it('rôle super_admin sans e-mail de la liste ADMIN_EMAIL : refusé', () => {
    expect(decider({ compte: compte(ADMIN, { role: 'super_admin' }) }))
      .toEqual({ acces: 'refuse', motif: 'super_admin_non_verifie' })
  })

  it('« vue en tant que syndic » : traité selon le rôle d’emprunt, sans passe-droit (refusé hors liste)', () => {
    expect(decider({ compte: compte(ADMIN, { role: 'syndic', _original_role: 'super_admin' }) }))
      .toEqual({ acces: 'refuse', motif: 'cabinet_non_autorise' })
  })

  it('« vue en tant que prestataire » : rôle non admis', () => {
    expect(decider({ compte: compte(ADMIN, { role: 'artisan', _original_role: 'super_admin' }) }))
      .toEqual({ acces: 'refuse', motif: 'role_non_admis' })
  })
})

describe('decisionAccesAJ — titulaire du cabinet (rôle syndic)', () => {
  it('identifiant dans la liste : autorisé, le cabinet est son identifiant', () => {
    expect(decider({ compte: compte(CAB, { role: 'syndic' }) })).toEqual({ acces: 'autorise', cabinetId: CAB, profil: 'titulaire' })
  })

  it('identifiant hors de la liste, ou liste vide : refusé', () => {
    expect(decider({ compte: compte(AUTRE_CAB, { role: 'syndic' }) })).toEqual({ acces: 'refuse', motif: 'cabinet_non_autorise' })
    expect(decider({ compte: compte(CAB, { role: 'syndic' }), cabinetsAutorises: new Set() }))
      .toEqual({ acces: 'refuse', motif: 'cabinet_non_autorise' })
  })

  it('une ligne d’équipe ne change rien pour le titulaire (son identifiant fait foi)', () => {
    expect(decider({ compte: compte(AUTRE_CAB, { role: 'syndic', cabinet_id: CAB }), lignesActives: [CAB] }))
      .toEqual({ acces: 'refuse', motif: 'cabinet_non_autorise' })
  })
})

describe('decisionAccesAJ — collaborateur (rôle syndic_*)', () => {
  const membre = (app: Record<string, unknown> = {}) => compte(MEMBRE, { role: 'syndic_gestionnaire', cabinet_id: CAB, ...app })

  it('ligne active du cabinet de app_metadata.cabinet_id, cabinet listé : autorisé avec le cabinet de la ligne', () => {
    expect(decider({ compte: membre(), lignesActives: [CAB] })).toEqual({ acces: 'autorise', cabinetId: CAB, profil: 'membre' })
  })

  it('retiré ou désactivé (aucune ligne active) : refusé, jamais de repli sur son identifiant', () => {
    expect(decider({ compte: membre(), lignesActives: [] })).toEqual({ acces: 'refuse', motif: 'membre_inactif' })
    expect(decider({ compte: compte(MEMBRE, { role: 'syndic_admin', cabinet_id: MEMBRE }), cabinetsAutorises: lireCabinetsAutorisesAJ(MEMBRE) }))
      .toEqual({ acces: 'refuse', motif: 'membre_inactif' })
  })

  it('sans app_metadata.cabinet_id (compte invité ancien) : refusé avec un motif distinct, même avec une ligne active', () => {
    expect(decider({ compte: compte(MEMBRE, { role: 'syndic_comptable' }), lignesActives: [CAB] }))
      .toEqual({ acces: 'refuse', motif: 'membre_sans_cabinet' })
    expect(decider({ compte: membre({ cabinet_id: '' }), lignesActives: [CAB] })).toEqual({ acces: 'refuse', motif: 'membre_sans_cabinet' })
    expect(decider({ compte: membre({ cabinet_id: 42 }), lignesActives: [CAB] })).toEqual({ acces: 'refuse', motif: 'membre_sans_cabinet' })
  })

  it('ligne active d’un autre cabinet que app_metadata.cabinet_id : refusé (une ligne seule ne prouve rien, R36)', () => {
    expect(decider({ compte: membre(), lignesActives: [AUTRE_CAB], cabinetsAutorises: lireCabinetsAutorisesAJ(`${CAB},${AUTRE_CAB}`) }))
      .toEqual({ acces: 'refuse', motif: 'membre_autre_cabinet' })
  })

  it('actif dans deux cabinets : refusé', () => {
    expect(decider({ compte: membre(), lignesActives: [CAB, AUTRE_CAB] })).toEqual({ acces: 'refuse', motif: 'membre_plusieurs_cabinets' })
  })

  it('cabinet de la ligne hors de la liste : refusé', () => {
    expect(decider({ compte: membre({ cabinet_id: AUTRE_CAB }), lignesActives: [AUTRE_CAB] }))
      .toEqual({ acces: 'refuse', motif: 'cabinet_non_autorise' })
  })
})

describe('decisionAccesAJ — autres comptes', () => {
  it.each(['artisan', 'client', 'coproprio', 'gestionnaire_signalement', 'pro_societe', '', undefined])('rôle %j : refusé', (role) => {
    expect(decider({ compte: compte(CAB, role === undefined ? {} : { role }), lignesActives: [CAB] }))
      .toEqual({ acces: 'refuse', motif: 'role_non_admis' })
  })
})
