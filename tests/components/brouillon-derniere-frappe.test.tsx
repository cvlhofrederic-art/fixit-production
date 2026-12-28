/**
 * Brouillon d'une société BTP : la dernière frappe reste, quand son enregistrement s'est perdu comme quand deux appareils n'ont
 * pas la même heure. Vrai formulaire, vraies fusions de la page et des listes ; la base est une simple mémoire, et chaque
 * appareil a son stockage et son heure. Données fictives.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'

type Doc = Record<string, unknown> & { id: string; lines: Array<{ description: string }> }
const base = vi.hoisted(() => ({ doc: null as unknown, coupee: false, retard: 0 }))
vi.mock('@/lib/i18n/context', async () => (await import('../helpers/mocks-formulaires-devis')).traductions())
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  syncDocumentSafe: async (doc: unknown) => {
    if (base.retard) await new Promise((suite) => { setTimeout(suite, base.retard) })
    if (!base.coupee) base.doc = JSON.parse(JSON.stringify(doc))
    return !base.coupee
  },
}))
vi.mock('@/components/dashboard/btp/RentabiliteDevisModal', () => ({ default: () => null }))

import DevisFactureFormBTP from '@/components/DevisFactureFormBTP'
import { avecLaCopie } from '@/components/dashboard/final/editeur/copieDuNavigateur'
import { optionsFusionPourRole } from '@/lib/devis-utils'
import { fusionnerDocumentsDeLaBase } from '@/lib/document-sync'
import { documentsDuNavigateur } from '@/lib/documents/relecture-documents'
import { supabase } from '@/lib/supabase'
import { toast } from 'sonner'

const SOCIETE = { id: 'societe-exemple', company_name: 'Société Exemple', email: 'contact@exemple.test' }
const MINUTE = 60_000
const DEBUT = Date.UTC(2026, 11, 27, 10, 0)
const OUVERT = {
  id: '6f1c2a34-0000-4000-8000-00000000d101', docType: 'devis', docNumber: '', status: 'brouillon', docTitle: 'Travaux', clientName: 'Client Exemple', companyEmail: SOCIETE.email,
  savedAt: new Date(DEBUT - 60 * MINUTE).toISOString(),
  lines: [{ id: 1, description: 'Au départ', qty: 1, unit: 'f', priceHT: 2000, tvaRate: 20, totalHT: 2000 }], materialLines: [], fraisLines: [], customTables: [],
}

/** Chaque appareil a son stockage, et l'écart de son heure avec l'heure vraie. */
interface Appareil { stockage: Array<[string, string]>; ecart: number }
const appareil = (ecart = 0): Appareil => ({ stockage: [], ecart })
let ici: Appareil
let heure: number
let essais = 0
/** Page rechargée : le formulaire oublie ce que la base a reçu de lui. */
let Formulaire = DevisFactureFormBTP
const recharger = async () => {
  vi.resetModules()
  Formulaire = (await import('@/components/DevisFactureFormBTP')).default
}
const prendre = (autre: Appareil) => {
  ici.stockage = Object.entries(localStorage)
  localStorage.clear()
  autre.stockage.forEach(([cle, valeur]) => localStorage.setItem(cle, valeur))
  ici = autre
  vi.setSystemTime(heure + ici.ecart)
}
const attendre = async (ms: number) => {
  heure += ms
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}

/** Liste montrée à l'ouverture de la page : la copie du navigateur, puis la base. */
const liste = () => fusionnerDocumentsDeLaBase(
  SOCIETE.id, documentsDuNavigateur<Doc>(SOCIETE.id), [{ ...(base.doc as Doc), status: 'draft', _fromSupabase: true }], optionsFusionPourRole('pro_societe'),
)
const montre = (documents: readonly unknown[]) => (documents as Doc[]).map(({ lines }) => lines[0].description)

