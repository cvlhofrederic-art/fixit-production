// tests/lib/rapports-intervention.test.ts — rapports d'intervention : durée affichée et lien du courriel, tirés d'un
// rapport par l'écran actuel et par celui du design final (lib/rapports-intervention.ts). Données fictives.

import { describe, expect, it } from 'vitest'
import { dureeIntervention, lienCourrielRapport, type OptionsCourriel, type RapportIntervention } from '@/lib/rapports-intervention'

describe('durée d’une intervention', () => {
  it.each([
    ['09:00', '11:30', '2h30'], ['09:00', '10:00', '1h00'], ['09:55', '10:00', '0h05'],
    ['09:00', '09:00', null], ['11:00', '09:00', null], ['', '10:00', null], ['09:00', '', null],
  ])('de « %s » à « %s » : %s', (debut, fin, attendue) => {
    expect(dureeIntervention(debut, fin)).toBe(attendue)
  })
})

describe('courriel d’un rapport', () => {
  const lire = (champs: Partial<RapportIntervention>, options: Partial<OptionsCourriel>) => {
    const rapport = { rapportNumber: 'RAP-2026-001', clientName: 'Cliente Exemplo', clientEmail: 'c@example.test', interventionDate: '2026-11-02', ...champs }
    const lien = lienCourrielRapport(rapport as RapportIntervention, { isPt: true, isBtp: true, dateFmtLocale: 'pt-PT', ...options })
    const { searchParams } = new URL(lien)
    return { sujet: searchParams.get('subject'), corps: searchParams.get('body') }
  }

  it.each([
    ['société', { isBtp: true }, 'relatório de obra'],
    ['société au gabarit Vitfix', { isBtp: true, relatorioTecnico: true }, 'relatório técnico'],
    ['artisan', { isBtp: false }, 'relatório de intervenção'],
  ])('en portugais, %s : le rapport est nommé comme son PDF', (_compte, options, nom) => {
    const { sujet, corps } = lire({ artisanName: 'Nome da Empresa', artisanPhone: '910000000' }, options)
    expect(sujet).toBe('Relatório RAP-2026-001 · Nome da Empresa')
    expect(corps).toBe(`Caro(a) Cliente Exemplo,\n\nSegue em anexo o ${nom} RAP-2026-001 de 02/11/2026.\n\nCom os melhores cumprimentos,\nNome da Empresa\n910000000`)
  })

  it('sans nom, téléphone ni date : le courriel se prépare quand même', () => {
    const { sujet, corps } = lire({ clientName: '', interventionDate: '' }, { isPt: false, isBtp: false, dateFmtLocale: 'fr-FR' })
    expect(sujet).toBe('Rapport RAP-2026-001 — Vitfix')
    expect(corps).toBe("Bonjour ,\n\nVeuillez trouver ci-joint le rapport d'intervention RAP-2026-001 du .\n\nCordialement,\n")
  })
})
