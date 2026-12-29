import './fuseau-paris'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { acteExpressEtatFrais, type MandatActeExpress } from '@/lib/administrateur-judiciaire/domain/actes/actes-express'
import { genererActeJuge, type ActeJugeRedige } from '@/lib/administrateur-judiciaire/domain/actes/actes-juge'
import { planifierMandat } from '@/lib/administrateur-judiciaire/domain/planification-mandat'
import { revivre, type CasOracle } from './oracle'

/**
 * Restes « après #741 » de J67, R1 et de J73 : la rémunération du syndic désigné par le juge (D. 1967 art. 46) et de
 * l'administrateur provisoire faute de syndic (art. 47) est fixée par le président de la juridiction qui les a désignés
 * (C. com. R. 814-27, al. 1), avec le recours des art. 714 à 718 du code de procédure civile (al. 2). La vérification
 * préalable par le greffier (CPC art. 704 et 705) ne s'y applique pas (Cass. 2e civ., 3 mars 2016, n° 15-12.129).
 * Textes relus sur Légifrance le 01/12/2026. Données fictives.
 */

const actes = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'actes.json'), 'utf8')) as CasOracle[]

/** Rejoue un cas de la fixture oracle (fiche fictive de la maquette) avec l'objectif « rémunération », pour un fondement donné. */
function requeteRemuneration(fondement: string): ActeJugeRedige {
  const cas = actes.find((c) => c.fn === 'genererActeJuge' && JSON.stringify(c.args).includes('"remuneration"'))
  if (!cas) throw new Error('Cas oracle genererActeJuge avec objectif « remuneration » introuvable.')
  const [fiche, impayes, params, reference] = revivre(cas.args) as Parameters<typeof genererActeJuge>
  return genererActeJuge({ ...fiche, vue: { ...fiche.vue, fondement } }, impayes, { ...params, objectifs: ['remuneration'] }, reference)
}

const demande = (acte: ActeJugeRedige): string => {
  const ligne = acte.texte.split('\n').find((l) => l.startsWith('- fixer la rémunération'))
  if (!ligne) throw new Error(`Demande de rémunération absente : ${acte.texte.slice(-600)}`)
  return ligne
}

