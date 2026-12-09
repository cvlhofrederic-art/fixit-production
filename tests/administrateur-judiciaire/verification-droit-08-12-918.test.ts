import './fuseau-paris'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { genererActeJuge, type ActeJugeRedige } from '@/lib/administrateur-judiciaire/domain/actes/actes-juge'
import { regimeDepuisFondement } from '@/lib/administrateur-judiciaire/domain/fondements'
import { planifierMandat } from '@/lib/administrateur-judiciaire/domain/planification-mandat'
import { construireChecklistPriseFonction } from '@/lib/administrateur-judiciaire/domain/prise-de-fonction'
import {
  BASE_ETAT_DE_FRAIS_ART_29_1,
  SIGNALEMENT_REMUNERATION_REGIME_NON_RECONNU,
  texteRemunerationDansLaDemande,
} from '@/lib/administrateur-judiciaire/domain/texte-remuneration-mandat'
import { enTeteDuModule } from './en-tete-module'
import { revivre, type CasOracle } from './oracle'

/**
 * PR #918, décision du 08/12/2026 (vérification de droit, textes relus sur Légifrance le 08/12/2026) :
 * - L. 1965 art. 29-1 C (en vigueur depuis le 27/03/2014) : « Pour exercer les fonctions de mandataire ad hoc prévues à
 *   l'article 29-1 A » : un fondement « art. 29-1 C » est un mandat ad hoc, comme « 29-1 A » et « 29-1 B » ;
 * - Cass. 3e civ., 14 janv. 2016, n° 14-23.898 (publié) : pas de nullité du mandat de l'administrateur provisoire de
 *   l'art. 47 faute de compte séparé ;
 * - D. 1967 art. 59 (en vigueur depuis le 01/01/2020) : ne vise que « les cas prévus aux articles 46 à 48 » ;
 * - D. 1967 art. 61-1-5 (01/01/2020) : rémunération de l'administrateur provisoire de l'art. 29-1, recours des art. 714
 *   à 718 du CPC ;
 * - C. com. R. 814-27 : vaut pour un administrateur judiciaire inscrit (Cass. 2e civ., 12 janv. 2017, n° 16-12.536 ;
 *   Cass. 2e civ., 28 mars 2019, n° 18-14.364).
 * Ce n'est pas un avis juridique. Données fictives.
 */

describe('Décision du 08/12/2026 — un fondement « art. 29-1 A à 29-1 C » n’est pas l’administration provisoire de l’art. 29-1', () => {
  it.each([['art. 29-1 C'], ['art. 29-1C'], ['L. 1965 art. 29-1 C']])('« %s » : régime non reconnu (mandataire ad hoc)', (fondement) => {
    expect(regimeDepuisFondement(fondement)).toBeNull()
  })

  it('non-régression : « art. 29-1 » reste l’art. 29-1, « art. 29-1 A à 29-1 C » reste non reconnu', () => {
    expect(regimeDepuisFondement('art. 29-1')).toBe('ap291')
    expect(regimeDepuisFondement('art. 29-1 A à 29-1 C')).toBeNull()
  })
})

const art = (fondement: string | null | undefined, id: number): string => {
  const diligence = construireChecklistPriseFonction({ code: 'X', fondement, impayes: 0 }).find((d) => d.id === id)
  if (!diligence) throw new Error(`Diligence ${id} absente.`)
  return diligence.art
}

const NOTIFICATION_A_COMPLETER = 'à compléter selon le fondement du mandat'
// Formulation de la vérification de droit (g918-delais, Q4) : la réserve sur l'ancienne rédaction de l'art. 18 est affichée
const COMPTE_SEPARE_AP47 =
  "art. 47 D. 1967 · références bancaires à se faire remettre dans le délai de l'ordonnance ; pas de nullité du mandat (Cass. 3e civ., 14 janv. 2016, n° 14-23.898, rendu sous l'ancienne rédaction de l'art. 18)"
// Régime non reconnu : « (à confirmer) » gardé, aucune nullité affirmée (un mandataire ad hoc ne gère pas les fonds)
const COMPTE_SEPARE_A_CONFIRMER =
  'art. 18 II L. 1965 · 3 mois après la désignation (à confirmer) ; sans objet si la mission ne comprend pas la gestion des fonds'
