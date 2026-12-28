/**
 * Écran mobile du pro (app/(commun)/pro/mobile/page.tsx, que l'appli Vitfix Pro affiche aussi) : création d'une
 * prestation (« Nouveau motif »), 18/12/2026.
 *
 * Le catalogue des prestations est une fourchette partout ailleurs : étiquette [unit:…|min:…|max:…] dans la
 * description, minimum dans price_ht, maximum dans price_ttc (écriture : hooks/dashboard/useServices.ts et
 * components/dashboard/PrestationsBTPSection.tsx ; lecture : lib/service-utils.ts, lib/devis-prerempli.ts). Le mobile
 * écrivait autre chose : la moyenne de la fourchette saisie dans price_ttc, son HT au taux normal dans price_ht, aucune
 * étiquette, la fourchette gardée seulement sur l'appareil. Un prix unique de 100 € y devenait « 83.33 – 100€ » au
 * tableau de bord (et « 83,33 € – 100 € » sur la confirmation de réservation du client), la fiche publique en tirait un
 * prix du nom de la prestation, et un devis prérempli le laissait à 0.
 *
 * Contrat vérifié ici, sur la page entière (la section d'accueil, chargée à la demande, est remplacée par un bouton qui
 * reçoit les mêmes props) : la prestation est écrite comme au tableau de bord, puis relue par les fonctions du site.
 * Un seul prix saisi (Min ou Max ; zéro et négatif ne comptent pas) = prix unique ; aucun = « sur devis » ; la langue
 * de l'écran ne change rien. Le prix se saisit sous le libellé du tableau de bord, « Fourchette de prix (€) », et
 * non plus « Prix TTC (€) » : un devis reprend ce prix hors taxes quand la TVA s'applique (19/12/2026).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { creerBancEcranMobile, simulationsEcranMobile } from '../helpers/ecran-mobile-simule'
import { getPriceRangeLabel, parseServiceRange } from '@/lib/service-utils'
import { prixUniqueDuCatalogue } from '@/lib/devis-prerempli'
import type { Service } from '@/lib/types'

// Sections chargées à la demande : celle de l'accueil (onglet ouvert au départ) est réduite au bouton qui ouvre
// « Nouveau motif ».
function SectionReduite(props: { setMotifModal?: (ouvert: boolean) => void }) {
  const ouvrir = props.setMotifModal
  return ouvrir ? <button type="button" onClick={() => ouvrir(true)}>Nouveau motif</button> : null
}

// Modules de la page simulés par le banc commun de l'écran mobile (client Supabase décrit dans son en-tête) ; la page
// est importée à l'ouverture, après vi.doMock. Écriture d'une prestation : `insert(…).select().single()`, notée dans
// `m.ecritures`.
const m = creerBancEcranMobile()
for (const [chemin, fabrique] of Object.entries(simulationsEcranMobile(m, SectionReduite))) vi.doMock(chemin, fabrique)

interface Saisie { min: string; max: string; unite?: 'forfait' | 'heure' | 'm2'; duree?: string }

/** Ouvre l'écran, puis le formulaire « Nouveau motif ». */
async function ouvrirFormulaire(): Promise<void> {
  const { default: MobileDashboard } = await import('@/app/(commun)/pro/mobile/page')
  render(<MobileDashboard />)
  fireEvent.click(await screen.findByRole('button', { name: 'Nouveau motif' }, { timeout: 5000 }))
}

/** Ouvre « Nouveau motif », remplit le formulaire et crée la prestation ; rend la ligne écrite. */
async function creerPrestation(saisie: Saisie): Promise<Record<string, unknown>> {
  await ouvrirFormulaire()
  fireEvent.change(screen.getByLabelText('mob.services.nameLabel'), { target: { value: 'Pose de prise' } })
  if (saisie.duree) fireEvent.change(screen.getByPlaceholderText('mob.services.durationPlaceholder'), { target: { value: saisie.duree } })
  fireEvent.change(screen.getByPlaceholderText('Min'), { target: { value: saisie.min } })
  fireEvent.change(screen.getByPlaceholderText('Max'), { target: { value: saisie.max } })
  if (saisie.unite) fireEvent.change(screen.getByDisplayValue('proDash.motifs.forfait'), { target: { value: saisie.unite } })
  fireEvent.click(screen.getByRole('button', { name: '+ mob.createMotif' }))
  await waitFor(() => expect(m.ecritures).toHaveLength(1))
  expect(m.ecritures[0].table).toBe('services')
  return m.ecritures[0].valeur as Record<string, unknown>
}

beforeEach(() => {
  m.ecritures = []
  m.locale = 'fr'
  localStorage.clear()
  // Disponibilités, prestations par jour, notifications : réponses vides.
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ data: [] }) })))
  return () => { vi.unstubAllGlobals() }
})

