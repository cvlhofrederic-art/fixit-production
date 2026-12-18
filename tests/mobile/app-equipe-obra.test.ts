// @vitest-environment node
// tests/mobile/app-equipe-obra.test.ts — mise en forme de la fiche Obra de « Vitfix Equipa » (version 1.1, 18/12/2026) :
// « Hoje » et « Amanhã » par rapport au jour retenu par le serveur, période de l'obra, horaire des étapes, planning
// vide et lien « Abrir no mapa » vers Plans (la position si elle est valable, l'adresse en légende ; jamais le titre).
import { describe, expect, it } from 'vitest'
import { dateLisible } from '@/apps/equipe/src/format'
import { dateComplete, horaireEtape, lendemain, libelleJour, lienCarte, periodeObra, planningVide } from '@/apps/equipe/src/obra'

describe('jours — par rapport au jour du serveur', () => {
  it('lendemain calculé en UTC, fin de mois et d’année comprises', () => {
    expect(lendemain('2026-12-18')).toBe('2026-12-19')
    expect(lendemain('2026-02-28')).toBe('2026-03-01')
    expect(lendemain('2026-12-31')).toBe('2027-01-01')
    expect(lendemain('19/12/2026')).toBeNull()
  })

  it('« Hoje », « Amanhã », puis la date courte ; en français aussi', () => {
    expect(libelleJour('2026-12-18', '2026-12-18', 'pt')).toBe('Hoje')
    expect(libelleJour('2026-12-19', '2026-12-18', 'pt')).toBe('Amanhã')
    // Au-delà de demain : la date courte de l'historique des heures (jour de la semaine selon l'ICU du téléphone).
    expect(libelleJour('2026-12-21', '2026-12-18', 'pt')).toBe(dateLisible('2026-12-21', 'pt'))
    expect(libelleJour('2026-12-21', '2026-12-18', 'pt')).toContain('21/12')
    expect(libelleJour('2026-12-18', '2026-12-18', 'fr')).toBe('Aujourd’hui')
    expect(libelleJour('2026-12-19', '2026-12-18', 'fr')).toBe('Demain')
    expect(libelleJour('2027-01-01', '2026-12-31', 'pt')).toBe('Amanhã')
  })

  it('date complète, et une valeur inattendue rendue telle quelle', () => {
    expect(dateComplete('2026-12-01', 'pt')).toBe('01/12/2026')
    expect(dateComplete('2027-01-15', 'fr')).toBe('15/01/2027')
    expect(dateComplete('bientôt', 'pt')).toBe('bientôt')
  })
})

describe('période de l’obra', () => {
  it('début et fin, l’un des deux, ou rien', () => {
    expect(periodeObra({ dateDebut: '2026-12-01', dateFin: '2027-01-15' }, 'pt')).toBe('De 01/12/2026 a 15/01/2027')
    expect(periodeObra({ dateDebut: '2026-12-01', dateFin: '2027-01-15' }, 'fr')).toBe('Du 01/12/2026 au 15/01/2027')
    expect(periodeObra({ dateDebut: '2026-12-01', dateFin: null }, 'pt')).toBe('Início: 01/12/2026')
    expect(periodeObra({ dateDebut: null, dateFin: '2027-01-15' }, 'fr')).toBe('Fin prévue : 15/01/2027')
    expect(periodeObra({ dateDebut: null, dateFin: null }, 'pt')).toBeNull()
  })
})

describe('étapes et planning', () => {
  it('horaire avec le séparateur de l’historique des heures ; rien sans horaire', () => {
    expect(horaireEtape({ heureDebut: '08:00', heureFin: '17:00' })).toBe('08:00 — 17:00')
    expect(horaireEtape({ heureDebut: null, heureFin: null })).toBe('')
    expect(horaireEtape({ heureDebut: '08:00', heureFin: null })).toBe('')
  })

  it('planning vide : la période regardée par le serveur, pas un nombre écrit en dur', () => {
    expect(planningVide(31, 'pt')).toBe('Nenhuma etapa prevista nos próximos 31 dias.')
    expect(planningVide(14, 'fr')).toBe('Aucune étape prévue dans les 14 prochains jours.')
  })
})

describe('« Abrir no mapa » — Plans d’Apple', () => {
  it('position valable : ll avec une virgule littérale, l’adresse encodée en légende', () => {
    expect(lienCarte({ adresse: 'Rua X 1, Porto', latitude: 41.15, longitude: -8.61 }))
      .toBe('https://maps.apple.com/?ll=41.15,-8.61&q=Rua%20X%201%2C%20Porto')
    expect(lienCarte({ adresse: '', latitude: 41.15, longitude: -8.61 })).toBe('https://maps.apple.com/?ll=41.15,-8.61')
  })

  it('position absente ou invalide : l’adresse seule ; ni l’une ni l’autre : aucun lien', () => {
    expect(lienCarte({ adresse: 'Rua X 1, Porto', latitude: null, longitude: null })).toBe('https://maps.apple.com/?q=Rua%20X%201%2C%20Porto')
    expect(lienCarte({ adresse: 'Rua X 1, Porto', latitude: 91, longitude: -8.61 })).toBe('https://maps.apple.com/?q=Rua%20X%201%2C%20Porto')
    expect(lienCarte({ adresse: '  ', latitude: null, longitude: null })).toBeNull()
  })

  it('une adresse piégée reste dans la légende : aucun paramètre ajouté', () => {
    const lien = lienCarte({ adresse: 'Rua A&ll=0,0#x', latitude: null, longitude: null }) as string
    expect([...new URL(lien).searchParams.keys()]).toEqual(['q'])
    expect(new URL(lien).searchParams.get('q')).toBe('Rua A&ll=0,0#x')
  })
})
