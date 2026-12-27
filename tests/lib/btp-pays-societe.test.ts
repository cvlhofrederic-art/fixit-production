// tests/lib/btp-pays-societe.test.ts — pays des réglages BTP : celui de la fiche de la société (lib/btp/pays-societe.ts).
//
// Constat de Frédéric du 28/11/2026 : VITFIX CONSTRUÇÕES, société portugaise, lisait dans Contabilidade IA « França »,
// « SARL (França) » et « Regime real normal (França) ». Le pays venait du cookie de langue de l'écran ; settings_btp
// n'a pas de colonne pays, et sa colonne statut_juridique vaut « sarl » par défaut.

import { describe, it, expect, vi, beforeAll, afterAll } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { getCompanyTypesByCountry } from '@/lib/config/companyTypes'
import {
  formeMoteurRentabilite, paysFicheBtp, regimeTvaDuPays, reglagesDuPays, REGIMES_TVA, tauxDuType, typeDeLaFicheBtp, typeSocieteDuPays,
  valeursCalculeesAEnregistrer,
} from '@/lib/btp/pays-societe'
import { calculateIRFrance, simulateTax } from '@/lib/services/tax-simulation'
import { tauxIrc } from '@/lib/fiscalite-pt'

// Les taux d'IRC suivent l'année en cours (tauxIrc) : les attentes ci-dessous sont celles de 2026.
beforeAll(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(new Date('2026-11-29T12:00:00Z')) })
afterAll(() => { vi.useRealTimers() })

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

  it('la forme de la fiche fait foi, même devant un type portugais enregistré différent', () => {
    expect(typeSocieteDuPays('lda_unipessoal', 'Sociedade por Quotas', 'PT')).toBe('lda')
  })

  it('société portugaise sans forme reconnue sur sa fiche : un type portugais enregistré est gardé', () => {
    expect(typeSocieteDuPays('lda_unipessoal', undefined, 'PT')).toBe('lda_unipessoal')
    expect(typeSocieteDuPays('eni', '', 'PT')).toBe('eni')
  })

  it('société française : la forme de sa fiche fait foi (une SAS ne lit plus « SARL », défaut de la colonne)', () => {
    expect(typeSocieteDuPays('sarl', 'SAS', 'FR')).toBe('sas')
    expect(typeSocieteDuPays('sarl', 'SASU', 'FR')).toBe('sasu')
    expect(typeSocieteDuPays('sarl', 'S.A.S.U.', 'FR')).toBe('sasu')
    expect(typeSocieteDuPays('sarl', 'Société par actions simplifiée unipersonnelle', 'FR')).toBe('sasu')
    expect(typeSocieteDuPays('sarl', 'EURL', 'FR')).toBe('eurl')
    expect(typeSocieteDuPays('sarl', 'SA', 'FR')).toBe('sa')
    expect(typeSocieteDuPays('sarl', 'Société en nom collectif', 'FR')).toBe('snc')
    expect(typeSocieteDuPays('sarl', 'SCOP', 'FR')).toBe('scop')
    expect(typeSocieteDuPays('sarl', 'Société coopérative et participative', 'FR')).toBe('scop')
    expect(typeSocieteDuPays('sas', 'SARL', 'FR')).toBe('sarl')
  })

  it('ni la SCIC ni une « SARL coopérative » ne deviennent une SCOP', () => {
    expect(typeSocieteDuPays('sas', 'SCIC', 'FR')).toBe('sas')
    expect(typeSocieteDuPays('sarl', 'SARL coopérative', 'FR')).toBe('sarl')
  })

  it('société française sans forme reconnue sur sa fiche : le type enregistré reste, même « ei » ou « micro »', () => {
    expect(typeSocieteDuPays('sas', undefined, 'FR')).toBe('sas')
    expect(typeSocieteDuPays('ei', 'Entreprise individuelle', 'FR')).toBe('ei')
    expect(typeSocieteDuPays('micro', 'Micro-entrepreneur', 'FR')).toBe('micro')
  })

  it('société française avec un type portugais ou vide : la forme de sa fiche, sinon SARL', () => {
    expect(typeSocieteDuPays('lda', 'SAS', 'FR')).toBe('sas')
    expect(typeSocieteDuPays('lda', 'Sociedade por Quotas', 'FR')).toBe('sarl')
    expect(typeSocieteDuPays(undefined, undefined, 'FR')).toBe('sarl')
  })

  it('typeDeLaFicheBtp : forme reconnue et du pays, sinon undefined (le sélecteur reste alors ouvert)', () => {
    expect(typeDeLaFicheBtp({ legal_form: 'Sociedade por Quotas' }, 'PT')).toBe('lda')
    expect(typeDeLaFicheBtp({ legal_form: 'SAS' }, 'FR')).toBe('sas')
    expect(typeDeLaFicheBtp({ legal_form: 'SAS' }, 'PT')).toBeUndefined()
    expect(typeDeLaFicheBtp({ legal_form: 'Entreprise individuelle' }, 'FR')).toBeUndefined()
    expect(typeDeLaFicheBtp({ legal_form: null }, 'FR')).toBeUndefined()
    expect(typeDeLaFicheBtp({ company_name: 'Sans forme' }, 'FR')).toBeUndefined()
    expect(typeDeLaFicheBtp(undefined, 'PT')).toBeUndefined()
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
    expect(REGIMES_TVA.PT.map(r => r.pt)).toEqual(['Regime normal', 'Regime especial de isenção (art. 53.º do CIVA, volume de negócios do ano anterior até 15 000 €)'])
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

  it('fiche sans forme reconnue : type choisi à l’écran (company_type et statut_juridique) gardé s’il est du pays', () => {
    const ligne = { country: 'PT' as const, company_type: 'lda_unipessoal', statut_juridique: 'lda_unipessoal', regime_tva: 'franchise' }
    expect(reglagesDuPays(ligne, 'PT', undefined)).toBe(ligne)
  })

  it('taux jamais saisis (défauts de la base, français) sous une société portugaise : taux de la Lda en 2026', () => {
    const ligne = { ...ligneFr, regime_tva: 'reel_normal', taux_is: 25, taux_cotisations_patron: 45, charges_patronales_pct: 45 }
    expect(reglagesDuPays(ligne, 'PT', 'Sociedade por Quotas')).toMatchObject({
      country: 'PT', statut_juridique: 'lda', taux_is: 19, taux_cotisations_patron: 24, charges_patronales_pct: 24,
    })
  })

  it('21/24/24 (ancien défaut portugais de l’écran, peut-être saisi : IRC + derrama) : pas touché', () => {
    const ligne = { country: 'PT' as const, company_type: 'lda', statut_juridique: 'lda', regime_tva: 'reel_normal', taux_is: 21, taux_cotisations_patron: 24, charges_patronales_pct: 24 }
    expect(reglagesDuPays(ligne, 'PT', 'Sociedade por Quotas')).toBe(ligne)
  })

  it('SAS française aux taux par défaut de la base : taux du président assimilé salarié', () => {
    const ligne = { country: 'FR' as const, company_type: 'sarl', statut_juridique: 'sarl', regime_tva: 'reel_normal', taux_is: 25, taux_cotisations_patron: 45, charges_patronales_pct: 45 }
    // Charges des salariés : 45 % comme toute société ; le président assimilé salarié : 82 %
    expect(reglagesDuPays(ligne, 'FR', 'SAS')).toMatchObject({ statut_juridique: 'sas', taux_is: 25, taux_cotisations_patron: 82, charges_patronales_pct: 45 })
  })

  it('SARL française aux taux par défaut : déjà les siens, même objet', () => {
    const ligne = { country: 'FR' as const, company_type: 'sarl', statut_juridique: 'sarl', regime_tva: 'reel_normal', taux_is: 25, taux_cotisations_patron: 45, charges_patronales_pct: 45 }
    expect(reglagesDuPays(ligne, 'FR', 'SARL')).toBe(ligne)
  })

  it('taux saisis par l’utilisateur : jamais touchés', () => {
    const ligne = { country: 'PT' as const, company_type: 'lda', statut_juridique: 'lda', regime_tva: 'reel_normal', taux_is: 15, taux_cotisations_patron: 24, charges_patronales_pct: 24 }
    expect(reglagesDuPays(ligne, 'PT', 'Sociedade por Quotas')).toBe(ligne)
    const saisieFr = { country: 'FR' as const, company_type: 'sarl', statut_juridique: 'sarl', regime_tva: 'reel_normal', taux_is: 15, taux_cotisations_patron: 45, charges_patronales_pct: 45 }
    expect(reglagesDuPays(saisieFr, 'FR', 'SAS')).toMatchObject({ statut_juridique: 'sas', taux_is: 15, taux_cotisations_patron: 45, charges_patronales_pct: 45 })
  })
})

