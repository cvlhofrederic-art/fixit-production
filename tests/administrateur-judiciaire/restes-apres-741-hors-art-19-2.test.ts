import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MOTIF_HORS_19_2_ART_43, type PosteDette } from '@/lib/administrateur-judiciaire/domain/imputation-encaissements'
import { controlerMiseEnDemeure19_2, creerPosteCreance, type PosteCreance } from '@/lib/administrateur-judiciaire/domain/postes-creance'
import { partagerPostesArt19_2 } from '@/lib/administrateur-judiciaire/domain/recouvrement'
import { enTeteDuModule } from './en-tete-module'

/**
 * Reste « après #741 » de J67, R98 : le contentieux lit la marque « hors art. 19-2 » des postes. Une provision appelée
 * sur le budget de l'exercice précédent, quand le budget n'est voté qu'en cours d'exercice, est hors de la procédure de
 * l'art. 19-2 de la loi : « La procédure prévue à l'article 19-2 de la loi du 10 juillet 1965 ne s'applique pas à cette
 * situation. » (D. 1967 art. 43, al. 2, en vigueur depuis le 04/06/2004, relu sur Légifrance le 01/12/2026).
 * Données fictives.
 */

const poste = (surcharge: Partial<PosteDette> = {}): PosteDette => ({
  id: 'B-2026-2:lot-1',
  compteId: 'compte-1',
  appelId: 'B-2026-2',
  typeAppel: 'Budget',
  libelle: 'Provision du 2e trimestre 2026',
  exigibilite: '2026-04-01',
  montantCentimes: 45_000,
  regleCentimes: 0,
  contentieux: false,
  ...surcharge,
})
const art43 = (id: string, libelle: string): PosteDette => poste({ id, appelId: id.split(':')[0], libelle, horsArt19_2: MOTIF_HORS_19_2_ART_43 })

