// Règles du préremplissage des devis et factures (lib/devis-prerempli.ts), décidées le 09/12/2026 (« fais au mieux » de
// Frédéric, suites de la PR #976) : ligne préparée par Fixy, ordre de mission, export de Matériaux, fiche client,
// adresse sur une ligne.
import { describe, expect, it } from 'vitest'
import {
  decouperAdresse,
  lignePreremplie,
  lignesDemandeesAFixy,
  libellePrixCatalogue,
  lignesInitialesArtisan,
  ligneAuTaux,
  montantEstUnTotal,
  montantPositif,
  prerempliDepuisClient,
  preremplissageSociete,
  prestationDeMemeNom,
  prestationNommee,
  prestationPourMotif,
  prixUniqueDuCatalogue,
  uniteDuCatalogue,
} from '@/lib/devis-prerempli'
import { UNITE_VALUES } from '@/lib/devis-types'
import { materiauxDuTicket } from '@/lib/btp/ticket-scanne'

// Prestations telles que les écrans du catalogue les enregistrent (hooks/dashboard/useServices.ts) : prix minimum dans
// price_ht, maximum dans price_ttc, et l'étiquette [unit|min|max] de la description.
const PRIX_UNIQUE = { name: 'Débouchage', description: 'Évier ou WC [unit:forfait|min:120|max:120] [scope:mo]', price_ht: 120, price_ttc: 120 }
const FOURCHETTE = { name: 'Élagage d’arbres', description: '[unit:forfait|min:150|max:600] [scope:mo]', price_ht: 150, price_ttc: 600 }

describe('montantPositif', () => {
  it.each<[unknown, number]>([
    [850, 850], ['850', 850], ['850,50', 850.5], ['1 250,50 €', 1250.5], [0, 0], [-12, 0], ['douze', 0],
    [undefined, 0], [null, 0], [Number.NaN, 0],
    // Séparateurs de milliers : « 1.250 » valait 1,25 et « 1.250,50 » rien (09/12/2026).
    ['1.250', 1250], ['1.250,50', 1250.5], ['1,250.50', 1250.5], ['1.250.000', 1250000], ['12.50', 12.5],
    ['0,125', 0.125], ['850.00 €', 850], ['1.2.3', 0], ['-1.250', 0],
  ])('%j → %d', (valeur, attendu) => {
    expect(montantPositif(valeur)).toBe(attendu)
  })
})

describe('prixUniqueDuCatalogue (le catalogue enregistre une fourchette, pas un HT et un TTC)', () => {
  it.each<[string, Record<string, unknown> | null, number]>([
    ['prix unique (minimum = maximum)', PRIX_UNIQUE, 120],
    ['vraie fourchette : prix à fixer', FOURCHETTE, 0],
    ['un seul des deux prix saisi', { description: '[unit:m2|min:25|max:0]', price_ht: 25, price_ttc: 0 }, 25],
    ['« sur devis » (aucun prix)', { description: '[unit:forfait|min:0|max:0]', price_ht: 0, price_ttc: 0 }, 0],
    ['sans étiquette : les deux colonnes, comme le catalogue les affiche (100 – 120 €)', { price_ht: 100, price_ttc: 120 }, 0],
    ['aucune prestation', null, 0],
  ])('%s', (_cas, prestation, attendu) => {
    expect(prixUniqueDuCatalogue(prestation)).toBe(attendu)
  })
})

describe('uniteDuCatalogue (rendez-vous et ordre de mission : unité telle que les formulaires l’écrivent)', () => {
  const prestation = (unite: string) => ({ description: `Façade [unit:${unite}|min:25|max:40]`, price_ht: 25, price_ttc: 40 })

  it.each([
    ['m²', 'm2'], ['m³', 'm3'], ['heure', 'h'], ['jour', 'j'], ['semaine', 'sem'], ['tonne', 't'], ['forfait', 'f'], ['unite', 'u'],
    ['arbre', 'u'],
  ])('« %s » → « %s »', (unite, attendue) => {
    expect(uniteDuCatalogue(prestation(unite))).toBe(attendue)
  })

  // Hors de la liste, le formulaire de la société BTP montre sa première unité, « m² » (23/12/2026).
  it.each(['m2', 'ml', 'm', 'm3', 'u', 'pce', 'ens', 'lot', 'pt', 'kg', 't', 'L', 'sac', 'rl', 'palette', 'benne', 'camion', 'h'])('« %s » : déjà celle de la liste', (unite) => {
    expect(uniteDuCatalogue(prestation(unite))).toBe(unite)
    expect(UNITE_VALUES).toContain(unite)
  })

  it('sans fourchette : ancienne étiquette de la description, sinon le forfait', () => {
    expect(['Façade [m²]', 'Dépannage [heure]', 'Pose [unité]', 'Pose', null].map((description) => uniteDuCatalogue({ description })))
      .toEqual(['m2', 'h', 'u', 'f', 'f'])
  })
})