const onSave = vi.fn()
/** Un brouillon ouvert, ce qu'on y fait, puis refermé. */
const ouvrir = async (geste: (ligne: HTMLElement) => unknown, ouvert: object = liste()[0], societe = SOCIETE) => {
  render(<Formulaire artisan={societe} services={[]} bookings={[]} onBack={() => {}} onSave={onSave} initialData={ouvert as never} />)
  await geste(screen.getByDisplayValue(montre([ouvert])[0]))
  cleanup()
}
const taper = (ligne: HTMLElement, value: string) => fireEvent.change(ligne, { target: { value } })
const ecrire = (description: string, entreTemps = () => {}) => ouvrir((ligne) => {
  entreTemps()
  taper(ligne, description)
  fireEvent.click(screen.getByText('Enregistrer brouillon'))
})
/** Ouvert sans rien y changer : ce que le formulaire lit d'abord (RIB du profil), puis l'enregistrement automatique. */
const regarder = (ouvert?: object, societe?: typeof SOCIETE) => ouvrir(async () => { await attendre(0); await attendre(2000) }, ouvert, societe)

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'], now: DEBUT })
  heure = DEBUT
  ici = appareil()
  // La page retient ce que la base a reçu d'elle : à chaque essai, son brouillon.
  essais += 1
  OUVERT.id = `6f1c2a34-0000-4000-8000-${String(essais).padStart(12, '0')}`
  Object.assign(base, { doc: OUVERT, coupee: false, retard: 0 })
  vi.mocked(toast.success).mockClear()
  onSave.mockClear()
  // Une vraie réponse se lit hors de l'horloge simulée : le RIB arriverait après la fin de l'essai.
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ paiement_modes: [{ type: 'virement', iban: 'IBAN-EXEMPLE', bic: 'BIC-EXEMPLE' }] }) })))
  for (const niveau of ['warn', 'error'] as const) vi.spyOn(console, niveau).mockImplementation(() => {})
})
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); Formulaire = DevisFactureFormBTP })

describe('la dernière frappe d’un brouillon reste', () => {
  it.each([['le premier', []], ['un autre', ['Reçu par la base']]])('%s enregistrement perdu, page rechargée', async (_lequel, recus) => {
    for (const texte of recus) await ecrire(texte)
    base.coupee = true
    await ecrire('Tapé en dernier')
    await attendre(MINUTE)
    await ecrire('Tapé ensuite')
    expect(montre(liste())).toEqual(['Tapé ensuite'])
    // Rouvert une fois le réseau revenu, sans rien y taper : la base le reçoit.
    base.coupee = false
    await regarder()
    expect(montre([base.doc])).toEqual(['Tapé ensuite'])
  })

  it('corrigé sur un appareil dont l’heure retarde de cinq minutes : sa version reste, ici comme là-bas', async () => {
    const [bureau, telephone] = [appareil(5 * MINUTE), appareil()]
    prendre(bureau)
    await ecrire('Écrit au bureau')
    await attendre(MINUTE)
    prendre(telephone)
    await ecrire('Corrigé au téléphone')
    expect(montre(liste())).toEqual(['Corrigé au téléphone'])
    prendre(bureau)
    expect(montre(liste())).toEqual(['Corrigé au téléphone'])
    // La liste relit ce navigateur après chaque enregistrement : sa vieille copie n'y revient pas.
    expect(montre(avecLaCopie(liste() as never, SOCIETE.id))).toEqual(['Corrigé au téléphone'])
  })

  it('l’heure de l’appareil recule entre deux enregistrements', async () => {
    prendre(appareil(3000))
    await ecrire('D’abord')
    const avant = liste()
    ici.ecart = 0
    vi.setSystemTime(heure)
    await ecrire('Ensuite')
    expect(montre(avecLaCopie(avant as never, SOCIETE.id))).toEqual(['Ensuite'])
    expect(montre(liste())).toEqual(['Ensuite'])
  })

  it('version d’un autre appareil arrivée dans ce navigateur pendant la saisie : enregistrée après elle, celle-ci reste partout', async () => {
    const ailleurs = appareil(5 * MINUTE)
    await ecrire('Ici', () => {
      const autre = { ...OUVERT, lines: [{ ...OUVERT.lines[0], description: 'Ailleurs' }], versionBrouillon: heure + ailleurs.ecart }
      localStorage.setItem(`fixit_drafts_${SOCIETE.id}`, JSON.stringify([autre]))
      ailleurs.stockage = Object.entries(localStorage)
    })
    prendre(ailleurs)
    expect(montre(liste())).toEqual(['Ici'])
  })

  it('enregistrée toute seule, puis par le bouton : le numéro suit celui de la frappe, pas celui de l’ouverture', async () => {
    const numeros: unknown[] = []
    const noter = () => numeros.push((base.doc as Doc).versionBrouillon)
    await ouvrir(async (ligne) => {
      taper(ligne, 'Tapé')
      await attendre(2000)
      noter()
      fireEvent.click(screen.getByText('Enregistrer brouillon'))
      noter()
    })
    expect(numeros).toEqual([DEBUT + 1500, DEBUT + 1501])
  })

  it('renvoyée après une panne, la version d’avant arrive en base après elle : rouverte, la dernière repart', async () => {
    await ouvrir(async (ligne) => {
      base.retard = 5000
      taper(ligne, 'Tapé')
      await attendre(2000)
      base.retard = 0
      taper(ligne, 'Tapé ensuite')
      await attendre(5000)
    })
    expect(montre([base.doc])).toEqual(['Tapé'])
    await regarder(documentsDuNavigateur<Doc>(SOCIETE.id)[0])
    expect(montre([base.doc])).toEqual(['Tapé ensuite'])
  })

  it('refusée une fois par le navigateur, la même frappe s’enregistre à la saisie suivante', async () => {
    await ouvrir(async (ligne) => {
      const ecriture = vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new DOMException('plein', 'QuotaExceededError') })
      taper(ligne, 'Tapé')
      await attendre(2000)
      expect(ecriture).toHaveBeenCalledTimes(1)
      taper(ligne, 'Tapé.')
      taper(ligne, 'Tapé')
      await attendre(2000)
    })
    expect(montre([base.doc])).toEqual(['Tapé'])
  })
})

