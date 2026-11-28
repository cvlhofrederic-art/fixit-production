// tests/lib/btp-pays-societe.test.ts — pays des réglages BTP : celui de la fiche de la société (lib/btp/pays-societe.ts).
//
// Constat de Frédéric du 28/11/2026 : VITFIX CONSTRUÇÕES, société portugaise, lisait dans Contabilidade IA « França »,
// « SARL (França) » et « Regime real normal (França) ». Le pays venait du cookie de langue de l'écran ; settings_btp
// n'a pas de colonne pays, et sa colonne statut_juridique vaut « sarl » par défaut.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getCompanyTypesByCountry } from '@/lib/config/companyTypes'
import { formeMoteurRentabilite, paysFicheBtp, regimeTvaDuPays, reglagesDuPays, REGIMES_TVA, typeSocieteDuPays } from '@/lib/btp/pays-societe'

describe('paysFicheBtp', () => {
  it('fiche en portugais : Portugal ; toute autre fiche lue : France', () => {
    expect(paysFicheBtp({ language: 'pt' })).toBe('PT')
    expect(paysFicheBtp({ language: 'fr' })).toBe('FR')
    expect(paysFicheBtp({ language: null })).toBe('FR')
    expect(paysFicheBtp({ language: '' })).toBe('FR')
  })

  it('fiche inconnue (absente, sans langue) : null, l’appelant garde son repli', () => {
    expect(paysFicheBtp(undefined)).toBeNull()
    expect(paysFicheBtp(null)).toBeNull()
    expect(paysFicheBtp({ company_name: 'Construções Ribeiro, Lda' })).toBeNull()
    expect(paysFicheBtp('pt')).toBeNull()
  })
})

describe('typeSocieteDuPays', () => {
  it('société portugaise avec « sarl » (défaut de la colonne) : la forme de sa fiche', () => {
    expect(typeSocieteDuPays('sarl', 'Sociedade por Quotas', 'PT')).toBe('lda')
    expect(typeSocieteDuPays('sarl', 'Sociedade Unipessoal por Quotas', 'PT')).toBe('lda_unipessoal')
    expect(typeSocieteDuPays('sarl', 'Sociedade Anónima (SA)', 'PT')).toBe('sa_pt')
    expect(typeSocieteDuPays('sarl', 'Empresário em Nome Individual (ENI)', 'PT')).toBe('eni')
  })

  it('société portugaise sans forme reconnue (ou une forme française) : Lda, le type par défaut du pays', () => {
    expect(typeSocieteDuPays('sarl', undefined, 'PT')).toBe('lda')
    expect(typeSocieteDuPays('sarl', 'SARL', 'PT')).toBe('lda')
    expect(typeSocieteDuPays(undefined, '', 'PT')).toBe('lda')
  })

  it('société portugaise : « ei », « micro » ou une autre forme française admise par la colonne sont remplacées par la forme de la fiche', () => {
    expect(typeSocieteDuPays('ei', 'Sociedade por Quotas', 'PT')).toBe('lda')
    expect(typeSocieteDuPays('micro', undefined, 'PT')).toBe('lda')
    expect(typeSocieteDuPays('scop', 'Sociedade Anónima', 'PT')).toBe('sa_pt')
  })

  it('société portugaise : un type portugais enregistré est gardé', () => {
    expect(typeSocieteDuPays('lda_unipessoal', 'Sociedade por Quotas', 'PT')).toBe('lda_unipessoal')
    expect(typeSocieteDuPays('eni', undefined, 'PT')).toBe('eni')
  })

  it('société française : le type enregistré reste, même « ei » ou « micro » (inchangé)', () => {
    expect(typeSocieteDuPays('sarl', 'SAS', 'FR')).toBe('sarl')
    expect(typeSocieteDuPays('sas', undefined, 'FR')).toBe('sas')
    expect(typeSocieteDuPays('ei', undefined, 'FR')).toBe('ei')
    expect(typeSocieteDuPays('micro', undefined, 'FR')).toBe('micro')
  })

  it('société française avec un type portugais ou vide : la forme de sa fiche, sinon SARL', () => {
    expect(typeSocieteDuPays('lda', 'SAS', 'FR')).toBe('sas')
    expect(typeSocieteDuPays('lda', 'Sociedade por Quotas', 'FR')).toBe('sarl')
    expect(typeSocieteDuPays(undefined, undefined, 'FR')).toBe('sarl')
  })

  it('le type rendu est toujours une option du sélecteur du pays (ou une valeur française d’avant)', () => {
    const clesPt = getCompanyTypesByCountry('PT').map(t => t.key)
    for (const forme of ['Sociedade por Quotas', 'Unipessoal Lda.', 'Sociedade Anónima (SA)', 'Cooperativa', 'Sociedade em Comandita', 'SNC (Portugal)', 'EIRL (Portugal)', 'ENI', undefined]) {
      expect(clesPt).toContain(typeSocieteDuPays('sarl', forme, 'PT'))
    }
  })
})