// Règle étendue le 18/12/2026 (« fait au mieux » de Frédéric) aux menus des deux formulaires et à Fixy : ils montrent
// le prix que la ligne reprend, sinon la fourchette à chiffrer (le minimum était montré comme le prix).
describe('montantEstUnTotal (demande d’un client reprise en devis : forfait, ou unité de la prestation)', () => {
  const prestation = (unite: string, colonnes = { price_ht: 25, price_ttc: 40 }) => ({ description: `[unit:${unite}|min:25|max:40]`, ...colonnes })
  const demande = (price_ttc: number, notes = '') => ({ client_id: 'client-1', price_ttc, notes })

  it.each([
    ['surface : dix fois le prix', 'm2', demande(400), true],
    ['prix d’une unité', 'm2', demande(40), false],
    ['sans montant', 'm2', demande(0), false],
    ['rendez-vous du pro, sans compte client', 'm2', { price_ttc: 400 }, false],
    ['temps passé, tarif changé depuis', 'heure', demande(60, 'Services: Dépannage. Client: Marie Exemple | Fuite, urgent'), false],
    ['temps passé d’une société BTP (« h »), tarif changé depuis', 'h', demande(60, 'Serviços: Demolição. Client: Marie Exemple |'), false],
    ['temps passé d’une société BTP (« jour »), tarif changé depuis', 'jour', demande(60, 'Serviços: Demolição. Client: Marie Exemple |'), false],
    ['temps passé d’une société BTP (« semaine »), tarif changé depuis', 'semaine', demande(60, 'Serviços: Demolição. Client: Marie Exemple |'), false],
    ['temps passé, panier de plusieurs prestations', 'heure', demande(160, 'Services: Dépannage, Tonte. Client: Marie Exemple |'), true],
    ['temps passé, panier de plusieurs prestations sous /pt', 'h', demande(160, 'Serviços: Relva (12.5 m²), Canalização. Client: Marie Exemple |'), true],
  ])('%s', (_cas, unite, rendezVous, total) => {
    expect(montantEstUnTotal(rendezVous, prestation(unite))).toBe(total)
  })

  // Fixy changeait les colonnes de prix sans l'étiquette, que la fiche publique affiche (avant le 18/12/2026).
  it('le prix montré au client est celui de l’étiquette, pas des colonnes', () => {
    expect(montantEstUnTotal(demande(40), prestation('unite', { price_ht: 20, price_ttc: 30 }))).toBe(false)
  })
})

describe('libellePrixCatalogue (prix montré par les menus des formulaires et par Fixy)', () => {
  const euros = (montant: number) => `${montant} €`
  it.each<[string, Record<string, unknown> | null, string | null]>([
    ['prix unique : ce prix, celui que la ligne reprend', PRIX_UNIQUE, '120 €'],
    ['vraie fourchette : les deux bornes, prix à chiffrer', FOURCHETTE, '150 € – 600 €'],
    ['minimum seul : ce prix', { description: '[unit:m2|min:25|max:0]', price_ht: 25, price_ttc: 0 }, '25 €'],
    ['maximum seul : ce prix', { description: '[unit:forfait|min:0|max:120]', price_ht: 0, price_ttc: 120 }, '120 €'],
    ['« sur devis » : aucun prix', { description: '[unit:forfait|min:0|max:0]', price_ht: 0, price_ttc: 0 }, null],
    // Colonnes changées sans l'étiquette (ancien outil update_service de Fixy) : l'écran Prestations affiche l'étiquette.
    ['colonnes différentes de l’étiquette : l’étiquette', { description: '[unit:forfait|min:90|max:90]', price_ht: 66.67, price_ttc: 80 }, '90 €'],
    ['aucune prestation', null, null],
  ])('%s', (_cas, prestation, attendu) => {
    expect(libellePrixCatalogue(prestation, euros)).toBe(attendu)
  })
})