describe('valeursCalculeesAEnregistrer : enregistrées avec la première modification', () => {
  it('ligne aux défauts de la base sous une Lda : type et trois taux calculés, rien d’autre', () => {
    const ligne = { country: 'FR' as const, company_type: 'lda', statut_juridique: 'sarl', regime_tva: 'reel_normal', taux_is: 25, taux_cotisations_patron: 45, charges_patronales_pct: 45, salaire_patron_mensuel: 3000 }
    const calcules = reglagesDuPays(ligne, 'PT', 'Sociedade por Quotas')
    expect(valeursCalculeesAEnregistrer(ligne, calcules)).toEqual({ statut_juridique: 'lda', taux_is: 19, taux_cotisations_patron: 24, charges_patronales_pct: 24 })
  })

  it('réglages déjà cohérents : rien à ajouter', () => {
    const ligne = { country: 'FR' as const, company_type: 'sarl', statut_juridique: 'sarl', regime_tva: 'reel_normal', taux_is: 25, taux_cotisations_patron: 45, charges_patronales_pct: 45 }
    expect(valeursCalculeesAEnregistrer(ligne, reglagesDuPays(ligne, 'FR', 'SARL'))).toEqual({})
  })
})

describe('tauxDuType : taux légaux de référence (lib/config/companyTypes.ts, IRC de l’année)', () => {
  it('Lda portugaise en 2026 : IRC 19 % (taux général), TSU de la société 23,75 % arrondie à 24', () => {
    expect(tauxDuType('lda', 'PT')).toEqual({ taux_is: 19, taux_cotisations_patron: 24, charges_patronales_pct: 24 })
  })

  it('IRC de l’année demandée (lib/fiscalite-pt.ts) : 18 % en 2027 ; ENI (IRS) : 0', () => {
    expect(tauxDuType('lda', 'PT', 2027).taux_is).toBe(18)
    expect(tauxDuType('eni', 'PT', 2026).taux_is).toBe(0)
  })

  it('aucune forme portugaise soumise à l’IRC ne garde le taux de 2024 (21 %)', () => {
    for (const t of getCompanyTypesByCountry('PT')) expect(tauxDuType(t.key, 'PT').taux_is).not.toBe(21)
  })

  it('SARL française : IS 25 %, TNS 45 %', () => {
    expect(tauxDuType('sarl', 'FR')).toEqual({ taux_is: 25, taux_cotisations_patron: 45, charges_patronales_pct: 45 })
  })
})

