// tests/lib/pays-de-la-fiche.test.ts
//
// Aides qui séparent le pays d'une société BTP (sa fiche) de la langue de son écran (24/12/2026), et la page qui les
// donne à ses écrans. Les écrans eux-mêmes : tests/components/pays-de-la-fiche-*.test.tsx ; le serveur :
// tests/api/pays-de-la-fiche.test.ts.

import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { renderHook } from '@testing-library/react'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import { textesSociete, QUESTIONS_AUTRE_LANGUE } from '@/components/dashboard/comptabilite-textes-fiscaux'
import { rappelActivation } from '@/components/dashboard/btp/pointage/textes'
import { textesContas } from '@/components/dashboard/btp/contas/textes'
import { csvDesContas } from '@/lib/btp/contas'
import { paysDeLAdresse } from '@/lib/btp/geocodage'
import { paysDeLaSociete, paysOuLangue } from '@/lib/btp/pays-societe'
import { autreLangueQueLePays, avertissementAutreLangue, consigneLangueReponse, secoursAutreLangue } from '@/lib/comptable-ai-pays'
import { paysDuDictionnaire } from '@/lib/dictionnaire-materiaux/disponibilite'
import { prochaineDeclarationIvaPt } from '@/lib/fiscalite-pt'
import { documentPtEnFrancais, getWalletDocumentsPt } from '@/lib/wallet-conformite-pt'

describe('pays de la fiche, langue de l’écran', () => {
  it('la fiche décide ; la langue ne sert que si la fiche est inconnue', () => {
    expect(paysDeLaSociete({ language: 'pt' }, false)).toBe('PT')
    expect(paysDeLaSociete({ language: 'fr' }, true)).toBe('FR')
    for (const fiche of [null, undefined, {}]) {
      expect(paysDeLaSociete(fiche, true)).toBe('PT')
      expect(paysDeLaSociete(fiche, false)).toBe('FR')
    }
  })

  it('un écran sans pays reçu (artisan, autres métiers) suit la langue', () => {
    expect([paysOuLangue(undefined, true), paysOuLangue(undefined, false)]).toEqual(['PT', 'FR'])
    expect([paysOuLangue('FR', true), paysOuLangue('PT', false)]).toEqual(['FR', 'PT'])
  })

  it('adresse d’un chantier : son code postal d’abord, le pays de la société à défaut', () => {
    const adresse = (codePostal: string) => ({ adresse: 'Rua Essai 1', codePostal, ville: 'Essai' })
    expect(paysDeLAdresse(adresse('4050-262'), 'FR')).toBe('PT')
    expect(paysDeLAdresse(adresse('13008'), 'PT')).toBe('FR')
    expect([paysDeLAdresse(adresse(''), 'PT'), paysDeLAdresse(adresse(''), 'FR')]).toEqual(['PT', 'FR'])
  })

  it('dictionnaire des matériaux : portugais, pour une société au Portugal ; l’artisan suit la langue', () => {
    expect(paysDuDictionnaire('pt', 'PT')).toBe('PT')
    expect(paysDuDictionnaire('pt', 'FR')).toBeNull()
    expect(paysDuDictionnaire('fr', 'PT')).toBeNull()
    expect([paysDuDictionnaire('pt'), paysDuDictionnaire('fr')]).toEqual(['PT', null])
  })
})

describe('textes du pays dans la langue de l’écran', () => {
  it('pointage automatique : droit du pays, mots de l’écran', () => {
    const texte = (isPt: boolean, pays: 'PT' | 'FR') => JSON.stringify(rappelActivation(isPt, true, pays))
    expect(texte(false, 'PT')).toContain('Le Code du travail portugais (art. 20)')
    expect(texte(false, 'PT')).not.toContain('CSE')
    expect(texte(true, 'FR')).toContain('A jurisprudência francesa')
    expect(texte(true, 'FR')).not.toContain('Código do Trabalho')
  })

  it('pièces de conformité portugaises en français : mêmes cases, mêmes liens', () => {
    const { docs } = getWalletDocumentsPt({ categories: [], legalForm: 'Lda', societeBtp: true })
    expect(docs.length).toBeGreaterThan(5)
    for (const document of docs) {
      const francais = documentPtEnFrancais(document)
      expect(francais.id).toBe(document.id)
      // Seuls les mots changent : libellé et note, jamais l'adresse du site officiel.
      expect({ ...francais.obtenir, label: '', note: '' }).toEqual({ ...document.obtenir, label: '', note: '' })
      expect(francais.nom, document.id).not.toBe(document.nom)
    }
  })

  it('Comptabilité d’une société : quatre combinaisons, aucune ne mélange les deux pays', () => {
    const jour = new Date(2026, 10, 17)
    const lire = (pays: 'PT' | 'FR', isPt: boolean) => JSON.stringify(textesSociete(pays, isPt, 2026, jour))
    for (const isPt of [true, false]) {
      expect(lire('PT', isPt)).toContain('IRC')
      expect(lire('PT', isPt)).not.toMatch(/URSSAF|CA3|Liasse/)
      expect(lire('FR', isPt)).toContain('CA3')
      expect(lire('FR', isPt)).not.toMatch(/IRC|Modelo 22/)
    }
    expect(JSON.stringify(QUESTIONS_AUTRE_LANGUE.PT)).toContain('IRC')
    expect(JSON.stringify(QUESTIONS_AUTRE_LANGUE.FR)).not.toContain('IRC')
  })

  it('prochaine déclaration de TVA portugaise : même date dans les deux langues', () => {
    const jour = new Date(2026, 10, 17)
    const chiffres = (texte: string) => texte.match(/\d+/g)
    expect(chiffres(prochaineDeclarationIvaPt(jour, true))).toEqual(chiffres(prochaineDeclarationIvaPt(jour)))
    expect(prochaineDeclarationIvaPt(jour, true)).not.toBe(prochaineDeclarationIvaPt(jour))
  })

  it('comptable IA : consigne et réponse de secours seulement si la langue n’est pas celle du pays', () => {
    expect([autreLangueQueLePays('PT', 'pt'), autreLangueQueLePays('FR', 'fr')]).toEqual([false, false])
    expect([autreLangueQueLePays('PT', 'fr'), autreLangueQueLePays('FR', 'pt')]).toEqual([true, true])
    expect(consigneLangueReponse('PT', 'fr')).toMatch(/français/i)
    expect(consigneLangueReponse('FR', 'pt')).toMatch(/portug/i)
    expect(avertissementAutreLangue('PT')).toContain('contabilista')
    const chiffres = { ventesHt: 1000, depenses: 200 }
    expect(secoursAutreLangue(chiffres, 'PT', 2026)).toMatch(/IRC/)
    expect(secoursAutreLangue(chiffres, 'FR', 2026)).not.toMatch(/IRC/)
  })
})