describe('lignePreremplie', () => {
  it('montant TTC : prix HT au taux de la ligne, prix TTC gardé', () => {
    expect(lignePreremplie({ id: 7, description: 'Élagage', tauxTva: 20, montantTtc: 850 })).toEqual({
      id: 7, description: 'Élagage', qty: 1, unit: 'u', priceHT: 708.33, tvaRate: 20, totalHT: 708.33, prixTtc: 850,
    })
  })

  it('prix unique du catalogue : ce prix, le même avec ou sans TVA', () => {
    expect(lignePreremplie({ id: 1, description: 'Débouchage', tauxTva: 20, unite: 'forfait', prestation: PRIX_UNIQUE })).toEqual({
      id: 1, description: 'Débouchage', qty: 1, unit: 'forfait', priceHT: 120, tvaRate: 20, totalHT: 120, memePrixSansTva: true,
    })
  })

  it('fourchette du catalogue : aucun prix (le minimum avec la TVA, le maximum sans, étaient pris)', () => {
    expect(lignePreremplie({ id: 1, description: 'Élagage d’arbres', tauxTva: 20, prestation: FOURCHETTE }))
      .toMatchObject({ priceHT: 0, totalHT: 0, memePrixSansTva: true })
  })

  it('aucun prix : ligne à 0 (l’artisan sans TVA la reçoit à 0 %)', () => {
    const ligne = lignePreremplie({ id: 1, description: 'Fuite en toiture', tauxTva: 23 })
    expect(ligne).toEqual({ id: 1, description: 'Fuite en toiture', qty: 1, unit: 'u', priceHT: 0, tvaRate: 23, totalHT: 0, memePrixSansTva: true })
    expect(lignesInitialesArtisan([ligne], false).lignes).toEqual([{ id: 1, description: 'Fuite en toiture', qty: 1, unit: 'u', priceHT: 0, tvaRate: 0, totalHT: 0 }])
  })

  it('quantité (export de Matériaux) : total HT de la ligne, prix TTC d’une unité', () => {
    expect(lignePreremplie({ id: 2, description: 'Válvula', tauxTva: 23, quantite: 2, montantTtc: 15 * 1.15 })).toEqual({
      id: 2, description: 'Válvula', qty: 2, unit: 'u', priceHT: 14.02, tvaRate: 23, totalHT: 28.04, prixTtc: 17.25,
    })
  })
})

describe('lignesDemandeesAFixy', () => {
  it('montant dicté : il prime sur le prix du catalogue', () => {
    const [ligne] = lignesDemandeesAFixy({ id: 1, tauxTva: 20, montant: 120, prestation: FOURCHETTE, intituleParDefaut: 'Prestation' })!
    expect(ligne).toMatchObject({ description: 'Élagage d’arbres', priceHT: 100, prixTtc: 120 })
  })

  it('prestation du catalogue sans montant : son prix unique, sans repère TTC', () => {
    const [ligne] = lignesDemandeesAFixy({ id: 1, tauxTva: 20, prestation: PRIX_UNIQUE, intituleParDefaut: 'Prestation' })!
    expect(ligne).toMatchObject({ description: 'Débouchage', priceHT: 120, memePrixSansTva: true })
    expect(ligne).not.toHaveProperty('prixTtc')
  })

  it('intitulé dicté plus précis que le nom du catalogue : gardé ; le même nom : celui du catalogue', () => {
    const plusPrecis = lignesDemandeesAFixy({ id: 1, tauxTva: 20, prestation: PRIX_UNIQUE, intitule: 'Débouchage de l’évier', intituleParDefaut: 'Prestation' })!
    expect(plusPrecis[0]).toMatchObject({ description: 'Débouchage de l’évier', priceHT: 120 })
    const memeNom = lignesDemandeesAFixy({ id: 1, tauxTva: 20, prestation: PRIX_UNIQUE, intitule: 'debouchage', intituleParDefaut: 'Prestation' })!
    expect(memeNom[0]).toMatchObject({ description: 'Débouchage' })
  })

  it('prestation dictée hors catalogue, sans montant : ligne à son intitulé, prix à saisir', () => {
    const [ligne] = lignesDemandeesAFixy({ id: 1, tauxTva: 23, intitule: ' Limpeza de telhado ', intituleParDefaut: 'Serviço' })!
    expect(ligne).toMatchObject({ description: 'Limpeza de telhado', priceHT: 0, tvaRate: 23 })
  })

  it('montant seul : intitulé par défaut', () => {
    expect(lignesDemandeesAFixy({ id: 1, tauxTva: 23, montant: '123', intituleParDefaut: 'Serviço' })![0])
      .toMatchObject({ description: 'Serviço', priceHT: 100, tvaRate: 23, prixTtc: 123 })
  })

  it('ni montant, ni prestation, ni intitulé : aucune ligne', () => {
    expect(lignesDemandeesAFixy({ id: 1, tauxTva: 20, montant: 0, intitule: '  ', intituleParDefaut: 'Prestation' })).toBeUndefined()
  })
})

