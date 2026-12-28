/**
 * Mon profil, ancien écran et nouvel écran d'une société BTP : les mêmes gestes envoient les mêmes requêtes, laissent la même
 * fiche, et préparent le même devis et la même facture. L'IBAN, les mentions légales et l'assurance partent sur ces documents.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', async () => (await import('../helpers/services-mon-profil')).supabaseDuProfil())
vi.mock('next/image', async () => {
  const { createElement } = await import('react')
  return { default: ({ src, alt }: { src?: string; alt?: string }) => createElement('img', { src, alt }) }
})
vi.mock('@/lib/images/redimensionner-image', () => ({ redimensionnerImage: async () => ({ dataUrl: 'data:image/webp;base64,AAAA' }) }))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import type { ArtisanBasic } from '@/lib/devis-types'
import { LanguageProvider } from '@/lib/i18n/context'
import { FORMULAIRE, GERANT, image, laisserFinir, MODES, serveurDuProfil, type Envoi } from '../helpers/mon-profil'
import { carteDe, ouvrirMonProfil, page } from '../helpers/page-mon-profil'
import { remettreLesServices, services } from '../helpers/services-mon-profil'

beforeEach(() => {
  remettreLesServices()
  localStorage.clear()
  vi.clearAllMocks()
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Champs qui s'écrivent, retrouvés par leur valeur : les deux écrans montrent la même. */
const CHAMPS = Object.entries(FORMULAIRE).filter(([cle, valeur]) => typeof valeur === 'string' && valeur !== '' && cle !== 'insurance_type').map(([cle]) => cle as keyof typeof FORMULAIRE)
const saisir = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } })
const parValeur = (container: Element, valeur: string) => {
  const trouves = [...container.querySelectorAll<HTMLInputElement>('input, textarea, select')].filter((champ) => champ.value === valeur)
  if (trouves.length !== 1) throw new Error(`${trouves.length} champ(s) avec « ${valeur} »`)
  return trouves[0]
}
const bouton = (container: Element, texte: string | RegExp) => within(container as HTMLElement).getAllByRole('button', { name: texte })[0]

/** Suite reproductible : le même germe donne les mêmes saisies aux deux écrans. */
function tirage(germe: number) {
  let etat = germe
  return (maximum: number) => {
    etat = (etat * 48271) % 2147483647
    return etat % maximum
  }
}
const LETTRES = 'abcdefghijklmnopqrstuvwxyzéãç 0123456789-/.'
const motDe = (tirer: (n: number) => number) => `x${Array.from({ length: 4 + tirer(14) }, () => LETTRES[tirer(LETTRES.length)]).join('')}y`

/** Remplit la fiche et les moyens de paiement au hasard, enregistre les deux, et rend ce qui est parti et la fiche gardée. */
async function parcourir(ancien: boolean, germe: number): Promise<{ envois: Envoi[]; fiche: typeof page.fiche }> {
  const tirer = tirage(germe)
  const envois = serveurDuProfil()
  const { container } = await ouvrirMonProfil({ langue: 'pt', ancien, accepteAuto: true })
  for (const cle of CHAMPS) {
    if (tirer(3) === 0) continue
    const mot = motDe(tirer)
    const valeurs: Partial<Record<string, string>> = { email: `${mot.replaceAll(/[^a-z]/g, '')}@exemplo.test`, mediator_url: `https://${mot.replaceAll(/[^a-z]/g, '')}.test/a` }
    saisir(parValeur(container, String(FORMULAIRE[cle])), valeurs[cle] ?? mot)
  }
  saisir(parValeur(container, 'rc_pro'), ['decennale', 'both'][tirer(2)])
  saisir(parValeur(container, '240'), ['60', '120', '480'][tirer(3)])
  fireEvent.click(bouton(container, /Guardar definições/))
  await laisserFinir()

  const cases = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
    .filter((casse) => /Transferência|Pagamento online|Cheque|Numerário|Outro|Mostrar/.test(casse.closest('label')?.textContent ?? ''))
  expect(cases).toHaveLength(MODES.length + 2)
  saisir(parValeur(container, MODES[0].iban!), `pt50 ${tirer(10_000)} ${tirer(10_000)}`)
  saisir(parValeur(container, MODES[0].bic!), motDe(tirer))
  saisir(parValeur(container, MODES[0].titulaire!), motDe(tirer))
  cases.forEach((casse, rang) => { if (rang > 0 && tirer(2) === 0) fireEvent.click(casse) })
  fireEvent.click(bouton(ancien ? cases[0].closest('.v5-card')! : container, /^(💾 Guardar|Guardar os meios de pagamento)$/))
  await laisserFinir()
  const { fiche } = page
  cleanup()
  return { envois, fiche }
}

