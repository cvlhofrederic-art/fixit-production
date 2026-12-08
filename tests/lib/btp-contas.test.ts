// tests/lib/btp-contas.test.ts — règles des contas BTP (lib/btp/contas.ts), 04/12/2026.
//
// Montants saisis à la portugaise (« 12,40 », « 1.234,56 € »), dates réelles et jamais futures, mois et leurs bornes,
// chemins de stockage rangés sous la société et la conta, résumé du mois (par catégorie, par employé, à rembourser, sans
// justificatif), export CSV pour le comptable (formules neutralisées) et noms de l'archive. Données inventées.

import { describe, it, expect } from 'vitest'
import {
  bornesDuMois, cheminDeLaConta, cheminDuFichier, cleEmploye, contaPourEcran, contaSchema, contasParJour, csvDesContas,
  dateAuPlusTard, dateValide, estChantierOuvert, filtrerContas, FILTRES_VIDES, lireMontant, moisValide, moisVoisin, nomDansArchiveConta,
  nomDuMois, premierEnvoiConta, resumeDesContas, TAILLE_MAX_ENVOI_CONTA, TAILLE_MAX_FICHIER_CONTA, totauxParMois,
  type ContaEcran, type LigneConta,
} from '@/lib/btp/contas'

const SOCIETE = '0b7e5a10-0000-4000-8000-000000000001'
const CONTA = '0b7e5a10-0000-4000-8000-000000000002'
const FICHIER = '0b7e5a10-0000-4000-8000-000000000003'
const FICHE = '0b7e5a10-0000-4000-8000-000000000004'

let rang = 0
function conta(champs: Partial<ContaEcran> = {}): ContaEcran {
  rang += 1
  return {
    id: `c${rang}`, date: '2026-12-03', categorie: 'peage', valeur: 10, fournisseur: null, description: null, chantierId: null,
    chantierTitre: null, payePar: 'societe', rembourseLe: null, nifEmpresa: true, nomEmploye: 'João Silva', membreId: FICHE, propre: true,
    modifiable: true, retirable: true, fichiers: [{ id: `f${rang}`, nom: 'talao.jpg', type: 'image/jpeg', taille: 1000 }],
    creeLe: `2026-12-03T10:00:${String(rang % 60).padStart(2, '0')}Z`, ...champs,
  }
}

describe('montant saisi', () => {
  it.each([
    ['12,40', 12.4], ['12.40', 12.4], ['1.234,56 €', 1234.56], ['1,234.56', 1234.56], ['1\u00a0234,56', 1234.56],
    ['7', 7], [8.5, 8.5],
  ])('%s → %s', (saisie, attendu) => expect(lireMontant(saisie)).toBe(attendu))

  it.each(['', 'abc', '12,5,0', '-5', '1e3', null, Number.NaN])('%s → illisible', saisie => expect(lireMontant(saisie)).toBeNull())

  // Deux décimales au plus : « 1.234 » (1 234 € à la portugaise, ou 1,234 ?) n'est pas arrondi à 1,23 € en silence, et
  // « 0,004 » ne devient pas 0 (refusé ensuite par la base, en erreur serveur).
  it.each(['1.234', '0,004', '12,456', 0.004, 12.345])('%s → refusé (plus de deux décimales)', saisie => expect(lireMontant(saisie)).toBeNull())
})

describe('saisie d’une conta', () => {
  const base = { date: '2026-12-03', categorie: 'peage', valeur: '12,45', payePar: 'societe' }

  it('valeur au centime, textes resserrés, vide → null', () => {
    const r = contaSchema.parse({ ...base, fournisseur: '  Brisa \n A1 ', description: '   ', chantierId: '', membreId: '' })
    expect(r).toMatchObject({ valeur: 12.45, fournisseur: 'Brisa A1', description: null, chantierId: null, membreId: null })
  })

  it.each([
    ['valeur nulle', { valeur: '0' }], ['valeur négative', { valeur: -3 }], ['31 février', { date: '2026-02-31' }],
    ['moins d’un centime', { valeur: '0,004' }], ['milliers ambigus', { valeur: '1.234' }],
    ['catégorie inconnue', { categorie: 'bebidas' }], ['payeur inconnu', { payePar: 'cliente' }],
    ['obra qui n’est pas un uuid', { chantierId: '../x' }], ['fournisseur trop long', { fournisseur: 'x'.repeat(121) }],
    ['trop élevée', { valeur: '100000000' }], ['case NIF illisible', { nifEmpresa: 'oui' }],
  ])('refuse : %s', (_, champs) => expect(contaSchema.safeParse({ ...base, ...champs }).success).toBe(false))

  it('case « Fatura com o NIF da empresa » : absente, vide ou « true » → avec NIF ; « false » → sans', () => {
    expect(contaSchema.parse(base).nifEmpresa).toBe(true)
    expect(contaSchema.parse({ ...base, nifEmpresa: '' }).nifEmpresa).toBe(true)
    expect(contaSchema.parse({ ...base, nifEmpresa: 'true' }).nifEmpresa).toBe(true)
    expect(contaSchema.parse({ ...base, nifEmpresa: true }).nifEmpresa).toBe(true)
    expect(contaSchema.parse({ ...base, nifEmpresa: 'false' }).nifEmpresa).toBe(false)
    expect(contaSchema.parse({ ...base, nifEmpresa: false }).nifEmpresa).toBe(false)
  })
})