describe('regimeTvaDuPays et REGIMES_TVA', () => {
  it('société portugaise : régime normal ou isenção de l’art. 53.º, sans « (França) »', () => {
    expect(REGIMES_TVA.PT.map(r => r.cle)).toEqual(['reel_normal', 'franchise'])
    expect(REGIMES_TVA.PT.map(r => r.pt)).toEqual(['Regime normal', 'Regime especial de isenção (art. 53.º do CIVA)'])
    for (const r of REGIMES_TVA.PT) expect(r.pt).not.toMatch(/Fran/)
  })

  it('les clés sont celles admises par la colonne settings_btp.regime_tva (migration 030)', () => {
    const admises = ['reel_normal', 'reel_simplifie', 'franchise', 'mini_reel']
    for (const r of [...REGIMES_TVA.FR, ...REGIMES_TVA.PT]) expect(admises).toContain(r.cle)
  })

  it('société française : les quatre régimes d’avant, mêmes libellés', () => {
    expect(REGIMES_TVA.FR.map(r => [r.cle, r.fr, r.pt])).toEqual([
      ['reel_normal', 'Réel normal', 'Regime real normal (França)'],
      ['reel_simplifie', 'Réel simplifié', 'Regime real simplificado (França)'],
      ['franchise', 'Franchise de TVA', 'Franquia de IVA (França)'],
      ['mini_reel', 'Mini-réel', 'Mini-real (França)'],
    ])
  })

  it('régime enregistré absent du pays : régime normal', () => {
    expect(regimeTvaDuPays('reel_simplifie', 'PT')).toBe('reel_normal')
    expect(regimeTvaDuPays('mini_reel', 'PT')).toBe('reel_normal')
    expect(regimeTvaDuPays('franchise', 'PT')).toBe('franchise')
    expect(regimeTvaDuPays('reel_simplifie', 'FR')).toBe('reel_simplifie')
    expect(regimeTvaDuPays(undefined, 'FR')).toBe('reel_normal')
  })
})

describe('reglagesDuPays', () => {
  const ligneFr = { country: 'FR' as const, company_type: 'sarl', statut_juridique: 'sarl', regime_tva: 'reel_simplifie', taux_is: 21, taux_cotisations_patron: 24 }

  it('réglages lus pour une société portugaise : Portugal, Lda, régime normal ; taux saisis intacts', () => {
    expect(reglagesDuPays(ligneFr, 'PT', 'Sociedade por Quotas')).toEqual({
      country: 'PT', company_type: 'lda', statut_juridique: 'lda', regime_tva: 'reel_normal', taux_is: 21, taux_cotisations_patron: 24,
    })
  })

  it('réglages déjà cohérents : le même objet (pas de nouveau rendu)', () => {
    const ligne = { country: 'FR' as const, company_type: 'sarl', statut_juridique: 'sarl', regime_tva: 'reel_normal' }
    expect(reglagesDuPays(ligne, 'FR', 'SARL')).toBe(ligne)
  })

  it('type choisi à l’écran (company_type et statut_juridique) gardé s’il est du pays', () => {
    const ligne = { country: 'PT' as const, company_type: 'lda_unipessoal', statut_juridique: 'lda_unipessoal', regime_tva: 'franchise' }
    expect(reglagesDuPays(ligne, 'PT', 'Sociedade por Quotas')).toBe(ligne)
  })
})

describe('settings_btp.statut_juridique admet chaque type proposé (migration 20261128m)', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261128m_settings_btp_types_societe.sql'), 'utf8')
  const liste = sql.match(/statut_juridique in \(([^)]*)\)/)?.[1] ?? ''
  const admises = [...liste.matchAll(/'([a-z_]+)'/g)].map(m => m[1])

  it('chaque option des sélecteurs France et Portugal est admise par la base', () => {
    for (const pays of ['FR', 'PT'] as const) {
      for (const t of getCompanyTypesByCountry(pays)) expect(admises).toContain(t.key)
    }
  })

  it('rien d’autre que les types de companyTypes et les valeurs d’avant « ei » et « micro »', () => {
    const attendues = [...getCompanyTypesByCountry('FR'), ...getCompanyTypesByCountry('PT')].map(t => t.key).concat('ei', 'micro')
    expect([...admises].sort()).toEqual([...attendues].sort())
  })

  it('les valeurs admises par la migration 030 le restent (lignes existantes)', () => {
    for (const v of ['sarl', 'sas', 'eurl', 'sasu', 'ei', 'micro', 'sa', 'scop']) expect(admises).toContain(v)
  })
})

describe('formeMoteurRentabilite', () => {
  it('Unipessoal : la clé du moteur et de ref_taux (seed 061), pas celle de companyTypes', () => {
    expect(formeMoteurRentabilite('lda_unipessoal')).toBe('unipessoal_lda')
    const seed = readFileSync(join(process.cwd(), 'supabase/migrations/061_seed_ref_taux.sql'), 'utf8')
    expect(seed).toContain("'tsu_patronal', 'unipessoal_lda'")
  })

  it('les autres clés passent telles quelles (lda, sa_pt, eni, sarl…)', () => {
    for (const cle of ['lda', 'sa_pt', 'eni', 'sarl', 'sas', 'auto_entrepreneur']) expect(formeMoteurRentabilite(cle)).toBe(cle)
  })
})

describe('les modules BTP passent la fiche de la société au hook des réglages', () => {
  it.each([
    'components/dashboard/ComptaBTPSection.tsx',
    'components/dashboard/ChantiersBTPV2.tsx',
    'components/dashboard/EquipesBTPV2.tsx',
    'components/dashboard/RentabiliteChantierSection.tsx',
  ])('%s : useBTPSettings(fiche) pour une société BTP seulement (règle n° 1)', (fichier) => {
    const source = readFileSync(join(process.cwd(), fichier), 'utf8')
    expect(source).toContain("useBTPSettings(orgRole === 'pro_societe' ? artisan : undefined)")
    expect(source).not.toMatch(/useBTPSettings\(\)/)
  })
})
