// tests/lib/vitfixsignal-semblables.test.ts
//
// Signalements déjà faits au même endroit (demande du 06/11/2026), fonctions pures :
//   - bâtiment comparé après normalisation (casse, accents, ponctuation, espaces, mots « bâtiment », « bât »,
//     « bat », « bloc », « bloco »), sans couper un nom qui commence par ces lettres (« Batignolles ») ;
//   - zones comparées par leur place dans la liste fixe (« Escalier » = « Escadas ») ;
//   - sélection : parties communes, statuts ouverts, 60 jours au plus, au plus 5, du plus récent au plus ancien ;
//   - numéro du bâtiment : « Bât n°2 » = « Bâtiment 2 » = « 2 » (marqueurs « n », « no », « num », « numéro »
//     écartés devant des chiffres dont ils sont séparés), mais « Bâtiment N » reste « n » et « N2 » reste « n2 » ;
//   - fiche publique : numéro, type, zone, jour, heure, statut, rien d'autre (type et zone pris dans la liste fixe) ;
//     jour (AAAA-MM-JJ) et heure (HH:MM) sont ceux de Paris, décision du 07/12/2026 (jusque-là : jour seul) ;
//   - « quand » d'une fiche : « le 3 décembre 2026 à 14 h 10 » (FR), « em 3 de dezembro de 2026 às 14h10 » (PT).

import { describe, it, expect } from 'vitest'
import { TEXTES_SIGNALEMENT_QR } from '@/lib/vitfixsignal/textes'
import {
  DELAI_SEMBLABLES_JOURS, SEMBLABLES_MAX, STATUTS_OUVERTS_QR, cleZoneQr, dateLimiteSemblablesQr, heureParisQr, normaliserBatimentQr,
  quandSemblableQr, selectionnerSemblablesQr, semblablePublicQr, typePublicQr, variantesZoneQr, zonePubliqueQr, type LigneSemblableQr,
} from '@/lib/vitfixsignal/semblables'

const MAINTENANT = new Date('2026-11-06T12:00:00.000Z')

function ligne(sur: Partial<LigneSemblableQr> = {}): LigneSemblableQr {
  return {
    id: '1a2b3c4d-0000-4000-8000-000000000000', batiment: 'Bât. B', zone_signalee: 'Escalier',
    type_intervention: 'Éclairage des parties communes', statut: 'en_attente', est_partie_commune: true,
    created_at: '2026-11-05T10:00:00.000Z', ...sur,
  }
}

describe('règles de gestion', () => {
  it('60 jours, 5 signalements au plus, statuts ouverts (reçu, pris en charge, en cours)', () => {
    expect(DELAI_SEMBLABLES_JOURS).toBe(60)
    expect(SEMBLABLES_MAX).toBe(5)
    expect(STATUTS_OUVERTS_QR).toEqual(['en_attente', 'acceptee', 'en_cours'])
    expect(dateLimiteSemblablesQr(MAINTENANT)).toBe('2026-09-07T12:00:00.000Z')
  })
})

/** Chaque saisie donne le bâtiment normalisé attendu (la saisie est rappelée en cas d'échec). */
function verifierNormalisation(cas: ReadonlyArray<readonly [saisie: string, attendu: string]>) {
  for (const [saisie, attendu] of cas) expect(normaliserBatimentQr(saisie), saisie).toBe(attendu)
}