describe('J67, R1 — requête au juge : texte qui fixe la rémunération, selon le régime', () => {
  it.each([
    ['art. 46 — carence', 'syndic désigné par le juge'],
    ['art. 47 — administration provisoire', 'administrateur provisoire faute de syndic'],
  ])('%s (%s) : C. com. R. 814-27, recours des art. 714 à 718 du CPC', (fondement) => {
    const acte = requeteRemuneration(fondement)
    expect(demande(acte)).toBe(
      "- fixer la rémunération et les frais du Cabinet Delaunay conformément à l'article R. 814-27 du code de commerce (recours : articles 714 à 718 du code de procédure civile), selon l'état joint [À COMPLÉTER : état de frais et d'honoraires] ;",
    )
    expect(acte.texte).not.toMatch(/taxation|art\. 704/)
  })

  it('art. 29-1 : loi du 10 juillet 1965, art. 29-1, II ; D. 1967 art. 61-1-5 (décision du 08/12/2026) ; arrêté du 8 octobre 2015', () => {
    expect(demande(requeteRemuneration('art. 29-1 — copropriété en difficulté'))).toBe(
      "- fixer la rémunération et les frais du Cabinet Delaunay conformément à l'article 29-1, II de la loi du 10 juillet 1965, à l'article 61-1-5 du décret du 17 mars 1967 et à l'arrêté du 8 octobre 2015, selon l'état joint [À COMPLÉTER : état de frais et d'honoraires] ;",
    )
  })

  it.each([[''], ['Mandat conventionnel (autre)'], ['Mandataire ad hoc (art. 29-1 A)'], ['Administrateur ad hoc (art. 49)']])(
    'régime non reconnu (« %s ») : aucun texte affirmé, un marqueur à compléter et un signalement',
    (fondement) => {
      const reconnu = requeteRemuneration('art. 46 — carence')
      const acte = requeteRemuneration(fondement)
      expect(demande(acte)).toBe(
        "- fixer la rémunération et les frais du Cabinet Delaunay conformément à [À COMPLÉTER : texte qui fixe la rémunération, selon le fondement du mandat], selon l'état joint [À COMPLÉTER : état de frais et d'honoraires] ;",
      )
      expect(acte.texte).not.toMatch(/taxation|art\. 704|R\. 814-27/)
      // un marqueur de plus que pour un régime reconnu, toutes choses égales par ailleurs
      const marqueurs = (a: ActeJugeRedige) => (a.texte.match(/\[À COMPLÉTER/g) ?? []).length
      expect(acte.aCompleter).toBe(marqueurs(acte))
      expect(reconnu.aCompleter).toBe(marqueurs(reconnu))
      expect(acte.signalements).toContain(
        "Rémunération : régime du mandat non reconnu, texte à compléter. Administrateur ad hoc (D. 1967 art. 49) : C. com. R. 814-27 si la personne désignée est administrateur judiciaire ; mandataire ad hoc (L. 1965 art. 29-1 A à 29-1 C) : D. 1967 art. 61-1-4 ; dans les deux cas, recours des art. 714 à 718 du code de procédure civile.",
      )
      expect(reconnu.signalements.join(' ')).not.toMatch(/régime du mandat non reconnu/)
    },
  )
})

describe('J67, R1 — plan du mandat : base de la tâche « état de frais »', () => {
  const tacheEtatDeFrais = (fondement: string) => {
    const plan = planifierMandat({ ordonnance: '02/03/2026', duree: '12', fondement })
    if ('erreur' in plan) throw new Error(plan.erreur)
    const tache = plan.taches.find((t) => /état de frais/.test(t.label))
    if (!tache) throw new Error('Tâche « état de frais » absente.')
    return tache
  }

  it.each([['art. 46 décret du 17 mars 1967 (carence)'], ['art. 47 décret du 17 mars 1967 (syndicat dépourvu de syndic)']])('%s : C. com. R. 814-27', (fondement) => {
    expect(tacheEtatDeFrais(fondement)).toEqual({
      label: "Soumettre l'état de frais au président du tribunal",
      date: '02/03/2027',
      basis: 'C. com. R. 814-27 · recours : CPC art. 714 à 718',
      role: 'Comptabilité',
    })
  })

  it('art. 29-1 : D. 1967 art. 61-1-5 et recours cités (décision du 08/12/2026, vérification de droit)', () => {
    expect(tacheEtatDeFrais('art. 29-1 loi du 10 juillet 1965 (copropriété en difficulté)')).toMatchObject({
      label: "Soumettre l'état de frais et de rémunération au juge",
      basis: 'L. 1965 art. 29-1 II · D. 1967 art. 61-1-5 · arrêté du 8 octobre 2015 · recours : CPC art. 714 à 718',
    })
  })
})

describe('J67, R1 — état de frais (acte express) : texte cité selon le régime', () => {
  const mandat = (fondement: string): MandatActeExpress => ({
    nom: 'Résidence du Parc Bois Fictif',
    adresse: '1 rue des Exemples, 00000 Villefictive',
    fondement,
    tribunal: 'Tribunal judiciaire de Villefictive',
    ordonnance: '02/03/2026',
    rg: '26/00001',
    echeance: '02/03/2027',
    dureeMois: 12,
    motif: 'carence',
  })
  const citation = (fondement: string): string => acteExpressEtatFrais(mandat(fondement)).body.split('\n')[6]

  it('la ligne lue est bien celle qui suit le titre', () => {
    expect(acteExpressEtatFrais(mandat('Syndic judiciaire (art. 46)')).body.split('\n')[5]).toBe('ÉTAT DE FRAIS ET HONORAIRES · SOUMIS AU PRÉSIDENT DU TRIBUNAL')
  })

  it.each([['Syndic judiciaire (art. 46)'], ['Administrateur provisoire (art. 47)']])('%s : C. com. R. 814-27', (fondement) => {
    expect(citation(fondement)).toBe(
      '(Code de commerce, art. R. 814-27 · rémunération fixée par le président de la juridiction qui a désigné le cabinet · recours : code de procédure civile, art. 714 à 718)',
    )
  })

  it('art. 29-1 : D. 1967 art. 61-1-5 et arrêté du 8 octobre 2015', () => {
    expect(citation('Administration provisoire (art. 29-1)')).toBe(
      '(Décret du 17 mars 1967, art. 61-1-5 · arrêté du 8 octobre 2015 · rémunération arrêtée par le président du tribunal judiciaire · recours : code de procédure civile, art. 714 à 718)',
    )
  })

  it.each([['Mandat ad hoc'], ['']])('régime non reconnu (« %s ») : marqueur à compléter, aucun texte affirmé', (fondement) => {
    expect(citation(fondement)).toBe('([À COMPLÉTER : texte qui fixe la rémunération, selon le fondement du mandat])')
  })

  it('aucun régime ne cite plus les art. 704 à 718 ni un « juge taxateur »', () => {
    for (const fondement of ['Syndic judiciaire (art. 46)', 'Administrateur provisoire (art. 47)', 'Administration provisoire (art. 29-1)', 'Mandat ad hoc'])
      expect(acteExpressEtatFrais(mandat(fondement)).body).not.toMatch(/art\. 704|juge taxateur/)
  })
})