describe('settings_btp.statut_juridique admet chaque type proposé (migration 20261128n)', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261128n_settings_btp_types_societe.sql'), 'utf8')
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
    // Écran Chantiers : sa logique est dans ce hook depuis le 26/12/2026.
    'hooks/dashboard/useChantiers.ts',
    'components/dashboard/EquipesBTPV2.tsx',
    // Écran Rentabilité : de même.
    'hooks/dashboard/useRentabiliteChantiers.ts',
  ])('%s : useBTPSettings(fiche) pour une société BTP seulement (règle n° 1)', (fichier) => {
    const source = readFileSync(join(process.cwd(), fichier), 'utf8')
    expect(source).toContain("useBTPSettings(orgRole === 'pro_societe' ? artisan : undefined)")
    expect(source).not.toMatch(/useBTPSettings\(\)/)
  })
})

describe('formeMoteurRentabilite : formes sans clé dans le moteur (0 € de charges avant le 29/11/2026)', () => {
  it('sociétés portugaises en nom collectif et en commandite : régime de la Lda', () => {
    expect(formeMoteurRentabilite('snc_pt')).toBe('lda')
    expect(formeMoteurRentabilite('comandita')).toBe('lda')
  })

  it('SNC et SCS françaises (IR) : « eurl_ir » ; SCA : « sa_fr » ; SCOP : « sarl » (lignes existantes de ref_taux)', () => {
    expect(formeMoteurRentabilite('snc')).toBe('eurl_ir')
    expect(formeMoteurRentabilite('scs')).toBe('eurl_ir')
    expect(formeMoteurRentabilite('sca')).toBe('sa_fr')
    expect(formeMoteurRentabilite('scop')).toBe('sarl')
    const seed = readFileSync(join(process.cwd(), 'supabase/migrations/061_seed_ref_taux.sql'), 'utf8')
    for (const regime of ['eurl_ir', 'sa_fr', 'sarl', 'eurl_is']) expect(seed).toContain(`'${regime}'`)
  })

  it('SA française : « sa_fr » ; EURL : IR par défaut (CGI art. 8), IS seulement si un taux d’IS est saisi', () => {
    expect(formeMoteurRentabilite('sa')).toBe('sa_fr')
    expect(formeMoteurRentabilite('eurl')).toBe('eurl_ir')
    expect(formeMoteurRentabilite('eurl', 0)).toBe('eurl_ir')
    expect(formeMoteurRentabilite('eurl', 25)).toBe('eurl_is')
  })

  it('EIRL portugais : régime de l’ENI (titulaire à l’IRS, cotisations d’indépendant) ; coopérative : aucun taux inventé', () => {
    expect(formeMoteurRentabilite('eirl_pt')).toBe('eni')
    expect(formeMoteurRentabilite('cooperativa')).toBe('cooperativa')
  })
})