describe('écran mobile : une prestation créée est écrite comme au tableau de bord', () => {
  it('fourchette de 50 à 100 € au forfait : étiquette, minimum dans price_ht, maximum dans price_ttc', async () => {
    const ecrite = await creerPrestation({ min: '50', max: '100' })

    expect(ecrite).toEqual({
      artisan_id: 'fiche-artisan',
      name: 'Pose de prise',
      description: '[unit:forfait|min:50|max:100] [scope:mo]',
      duration_minutes: 60,
      price_ht: 50,
      price_ttc: 100,
      active: true,
    })
  })

  // Étiquette écrite, minimum et maximum (price_ht et price_ttc), affichage du tableau de bord et de la fiche publique
  // (getPriceRangeLabel), prix repris sur un devis prérempli (prixUniqueDuCatalogue : une fourchette reste à chiffrer).
  const CAS: [cas: string, saisie: Saisie, etiquette: string, min: number, max: number, affichage: string, prixDevis: number][] = [
    ['fourchette', { min: '50', max: '100' }, '[unit:forfait|min:50|max:100]', 50, 100, '50 – 100€', 0],
    ['prix unique saisi dans Min seul', { min: '100', max: '' }, '[unit:forfait|min:100|max:100]', 100, 100, '100€', 100],
    ['prix unique saisi dans Max seul', { min: '', max: '100' }, '[unit:forfait|min:100|max:100]', 100, 100, '100€', 100],
    ['prix unique saisi dans les deux', { min: '100', max: '100' }, '[unit:forfait|min:100|max:100]', 100, 100, '100€', 100],
    ['aucun prix : sur devis', { min: '', max: '' }, '[unit:forfait|min:0|max:0]', 0, 0, 'Sur devis', 0],
    ['bornes inversées', { min: '100', max: '50' }, '[unit:forfait|min:50|max:100]', 50, 100, '50 – 100€', 0],
    ['centimes', { min: '49.5', max: '89.9' }, '[unit:forfait|min:49.5|max:89.9]', 49.5, 89.9, '49.5 – 89.9€', 0],
    ['au m²', { min: '45', max: '60', unite: 'm2' }, '[unit:m2|min:45|max:60]', 45, 60, '45 – 60€/m²', 0],
    ['à l’heure, prix unique', { min: '40', max: '', unite: 'heure' }, '[unit:heure|min:40|max:40]', 40, 40, '40€/h', 40],
    ['de 0 à 100 € : le zéro ne compte pas, prix unique', { min: '0', max: '100' }, '[unit:forfait|min:100|max:100]', 100, 100, '100€', 100],
    ['zéro ou négatif : comme un champ vide', { min: '0', max: '-5' }, '[unit:forfait|min:0|max:0]', 0, 0, 'Sur devis', 0],
  ]

  it.each(CAS)('%s : relue par le site comme la saisie', async (_cas, saisie, etiquette, min, max, affichage, prixDevis) => {
    const ecrite = await creerPrestation(saisie)

    expect(ecrite.description).toBe(`${etiquette} [scope:mo]`)
    expect(ecrite.price_ht).toBe(min)
    expect(ecrite.price_ttc).toBe(max)
    expect(parseServiceRange(ecrite)).toEqual({ unit: saisie.unite ?? 'forfait', min, max })
    expect(getPriceRangeLabel(ecrite as unknown as Service, 'Sur devis')).toBe(affichage)
    expect(prixUniqueDuCatalogue(ecrite)).toBe(prixDevis)
  })

  it('écran en portugais : même écriture, aucun prix ramené hors IVA', async () => {
    m.locale = 'pt'
    const ecrite = await creerPrestation({ min: '123', max: '' })

    expect(ecrite).toMatchObject({ description: '[unit:forfait|min:123|max:123] [scope:mo]', price_ht: 123, price_ttc: 123 })
    expect(prixUniqueDuCatalogue(ecrite)).toBe(123)
  })

  it('l’appareil garde la même fourchette pour l’affichage du mobile, avec la durée estimée', async () => {
    await creerPrestation({ min: '', max: '80', unite: 'heure', duree: '1h à 2h' })

    await waitFor(() => expect(localStorage.getItem('fixit_service_ranges_fiche-artisan')).not.toBeNull())
    expect(JSON.parse(localStorage.getItem('fixit_service_ranges_fiche-artisan') ?? '{}')).toEqual({
      'ligne-creee': { priceMin: 80, priceMax: 80, durationEstimate: '1h à 2h', pricingUnit: 'heure' },
    })
  })

  it('le prix se saisit sous le libellé du tableau de bord (« Fourchette de prix »), sans mention TTC', async () => {
    await ouvrirFormulaire()

    expect(screen.getByText('proDash.motifs.fourchettePrix (€)')).toBeTruthy()
    expect(screen.queryByText('Prix TTC (€)')).toBeNull()
  })
})
