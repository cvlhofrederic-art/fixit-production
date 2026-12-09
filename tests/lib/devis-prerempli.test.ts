// Règles du préremplissage des devis et factures (lib/devis-prerempli.ts), décidées le 09/12/2026 (« fais au mieux » de
// Frédéric, suites de la PR #976) : ligne préparée par Fixy, ordre de mission, fiche client, adresse sur une ligne.
import { describe, expect, it } from 'vitest'
import {
  decouperAdresse,
  lignePreremplie,
  lignesDemandeesAFixy,
  lignesInitialesArtisan,
  ligneSansTva,
  montantPositif,
  prerempliDepuisClient,
  preremplissageSociete,
  prestationPourMotif,
} from '@/lib/devis-prerempli'

describe('montantPositif', () => {
  it.each<[unknown, number]>([
    [850, 850], ['850', 850], ['850,50', 850.5], ['1 250,50 €', 1250.5], [0, 0], [-12, 0], ['douze', 0],
    [undefined, 0], [null, 0], [Number.NaN, 0],
  ])('%j → %d', (valeur, attendu) => {
    expect(montantPositif(valeur)).toBe(attendu)
  })
})

describe('lignePreremplie', () => {
  it('montant TTC : prix HT au taux de la ligne, prix TTC gardé', () => {
    expect(lignePreremplie({ id: 7, description: 'Élagage', tauxTva: 20, prixTtc: 850 })).toEqual({
      id: 7, description: 'Élagage', qty: 1, unit: 'u', priceHT: 708.33, tvaRate: 20, totalHT: 708.33, prixTtc: 850,
    })
  })

  it('prestation du catalogue : son prix HT, son prix TTC', () => {
    expect(lignePreremplie({ id: 1, description: 'Débouchage', tauxTva: 20, unite: 'forfait', prixHt: 100, prixTtc: 110 }))
      .toMatchObject({ unit: 'forfait', priceHT: 100, totalHT: 100, tvaRate: 20, prixTtc: 110 })
  })

  it('catalogue sans prix TTC : le prix HT en tient lieu (règle du choix d’une prestation)', () => {
    expect(lignePreremplie({ id: 1, description: 'Pose', tauxTva: 23, prixHt: 100 })).toMatchObject({ priceHT: 100, prixTtc: 100 })
  })

  it('aucun prix : ligne à 0, repère TTC à 0 (l’artisan sans TVA la reçoit à 0 %)', () => {
    const ligne = lignePreremplie({ id: 1, description: 'Fuite en toiture', tauxTva: 23 })
    expect(ligne).toEqual({ id: 1, description: 'Fuite en toiture', qty: 1, unit: 'u', priceHT: 0, tvaRate: 23, totalHT: 0, prixTtc: 0 })
    expect(lignesInitialesArtisan([ligne], false).lignes).toEqual([{ id: 1, description: 'Fuite en toiture', qty: 1, unit: 'u', priceHT: 0, tvaRate: 0, totalHT: 0 }])
  })
})