describe('preremplissageSociete (société BTP : TVA toujours appliquée, au taux de ses documents)', () => {
  it('ligne au montant TTC préparée à un autre taux : recalculée depuis ce montant, repère retiré', () => {
    const donnees = { docType: 'devis', lines: [lignePreremplie({ id: 1, description: 'Pintura', tauxTva: 20, montantTtc: 123 })] }
    expect(preremplissageSociete(donnees, 23)).toEqual({
      docType: 'devis',
      lines: [{ id: 1, description: 'Pintura', qty: 1, unit: 'u', priceHT: 100, tvaRate: 23, totalHT: 100 }],
    })
  })

  it('prix du catalogue préparé à un autre taux : prix HT gardé, taux de la société (il était recalculé : 120 ÷ 1,23)', () => {
    const ligne = lignePreremplie({ id: 1, description: 'Débouchage', tauxTva: 20, prestation: PRIX_UNIQUE })
    expect(preremplissageSociete({ lines: [ligne] }, 23).lines).toEqual([
      { id: 1, description: 'Débouchage', qty: 1, unit: 'u', priceHT: 120, tvaRate: 23, totalHT: 120 },
    ])
  })

  it('ligne déjà au bon taux : seul le repère part', () => {
    const ligne = lignePreremplie({ id: 1, description: 'Débouchage', tauxTva: 20, prestation: PRIX_UNIQUE })
    expect(preremplissageSociete({ lines: [ligne] }, 20).lines).toEqual([
      { id: 1, description: 'Débouchage', qty: 1, unit: 'u', priceHT: 120, tvaRate: 20, totalHT: 120 },
    ])
  })

  it('matériaux d’un ticket de caisse : taux de la société, prix montré au scan gardé, lignes de prestation intactes', () => {
    const lines = [{ id: 1, description: 'Pose', qty: 1, unit: 'h', priceHT: 40, tvaRate: 10, totalHT: 40 }]
    const materialLines = materiauxDuTicket([{ description: 'Ciment', qty: 3, unit: 'sac', priceHT: 11.5 }], 20)
    expect(preremplissageSociete({ docType: 'devis', lines, materialLines }, 23)).toEqual({
      docType: 'devis', lines, materialLines: [{ id: 1, description: 'Ciment', qty: 3, unit: 'sac', priceHT: 11.5, tvaRate: 23, totalHT: 34.5 }],
    })
  })

  it('sans ligne préremplie : document rendu tel quel', () => {
    const donnees = { docType: 'devis', lines: [{ id: 1, description: 'A', qty: 2, unit: 'u', priceHT: 10, tvaRate: 10, totalHT: 20 }] }
    expect(preremplissageSociete(donnees, 23)).toBe(donnees)
    const sansLignes = { clientName: 'Jean Dupont' }
    expect(preremplissageSociete(sansLignes, 23)).toBe(sansLignes)
  })
})