describe('Mon profil, ancien et nouvel écran', () => {
  it.each(Array.from({ length: 12 }, (_, i) => i + 1))('saisies au hasard n° %i : mêmes requêtes, même fiche', async (germe) => {
    const avant = await parcourir(true, germe)
    const apres = await parcourir(false, germe)
    expect(avant.envois.map(({ adresse }) => adresse)).toEqual(['/api/artisan-settings', '/api/artisan-payment-info'])
    expect(apres.envois).toEqual(avant.envois)
    expect(apres.fiche).toEqual(avant.fiche)
  })

  it('zones, conditions, mot de passe, photo et logo : mêmes requêtes', async () => {
    const parcours = async (ancien: boolean) => {
      services.updateUser.mockClear()
      const envois = serveurDuProfil()
      const { container } = await ouvrirMonProfil({ langue: 'pt', ancien })
      const zones = ancien ? container : carteDe(container, 'Zonas de intervenção')
      fireEvent.click(bouton(zones, /Localidade/))
      if (ancien) {
        saisir(screen.getByPlaceholderText('Porto, Gaia, Matosinhos, Campanhã…'), 'Campanhã')
        fireEvent.click(bouton(container, '+ Adicionar'))
      } else {
        saisir(within(zones).getByRole('combobox', { name: 'Localidade' }), 'Campanhã')
        fireEvent.click(bouton(zones, 'Adicionar'))
      }
      fireEvent.click(bouton(container, /Guardar as zonas/))
      await laisserFinir()
      const [visite] = [...container.querySelectorAll<HTMLSelectElement>('select')].filter(({ options }) => [...options].some(({ value }) => value === 'gratuite'))
      if (visite) saisir(visite, 'gratuite')
      else fireEvent.click(screen.getByRole('radio', { name: /Gratuita/ }))
      fireEvent.click(bouton(container, /Guardar (as )?condições/))
      await laisserFinir()
      container.querySelectorAll('input[type="password"]').forEach((champ) => saisir(champ, 'Palavra-Longa-123'))
      fireEvent.click(bouton(container, ancien ? /(Alterar|Modificar|Atualizar).*palavra/i : 'Alterar palavra-passe'))
      await laisserFinir()
      for (const choix of container.querySelectorAll('input[type="file"]')) {
        fireEvent.change(choix, { target: { files: [image()] } })
        await laisserFinir()
      }
      cleanup()
      return { envois, motDePasse: [...services.updateUser.mock.calls] }
    }
    const avant = await parcours(true)
    const apres = await parcours(false)
    expect(avant.envois.map(({ corps }) => Object.keys(corps as object)[0])).toEqual(['intervention_zones', 'conditions_intervention', 'base64', 'base64'])
    expect(avant.motDePasse).toEqual([[{ password: 'Palavra-Longa-123' }]])
    expect(apres).toEqual(avant)
  })
})

describe('devis et factures préparés après un enregistrement', () => {
  /** Brouillon que le formulaire de la société enregistre pour cette fiche et ces moyens de paiement. */
  async function preparer(fiche: unknown, paiement: unknown, docType: 'devis' | 'facture') {
    localStorage.clear()
    vi.stubGlobal('fetch', vi.fn(async (adresse: string) => Response.json(String(adresse).startsWith('/api/artisan-payment-info') ? paiement : {})))
    render(
      <LanguageProvider initialLocale="pt">
        <DevisFactureFormBTP artisan={fiche as ArtisanBasic} services={[]} bookings={[]} onBack={vi.fn()} initialData={{ docType, clientName: 'Cliente de exemplo' } as never} />
      </LanguageProvider>,
    )
    const lire = () => (JSON.parse(localStorage.getItem(`fixit_drafts_${GERANT.id}`) ?? '[]') as Array<Record<string, unknown>>)[0]
    await waitFor(() => expect(lire()?.iban).toBeTruthy(), { timeout: 5000 })
    const { savedAt: _date, versionBrouillon: _version, id: _id, updatedAt: _maj, ...document } = lire()
    cleanup()
    return document
  }

  it.each(['devis', 'facture'] as const)('%s : même contenu, avec les mentions, l’assurance et l’IBAN enregistrés', async (docType) => {
    const germe = 4
    const [avant, apres] = [await parcourir(true, germe), await parcourir(false, germe)]
    const paiementDe = ({ envois }: typeof avant) => ({
      ...(envois[1].corps as { paiement_modes: Array<{ iban: string; bic: string }> }), paiement_mention_devis: true, paiement_mention_facture: true,
    })
    const attendu = await preparer(avant.fiche, paiementDe(avant), docType)
    const obtenu = await preparer(apres.fiche, paiementDe(apres), docType)
    expect(obtenu).toEqual(attendu)

    const { iban, bic } = paiementDe(apres).paiement_modes[0]
    expect(obtenu).toMatchObject({ iban: iban.trim(), bic: bic.trim() })
    const fiche = apres.fiche as unknown as Record<string, string>
    const textes = Object.values(obtenu).filter((valeur) => typeof valeur === 'string')
    for (const cle of ['rcs_number', 'insurance_name', 'insurance_number', 'insurance_coverage', 'mediator_name', 'mediator_url']) expect(textes, cle).toContain(fiche[cle])
  })
})