const NON_RECONNUS = [null, undefined, '', 'Administrateur ad hoc (art. 49)', 'Mandat ad hoc', 'Mandataire ad hoc (art. 29-1 A)', 'art. 29-1 C']

describe('Décision du 08/12/2026 — prise de fonction : art. 47 et régime non reconnu séparés', () => {
  it('compte séparé, administrateur de l’art. 47 : références bancaires dans le délai de l’ordonnance, pas de nullité du mandat, arrêt rendu sous l’ancienne rédaction de l’art. 18', () => {
    for (const fondement of ['D. 1967 art. 47', 'Administrateur provisoire (art. 47)', 'art. 47 — administration provisoire'])
      expect(art(fondement, 3)).toBe(COMPTE_SEPARE_AP47)
  })

  it('compte séparé, régime non reconnu (fondement vide, art. 49, mandat ad hoc, art. 29-1 A à 29-1 C) : « (à confirmer) » gardé, aucune nullité affirmée', () => {
    for (const fondement of NON_RECONNUS) {
      expect(art(fondement, 3)).toBe(COMPTE_SEPARE_A_CONFIRMER)
      expect(art(fondement, 3)).not.toMatch(/nullité/)
    }
  })

  it('notification de l’ordonnance, régime non reconnu : libellé neutre, l’art. 59 (cas des art. 46 à 48) n’est plus cité', () => {
    for (const fondement of NON_RECONNUS) {
      expect(art(fondement, 1)).toBe(NOTIFICATION_A_COMPLETER)
      expect(art(fondement, 1)).not.toMatch(/art\. 59|62-5/)
    }
  })

  it('le régime de l’art. 29-1 est lu par regimeDepuisFondement : un mandat ad hoc ne reçoit plus les libellés de l’administration provisoire', () => {
    for (const fondement of ['Mandataire ad hoc (art. 29-1 A)', 'art. 29-1 B — mandat ad hoc', 'art. 29-1 C']) {
      expect(art(fondement, 1)).not.toContain('art. 62-5')
      expect(art(fondement, 3)).not.toBe('art. 18 L. 1965')
    }
  })

  it('syndic de l’art. 46 et administration provisoire de l’art. 29-1 : libellés inchangés', () => {
    expect(art('art. 46 — carence', 1)).toBe(
      'art. 59 décret 1967 · 1 mois après le prononcé ; les copropriétaires peuvent en référer au président du tribunal judiciaire dans les 15 jours de la notification',
    )
    expect(art('art. 46 — carence', 3)).toBe(
      'art. 18 II L. 1965 · compte séparé sous 3 mois après la désignation ; nullité du mandat : effet pour un syndic désigné par le juge à confirmer',
    )
    expect(art('art. 29-1 — difficulté', 1)).toBe('art. 62-5 décret 1967 · 1 mois après le prononcé')
    expect(art('art. 29-1 — difficulté', 3)).toBe('art. 18 L. 1965')
  })

  it('en-tête de prise-de-fonction.ts : décision du 08/12/2026, arrêt n° 14-23.898, régime lu par regimeDepuisFondement', () => {
    const { texte } = enTeteDuModule('prise-de-fonction')
    expect(texte).toMatch(/décision du 08\/12\/2026, vérification de droit/)
    expect(texte).toMatch(/Cass\. 3e civ\., 14 janv\. 2016, n° 14-23\.898/)
    expect(texte).toMatch(/regimeDepuisFondement/)
    expect(texte).not.toMatch(/Régime art\. 29-1 si le fondement contient « 29-1 »/)
  })
})

const actes = JSON.parse(readFileSync(join(__dirname, 'fixtures', 'actes.json'), 'utf8')) as CasOracle[]

/** Rejoue un cas de la fixture oracle (fiche fictive de la maquette) avec l'objectif « rémunération », pour un fondement donné. */
function requeteRemuneration(fondement: string): ActeJugeRedige {
  const cas = actes.find((c) => c.fn === 'genererActeJuge' && JSON.stringify(c.args).includes('"remuneration"'))
  if (!cas) throw new Error('Cas oracle genererActeJuge avec objectif « remuneration » introuvable.')
  const [fiche, impayes, params, reference] = revivre(cas.args) as Parameters<typeof genererActeJuge>
  return genererActeJuge({ ...fiche, vue: { ...fiche.vue, fondement } }, impayes, { ...params, objectifs: ['remuneration'] }, reference)
}