describe('lignesDemandeesAFixy', () => {
  const CATALOGUE = { name: 'Élagage d’arbres', price_ht: 400, price_ttc: 480 }

  it('montant dicté : il prime sur le prix du catalogue', () => {
    const [ligne] = lignesDemandeesAFixy({ id: 1, tauxTva: 20, montant: 120, prestation: CATALOGUE, intituleParDefaut: 'Prestation' })!
    expect(ligne).toMatchObject({ description: 'Élagage d’arbres', priceHT: 100, prixTtc: 120 })
  })

  it('prestation du catalogue sans montant : son prix', () => {
    const [ligne] = lignesDemandeesAFixy({ id: 1, tauxTva: 20, prestation: CATALOGUE, intituleParDefaut: 'Prestation' })!
    expect(ligne).toMatchObject({ priceHT: 400, prixTtc: 480 })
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
  it('ligne préparée à un autre taux : recalculée depuis son prix TTC, repère retiré', () => {
    const donnees = { docType: 'devis', lines: [lignePreremplie({ id: 1, description: 'Pintura', tauxTva: 20, prixTtc: 123 })] }
    expect(preremplissageSociete(donnees, 23)).toEqual({
      docType: 'devis',
      lines: [{ id: 1, description: 'Pintura', qty: 1, unit: 'u', priceHT: 100, tvaRate: 23, totalHT: 100 }],
    })
  })

  it('ligne déjà au bon taux : seul le repère part (prix HT du catalogue gardé)', () => {
    const ligne = lignePreremplie({ id: 1, description: 'Pose', tauxTva: 20, prixHt: 100, prixTtc: 121 })
    expect(preremplissageSociete({ lines: [ligne] }, 20).lines).toEqual([
      { id: 1, description: 'Pose', qty: 1, unit: 'u', priceHT: 100, tvaRate: 20, totalHT: 100 },
    ])
  })

  it('sans ligne à prix TTC : document rendu tel quel', () => {
    const donnees = { docType: 'devis', lines: [{ id: 1, description: 'A', qty: 2, unit: 'u', priceHT: 10, tvaRate: 10, totalHT: 20 }] }
    expect(preremplissageSociete(donnees, 23)).toBe(donnees)
    const sansLignes = { clientName: 'Jean Dupont' }
    expect(preremplissageSociete(sansLignes, 23)).toBe(sansLignes)
  })
})

describe('lignesInitialesArtisan et ligneSansTva (formulaire de l’artisan)', () => {
  const LIGNE_FIXY = lignePreremplie({ id: 3, description: 'Élagage', tauxTva: 20, prixTtc: 850 })
  const LIGNE_SAISIE = { id: 4, description: 'Déplacement', qty: 1, unit: 'u', priceHT: 50, tvaRate: 20, totalHT: 50 }

  it('document avec TVA : prix HT gardé, prix TTC rangé à part, repère retiré', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY, LIGNE_SAISIE], true)
    expect(lignes).toEqual([
      { id: 3, description: 'Élagage', qty: 1, unit: 'u', priceHT: 708.33, tvaRate: 20, totalHT: 708.33 },
      LIGNE_SAISIE,
    ])
    expect(prixTtc.get(3)).toEqual({ ttc: 850, ht: 708.33 })
  })

  it('document sans TVA (franchise) : la ligne prend son prix TTC à 0 %', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY, LIGNE_SAISIE], false)
    expect(lignes).toEqual([
      { id: 3, description: 'Élagage', qty: 1, unit: 'u', priceHT: 850, tvaRate: 0, totalHT: 850 },
      LIGNE_SAISIE,
    ])
    expect(prixTtc.size).toBe(0)
  })

  it('pas de lignes : rien', () => {
    expect(lignesInitialesArtisan(undefined, true).lignes).toBeUndefined()
  })

  it('passage en franchise après la lecture de la fiche : prix TTC repris sur la ligne intacte, 0 % partout', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY, LIGNE_SAISIE], true)
    expect(lignes!.map((ligne) => ligneSansTva(ligne, prixTtc))).toEqual([
      { id: 3, description: 'Élagage', qty: 1, unit: 'u', priceHT: 850, tvaRate: 0, totalHT: 850 },
      { ...LIGNE_SAISIE, tvaRate: 0 },
    ])
  })

  it('ligne déjà retouchée par l’artisan : son prix reste le sien', () => {
    const { lignes, prixTtc } = lignesInitialesArtisan([LIGNE_FIXY], true)
    const retouchee = { ...lignes![0], priceHT: 600, totalHT: 600 }
    expect(ligneSansTva(retouchee, prixTtc)).toEqual({ ...retouchee, tvaRate: 0 })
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
  it.each<[string, { rue: string; codePostal: string; ville: string; pays: string }]>([
    ['12 rue de la Paix, 69002 Lyon', { rue: '12 rue de la Paix', codePostal: '69002', ville: 'Lyon', pays: '' }],
    ['12 rue de la Paix 69002 Lyon', { rue: '12 rue de la Paix', codePostal: '69002', ville: 'Lyon', pays: '' }],
    ['Rua das Flores 12, 4700-123 Braga, Portugal', { rue: 'Rua das Flores 12', codePostal: '4700-123', ville: 'Braga', pays: 'Portugal' }],
    ['Rua 25 de Abril 12 - 4700-123  Braga', { rue: 'Rua 25 de Abril 12', codePostal: '4700-123', ville: 'Braga', pays: '' }],
    ['Lot 12345, 13001 Marseille', { rue: 'Lot 12345', codePostal: '13001', ville: 'Marseille', pays: '' }],
    ['13001 Marseille', { rue: '', codePostal: '13001', ville: 'Marseille', pays: '' }],
  ])('%s', (adresse, attendu) => {
    expect(decouperAdresse(adresse)).toEqual(attendu)
  })

  it.each([
    'Résidence Les Pins',
    'Rua X, 4700-123 Braga, 2.º andar',
    '',
  ])('sans code postal, ou suite chiffrée après la ville : toute la ligne dans la rue (%j)', (adresse) => {
    expect(decouperAdresse(adresse)).toEqual({ rue: adresse, codePostal: '', ville: '', pays: '' })
  })
})