describe('lignesInitialesArtisan et ligneAuTaux (formulaire de l’artisan)', () => {
  const LIGNE_FIXY = lignePreremplie({ id: 3, description: 'Élagage', tauxTva: 20, montantTtc: 850 })
  const LIGNE_CATALOGUE = lignePreremplie({ id: 5, description: 'Débouchage', tauxTva: 20, prestation: PRIX_UNIQUE })
  const LIGNE_SAISIE = { id: 4, description: 'Déplacement', qty: 1, unit: 'u', priceHT: 50, tvaRate: 20, totalHT: 50 }

  it('document avec TVA : prix HT gardé, prix TTC rangé à part, repères retirés', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY, LIGNE_CATALOGUE, LIGNE_SAISIE], true)
    expect(lignes).toEqual([
      { id: 3, description: 'Élagage', qty: 1, unit: 'u', priceHT: 708.33, tvaRate: 20, totalHT: 708.33 },
      { id: 5, description: 'Débouchage', qty: 1, unit: 'u', priceHT: 120, tvaRate: 20, totalHT: 120 },
      LIGNE_SAISIE,
    ])
    expect([...prixTtc]).toEqual([[3, { ttc: 850, ht: 708.33 }]])
  })

  it('document sans TVA (franchise) : prix TTC à 0 %, prix du catalogue gardé à 0 %', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY, LIGNE_CATALOGUE, LIGNE_SAISIE], false)
    expect(lignes).toEqual([
      { id: 3, description: 'Élagage', qty: 1, unit: 'u', priceHT: 850, tvaRate: 0, totalHT: 850 },
      { id: 5, description: 'Débouchage', qty: 1, unit: 'u', priceHT: 120, tvaRate: 0, totalHT: 120 },
      LIGNE_SAISIE,
    ])
    // Prix gardés aussi, pour la TVA activée ensuite.
    expect([...prixTtc]).toEqual([[3, { ttc: 850, ht: 708.33 }]])
  })

  it('export de Matériaux sur /pt, document sans IVA : ce que paie le client, pour chaque unité', () => {
    const ligne = lignePreremplie({ id: 2, description: 'Válvula', tauxTva: 23, quantite: 2, montantTtc: 17.25 })
    expect(lignesInitialesArtisan([ligne], false).lignes).toEqual([
      { id: 2, description: 'Válvula', qty: 2, unit: 'u', priceHT: 17.25, tvaRate: 0, totalHT: 34.5 },
    ])
  })

  it('pas de lignes : rien', () => {
    expect(lignesInitialesArtisan(undefined, true).lignes).toBeUndefined()
  })

  it('passage en franchise après la lecture de la fiche : prix TTC repris sur la ligne intacte, 0 % partout', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY, LIGNE_CATALOGUE, LIGNE_SAISIE], true)
    expect(lignes!.map((ligne) => ligneAuTaux(ligne, 0, prixTtc))).toEqual([
      { id: 3, description: 'Élagage', qty: 1, unit: 'u', priceHT: 850, tvaRate: 0, totalHT: 850 },
      { id: 5, description: 'Débouchage', qty: 1, unit: 'u', priceHT: 120, tvaRate: 0, totalHT: 120 },
      { ...LIGNE_SAISIE, tvaRate: 0 },
    ])
  })

  it('ligne déjà retouchée par l’artisan : son prix reste le sien', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY], true)
    const retouchee = { ...lignes![0], priceHT: 600, totalHT: 600 }
    expect(ligneAuTaux(retouchee, 0, prixTtc)).toEqual({ ...retouchee, tvaRate: 0 })
  })

  // TVA activée sur une demande à 850 € TTC : 850 € devenaient le prix hors taxe, 1 020 € pour le client (23/12/2026).
  it('TVA activée ensuite : le prix HT qui laisse au client le montant annoncé ; une ligne retouchée garde le sien', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY, LIGNE_CATALOGUE], false)
    expect(lignes!.map((ligne) => ligneAuTaux(ligne, 20, prixTtc))).toEqual([
      { id: 3, description: 'Élagage', qty: 1, unit: 'u', priceHT: 708.33, tvaRate: 20, totalHT: 708.33 },
      { id: 5, description: 'Débouchage', qty: 1, unit: 'u', priceHT: 120, tvaRate: 20, totalHT: 120 },
    ])
    const retouchee = { ...lignes![0], priceHT: 900, totalHT: 900 }
    expect(ligneAuTaux(retouchee, 20, prixTtc)).toEqual({ ...retouchee, tvaRate: 20 })
    // Et retour : le client paie toujours 850 €.
    expect(ligneAuTaux(ligneAuTaux(lignes![0], 20, prixTtc), 0, prixTtc)).toEqual(lignes![0])
  })
})

describe('prestationDeMemeNom (Fixy : la prestation dictée prend le prix du catalogue sous son nom exact)', () => {
  const CATALOGUE = [
    { name: 'Limpeza de telhados', price_ht: 1 },
    { name: 'Deslocação', price_ht: 2 },
    { name: 'Limpeza de telhados', price_ht: 3 },
  ]

  it('même nom, casse, accents et ponctuation ignorés : la prestation, la première de ce nom', () => {
    expect(prestationDeMemeNom('LIMPEZA DE TELHADOS.', CATALOGUE)?.price_ht).toBe(1)
    expect(prestationDeMemeNom('deslocacao', CATALOGUE)?.price_ht).toBe(2)
  })

  it('nom seulement contenu dans la prestation dictée : aucune (son prix allait à toute la ligne)', () => {
    expect(prestationDeMemeNom('Limpeza de telhados e caleiras', CATALOGUE)).toBeNull()
    expect(prestationDeMemeNom('Reparação de telhado com deslocação', CATALOGUE)).toBeNull()
  })

  it('un mot commun, ou texte vide : aucune', () => {
    expect(prestationDeMemeNom('Limpeza de caleiras', CATALOGUE)).toBeNull()
    expect(prestationDeMemeNom(' — ', CATALOGUE)).toBeNull()
  })
})