describe('taux par défaut des formes à l’impôt sur le revenu (vérifiés le 29/11/2026)', () => {
  it('EURL : IR de plein droit (associé unique personne physique) → taux d’IS 0 ; SNC et SCS : 0', () => {
    expect(tauxDuType('eurl', 'FR').taux_is).toBe(0)
    expect(tauxDuType('snc', 'FR').taux_is).toBe(0)
    expect(tauxDuType('scs', 'FR').taux_is).toBe(0)
  })

  it('EIRL et ENI portugais : IRS du titulaire, pas d’IRC → 0 ; Lda : IRC 19 % en 2026', () => {
    expect(tauxDuType('eirl_pt', 'PT', 2026).taux_is).toBe(0)
    expect(tauxDuType('eni', 'PT', 2026).taux_is).toBe(0)
    expect(tauxDuType('lda', 'PT', 2026).taux_is).toBe(19)
  })

  it('FCT et FGCT : plus rien à payer en 2026 (DL 115/2023, FGCT suspendu) dans les coûts d’équipe portugais', () => {
    for (const t of getCompanyTypesByCountry('PT')) {
      expect(t.btp_extra_costs.fct_pct ?? 0).toBe(0)
      expect(t.btp_extra_costs.fgct_pct ?? 0).toBe(0)
    }
  })
})