describe('J67, R98 — recouvrement : postes de la dette que la procédure de l’art. 19-2 ne vise pas', () => {
  it('sépare les postes marqués « hors art. 19-2 » et dit pourquoi', () => {
    const ordinaire = poste()
    const provision1 = art43('B43-2026-1:lot-1', 'Provision du 1er trimestre 2026 (budget précédent)')
    const provision2 = art43('B43-2026-2:lot-1', 'Provision du 2e trimestre 2026 (budget précédent)')
    const partage = partagerPostesArt19_2([provision1, ordinaire, provision2])
    expect(partage.dansLaProcedure).toEqual([ordinaire])
    expect(partage.hors).toEqual([provision1, provision2])
    expect(partage.alerte).toBe(
      `2 postes hors de la procédure de l'art. 19-2 (L. 1965) : « Provision du 1er trimestre 2026 (budget précédent) », « Provision du 2e trimestre 2026 (budget précédent) ». Ni la mise en demeure de l'art. 19-2 ni l'exigibilité anticipée ne les visent : les réclamer par l'action de droit commun. Motif : ${MOTIF_HORS_19_2_ART_43}.`,
    )
  })

  it('un seul poste : accord au singulier', () => {
    const { alerte } = partagerPostesArt19_2([art43('B43-2026-1:lot-1', 'Provision du 1er trimestre 2026')])
    expect(alerte).toMatch(/^1 poste hors de la procédure de l'art\. 19-2 \(L\. 1965\) : « Provision du 1er trimestre 2026 »\. Ni la mise en demeure/)
    expect(alerte).toMatch(/ne le visent : le réclamer par l'action de droit commun\. Motif : /)
  })

  it('aucun poste marqué : tout reste dans la procédure, sans alerte ; liste vide admise', () => {
    const postes = [poste(), poste({ id: 'B-2026-3:lot-1' })]
    expect(partagerPostesArt19_2(postes)).toEqual({ dansLaProcedure: postes, hors: [], alerte: null })
    expect(partagerPostesArt19_2([])).toEqual({ dansLaProcedure: [], hors: [], alerte: null })
  })

  it('une marque vide ou blanche ne vaut pas motif : le poste reste dans la procédure', () => {
    const blanc = poste({ horsArt19_2: '  ' })
    expect(partagerPostesArt19_2([blanc])).toEqual({ dansLaProcedure: [blanc], hors: [], alerte: null })
  })

  it('plusieurs motifs : chacun est cité une fois', () => {
    const autre = poste({ id: 'x:lot-1', libelle: 'Autre somme', horsArt19_2: 'motif fictif' })
    const { alerte } = partagerPostesArt19_2([art43('B43-2026-1:lot-1', 'Provision 1'), art43('B43-2026-2:lot-1', 'Provision 2'), autre])
    expect(alerte).toMatch(/^3 postes hors de la procédure/)
    expect(alerte?.endsWith(`Motifs : ${MOTIF_HORS_19_2_ART_43} ; motif fictif.`)).toBe(true)
  })

  it('ne modifie pas les postes reçus', () => {
    const postes = Object.freeze([Object.freeze(art43('B43-2026-1:lot-1', 'Provision 1')), Object.freeze(poste())])
    expect(() => partagerPostesArt19_2(postes)).not.toThrow()
  })
})

describe('J67, R98 — postes de créance : une somme « hors art. 19-2 » ne se demande pas par la procédure accélérée au fond', () => {
  const creance = (surcharge: Partial<PosteCreance> = {}): PosteCreance => ({
    id: 'p1',
    exercice: '2026',
    nature: 'Provision du 1er trimestre 2026 (budget précédent)',
    montantCentimes: 45_000,
    fondement: 'art_19_2',
    ...surcharge,
  })
  const visee = (posteId: string) => ({ posteId, natureMentionnee: 'Provision', montantMentionneCentimes: 45_000 })

  it('le poste de créance garde le motif du poste de dette', () => {
    expect(creerPosteCreance(creance({ fondement: 'droit_commun', horsArt19_2: MOTIF_HORS_19_2_ART_43 })).horsArt19_2).toBe(MOTIF_HORS_19_2_ART_43)
    expect('horsArt19_2' in creerPosteCreance(creance())).toBe(false)
  })

  it('motif vide ou d’un autre type : refusé', () => {
    expect(() => creerPosteCreance(creance({ horsArt19_2: ' ' }))).toThrow('Motif « hors art. 19-2 » vide : le motif est attendu, ou rien.')
    expect(() => creerPosteCreance(creance({ horsArt19_2: true as unknown as string }))).toThrow('Motif « hors art. 19-2 » vide : le motif est attendu, ou rien.')
  })

  it('mise en demeure de l’art. 19-2 qui vise une somme hors art. 19-2 : alerte, avec le motif', () => {
    const postes = [creance({ horsArt19_2: MOTIF_HORS_19_2_ART_43 }), creance({ id: 'p2', nature: 'Provision du 3e trimestre 2026' })]
    expect(controlerMiseEnDemeure19_2({ postesVises: [visee('p1'), visee('p2')] }, postes)).toEqual([
      {
        code: 'hors_art_19_2',
        posteId: 'p1',
        motif: `« Provision du 1er trimestre 2026 (budget précédent) » (exercice 2026) est hors de la procédure de l'art. 19-2 : ${MOTIF_HORS_19_2_ART_43}. La retirer de la demande de l'art. 19-2 et la réclamer par l'action de droit commun.`,
        source: 'D. 1967 art. 43, al. 2 ; J67, R98',
      },
    ])
  })

  it('la même somme réclamée en droit commun : aucune alerte', () => {
    const postes = [creance({ fondement: 'droit_commun', horsArt19_2: MOTIF_HORS_19_2_ART_43 })]
    expect(controlerMiseEnDemeure19_2({ postesVises: [visee('p1')] }, postes)).toEqual([])
  })

  it('un autre motif que l’art. 43 : la source renvoie au motif', () => {
    const [alerte] = controlerMiseEnDemeure19_2({ postesVises: [visee('p1')] }, [creance({ horsArt19_2: 'motif fictif' })])
    expect(alerte).toMatchObject({ code: 'hors_art_19_2', source: 'motif porté par le poste' })
  })
})

describe('J67, R98 — en-têtes : le reste « après la PR #741 » est levé', () => {
  it('recouvrement.ts et postes-creance.ts citent J67, R98 et le texte', () => {
    expect(enTeteDuModule('recouvrement').texte).toMatch(/J67, R98/)
    expect(enTeteDuModule('recouvrement').texte).toMatch(/D\. 1967 art\. 43, al\. 2/)
    expect(enTeteDuModule('postes-creance').texte).toMatch(/J67, R98/)
  })

  it.each(['imputation-encaissements', 'avis-appel'])('%s ne dit plus « à brancher après la PR #741 »', (nomModule) => {
    const source = readFileSync(join(__dirname, '..', '..', 'lib', 'administrateur-judiciaire', 'domain', `${nomModule}.ts`), 'utf8')
    expect(source).not.toMatch(/à brancher après la PR #741/)
    expect(source).toMatch(/recouvrement\.partagerPostesArt19_2/)
  })
})
