/**
 * Prix lu par le client (lib/prix-client.ts). Décision de Frédéric du 23/12/2026 : le professionnel saisit hors taxe dès
 * qu'il facture la TVA (en franchise, son prix est le prix final) ; le client lit partout le prix taxes comprises, au taux
 * normal du pays. La fiche publique écrivait « TTC » à côté du prix hors taxe.
 */
import { describe, expect, it } from 'vitest'
import { montantAnnonce, montantHorsTaxe, notePrixSaisi, prestationAuPrixClient, tauxTvaCatalogue } from '@/lib/prix-client'
import { estimationDemande, fourchette, getSmartPrice, parseServiceTag, prixCatalogue } from '@/lib/artisan-profile-utils'
import { lignePreremplie, montantEstUnTotal } from '@/lib/devis-prerempli'
import { montantLisible } from '@/lib/utils'
import { COMPANY_TYPES } from '@/lib/config/companyTypes'
import { totauxDocumentComplet } from '@/lib/totaux-artisan'

const SARL = { legal_form: 'SARL', language: 'fr' }
const LDA = { legal_form: 'Sociedade por Quotas (Lda.)', language: 'pt' }
const EI = { legal_form: 'EI', language: 'fr' }

describe('tauxTvaCatalogue : TVA que le professionnel ajoute à ses prix', () => {
  it.each<[string, { legal_form?: string | null; language?: string | null } | null, number]>([
    ['société en France', SARL, 20],
    ['société, fiche sans langue', { legal_form: 'SASU' }, 20],
    ['société au Portugal', LDA, 23],
    ['société unipersonnelle au Portugal', { legal_form: 'Unipessoal Lda', language: 'pt' }, 23],
    ['entreprise individuelle', EI, 0],
    ['micro-entreprise', { legal_form: 'Micro-entreprise', language: 'fr' }, 0],
    ['empresário em nome individual', { legal_form: 'Empresário em Nome Individual', language: 'pt' }, 0],
    ['forme non renseignée', { legal_form: '', language: 'fr' }, 0],
    ['forme non renseignée au Portugal', { legal_form: null, language: 'pt' }, 0],
    ['fiche absente', null, 0],
  ])('%s', (_cas, fiche, taux) => {
    expect(tauxTvaCatalogue(fiche)).toBe(taux)
  })

  // Une forme de société oubliée ferait lire au client le prix hors taxe : la coopérative l'était.
  it('formes proposées à l’inscription : toutes facturent la TVA, sauf celles d’une personne seule', () => {
    const libelles = Object.values(COMPANY_TYPES).flatMap((forme) => [forme.label_fr, forme.label_pt])
    expect(libelles.filter((legal_form) => tauxTvaCatalogue({ legal_form }) === 0)).toEqual([
      'ENI (Empresário em Nome Individual)', 'Empresário em Nome Individual (ENI)',
      'EIRL (Portugal)', 'Estabelecimento Individual de Responsabilidade Limitada',
    ])
  })
})