describe('normalisation du bâtiment', () => {
  it.each(['Bât. B', 'bat b', 'BÂTIMENT  B', 'Bloc B', 'b', ' B ', 'Bâtiment-B', 'bât.B', 'Bloco B', 'bâtiment b'])('« %s » → b', (saisie) => {
    expect(normaliserBatimentQr(saisie)).toBe('b')
  })

  it('chiffres : zéros de tête retirés, lettres et chiffres comparés sans séparateur', () => {
    verifierNormalisation([['B 2', 'b2'], ['b02', 'b2'], ['B-2', 'b2'], ['Bât. 02', '2'], ['bat2', '2'], ['0', '0']])
  })

  it('noms : accents et espaces retirés ; « Batignolles » et « Blocus » ne sont pas coupés', () => {
    verifierNormalisation([
      ['Les Pins', 'lespins'], ['les  pins', 'lespins'], ['Hélios', 'helios'],
      ['Batignolles', 'batignolles'], ['Bloc Batignolles', 'batignolles'], ['Blocus', 'blocus'],
    ])
  })

  it.each(['Bât n°2', 'Bâtiment 2', 'bât. n° 02', 'Bloco n.º 2', 'Bâtiment No 2', 'bat num. 2', 'Bâtiment numéro 2', 'nº2', '2'])('numéro : « %s » → 2', (saisie) => {
    expect(normaliserBatimentQr(saisie)).toBe('2')
  })

  it('le marqueur de numéro n’est écarté que devant des chiffres dont il est séparé : « Bâtiment N », « N2 », « B n°2 »', () => {
    verifierNormalisation([['Bâtiment N', 'n'], ['N', 'n'], ['N2', 'n2'], ['Bâtiment N2', 'n2'], ['B n°2', 'b2'], ['Nord', 'nord']])
  })

  it('saisie réduite au seul mot « bâtiment » : le mot est gardé ; saisie vide ou sans lettre ni chiffre → vide', () => {
    verifierNormalisation([['Bâtiment', 'batiment'], ['   ', ''], ['--.', '']])
  })
})

describe('zones', () => {
  it('une zone et sa traduction ont la même clé ; variantes FR et PT pour la requête', () => {
    expect(cleZoneQr('Escalier')).toBe(cleZoneQr('Escadas'))
    expect(cleZoneQr(' Escalier ')).toBe(cleZoneQr('Escalier'))
    expect(cleZoneQr('Escalier')).not.toBe(cleZoneQr('Ascenseur'))
    expect(variantesZoneQr('Escadas')).toEqual(['Escalier', 'Escadas'])
    expect(variantesZoneQr('Hall d’entrée')).toEqual(['Hall d’entrée', 'Entrada / hall'])
    expect(cleZoneQr('Autre')).toBe(cleZoneQr('Outra'))
    expect(variantesZoneQr('Outra')).toEqual(['Autre', 'Outra'])
    // Hors liste (POST direct) : comparée telle quelle.
    expect(variantesZoneQr(' Local à vélos ')).toEqual(['Local à vélos'])
    expect(cleZoneQr('Local à vélos')).not.toBe(cleZoneQr('Autre'))
  })

  it('valeurs publiques : la liste fixe dans la langue de la page, « Autre » pour tout texte hors liste', () => {
    expect(zonePubliqueQr('Escalier', 'pt')).toBe('Escadas')
    expect(zonePubliqueQr('Escadas', 'fr')).toBe('Escalier')
    expect(zonePubliqueQr('Outra', 'fr')).toBe('Autre')
    expect(zonePubliqueQr('<script>alert(1)</script>', 'fr')).toBe('Autre')
    expect(zonePubliqueQr('Chez M. Dupont', 'pt')).toBe('Outra')
    expect(typePublicQr('Ascenseur', 'pt')).toBe('Elevador')
    expect(typePublicQr('Canalização (fuga, coluna, torneira)', 'fr')).toBe('Plomberie (fuite, colonne, robinetterie)')
    expect(typePublicQr('Appelez Marie au 06 12 34 56 78', 'fr')).toBe('Autre')
    expect(typePublicQr('texte libre', 'pt')).toBe('Outro')
  })

  it('type retiré de la liste le 09/12/2026 (« Sinistre (dégât des eaux, incendie) ») : montré dans la langue de la page, pas « Autre »', () => {
    expect(typePublicQr('Sinistre (dégât des eaux, incendie)', 'fr')).toBe('Sinistre (dégât des eaux, incendie)')
    expect(typePublicQr('Sinistre (dégât des eaux, incendie)', 'pt')).toBe('Sinistro (inundação, incêndio)')
    expect(typePublicQr('Sinistro (inundação, incêndio)', 'fr')).toBe('Sinistre (dégât des eaux, incendie)')
    expect(typePublicQr('Dégât des eaux (fuite, inondation)', 'pt')).toBe('Danos por água (fuga, inundação)')
  })
})