describe('brouillon ouvert sans rien y changer', () => {
  it('réenregistré, ce n’est pas une version plus récente : la frappe perdue d’un autre appareil reste', async () => {
    const [bureau, telephone] = [appareil(), appareil()]
    prendre(bureau)
    await ecrire('Écrit au bureau')
    prendre(telephone)
    base.coupee = true
    await ecrire('Tapé au téléphone')
    base.coupee = false
    prendre(bureau)
    await regarder(documentsDuNavigateur<Doc>(SOCIETE.id)[0])
    prendre(telephone)
    expect(montre(liste())).toEqual(['Tapé au téléphone'])
  })

  it('texte changé, puis remis comme avant : c’est une nouvelle version, elle reste', async () => {
    const [ouvert] = liste()
    await ouvrir(async (ligne) => {
      taper(ligne, 'Essai')
      await attendre(2000)
      taper(ligne, 'Au départ')
      await attendre(2000)
    }, ouvert)
    expect(montre(avecLaCopie([{ ...ouvert, lines: [{ description: 'Essai' }], versionBrouillon: DEBUT + 1500 }] as never, SOCIETE.id))).toEqual(['Au départ'])
    expect(montre([base.doc])).toEqual(['Au départ'])
  })

  it.each([['', null], [', RIB du profil reçu après l’ouverture', 'jeton-exemple']])('page restée ouverte%s : la base garde ce qu’un autre appareil y a écrit depuis', async (_cas, jeton) => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: jeton && { access_token: jeton } } } as never)
    const [bureau, telephone] = [ici, appareil()]
    const [duMatin] = liste()
    prendre(telephone)
    await ecrire('Tapé au téléphone')
    prendre(bureau)
    await regarder(duMatin)
    expect(vi.mocked(fetch).mock.calls.some(([adresse]) => adresse === '/api/artisan-payment-info')).toBe(jeton !== null)
    expect(montre([base.doc])).toEqual(['Tapé au téléphone'])
  })

  it('enregistré plus tôt sur cette page : la base garde ce qu’un autre appareil y a écrit depuis', async () => {
    const [bureau, telephone] = [ici, appareil()]
    const duMatin = liste()
    await ecrire('Écrit au bureau')
    const [reste] = avecLaCopie(duMatin as never, SOCIETE.id)
    prendre(telephone)
    await ecrire('Corrigé au téléphone')
    prendre(bureau)
    await regarder(reste)
    expect(montre([base.doc])).toEqual(['Corrigé au téléphone'])
  })

  it('« Enregistrer brouillon » sans rien changer : la liste montre ce qui vient de s’enregistrer', async () => {
    const page = liste().map((d) => ({ ...d, docType: 'facture', docDate: '2026-12-20' }))
    await ouvrir(() => fireEvent.click(screen.getByText('Enregistrer brouillon')), page[0])
    expect(toast.success).toHaveBeenCalledTimes(1)
    expect(base.doc).toMatchObject({ status: 'brouillon', savedAt: new Date(DEBUT).toISOString(), docDate: '2026-12-27' })
    expect(avecLaCopie(page as never, SOCIETE.id)).toMatchObject([{ docDate: '2026-12-27' }])
  })

  it('« Enregistrer brouillon » sans rien changer : la frappe perdue d’un appareil dont l’heure retarde reste la plus récente', async () => {
    const [bureau, telephone] = [ici, appareil(-120 * MINUTE)]
    const [ouvert] = liste()
    prendre(telephone)
    base.coupee = true
    await ecrire('Tapé au téléphone')
    base.coupee = false
    prendre(bureau)
    await ouvrir(() => fireEvent.click(screen.getByText('Enregistrer brouillon')), ouvert)
    prendre(telephone)
    expect(montre(liste())).toEqual(['Tapé au téléphone'])
  })

  it('version plus récente venue d’un autre onglet de ce navigateur : elle reste, puis part à la base une fois rouverte', async () => {
    base.coupee = true
    await ecrire('Premier onglet')
    const [duPremier] = documentsDuNavigateur<Doc>(SOCIETE.id)
    await attendre(MINUTE)
    await ecrire('Second onglet')
    base.coupee = false
    await regarder(duPremier)
    expect(montre(documentsDuNavigateur(SOCIETE.id))).toEqual(['Second onglet'])
    await regarder()
    expect(montre([base.doc])).toEqual(['Second onglet'])
  })

  const RIB = { iban: 'IBAN-EXEMPLE', bic: 'BIC-EXEMPLE' }
  it.each<[string, { enregistre?: object; paiement?: object; fiche?: object; attendu: object }]>([
    ['RIB changé', { enregistre: { ...RIB, iban: 'IBAN-ANCIEN' }, attendu: RIB }],
    ['BIC corrigé', { enregistre: { ...RIB, bic: undefined }, attendu: RIB }],
    ['RIB retiré des devis', { enregistre: RIB, paiement: { paiement_mention_devis: false }, attendu: { iban: '', bic: '' } }],
    ...([
      ['assureur', 'insurance_name', 'insuranceName'], ['numéro de police', 'insurance_number', 'insuranceNumber'], ['médiateur', 'mediator_name', 'mediatorName'],
      ['site du médiateur', 'mediator_url', 'mediatorUrl'], ['téléphone', 'phone', 'companyPhone'], ['e-mail', 'email', 'companyEmail'],
    ] as const).map(([quoi, colonne, champ]): [string, { enregistre: object; fiche: object; attendu: object }] => (
      [`${quoi} : ajouté`, { enregistre: { [champ]: '' }, fiche: { [colonne]: 'Exemple' }, attendu: { [champ]: 'Exemple' } }])),
  ])('%s dans Mon profil depuis : la liste d’ici, qui imprime le brouillon enregistré, l’a aussitôt ; la base, une fois la page rechargée', async (_cas, { enregistre, paiement, fiche, attendu }) => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: { access_token: 'jeton-exemple' } } } as never)
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ paiement_modes: [{ type: 'virement', ...RIB }], ...paiement }) })))
    const [doc, societe] = [{ ...OUVERT, ...enregistre }, { ...SOCIETE, ...fiche }]
    Object.assign(base, { doc })
    // Ouvert deux fois sur une page restée ouverte : un autre appareil a pu écrire en base depuis, elle n'est pas touchée.
    let page = liste() as readonly unknown[]
    for (let fois = 0; fois < 2; fois += 1) {
      await regarder(page[0] as object, societe)
      page = avecLaCopie(page as never, SOCIETE.id)
      expect(page).toMatchObject([attendu])
    }
    expect(base.doc).toBe(doc)
    await recharger()
    expect(liste()).toMatchObject([attendu])
    await regarder(liste()[0], societe)
    expect(base.doc).toMatchObject(attendu)
  })

  it.each([undefined, 'illisible'])('brouillon sans date (%s), rangé ici pour Mon profil : il ne passe pas devant ce qu’un autre appareil a écrit', async (savedAt) => {
    const [bureau, telephone] = [ici, appareil()]
    Object.assign(base, { doc: { ...OUVERT, savedAt } })
    const [duMatin] = liste()
    prendre(telephone)
    await ecrire('Corrigé au téléphone')
    await attendre(5 * MINUTE)
    prendre(bureau)
    await regarder(duMatin, { ...SOCIETE, insurance_name: 'Assureur Exemple' } as typeof SOCIETE)
    expect(documentsDuNavigateur(SOCIETE.id)).toMatchObject([{ insuranceName: 'Assureur Exemple' }])
    expect(montre(liste())).toEqual(['Corrigé au téléphone'])
  })

  it.each<[string, { jeton?: string; enregistre: object; bic?: string }]>([
    ['Mon profil inchangé', { jeton: 'jeton-exemple', enregistre: { ...RIB, insuranceName: 'Assureur Exemple' }, bic: RIB.bic }],
    ['RIB sans BIC, inchangé', { jeton: 'jeton-exemple', enregistre: { iban: RIB.iban, insuranceName: 'Assureur Exemple' } }],
    ['brouillon enregistré sans RIB : la liste prend celui du profil', { jeton: 'jeton-exemple', enregistre: { insuranceName: 'Assureur Exemple' }, bic: RIB.bic }],
    ['RIB du profil pas encore lu : celui du brouillon reste', { enregistre: { ...RIB, insuranceName: 'Assureur Exemple' }, bic: RIB.bic }],
  ])('%s, rien ne s’enregistre ni ne part', async (_cas, { jeton, enregistre, bic }) => {
    vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: jeton && { access_token: jeton } } } as never)
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ paiement_modes: [{ type: 'virement', iban: RIB.iban, bic }] }) })))
    const doc = { ...OUVERT, ...enregistre }
    Object.assign(base, { doc })
    await regarder(liste()[0], { ...SOCIETE, insurance_name: 'Assureur Exemple' } as typeof SOCIETE)
    expect(base.doc).toBe(doc)
    expect(documentsDuNavigateur(SOCIETE.id)).toEqual([])
    expect(onSave).not.toHaveBeenCalled()
  })

  it.each([
    ['duplicata', { status: undefined, savedAt: undefined, isDuplicate: true }],
    ['facture', { status: 'brouillon', docType: 'facture', docNumber: 'BR-2026-001' }],
  ])('%s tiré d’un devis de la base, ou d’un brouillon enregistré à l’instant : la base le reçoit, même sans rien y taper', async (_cas, champs) => {
    const [deLaBase] = liste()
    await ecrire('Tapé')
    for (const source of [deLaBase, documentsDuNavigateur<Doc>(SOCIETE.id)[0]]) {
      const id = crypto.randomUUID()
      await regarder({ ...source, ...champs, id })
      expect(base.doc).toMatchObject({ id, versionBrouillon: expect.any(Number) })
      expect((base.doc as Doc).versionBrouillon).toBeGreaterThan(0)
    }
  })
})