describe('prestationNommee (ordre de mission : nom entier d’une prestation dans le motif)', () => {
  const CATALOGUE = [
    { name: 'Limpeza de telhados', price_ht: 1 },
    { name: 'Limpeza de fachadas', price_ht: 2 },
    { name: 'Telhados', price_ht: 3 },
  ]

  it('un mot commun ne suffit pas (« Limpeza de caleiras » prenait « Limpeza de telhados »)', () => {
    expect(prestationNommee('Limpeza de caleiras', CATALOGUE)).toBeNull()
  })

  it('nom entier, casse et accents ignorés : le plus long l’emporte', () => {
    expect(prestationNommee('LIMPEZA DE TELHADOS e caleiras', CATALOGUE)?.price_ht).toBe(1)
  })

  it('texte vide : aucune', () => {
    expect(prestationNommee('', CATALOGUE)).toBeNull()
  })
})

describe('prestationPourMotif (ordre de mission → devis)', () => {
  const CATALOGUE = [
    { name: 'Composite façade', price_ht: 1 },
    { name: 'Recherche de fuite', price_ht: 2 },
    { name: 'Réparation de toiture', price_ht: 3 },
    { name: 'Fuite', price_ht: 4 },
  ]

  it('motif vide : aucune prestation (l’ancienne règle prenait la première)', () => {
    expect(prestationPourMotif('', CATALOGUE)).toBeNull()
    expect(prestationPourMotif('  —  ', CATALOGUE)).toBeNull()
  })

  it('nom entier dans le motif : le plus long l’emporte', () => {
    expect(prestationPourMotif('Recherche de fuite au 3e étage', CATALOGUE)?.price_ht).toBe(2)
  })

  it('mots en commun, accents et pluriel ignorés : la prestation qui en partage le plus', () => {
    expect(prestationPourMotif('Fuites sur la TOITURE, réparation urgente', CATALOGUE)?.price_ht).toBe(3)
  })

  it('un mot seulement contenu ne suffit plus (« pose » n’est pas « composite »)', () => {
    expect(prestationPourMotif('Pose de carrelage', CATALOGUE)).toBeNull()
  })

  it('aucun mot significatif en commun : aucune prestation', () => {
    expect(prestationPourMotif('Peinture du hall', CATALOGUE)).toBeNull()
  })
})

describe('prerempliDepuisClient (fiche client → devis)', () => {
  const CLIENT = {
    name: 'SCI Les Pins', email: 'contact@exemple.fr', phone: '04 00 00 00 00', siret: '12345678900011', type: 'societe',
    mainAddress: '3 rue des Pins, 13008 Marseille', address: 'ancienne adresse',
    firstName: '', lastName: '', street: '3 rue des Pins', floor: '', apartmentNumber: '', postalCode: '13008',
    city: 'Marseille', country: '',
  }

  it('artisan : coordonnées, SIRET, type et adresse principale, comme le choix du client dans le formulaire', () => {
    expect(prerempliDepuisClient(CLIENT, 'artisan')).toEqual({
      clientName: 'SCI Les Pins', clientEmail: 'contact@exemple.fr', clientPhone: '04 00 00 00 00',
      clientSiret: '12345678900011', clientAddress: '3 rue des Pins, 13008 Marseille', clientType: 'societe',
    })
  })

  it('société BTP : type professionnel ou particulier, adresse détaillée ; champs vides omis', () => {
    expect(prerempliDepuisClient(CLIENT, 'pro_societe')).toEqual({
      clientName: 'SCI Les Pins', clientEmail: 'contact@exemple.fr', clientPhone: '04 00 00 00 00',
      clientSiret: '12345678900011', clientAddress: '3 rue des Pins, 13008 Marseille', clientType: 'professionnel',
      clientStreet: '3 rue des Pins', clientPostalCode: '13008', clientCity: 'Marseille',
    })
    expect(prerempliDepuisClient({ name: 'Ana Silva', firstName: 'Ana', lastName: 'Silva', address: 'Rua A, 4700-001 Braga', country: 'Portugal' }, 'pro_societe'))
      .toEqual({
        clientName: 'Ana Silva', clientAddress: 'Rua A, 4700-001 Braga', clientType: 'particulier',
        clientFirstName: 'Ana', clientLastName: 'Silva', clientCountry: 'Portugal',
      })
  })
})