describe('sélection des signalements semblables', () => {
  const recherche = { batiment: 'b', zone: 'Escalier' }

  it('au plus 5, du plus récent au plus ancien, même bâtiment normalisé et même zone (FR ou PT)', () => {
    const lignes = [
      ligne({ id: 'aaaaaaaa-0000-4000-8000-000000000001', created_at: '2026-11-01T10:00:00.000Z' }),
      ligne({ id: 'aaaaaaaa-0000-4000-8000-000000000002', created_at: '2026-11-04T10:00:00.000Z', zone_signalee: 'Escadas', batiment: 'bloco b' }),
      ligne({ id: 'aaaaaaaa-0000-4000-8000-000000000003', created_at: '2026-11-02T10:00:00.000Z', statut: 'acceptee' }),
      ligne({ id: 'aaaaaaaa-0000-4000-8000-000000000004', created_at: '2026-11-06T09:00:00.000Z', statut: 'en_cours', batiment: 'B' }),
      ligne({ id: 'aaaaaaaa-0000-4000-8000-000000000005', created_at: '2026-10-20T10:00:00.000Z' }),
      ligne({ id: 'aaaaaaaa-0000-4000-8000-000000000006', created_at: '2026-10-01T10:00:00.000Z' }),
      ligne({ id: 'aaaaaaaa-0000-4000-8000-000000000007', created_at: '2026-11-03T10:00:00.000Z' }),
    ]
    expect(selectionnerSemblablesQr(lignes, recherche, MAINTENANT).map((l) => l.id.slice(-1))).toEqual(['4', '2', '7', '3', '1'])
  })

  it('exclut : plus de 60 jours, résolus et classés, logements, autre bâtiment, autre zone ; 60 jours pile reste', () => {
    const lignes = [
      ligne({ id: 'garde-60-jours-pile', created_at: '2026-09-07T12:00:00.000Z' }),
      ligne({ id: 'trop-vieux', created_at: '2026-09-07T11:59:59.000Z' }),
      ligne({ id: 'resolu', statut: 'terminee' }),
      ligne({ id: 'classe', statut: 'annulee' }),
      ligne({ id: 'logement', est_partie_commune: false }),
      ligne({ id: 'autre-batiment', batiment: 'Bât. A' }),
      ligne({ id: 'batignolles', batiment: 'Batignolles' }),
      ligne({ id: 'autre-zone', zone_signalee: 'Ascenseur' }),
      ligne({ id: 'date-illisible', created_at: 'pas une date' }),
    ]
    expect(selectionnerSemblablesQr(lignes, recherche, MAINTENANT).map((l) => l.id)).toEqual(['garde-60-jours-pile'])
  })

  it('bâtiment de la recherche vide après normalisation : aucun semblable', () => {
    expect(selectionnerSemblablesQr([ligne({ batiment: '' })], { batiment: ' - ', zone: 'Escalier' }, MAINTENANT)).toEqual([])
  })
})