describe('menu : le DTU et le DC4 sont français', () => {
  const textesDuMenu = (isPt: boolean, pays?: 'PT' | 'FR') => {
    const { result } = renderHook(() => useModulesConfig('essai', cle => cle, isPt, pays))
    return result.current.ALL_MODULES.filter(m => m.id === 'sous_traitance' || m.id === 'estimation_materiaux').map(m => `${m.label} : ${m.description}`).join(' ; ')
  }

  it('absents du menu français d’une société portugaise ; gardés pour la France, l’artisan et la langue sans pays', () => {
    expect(textesDuMenu(false, 'PT')).toBe('Estimation matériaux : Quantités de matériaux et pertes calculées ; Sous-traitance : Contrats de sous-traitance')
    for (const pays of ['FR', undefined] as const) {
      expect(textesDuMenu(false, pays)).toBe('Estimation matériaux : Quantitatifs DTU et pertes calculées ; Sous-traitance DC4 : Formulaires DC4 réglementaires')
    }
    expect(textesDuMenu(true, 'FR')).toBe(textesDuMenu(true, 'PT'))
  })
})

describe('notes de frais : NIF sur la fatura au Portugal, facture au nom de la société en France', () => {
  const enTete = (isPt: boolean, pays?: 'PT' | 'FR') => csvDesContas([], isPt, pays).trim().split(';').pop()

  it('dernière colonne du tableau remis au comptable', () => {
    expect([enTete(false, 'PT'), enTete(true, 'FR')]).toEqual(['Facture avec le NIF de la société', 'Fatura em nome da empresa'])
    for (const pays of ['PT', undefined] as const) expect(enTete(true, pays)).toBe('Fatura com NIF da empresa')
    for (const pays of ['FR', undefined] as const) expect(enTete(false, pays)).toBe('Facture au nom de la société')
  })

  it('aide de la case et du remboursement : règle du pays, mots de l’écran ; sans pays, la langue', () => {
    const lire = (isPt: boolean, pays?: 'PT' | 'FR') => {
      const T = textesContas(isPt, pays)
      return [T.nifEmpresa, T.aideSansNif, T.confirmerRemboursementSansJustificatif].join(' ')
    }
    expect(lire(false, 'PT')).toMatch(/Facture avec le NIF.*Via Verde/)
    expect(lire(false, 'PT')).not.toMatch(/URSSAF/)
    expect(lire(true, 'FR')).toMatch(/URSSAF/)
    expect(lire(true, 'FR')).not.toMatch(/NIF|Via Verde/)
    expect([lire(true), lire(false)]).toEqual([lire(true, 'PT'), lire(false, 'FR')])
  })
})

describe('page du tableau de bord : le pays calculé une fois, donné à chaque écran', () => {
  const page = readFileSync(path.join(process.cwd(), 'app/(commun)/pro/dashboard/page.tsx'), 'utf8')

  it('pour une société seulement ; l’artisan et les autres métiers ne reçoivent rien', () => {
    expect(page).toContain("const paysSociete = orgRole === 'pro_societe' ? paysDeLaSociete(artisan, isPt) : undefined")
    expect(page.match(/paysDeLaSociete\(/g)).toHaveLength(1)
    expect(page).toMatch(/useModulesConfig\([^)]*paysSociete\)/)
  })

  it.each([
    'HomeSection', 'AgendaBtpSection', 'SettingsSection', 'ComptabiliteSection', 'MateriauxSection', 'EstimationMateriauxSection',
    'DictionnaireMateriauxSection', 'BourseAuxMarchesSection', 'MarketplaceProBTPSection', 'RFQSection', 'WalletConformiteSection', 'ChantiersBTPV2',
    'GanttSection', 'PointageGeoSection', 'SousTraitanceDC4Section', 'RentabiliteChantierSection', 'DPGFSection', 'MeteoChantierSection', 'ContasSection', 'AideSection',
  ])('%s reçoit ce pays', (ecran) => {
    // Balises de cet écran, jusqu'à leur fermeture (`/>`).
    const balises = page.split(`<${ecran}`).slice(1).map(suite => suite.slice(0, suite.indexOf('/>')))
    expect(balises.some(b => /(pays|country)=\{paysSociete\}/.test(b))).toBe(true)
  })
})