describe('prestationAuPrixClient', () => {
  const prestation = (fourchettePrix: string, price_ht = 0, price_ttc = 0) => (
    { id: 's1', name: 'Pose de parquet', description: `Bois massif [unit:m²|${fourchettePrix}] [scope:mo]`, price_ht, price_ttc }
  )
  const SAISIE = prestation('min:100|max:150', 100, 150)

  it.each([
    ['France : 20 %', SARL, '120 – 180€/m²'],
    ['Portugal : 23 %', LDA, '123 – 184,50€/m²'],
    ['sans TVA : le prix saisi', EI, '100 – 150€/m²'],
  ])('%s', (_cas, fiche, lu) => {
    expect(prixCatalogue(parseServiceTag(prestationAuPrixClient(SAISIE, fiche))!, 'fr')).toBe(lu)
  })

  it('le texte, l’unité et les autres étiquettes restent ; la prestation du catalogue n’est pas modifiée', () => {
    expect(prestationAuPrixClient(SAISIE, SARL)).toEqual(prestation('min:120|max:180', 120, 180))
    expect(SAISIE).toEqual(prestation('min:100|max:150', 100, 150))
  })

  it('« Sur devis » le reste', () => {
    expect(prestationAuPrixClient(prestation('min:0|max:0'), SARL)).toEqual(prestation('min:0|max:0'))
  })

  // Prestations créées sur l'écran mobile ou par Fixy avant le 18/12/2026. Le barème tiré du nom est un prix de marché,
  // pas un prix saisi : la TVA ne s'y ajoute pas.
  it('sans étiquette de prix : le prix saisi prend la TVA, pas le barème tiré du nom', () => {
    const ancienne = { name: 'Dépannage', description: null, price_ht: 80, price_ttc: 80 }
    expect(prestationAuPrixClient(ancienne, SARL)).toMatchObject({ name: 'Dépannage', price_ht: 96, price_ttc: 96 })
    const tonte = prestationAuPrixClient({ name: 'Tonte pelouse', price_ttc: 90 }, SARL)
    expect(estimationDemande([tonte], () => '100')).toEqual({ min: 80, max: 180, partielle: false })
  })

  // 33,33 € × 1,2 = 39,996 € : arrondi pour une unité, 10 m² annonçaient 400 €, et le devis repartait de 333,33 € HT.
  it('l’arrondi se fait une fois, sur le total : le devis retrouve le prix saisi', () => {
    const lue = prestationAuPrixClient(prestation('min:33.33|max:33.33', 33.33, 33.33), SARL)
    expect(prixCatalogue(parseServiceTag(lue)!, 'fr')).toBe('40€/m²')
    const { min } = estimationDemande([lue], () => '10')
    expect(min).toBe(399.96)
    expect(lignePreremplie({ id: 1, description: '', tauxTva: 20, montantTtc: min }).priceHT).toBe(333.3)
    // La demande enregistre 40 € : c'est bien le prix d'une unité, pas un total.
    expect(montantEstUnTotal({ client_id: 'client-1', price_ttc: 40 }, lue)).toBe(false)
  })

  // 29,50 € font 36,285 € : la demande annonçait 36,28 € et le devis, dont la TVA s'arrondit à part, 36,29 €. Au Portugal
  // seulement, sur les prix en ,50 ; à 20 %, aucun prix ne tombe sur un demi-centime.
  it('prix dont la TVA tombe sur un demi-centime : carte, note du professionnel, demande et devis au même centime', () => {
    expect(prixCatalogue(parseServiceTag(prestationAuPrixClient(prestation('min:29.5|max:29.5'), LDA))!, 'pt')).toBe('36,29€/m²')
    const ecarts: number[] = []
    for (let prix = 0.5; prix < 2000; prix++) {
      const lue = prestationAuPrixClient(prestation(`min:${prix}|max:${prix}`, prix, prix), LDA)
      const { min } = estimationDemande([lue], () => '1')
      const ligne = lignePreremplie({ id: 1, description: 'Pose', tauxTva: 23, montantTtc: min })
      const memeCentime = lue.price_ttc === min && ligne.priceHT === prix && totauxDocumentComplet({ lines: [ligne] }).totalTTC === min
      const memeTexte = notePrixSaisi(LDA, { unit: 'm²', min: prix, max: prix }, 'fr').includes(` ${prixCatalogue(parseServiceTag(lue)!, 'fr')} `)
      if (!memeCentime || !memeTexte || montantEstUnTotal({ client_id: 'client-1', price_ttc: min }, lue)) ecarts.push(prix)
    }
    expect(ecarts).toEqual([])
  })
})

describe('montants écrits pour le client', () => {
  it.each([[120, 120, '120€'], [100, 150, '100 – 150€'], [30.75, 36.9, '30,75 – 36,90€'], [39.996, 39.996, '40€']])(
    'fourchette(%d, %d) : « %s »', (min, max, ecrit) => { expect(fourchette(min, max)).toBe(ecrit) },
  )

  it.each([[96, '96€'], [98.4, '98,40€']])('prix unique sans étiquette, %d : « %s »', (prix, ecrit) => {
    expect(getSmartPrice('Dépannage', prix).label).toBe(ecrit)
  })

  it.each([['fr-FR', 1200, '1\u202f200'], ['fr-FR', 61.5, '61,50'], ['pt-PT', 61.5, '61,50'], ['pt-PT', 120, '120']])(
    'montantLisible, %s : %d s’écrit « %s »', (langue, montant, ecrit) => { expect(montantLisible(montant, langue)).toBe(ecrit) },
  )
})

describe('demande enregistrée aux montants que le client a lus', () => {
  // Le devis repart du bas de l'estimation. La comptabilité retire la TVA du montant qu'elle compte en recette
  // (price_ttc) ; sans TVA à retirer, elle garde le sien.
  it.each([
    ['fourchette', { price_ht: 120, price_ttc: 180 }, 120, 150, 120],
    ['prestation au seul maximum', { price_ht: 0, price_ttc: 180 }, 180, 150, 180],
    ['aucun montant', { price_ht: null, price_ttc: null }, 0, 0, 0],
  ])('%s', (_cas, demande, annonce, horsTaxe, sansTva) => {
    expect(montantAnnonce(demande)).toBe(annonce)
    expect(montantHorsTaxe(demande, SARL)).toBeCloseTo(horsTaxe, 10)
    expect(montantHorsTaxe(demande, EI)).toBe(sansTva)
  })
})