describe('fiche publique', () => {
  it('exactement numéro, type, zone, jour, heure et statut ; type et zone de la liste fixe, dans la langue de la page', () => {
    const fiche = semblablePublicQr(ligne({ type_intervention: 'Ascenseur', zone_signalee: 'Escalier', statut: 'acceptee' }), 'pt')
    expect(fiche).toEqual({ numero: '1A2B3C4D', typeIntervention: 'Elevador', zone: 'Escadas', creeLe: '2026-11-05', heure: '11:00', statut: 'acceptee' })
    expect(Object.keys(fiche).sort((a, b) => a.localeCompare(b))).toEqual(['creeLe', 'heure', 'numero', 'statut', 'typeIntervention', 'zone'])
  })

  it('texte libre en base (type ou zone hors liste) : jamais rendu', () => {
    const fiche = semblablePublicQr(ligne({ type_intervention: 'Marie Durand 06 12 34 56 78', zone_signalee: 'Chez moi, 3e gauche' }), 'fr')
    expect(fiche.typeIntervention).toBe('Autre')
    expect(fiche.zone).toBe('Autre')
    expect(JSON.stringify(fiche)).not.toMatch(/Marie|06 12|gauche/)
  })

  it.each([
    ['horodatage PostgREST à la microseconde', '2026-11-05T13:32:07.123456+00:00', '2026-11-05'],
    ['23 h 30 UTC = lendemain à Paris (heure d’hiver)', '2026-11-05T23:30:00.000Z', '2026-11-06'],
    ['22 h 30 UTC = lendemain à Paris (heure d’été)', '2026-07-14T22:30:00.000Z', '2026-07-15'],
    ['décalage explicite', '2026-11-06T00:10:00+01:00', '2026-11-06'],
  ])('date = jour civil de Paris seulement (%s)', (_cas, createdAt, jour) => {
    const fiche = semblablePublicQr(ligne({ created_at: createdAt }), 'fr')
    expect(fiche.creeLe).toBe(jour)
    expect(fiche.creeLe).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('date absente ou illisible : jour et heure vides, jamais la valeur brute', () => {
    for (const created_at of [null, 'pas une date']) {
      const fiche = semblablePublicQr(ligne({ created_at }), 'fr')
      expect(fiche.creeLe).toBe('')
      expect(fiche.heure).toBe('')
    }
  })
})

describe('heure de Paris', () => {
  it.each([
    ['heure d’hiver (UTC+1)', '2026-11-04T14:05:00.000Z', '15:05'],
    ['heure d’été (UTC+2)', '2026-07-01T12:00:00.000Z', '14:00'],
    ['minuit à Paris, pas « 24:00 »', '2026-11-05T23:00:00.000Z', '00:00'],
    ['horodatage PostgREST à la microseconde', '2026-11-05T13:32:07.123456+00:00', '14:32'],
  ])('%s', (_cas, horodatage, attendu) => {
    expect(heureParisQr(horodatage)).toBe(attendu)
  })

  it.each([[null], [''], ['pas une date']])('valeur nulle ou illisible (%s) : vide', (valeur) => {
    expect(heureParisQr(valeur)).toBe('')
  })

  it('jour et heure de la fiche viennent du même instant (décision du 07/12/2026)', () => {
    const fiche = semblablePublicQr(ligne({ created_at: '2026-11-05T23:30:00.000Z' }), 'fr')
    expect([fiche.creeLe, fiche.heure]).toEqual(['2026-11-06', '00:30'])
  })
})

describe('quand un signalement a été fait', () => {
  const FR = TEXTES_SIGNALEMENT_QR.fr
  const PT = TEXTES_SIGNALEMENT_QR.pt

  it('français : jour et heure « 14 h 10 »', () => {
    expect(quandSemblableQr({ creeLe: '2026-12-03', heure: '14:10' }, 'fr', FR)).toBe('le 3 décembre 2026 à 14\u00a0h\u00a010')
  })

  it('français : « 09:05 » devient « 9 h 05 », insécables autour du « h »', () => {
    expect(quandSemblableQr({ creeLe: '2026-12-03', heure: '09:05' }, 'fr', FR)).toBe('le 3 décembre 2026 à 9\u00a0h\u00a005')
  })

  it('portugais : jour et heure « 14h10 »', () => {
    expect(quandSemblableQr({ creeLe: '2026-12-03', heure: '14:10' }, 'pt', PT)).toBe('em 3 de dezembro de 2026 às 14h10')
    expect(quandSemblableQr({ creeLe: '2026-12-03', heure: '09:05' }, 'pt', PT)).toBe('em 3 de dezembro de 2026 às 9h05')
  })

  it.each([[''], ['25:00'], ['9:5'], ['14:10:00']])('heure absente ou mal formée (« %s ») : le jour seul', (heure) => {
    expect(quandSemblableQr({ creeLe: '2026-12-03', heure }, 'fr', FR)).toBe('le 3 décembre 2026')
    expect(quandSemblableQr({ creeLe: '2026-12-03', heure }, 'pt', PT)).toBe('em 3 de dezembro de 2026')
  })
})