describe('dates et mois', () => {
  it('dates réelles, depuis 2000', () => {
    expect(dateValide('2028-02-29')).toBe(true)
    expect(dateValide('2026-02-29')).toBe(false)
    expect(dateValide('1999-12-31')).toBe(false)
    expect(dateValide('2026-12-3')).toBe(false)
  })

  it('au plus tard : demain en UTC (journée déjà commencée ailleurs)', () => {
    expect(dateAuPlusTard(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01')
    expect(dateAuPlusTard(new Date('2026-12-04T00:10:00Z'))).toBe('2026-12-05')
  })

  it('mois : validité, bornes (février bissextile), voisins, nom', () => {
    expect(moisValide('2026-12')).toBe(true)
    expect(moisValide('2026-13')).toBe(false)
    expect(moisValide('1999-01')).toBe(false)
    expect(bornesDuMois('2028-02')).toEqual({ de: '2028-02-01', a: '2028-02-29' })
    expect(bornesDuMois('2026-12')).toEqual({ de: '2026-12-01', a: '2026-12-31' })
    expect(moisVoisin('2026-01', -1)).toBe('2025-12')
    expect(moisVoisin('2026-12', 1)).toBe('2027-01')
    expect(nomDuMois('2026-12', true)).toBe('dezembro de 2026')
    expect(nomDuMois('2026-12', false)).toBe('décembre 2026')
  })
})

describe('stockage', () => {
  it('chemin à plat {société}/{conta}_{fichier}.{ext} (une page de listage pour 100 justificatifs), identifiants contrôlés', () => {
    expect(cheminDuFichier(SOCIETE, CONTA, FICHIER, 'jpg')).toBe(`${SOCIETE}/${CONTA}_${FICHIER}.jpg`)
    expect(() => cheminDuFichier(SOCIETE, '../autre', FICHIER, 'jpg')).toThrow()
    expect(() => cheminDuFichier(SOCIETE, CONTA, FICHIER, 'exe')).toThrow()
  })

  it('un chemin n’est signé ou retiré que s’il est rangé sous cette société et cette conta', () => {
    const chemin = cheminDuFichier(SOCIETE, CONTA, FICHIER, 'pdf')
    expect(cheminDeLaConta(chemin, SOCIETE, CONTA)).toBe(true)
    expect(cheminDeLaConta(chemin, FICHE, CONTA)).toBe(false)
    expect(cheminDeLaConta(chemin, SOCIETE, FICHE)).toBe(false)
    expect(cheminDeLaConta(`${SOCIETE}/../${CONTA}_${FICHIER}.pdf`, SOCIETE, CONTA)).toBe(false)
    expect(cheminDeLaConta(`${SOCIETE}/${CONTA}_${FICHIER}.html`, SOCIETE, CONTA)).toBe(false)
    expect(cheminDeLaConta(`${SOCIETE}/${CONTA}/${FICHIER}.pdf`, SOCIETE, CONTA)).toBe(false)
    expect(cheminDeLaConta(`${SOCIETE}/${CONTA}_${FICHIER}_${FICHIER}.pdf`, SOCIETE, CONTA)).toBe(false)
  })

  it('ce que reçoit l’écran : ni chemin ni société ; catégorie inconnue rangée en « autre »', () => {
    const ligne: LigneConta = {
      id: CONTA, owner_id: SOCIETE, auteur_id: SOCIETE, membre_id: null, nom_employe: 'Gerência', date_depense: '2026-12-03',
      categorie: 'bebidas', valeur: '12.40', fournisseur: null, description: null, chantier_id: null, paye_par: 'societe',
      rembourse_le: null, created_at: '2026-12-03T10:00:00Z',
    }
    const ecran = contaPourEcran(ligne, {
      fichiers: [{ id: FICHIER, conta_id: CONTA, owner_id: SOCIETE, chemin: `${SOCIETE}/${CONTA}_${FICHIER}.jpg`, nom_fichier: 'a.jpg', type_mime: 'image/jpeg', taille: 9, created_at: '' }],
      chantierTitre: null, propre: true, modifiable: true, retirable: true,
    })
    expect(ecran).toMatchObject({ categorie: 'autre', valeur: 12.4 })
    expect(JSON.stringify(ecran)).not.toContain(SOCIETE)
    // Ligne d'avant la migration 20261206c (sans la colonne) : avec NIF ; false seulement s'il est dit.
    expect(ecran.nifEmpresa).toBe(true)
    const options = { fichiers: [], chantierTitre: null, propre: true, modifiable: true, retirable: true }
    expect(contaPourEcran({ ...ligne, nif_empresa: null }, options).nifEmpresa).toBe(true)
    expect(contaPourEcran({ ...ligne, nif_empresa: false }, options).nifEmpresa).toBe(false)
  })
})

describe('envoi d’une conta en plusieurs requêtes', () => {
  const Mio = 1024 * 1024

  // OpenNext lit tout le corps en mémoire avant la route, formData() et chaque fichier le recopient : un Worker a 128 Mo.
  it('une requête porte un fichier plein au plus (plus les champs)', () => {
    expect(TAILLE_MAX_ENVOI_CONTA).toBe(TAILLE_MAX_FICHIER_CONTA + Mio)
  })

  it.each([
    ['aucun justificatif', [], 0],
    ['un fichier plein', [10 * Mio], 1],
    ['trois photos réduites', [600_000, 800_000, 700_000], 3],
    ['deux PDF de 6 Mio : le second part ensuite', [6 * Mio, 6 * Mio], 1],
    ['le total s’arrête au premier qui déborde, même si un suivant tiendrait', [4 * Mio, 4 * Mio, 3 * Mio, 1000], 2],
  ])('%s', (_, tailles, attendu) => {
    expect(premierEnvoiConta(tailles)).toBe(attendu)
  })
})

describe('obras proposées', () => {
  it('ni terminées ni annulées', () => {
    expect(['En attente', 'En cours', null, undefined].map(estChantierOuvert)).toEqual([true, true, true, true])
    expect(['Terminé', 'Annulé'].map(estChantierOuvert)).toEqual([false, false])
  })
})

describe('résumé du mois', () => {
  it('total, par catégorie, à rembourser, par personne (fiche ou nom), sans justificatif ; au centime', () => {
    const contas = [
      conta({ valeur: 0.1 }),
      conta({ valeur: 0.2, categorie: 'carburant', payePar: 'employe' }),
      conta({ valeur: 30, categorie: 'carburant', payePar: 'employe', rembourseLe: '2026-12-04' }),
      conta({ valeur: 5, categorie: 'repas', membreId: null, nomEmploye: 'Gerência', fichiers: [] }),
      conta({ valeur: 7, categorie: 'repas', membreId: null, nomEmploye: ' gerência ', payePar: 'employe' }),
    ]
    const r = resumeDesContas(contas)
    expect(r).toMatchObject({ total: 42.3, nombre: 5, aRembourser: 7.2, sansJustificatif: 1, sansNif: 0 })
    expect(resumeDesContas([...contas, conta({ nifEmpresa: false }), conta({ nifEmpresa: false, fichiers: [] })]))
      .toMatchObject({ nombre: 7, sansJustificatif: 2, sansNif: 2 })
    expect(r.parCategorie).toEqual([
      { categorie: 'carburant', total: 30.2, nombre: 2 }, { categorie: 'repas', total: 12, nombre: 2 }, { categorie: 'peage', total: 0.1, nombre: 1 },
    ])
    expect(r.parEmploye).toEqual([
      { cle: `m:${FICHE}`, nom: 'João Silva', total: 30.3, aRembourser: 0.2, nombre: 3 },
      { cle: 'n:gerência', nom: 'Gerência', total: 12, aRembourser: 7, nombre: 2 },
    ])
  })

  it('douze mois de l’année demandée', () => {
    const totaux = totauxParMois([conta({ date: '2026-01-31', valeur: 1.1 }), conta({ date: '2026-01-02', valeur: 2.2 }), conta({ date: '2025-01-02', valeur: 9 })], 2026)
    expect(totaux).toEqual([3.3, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
  })

  it('filtres combinés : catégorie, personne, à rembourser, sans justificatif', () => {
    const a = conta({ categorie: 'carburant', payePar: 'employe' })
    const b = conta({ categorie: 'carburant', fichiers: [] })
    const c = conta({ categorie: 'repas', membreId: null, nomEmploye: 'Rui', payePar: 'employe', fichiers: [] })
    const toutes = [a, b, c]
    expect(filtrerContas(toutes, FILTRES_VIDES)).toEqual(toutes)
    expect(filtrerContas(toutes, { ...FILTRES_VIDES, categorie: 'carburant' })).toEqual([a, b])
    expect(filtrerContas(toutes, { ...FILTRES_VIDES, employe: cleEmploye(c) })).toEqual([c])
    expect(filtrerContas(toutes, { ...FILTRES_VIDES, aRembourserSeulement: true, sansJustificatifSeulement: true })).toEqual([c])
    const d = conta({ categorie: 'carburant', nifEmpresa: false })
    expect(filtrerContas([...toutes, d], { ...FILTRES_VIDES, sansNifSeulement: true })).toEqual([d])
    expect(filtrerContas([...toutes, d], { ...FILTRES_VIDES, sansNifSeulement: true, sansJustificatifSeulement: true })).toEqual([])
  })

  it('par jour : du plus récent au plus ancien, total de chaque jour', () => {
    const jours = contasParJour([conta({ date: '2026-12-01', valeur: 1 }), conta({ date: '2026-12-03', valeur: 2 }), conta({ date: '2026-12-03', valeur: 0.5 })])
    expect(jours.map(j => [j.date, j.total, j.contas.length])).toEqual([['2026-12-03', 2.5, 2], ['2026-12-01', 1, 1]])
  })
})

describe('export pour le comptable', () => {
  it('CSV : BOM, point-virgule, virgule décimale, du plus ancien au plus récent, CRLF', () => {
    const csv = csvDesContas([
      conta({ date: '2026-12-03', valeur: 12.4, fournisseur: 'Brisa; A1', chantierTitre: 'Moradia "Gaia"' }),
      conta({ date: '2026-12-01', categorie: 'carburant', valeur: 60, payePar: 'employe', rembourseLe: '2026-12-04' }),
    ], true)
    expect(csv.startsWith('\ufeffData;Categoria;Valor (EUR);')).toBe(true)
    const lignes = csv.split('\r\n')
    expect(lignes).toHaveLength(4)
    expect(lignes[1]).toBe('"2026-12-01";"Combustível";"60,00";"";"";"João Silva";"Colaborador";"2026-12-04";"";"1";"Sim"')
    expect(lignes[2]).toBe('"2026-12-03";"Portagens";"12,40";"Brisa; A1";"Moradia ""Gaia""";"João Silva";"Empresa";"";"";"1";"Sim"')
    expect(lignes[3]).toBe('')
  })

  it('CSV : dernière colonne, la fatura porte-t-elle le NIF (ou le nom) de la société', () => {
    expect(csvDesContas([conta()], true).split('\r\n')[0].endsWith(';Fatura com NIF da empresa')).toBe(true)
    expect(csvDesContas([conta({ nifEmpresa: false })], true).split('\r\n')[1].endsWith(';"Não"')).toBe(true)
    expect(csvDesContas([conta({ nifEmpresa: false })], false).split('\r\n')[0].endsWith(';Facture au nom de la société')).toBe(true)
    expect(csvDesContas([conta({ nifEmpresa: false })], false).split('\r\n')[1].endsWith(';"Non"')).toBe(true)
  })

  it('une saisie qui commence par =, +, - ou @ ne devient pas une formule dans le tableur', () => {
    const csv = csvDesContas([conta({ fournisseur: '=HYPERLINK("http://x","y")', description: '@SOMA(A1)' })], false)
    expect(csv).toContain('"\'=HYPERLINK(""http://x"",""y"")"')
    expect(csv).toContain('"\'@SOMA(A1)"')
  })

  it('noms de l’archive : date, catégorie sans accent, montant, rang', () => {
    expect(nomDansArchiveConta({ date: '2026-12-03', categorie: 'peage', valeur: 12.4 }, 1, 'jpg', true)).toBe('2026-12-03_portagens_12,40_1.jpg')
    expect(nomDansArchiveConta({ date: '2026-12-03', categorie: 'entretien_vehicule', valeur: 100 }, 2, 'pdf', false))
      .toBe('2026-12-03_entretien-des-vehicules_100,00_2.pdf')
  })
})