describe('migration 20261129r : ref_taux d’accord avec lib/fiscalite-pt.ts', () => {
  const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261129r_ref_taux_fct_irc_2027_2028.sql'), 'utf8')
  const ligne = (seuil: string, debut: string) => sql.split('\n').find(l => l.includes(`'irc_seuil_pme', 'all'`) && l.includes(seuil) && l.includes(`'${debut}`)) ?? ''

  it('2027 : 15 % et 18 % ; à partir de 2028 : 15 % et 17 % (tauxIrc)', () => {
    for (const [annee, debut] of [[2027, '2027-01-01'], [2028, '2028-01-01']] as const) {
      const { reduit, general } = tauxIrc(annee)
      expect(ligne('50000.00', debut)).toContain(`${Math.round(reduit * 100)}.0`)
      expect(ligne('50000.01', debut)).toContain(`${Math.round(general * 100)}.0`)
    }
  })

  it('cotisations de l’ENI : 25,2 % (art. 168.º n.º 4), comme le dirigeant de l’ENI et de l’EIRL dans companyTypes', () => {
    const ordres = sql.split(';').map(o => o.replace(/\s+/g, ' '))
    expect(ordres.some(o => o.includes('set taux = 25.2,') && o.includes("regime = 'eni'") && o.includes('and taux = 21.4'))).toBe(true)
    expect(tauxDuType('eni', 'PT', 2026).taux_cotisations_patron).toBe(25)
    expect(tauxDuType('eirl_pt', 'PT', 2026).taux_cotisations_patron).toBe(25)
  })

  it('la FCT passe à 0 et les taux d’IRC 2026 s’arrêtent au 31/12/2026', () => {
    const ordres = sql.split(';').map(o => o.replace(/\s+/g, ' '))
    expect(ordres.some(o => o.includes('set taux = 0,') && o.includes("type_charge = 'fct'") && o.includes('and taux = 1'))).toBe(true)
    expect(ordres.some(o => o.includes("set date_fin_validite = '2026-12-31'") && o.includes('date_fin_validite is null'))).toBe(true)
  })
})

describe('simulation fiscale : taux 2026', () => {
  it('la simulation lit les taux de lib/fiscalite-pt.ts (2026 : 15 % / 19 % ; 2027 : 15 % / 18 %)', () => {
    const irc = (annee: number) => simulateTax({ country: 'PT', regime: 'irc', benefice_imposable: 100_000, ca_total_ht: 0, tva_taux: 0.23, total_achats_ht: 0, annee }).is_total
    expect(irc(2026)).toBe(Math.round(50_000 * tauxIrc(2026).reduit + 50_000 * tauxIrc(2026).general))
    expect(irc(2027)).toBe(16_500)
  })

  it('80 000 € de bénéfice en 2026 : 15 % sur 50 000 €, 19 % sur 30 000 € = 13 200 €', () => {
    const r = simulateTax({ country: 'PT', regime: 'irc', benefice_imposable: 80_000, ca_total_ht: 0, tva_taux: 0.23, total_achats_ht: 0, annee: 2026 })
    expect(r.is_total).toBe(13_200)
  })

  it('migration 20261129a : ref_taux reçoit les mêmes taux que la simulation (15 et 19)', () => {
    const sql = readFileSync(join(process.cwd(), 'supabase/migrations/20261129a_ref_taux_irc_pt_2026.sql'), 'utf8')
    const { reduit: pme, general: normal } = tauxIrc(2026)
    const ordres = sql.split(';').map(o => o.replace(/\s+/g, ' '))
    expect(ordres.some(o => o.includes(`set taux = ${Math.round(pme * 100)},`) && o.includes('and taux = 17'))).toBe(true)
    expect(ordres.some(o => o.includes(`set taux = ${Math.round(normal * 100)},`) && o.includes('and taux = 21'))).toBe(true)
  })

  it('IR français au barème 2026 (revenus 2025) : 30 000 € nets → 27 000 € imposables', () => {
    // 0 % jusqu’à 11 600, 11 % de 11 600 à 27 000 = 1 694 €
    expect(Math.round(calculateIRFrance(30_000))).toBe(1694)
  })
})