describe('decouperAdresse (champs détaillés du formulaire BTP)', () => {
  const adresse = (rue: string, codePostal = '', ville = '', pays = '') => ({ rue, codePostal, ville, pays })

  // Sans pays écrit, celui du code postal : « 4700-123 », Portugal ; cinq chiffres, France (le code seul ne la distingue
  // pas de l'Espagne). Celui de la société était ajouté : « 12 rue de la Paix, 69002 Lyon, Portugal » (seconde relecture
  // du 09/12/2026).
  it.each<[string, ReturnType<typeof adresse>]>([
    ['12 rue de la Paix, 69002 Lyon', adresse('12 rue de la Paix', '69002', 'Lyon', 'France')],
    ['12 rue de la Paix 69002 Lyon', adresse('12 rue de la Paix', '69002', 'Lyon', 'France')],
    ['Rua das Flores 12, 4700-123 Braga, Portugal', adresse('Rua das Flores 12', '4700-123', 'Braga', 'Portugal')],
    ['Rua 25 de Abril 12 - 4700-123  Braga', adresse('Rua 25 de Abril 12', '4700-123', 'Braga', 'Portugal')],
    ['Lot 12345, 13001 Marseille', adresse('Lot 12345', '13001', 'Marseille', 'France')],
    ['13001 Marseille', adresse('', '13001', 'Marseille', 'France')],
    // Ville après une virgule : elle n'était plus une ville mais le pays, que le sélecteur ne propose pas.
    ['Rua X 12, 4900-123, Viana do Castelo', adresse('Rua X 12', '4900-123', 'Viana do Castelo', 'Portugal')],
    // Nom du pays dans une autre langue ou en capitales : la valeur du sélecteur.
    ['12 rue de la Paix, 69002 Lyon, FRANÇA', adresse('12 rue de la Paix', '69002', 'Lyon', 'France')],
    // Pays juste après le code postal, sans ville : il partait dans le champ Ville (seconde relecture du 09/12/2026).
    ['Rua X 12, 4700-123, Portugal', adresse('Rua X 12', '4700-123', '', 'Portugal')],
    ['8 avenue Foch, 75008, France', adresse('8 avenue Foch', '75008', '', 'France')],
    // Espagne, absente du sélecteur jusqu'au 18/12/2026 : toute la ligne restait dans la rue, pays France. Écrite, elle
    // se lit dans chaque langue ; sans pays écrit, cinq chiffres restent la France.
    ['Calle Mayor 1, 28013 Madrid, España', adresse('Calle Mayor 1', '28013', 'Madrid', 'Espagne')],
    ['Calle Mayor 1, 28013 Madrid, Espanha', adresse('Calle Mayor 1', '28013', 'Madrid', 'Espagne')],
    ['Calle Mayor 1, 28013 Madrid, ESPAGNE', adresse('Calle Mayor 1', '28013', 'Madrid', 'Espagne')],
    ['Calle Mayor 1, 28013 Madrid, Spain', adresse('Calle Mayor 1', '28013', 'Madrid', 'Espagne')],
    ['Calle Mayor 1, 28013, España', adresse('Calle Mayor 1', '28013', '', 'Espagne')],
    ['Calle Mayor 1, 28013 Madrid', adresse('Calle Mayor 1', '28013', 'Madrid', 'France')],
  ])('%s', (ligne, attendu) => {
    expect(decouperAdresse(ligne)).toEqual(attendu)
  })

  it.each<[string, string]>([
    ['Résidence Les Pins', ''],
    ['Rua X, 4700-123 Braga, 2.º andar', 'Portugal'],
    ['12 rue de la Paix, 69002 Lyon, Escalier B', 'France'],
    ['8 avenue Foch, 75008 Paris, CS 12345', 'France'],
    // Pays absent du sélecteur (« Autre ») : France (cinq chiffres), que le document omet ; il reste dans la rue.
    ['Hauptstraße 1, 10115 Berlin, Deutschland', 'France'],
    ['', ''],
  ])('sans code postal, ou après la ville autre chose qu’un pays du sélecteur : toute la ligne dans la rue, pays du code postal (%j)', (ligne, pays) => {
    expect(decouperAdresse(ligne)).toEqual(adresse(ligne, '', '', pays))
  })

  it('ligne terminée par un pays du sélecteur, sans code postal : le pays va au champ Pays (il était recomposé deux fois)', () => {
    expect(decouperAdresse('Rua das Flores 12, Braga, Portugal')).toEqual(adresse('Rua das Flores 12, Braga', '', '', 'Portugal'))
    expect(decouperAdresse('Rue de Gand 3, 1000 Bruxelles, Bélgica')).toEqual(adresse('Rue de Gand 3, 1000 Bruxelles', '', '', 'Belgique'))
    expect(decouperAdresse('Calle Mayor 1, Madrid, Espanha')).toEqual(adresse('Calle Mayor 1, Madrid', '', '', 'Espagne'))
  })

  it.each(['Portugal', ' portugal ', 'France'])('le pays seul n’est pas une adresse : rue vide (%j)', (ligne) => {
    expect(decouperAdresse(ligne)).toEqual(adresse('', '', '', ligne.trim().replace('portugal', 'Portugal')))
  })

  it.each(['España', 'Espanha', 'Espagne', 'Spain'])('l’Espagne seule, dans chaque langue : rue vide, pays Espagne (%j)', (ligne) => {
    expect(decouperAdresse(ligne)).toEqual(adresse('', '', '', 'Espagne'))
  })

  // « Autre » écrit dans l'adresse d'une fiche client (lib/base-clients.ts la compose avec la valeur
  // du sélecteur) : il restait dans la rue et s'imprimait (relecture adverse du 18/12/2026). Il va au champ Pays, que
  // l'adresse composée n'écrit pas. Un pays inconnu n'est jamais lu « Autre » (Deutschland, plus haut).
  it.each<[string, ReturnType<typeof adresse>]>([
    ['Hauptstraße 1, 10115 Berlin, Autre', adresse('Hauptstraße 1', '10115', 'Berlin', 'Autre')],
    ['Hauptstraße 1, 10115, Autre', adresse('Hauptstraße 1', '10115', '', 'Autre')],
    ['Damrak 1, 1012 LG Amsterdam, Autre', adresse('Damrak 1, 1012 LG Amsterdam', '', '', 'Autre')],
    ['Rua X 12, Luanda, Outro', adresse('Rua X 12, Luanda', '', '', 'Autre')],
    ['Autre', adresse('', '', '', 'Autre')],
    ['Outro', adresse('', '', '', 'Autre')],
  ])('« Autre » écrit : au champ Pays, pas dans la rue (%s)', (ligne, attendu) => {
    expect(decouperAdresse(ligne)).toEqual(attendu)
  })

  // Troisième relecture du 09/12/2026. Juste après le code postal, seul le pays de ce code est un pays : un autre nom de
  // pays y est une localité (França, freguesia de Bragança ; Suisse, commune de Moselle), qui disparaissait du document.
  it.each<[string, ReturnType<typeof adresse>]>([
    ['Rua do Castelo 3, 5300-591 França', adresse('Rua do Castelo 3', '5300-591', 'França', 'Portugal')],
    ['1 rue de l’Église, 57340 Suisse', adresse('1 rue de l’Église', '57340', 'Suisse', 'France')],
    ['Rua X 12, 4700-123 Portugal', adresse('Rua X 12', '4700-123', '', 'Portugal')],
    // Cinq chiffres : codes français et espagnols.
    ['Calle Mayor 1, 28013 España', adresse('Calle Mayor 1', '28013', '', 'Espagne')],
  ])('nom de pays juste après le code postal : la ville, sauf un pays du code (%s)', (ligne, attendu) => {
    expect(decouperAdresse(ligne)).toEqual(attendu)
  })

  // Pays du code postal écrit après la ville sans virgule : retiré de la ville, il y était recomposé une seconde fois
  // (« …Braga - Portugal, Portugal »). La France, que l'adresse composée n'écrit pas, reste dans la ville.
  it.each<[string, ReturnType<typeof adresse>]>([
    ['Rua X 12, 4700-123 Braga - Portugal', adresse('Rua X 12', '4700-123', 'Braga', 'Portugal')],
    ['Rua X 12, 4700-123 Braga – Portugal', adresse('Rua X 12', '4700-123', 'Braga', 'Portugal')],
    ['Rua X 12, 4700-123 Braga — Portugal', adresse('Rua X 12', '4700-123', 'Braga', 'Portugal')],
    ['Rua X 12, 4700-123 Braga-Portugal', adresse('Rua X 12', '4700-123', 'Braga', 'Portugal')],
    ['Rua X 12, 4700-123 Braga Portugal', adresse('Rua X 12', '4700-123', 'Braga', 'Portugal')],
    ['Rua X 12, 4700-123 Braga (Portugal)', adresse('Rua X 12', '4700-123', 'Braga', 'Portugal')],
    ['Rua X 12, 4400-123 Vila Nova de Gaia', adresse('Rua X 12', '4400-123', 'Vila Nova de Gaia', 'Portugal')],
    ['2 rue de la Gare, 95700 Roissy en France', adresse('2 rue de la Gare', '95700', 'Roissy en France', 'France')],
    ['2 rue de la Gare, 95700 Roissy-en-France', adresse('2 rue de la Gare', '95700', 'Roissy-en-France', 'France')],
    ['Calle Mayor 1, 28013 Madrid España', adresse('Calle Mayor 1', '28013', 'Madrid', 'Espagne')],
    ['Calle Mayor 1, 28013 Madrid (Espanha)', adresse('Calle Mayor 1', '28013', 'Madrid', 'Espagne')],
  ])('pays du code postal après la ville, sans virgule (%s)', (ligne, attendu) => {
    expect(decouperAdresse(ligne)).toEqual(attendu)
  })
})