const SIGNALEMENT_ATTENDU =
  'Rémunération : régime du mandat non reconnu, texte à compléter. Administrateur ad hoc (D. 1967 art. 49) : C. com. R. 814-27 si la personne désignée est administrateur judiciaire ; mandataire ad hoc (L. 1965 art. 29-1 A à 29-1 C) : D. 1967 art. 61-1-4 ; dans les deux cas, recours des art. 714 à 718 du code de procédure civile.'

describe('Décision du 08/12/2026 — textes de la rémunération', () => {
  it('art. 29-1 : la demande au juge cite aussi D. 1967 art. 61-1-5', () => {
    expect(texteRemunerationDansLaDemande('ap291')).toBe(
      "l'article 29-1, II de la loi du 10 juillet 1965, à l'article 61-1-5 du décret du 17 mars 1967 et à l'arrêté du 8 octobre 2015",
    )
    const ligne = requeteRemuneration('art. 29-1 — copropriété en difficulté')
      .texte.split('\n')
      .find((l) => l.startsWith('- fixer la rémunération'))
    expect(ligne).toContain("à l'article 61-1-5 du décret du 17 mars 1967")
  })

  it('plan d’un nouveau mandat sous l’art. 29-1 : base tirée de texte-remuneration-mandat.ts, art. 61-1-5 et recours cités', () => {
    expect(BASE_ETAT_DE_FRAIS_ART_29_1).toBe('L. 1965 art. 29-1 II · D. 1967 art. 61-1-5 · arrêté du 8 octobre 2015 · recours : CPC art. 714 à 718')
    const plan = planifierMandat({ ordonnance: '02/03/2026', duree: '12', fondement: 'art. 29-1 loi du 10 juillet 1965 (copropriété en difficulté)' })
    if ('erreur' in plan) throw new Error(plan.erreur)
    expect(plan.taches.find((t) => /état de frais/.test(t.label))?.basis).toBe(BASE_ETAT_DE_FRAIS_ART_29_1)
  })

  it('signalement du régime non reconnu : R. 814-27 pour l’administrateur ad hoc de l’art. 49 seulement s’il est administrateur judiciaire', () => {
    expect(SIGNALEMENT_REMUNERATION_REGIME_NON_RECONNU).toBe(SIGNALEMENT_ATTENDU)
  })

  it('mandat noté « art. 29-1 C » : marqueur à compléter et signalement, ni l’art. 61-1-5 ni l’art. 29-1 II', () => {
    const acte = requeteRemuneration('art. 29-1 C')
    expect(acte.texte).toContain('conformément à [À COMPLÉTER : texte qui fixe la rémunération, selon le fondement du mandat]')
    expect(acte.texte).not.toMatch(/61-1-5|29-1, II|29-1 II/)
    expect(acte.signalements).toContain(SIGNALEMENT_ATTENDU)
  })

  it('en-tête de texte-remuneration-mandat.ts : hypothèse du cabinet inscrit, arrêts de 2017 et de 2019, portée des arrêts de 2014 et 2016', () => {
    const { texte } = enTeteDuModule('texte-remuneration-mandat')
    expect(texte).toMatch(/décision du 08\/12\/2026, vérification de droit/)
    expect(texte).toMatch(/cabinet inscrit sur la liste des administrateurs judiciaires/)
    expect(texte).toMatch(/Cass\. 2e civ\., 12 janv\. 2017, n° 16-12\.536/)
    expect(texte).toMatch(/Cass\. 2e civ\., 28 mars 2019, n° 18-14\.364/)
    // Vérification de droit du 10/12/2026 : l'arrêt de 2019 écarte un barème indicatif pour un mandat sans tarif, pas le
    // barème réglementaire de l'arrêté du 8 octobre 2015 (art. 29-1 et mandat ad hoc).
    expect(texte).not.toMatch(/la rémunération ne se fixe pas par un barème ;/)
    expect(texte).toMatch(/barème indicatif/)
    expect(texte).toMatch(/barème de l'arrêté du 8 octobre 2015 reste/)
    expect(texte).toMatch(/ne prouvent pas l'application de R\. 814-27 aux art\. 46 et 47/)
    expect(texte).not.toMatch(/L\. 811-10/)
    expect(texte).toMatch(/Ce n'est pas un avis juridique/)
  })
})
