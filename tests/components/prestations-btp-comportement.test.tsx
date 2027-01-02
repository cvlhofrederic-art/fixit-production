// tests/components/prestations-btp-comportement.test.tsx
//
// Module Prestations du BTP (components/dashboard/PrestationsBTPSection.tsx) : ce que l'écran enregistre dans le navigateur,
// envoie à la table `services` et affiche. Essais passés tels quels sur l'écran d'avant, qui portait encore sa logique
// (hooks/dashboard/usePrestationsBtp.ts depuis) : ils prouvent que rien n'a changé. La restauration depuis le serveur et le
// retrait de l'ancien exemple ont déjà les leurs (prestations-btp-catalogue-restauration et prestations-btp-catalogue-vierge).

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'
import { ecrituresServices, tableServices, viderTableServices } from '../helpers/table-services-simulee'
import type { Artisan } from '@/lib/types'

const h = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => h.locale }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/table-services-simulee')).clientServices())
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'jeton-test' }))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import PrestationsBTPSection from '@/components/dashboard/PrestationsBTPSection'
import { toast } from 'sonner'
import { exempleAncienTelQuEnregistre } from '@/lib/btp/catalogue-exemple-ancien'

const FICHE = { id: 'fiche-btp-comportement', company_name: 'BATIR TEST SAS', legal_form: 'SAS' } as unknown as Artisan
const AUTRE_FICHE = { ...FICHE, id: 'fiche-btp-autre' } as Artisan
const cle = (fiche: Artisan) => `fixit_prestations_btp_v5_${fiche.id}`
const CLE = cle(FICHE)
const cleAncienne = (fiche: Artisan) => `fixit_prestations_btp_v4_${fiche.id}`
const LOTS = ['Gros Œuvre', 'Couverture', 'Plomberie / CVC', 'Électricité', 'Menuiseries', 'Peinture / Revêtements']
const UNITES = [
  'm²', 'ml', 'm', 'm³', 'u', 'pce', 'ens', 'lot', 'pt', 'kg', 't', 'L', 'sac', 'rl', 'palette', 'benne', 'camion', 'h', 'jour', 'semaine', 'forfait',
]
const PRIX_CLIENT = 'Prix HT vendu au client (€)'
const PRIX_ACHAT = 'Prix achat HT (€)'
const PRIX_VENTE = 'Prix vente HT (€)'

const DALLE = {
  id: 3, name: 'Dalle béton', type: 'prest', lot: 'gros_oeuvre', unit: 'm²', price: { min: 55, max: 75 }, description: 'Dalle coulée',
  etapes: [{ label: 'Coffrage', price: 20, unit: 'm²' }, { label: 'Coulage', price: 0 }, { label: 'Cure' }],
  supabase_id: 'svc-dalle',
  // Reste d'un ancien matériau : l'enregistrement le retire.
  priceAchat: { min: 1, max: 1 },
  // Champ que l'écran ne connaît pas : il doit rester.
  teinte: 'gris',
}
const CIMENT = {
  id: 7, name: 'Ciment', type: 'mat', lot: 'gros_oeuvre', unit: 'sac', price: { min: 12, max: 12.5 }, priceAchat: { min: 8, max: 8 },
  ref: 'CEM II', supplier: 'Négoce Étoile',
}

const enregistre = () => localStorage.getItem(CLE)
const ecran = (artisan: Artisan) => <PrestationsBTPSection artisan={artisan} orgRole="pro_societe" />
const monter = (artisan: Artisan = FICHE) => render(ecran(artisan))
const duServeur = (entries: Record<string, unknown>) => new Response(JSON.stringify({ entries }), { status: 200 })
/** Écran ouvert sur ce catalogue, déjà enregistré dans le navigateur. */
function ouvrirEcran(catalogue: readonly object[] = [DALLE, CIMENT], artisan?: Artisan) {
  localStorage.setItem(CLE, JSON.stringify(catalogue))
  return monter(artisan)
}

const fenetre = () => document.querySelector('.prest-modal') as HTMLElement
const cliquer = (nom: string | RegExp, zone: HTMLElement = document.body) => fireEvent.click(within(zone).getByRole('button', { name: nom }))
const saisir = (champ: Element, value: string) => fireEvent.change(champ, { target: { value } })
const ligne = (nom: string) => screen.getByText(nom).closest('tr') as HTMLTableRowElement
const modifier = (nom: string) => cliquer('Modifier', ligne(nom))
const supprimer = (nom: string) => cliquer('✕', ligne(nom))
const cellules = (nom: string) => [...ligne(nom).cells].slice(0, -1).map((c) => c.textContent)
/** Première colonne du tableau ouvert, ligne par ligne. */
const lignes = () => screen.getAllByRole('row').slice(1).map((l) => (l as HTMLTableRowElement).cells[0].textContent)
/** Champ de la fenêtre sous ce libellé : le HTML ne les relie pas. */
const champ = (libelle: string) => within(fenetre()).getByText(libelle).closest('.prest-fg')!.querySelector('input, select, textarea')!
const etapes = () => within(fenetre()).getAllByPlaceholderText('Ex: Diagnostic visuel')
/** Prix bas, prix haut et case « Fourchette » d'un bloc de prix. */
function prix(titre: string) {
  const bloc = within(within(fenetre()).getByText(titre).closest('.prest-price-block') as HTMLElement)
  const [bas, haut] = bloc.getAllByRole('spinbutton')
  return { bas, haut, fourchette: bloc.getByRole('checkbox') }
}
/** Contenu de tous les champs de la fenêtre, dans l'ordre. */
const contenu = () => [...fenetre().querySelectorAll<HTMLInputElement>('input, select, textarea')]
  .map((c) => (c.type === 'checkbox' ? c.checked : c.value))
function creer(nom: string) {
  cliquer(/^\+ (Ajouter|Adicionar)$/)
  saisir(champ(h.locale === 'pt' ? 'Designação *' : 'Désignation *'), nom)
  cliquer(/^(Créer|Criar)$/)
}

formulaireIsoleParTest()
beforeEach(() => {
  h.locale = 'fr'
  viderTableServices()
  vi.clearAllMocks()
})

describe('Prestations BTP — ce qui est enregistré et publié, au caractère près', () => {
  it('prestation créée à prix fixe : nom tel quel, description et étapes nettoyées, puis service relié, retiré avec elle', async () => {
    ouvrirEcran()
    const ecritures = vi.spyOn(Storage.prototype, 'setItem')
    cliquer('+ Ajouter')
    saisir(champ('Désignation *'), 'Chape liquide ')
    saisir(champ('Description du motif'), '  Chape autonivelante ')
    cliquer('+ Ajouter', fenetre())
    cliquer('+ Ajouter', fenetre())
    saisir(etapes()[0], ' Préparation ')
    // L'étape garde l'unité choisie au moment de son ajout ; la seconde, restée vide, n'est pas enregistrée.
    saisir(champ('Unité'), 'ml')
    saisir(prix(PRIX_CLIENT).bas, '35.5')
    cliquer('Créer')
    const creee = {
      id: 8, name: 'Chape liquide ', type: 'prest', lot: 'gros_oeuvre', unit: 'ml', price: { min: 35.5, max: 35.5 }, priceAchat: null,
      description: 'Chape autonivelante', etapes: [{ label: 'Préparation', unit: 'm²' }],
    }
    expect(fenetre()).toBeNull()
    expect(ecritures.mock.calls).toEqual([[CLE, JSON.stringify([DALLE, CIMENT, creee])]])
    await waitFor(() => expect(ecritures).toHaveBeenCalledTimes(2))
    expect(ecritures).toHaveBeenLastCalledWith(CLE, JSON.stringify([DALLE, CIMENT, { ...creee, supabase_id: 'svc-1' }]))
    expect(ecrituresServices()).toEqual([{
      operation: 'insert', filtres: [],
      charge: {
        artisan_id: FICHE.id, name: 'Chape liquide ', description: 'Chape autonivelante [unit:ml|min:35.5|max:35.5]', duration_minutes: null,
        price_ht: 35.5, price_ttc: 35.5, active: true,
      },
    }])
    supprimer('Chape liquide')
    await waitFor(() => expect(ecrituresServices().slice(1)).toEqual([{ operation: 'delete', filtres: [['id', 'svc-1']] }]))
  })

  it('prestation modifiée : prix cachés des étapes et champs inconnus gardés, prix haut ramené au prix bas sans fourchette', async () => {
    ouvrirEcran()
    const ecritures = vi.spyOn(Storage.prototype, 'setItem')
    modifier('Dalle béton')
    expect(contenu()).toEqual(['Dalle béton', 'Dalle coulée', 'prest', 'gros_oeuvre', 'm²', 'Coffrage', 'Coulage', 'Cure', true, '55', '75'])
    saisir(etapes()[0], 'Coffrage bois')
    fireEvent.click(within(fenetre()).getAllByRole('button', { name: 'Supprimer étape' })[2])
    fireEvent.click(prix(PRIX_CLIENT).fourchette)
    cliquer('Enregistrer')
    const modifiee = {
      ...DALLE, price: { min: 55, max: 55 }, etapes: [{ label: 'Coffrage bois', price: 20, unit: 'm²' }, { label: 'Coulage' }], priceAchat: null,
    }
    await waitFor(() => expect(ecrituresServices()).toEqual([{
      operation: 'update', filtres: [['id', 'svc-dalle']],
      charge: {
        artisan_id: FICHE.id, name: 'Dalle béton', description: 'Dalle coulée [unit:m²|min:55|max:55]', duration_minutes: null,
        price_ht: 55, price_ttc: 55, active: true,
      },
    }]))
    expect(ecritures.mock.calls).toEqual([[CLE, JSON.stringify([modifiee, CIMENT])]])
  })

  it('fourchettes rouvertes et enregistrées telles quelles ; la fiche publique reçoit le prix bas et le prix haut', async () => {
    const enduit = { ...CIMENT, name: 'Enduit', priceAchat: { min: 14, max: 16.5 } }
    ouvrirEcran([DALLE, enduit])
    modifier('Dalle béton')
    // Un prix effacé vaut 0.
    saisir(prix(PRIX_CLIENT).haut, '')
    expect(prix(PRIX_CLIENT).haut).toHaveValue(0)
    saisir(prix(PRIX_CLIENT).haut, '80')
    cliquer('Enregistrer')
    await waitFor(() => expect(ecrituresServices().map((d) => d.charge)).toEqual([
      expect.objectContaining({ description: 'Dalle coulée [unit:m²|min:55|max:80]', price_ht: 55, price_ttc: 80 }),
    ]))
    cliquer(/Matériaux/)
    modifier('Enduit')
    cliquer('Enregistrer')
    expect(JSON.parse(enregistre()!)[1]).toEqual(enduit)
  })

  it('deux prestations du même nom, une seule publiée : l’autre reçoit son propre service', async () => {
    const { supabase_id: relie, ...jumelle } = DALLE
    tableServices.publies = [{ id: relie, name: DALLE.name, description: 'Dalle coulée [unit:m²|min:55|max:75]', duration_minutes: null }]
    ouvrirEcran([DALLE, { ...jumelle, id: 4 }])
    await waitFor(() => expect(JSON.parse(enregistre()!)[1].supabase_id).toBe('svc-1'))
  })

  it('matériau et frais divers : enregistrés avec leurs fourchettes, jamais publiés', async () => {
    ouvrirEcran()
    cliquer(/Matériaux/)
    cliquer('+ Ajouter')
    saisir(champ('Désignation *'), 'Enduit')
    saisir(champ('Corps d\'état / Lot'), 'peinture')
    saisir(champ('Référence / Marque'), 'E-25')
    saisir(champ('Fournisseur'), 'Négoce du Port')
    fireEvent.click(prix(PRIX_ACHAT).fourchette)
    saisir(prix(PRIX_ACHAT).bas, '14')
    saisir(prix(PRIX_ACHAT).haut, '16.5')
    saisir(prix(PRIX_VENTE).bas, '21')
    cliquer('Créer')
    cliquer(/Frais divers/)
    cliquer('+ Ajouter')
    expect(within(fenetre()).queryByText('Corps d\'état / Lot')).toBeNull()
    saisir(champ('Désignation *'), 'Benne')
    fireEvent.click(prix(PRIX_CLIENT).fourchette)
    saisir(prix(PRIX_CLIENT).haut, '320')
    saisir(prix(PRIX_CLIENT).bas, '250')
    cliquer('Créer')
    expect(enregistre()).toBe(JSON.stringify([
      DALLE, CIMENT,
      {
        id: 8, name: 'Enduit', type: 'mat', lot: 'peinture', unit: 'm²', price: { min: 21, max: 21 }, priceAchat: { min: 14, max: 16.5 },
        ref: 'E-25', supplier: 'Négoce du Port',
      },
      { id: 9, name: 'Benne', type: 'frais', lot: 'gros_oeuvre', unit: 'm²', price: { min: 250, max: 320 }, priceAchat: null },
    ]))
    await new Promise((r) => setTimeout(r, 20))
    expect(tableServices.demandes).toEqual([])
  })

  it('catégorie changée dans la fenêtre : le prix d’achat ne reste que pour un matériau', () => {
    ouvrirEcran()
    cliquer(/Matériaux/)
    modifier('Ciment')
    saisir(champ('Catégorie'), 'mat')
    expect(prix(PRIX_ACHAT).bas).toHaveValue(8)
    saisir(champ('Catégorie'), 'frais')
    saisir(champ('Catégorie'), 'mat')
    expect(prix(PRIX_ACHAT).bas).toHaveValue(0)
    saisir(champ('Catégorie'), 'frais')
    cliquer('Enregistrer')
    expect(enregistre()).toBe(JSON.stringify([DALLE, { ...CIMENT, type: 'frais', priceAchat: null }]))
  })

  it('prestation devenue frais divers : sans description ni étapes, et rien n’est envoyé (son service reste publié)', async () => {
    ouvrirEcran([DALLE])
    modifier('Dalle béton')
    saisir(champ('Catégorie'), 'frais')
    cliquer('Enregistrer')
    const { description: _description, etapes: _etapes, ...reste } = DALLE
    expect(enregistre()).toBe(JSON.stringify([{ ...reste, type: 'frais', priceAchat: null }]))
    await new Promise((r) => setTimeout(r, 20))
    expect(tableServices.demandes).toEqual([])
  })

  it('étapes d’un ancien catalogue, écrites en simples textes : reprises dans la fenêtre et enregistrées au format actuel', () => {
    const ancienne = { id: 1, name: 'Ancienne', type: 'prest', lot: 'gros_oeuvre', unit: 'forfait', price: { min: 0, max: 0 }, supabase_id: 'svc-a' }
    ouvrirEcran([{ ...ancienne, etapes: ['Coffrage', 'Coulage'] }])
    modifier('Ancienne')
    expect(etapes().map((e) => (e as HTMLInputElement).value)).toEqual(['Coffrage', 'Coulage'])
    cliquer('Enregistrer')
    expect(JSON.parse(enregistre()!)[0].etapes).toEqual([{ label: 'Coffrage' }, { label: 'Coulage' }])
  })

  it('suppression : l’élément quitte le catalogue enregistré, et son service la fiche publique s’il en a un', async () => {
    ouvrirEcran()
    cliquer(/Matériaux/)
    supprimer('Ciment')
    expect(enregistre()).toBe(JSON.stringify([DALLE]))
    cliquer(/Prestations/)
    supprimer('Dalle béton')
    expect(enregistre()).toBe('[]')
    await waitFor(() => expect(tableServices.demandes).toEqual([{ operation: 'delete', filtres: [['id', 'svc-dalle']] }]))
  })
})

describe('Prestations BTP — échecs', () => {
  it('navigateur plein : la prestation s’affiche et se publie, l’ancien catalogue reste enregistré, la console le dit', async () => {
    ouvrirEcran()
    remplirLeStockage()
    creer('Chape liquide')
    expect(lignes()).toEqual(['Dalle béton', 'Chape liquide'])
    expect(console.warn).toHaveBeenCalledWith('[prestations] persist', expect.any(DOMException))
    await waitFor(() => expect(ecrituresServices()).toHaveLength(1))
    expect(enregistre()).toBe(JSON.stringify([DALLE, CIMENT]))
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each([
    ['insert', 'refus', '[prestations] supabase insert failed', () => creer('Chape'), ['svc-dalle', undefined]],
    ['insert', 'coupure', '[prestations] supabase sync threw', () => creer('Chape'), ['svc-dalle', undefined]],
    ['update', 'refus', '[prestations] supabase update failed', () => { modifier('Dalle béton'); cliquer('Enregistrer') }, ['svc-dalle']],
    ['update', 'coupure', '[prestations] supabase sync threw', () => { modifier('Dalle béton'); cliquer('Enregistrer') }, ['svc-dalle']],
    ['delete', 'refus', '[prestations] supabase delete failed', () => supprimer('Dalle béton'), []],
    ['delete', 'coupure', '[prestations] supabase delete threw', () => supprimer('Dalle béton'), []],
  ] as const)('fiche publique, %s en échec (%s) : le catalogue est enregistré quand même, sans message', async (operation, panne, avertissement, agir, services) => {
    tableServices.pannes[operation] = panne
    ouvrirEcran([DALLE])
    agir()
    await waitFor(() => expect(console.warn).toHaveBeenCalledWith(avertissement, expect.anything()))
    expect((JSON.parse(enregistre()!) as Array<{ supabase_id?: string }>).map((e) => e.supabase_id)).toEqual(services)
    expect(toast.error).not.toHaveBeenCalled()
  })

  it.each(['refus', 'coupure'] as const)('services déjà publiés illisibles au chargement (%s) : rien n’est publié', async (panne) => {
    tableServices.pannes.select = panne
    const { supabase_id: _relie, ...jamaisPubliee } = DALLE
    ouvrirEcran([jamaisPubliee])
    await waitFor(() => expect(console.warn).toHaveBeenCalledWith('[prestations] lecture des services publiés impossible', expect.anything()))
    expect(ecrituresServices()).toEqual([])
    expect(enregistre()).toBe(JSON.stringify([jamaisPubliee]))
  })

  it('fiche sans identifiant : ni lecture ni écriture, un ajout est refusé', () => {
    monter({ company_name: 'BATIR TEST SAS' } as unknown as Artisan)
    creer('Chape')
    expect(toast.error).toHaveBeenCalledWith('Catalogue en cours de chargement : patientez un instant avant de le modifier.')
    expect(fetch).not.toHaveBeenCalled()
    expect(localStorage).toHaveLength(0)
  })

  it.each([
    ['fr', {
      indisponible: 'Catalogue de prestations indisponible : impossible de vérifier celui enregistré pour votre compte. Rechargez la page ; rien n\'a été modifié.',
      relecture: 'Catalogue de prestations indisponible : nouvelle tentative de chargement en cours ; rien n\'a été modifié. Recommencez une fois le catalogue affiché.',
      enCours: 'Catalogue en cours de chargement : patientez un instant avant de le modifier.',
      perime: 'Cet élément ne correspond plus au catalogue affiché : rien n\'a été modifié. Annulez, puis rouvrez-le depuis la liste pour le modifier.',
    }],
    ['pt', {
      indisponible: 'Catálogo de serviços indisponível: não foi possível verificar o que está guardado na sua conta. Recarregue a página; nada foi alterado.',
      relecture: 'Catálogo de serviços indisponível: nova tentativa de carregamento em curso; nada foi alterado. Volte a tentar quando o catálogo aparecer.',
      enCours: 'Catálogo ainda a carregar: aguarde um instante antes de o alterar.',
      perime: 'Este elemento já não corresponde ao catálogo apresentado: nada foi alterado. Cancele e volte a abri-lo a partir da lista para o editar.',
    }],
  ] as const)('messages exacts (%s) : pendant la lecture, après un échec, élément remplacé entre-temps', async (locale, textes) => {
    h.locale = locale
    monter()
    // La réponse du serveur n'est pas encore arrivée, puis elle ne dit rien d'utilisable.
    creer('Chape')
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(2))
    // La restauration recopie un catalogue ; l'ajout refusé relance la lecture, qui l'affiche.
    localStorage.setItem(CLE, JSON.stringify([DALLE]))
    cliquer(/^(Créer|Criar)$/)
    cliquer(/^(Annuler|Cancelar)$/)
    fireEvent.click(within(ligne('Dalle béton')).getByRole('button', { name: /^(Modifier|Editar)$/ }))
    fireEvent.click(within(ligne('Dalle béton')).getByRole('button', { name: '✕' }))
    cliquer(/^(Enregistrer|Guardar)$/)
    expect(vi.mocked(toast.error).mock.calls).toEqual([[textes.enCours], [textes.indisponible], [textes.relecture], [textes.perime]])
    expect(enregistre()).toBe('[]')
  })

  it.each([
    ['fr', 'Votre catalogue contient encore 1 élément d\'exemple ajouté automatiquement à la création du compte, jamais modifié. Ce que vous avez créé ou modifié n\'est pas concerné.',
      'Retirer cet élément d\'exemple ? Cette action est définitive.', 'Exemple retiré : 1 élément.'],
    ['pt', 'O seu catálogo ainda contém 1 elemento de exemplo adicionado automaticamente na criação da conta e nunca alterado. O que criou ou alterou não é afetado.',
      'Remover este elemento de exemplo? Esta ação é definitiva.', 'Exemplo removido: 1 elemento.'],
  ] as const)('dernier élément de l’ancien exemple (%s) : textes au singulier', async (locale, bandeau, question, retire) => {
    h.locale = locale
    ouvrirEcran([exempleAncienTelQuEnregistre('module').find((e) => e.type === 'mat')!, CIMENT])
    expect(screen.getByText(bandeau)).toBeInTheDocument()
    cliquer(/^(Retirer l'exemple|Remover o exemplo)$/)
    expect(screen.getByText(question)).toBeInTheDocument()
    cliquer(/^Confirm/)
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(retire))
    expect(enregistre()).toBe(JSON.stringify([CIMENT]))
  })
})

describe('Prestations BTP — catalogue illisible dans ce navigateur', () => {
  beforeEach(() => { localStorage.setItem(CLE, '[{"id":1') })

  it('celui du serveur affiché (pt) : l’exemple ne se retire pas, le focus revient au bouton', async () => {
    h.locale = 'pt'
    vi.mocked(fetch).mockResolvedValue(duServeur({ [CLE]: exempleAncienTelQuEnregistre('module').slice(0, 1) }))
    monter()
    fireEvent.click(await screen.findByRole('button', { name: 'Remover o exemplo' }))
    cliquer('Confirmar')
    expect(toast.error).toHaveBeenCalledWith('O catálogo guardado neste navegador está ilegível: nada foi removido.')
    expect(screen.getByRole('button', { name: 'Remover o exemplo' })).toHaveFocus()
    expect(enregistre()).toBe('[{"id":1')
  })

  it('aucun au serveur : liste vide, et aucun exemple à retirer de l’ancienne copie des devis, qui ne s’en servent plus', async () => {
    vi.mocked(fetch).mockResolvedValue(duServeur({}))
    localStorage.setItem(cleAncienne(FICHE), JSON.stringify(exempleAncienTelQuEnregistre('formulaire').slice(0, 1)))
    monter()
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(screen.queryByRole('button', { name: 'Retirer l\'exemple' })).toBeNull()
    // Le catalogue était bien chargé : un ajout est accepté.
    creer('Chape')
    expect(lignes()).toEqual(['Chape'])
  })
})

describe('Prestations BTP — autre fiche, autre onglet', () => {
  it('fiche changée avant la réponse du serveur : cette réponse est ignorée', async () => {
    let repondre!: (reponse: Response) => void
    vi.mocked(fetch).mockReturnValueOnce(new Promise((resolve) => { repondre = resolve }))
    localStorage.setItem(cle(AUTRE_FICHE), JSON.stringify([{ ...DALLE, name: 'Chape' }]))
    const { rerender } = monter()
    await waitFor(() => expect(fetch).toHaveBeenCalledOnce())
    rerender(ecran(AUTRE_FICHE))
    await act(async () => { repondre(duServeur({ [CLE]: [DALLE] })); await new Promise((r) => setTimeout(r, 20)) })
    expect(lignes()).toEqual(['Chape'])
  })

  it('retrait de l’exemple demandé pour une fiche : la question n’est pas posée pour la suivante', () => {
    const exemple = exempleAncienTelQuEnregistre('module').slice(0, 1)
    localStorage.setItem(cle(AUTRE_FICHE), JSON.stringify(exemple))
    const { rerender } = ouvrirEcran(exemple)
    cliquer('Retirer l\'exemple')
    expect(screen.queryByRole('button', { name: 'Confirmer' })).not.toBeNull()
    rerender(ecran(AUTRE_FICHE))
    expect(screen.queryByRole('button', { name: 'Confirmer' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retirer l\'exemple' })).not.toBeNull()
  })

  it('fiche sans catalogue, puis une autre qui en a un : l’ancienne copie des devis ne compte plus dans le bandeau', async () => {
    vi.mocked(fetch).mockResolvedValue(duServeur({}))
    const ancienne = JSON.stringify(exempleAncienTelQuEnregistre('formulaire').slice(0, 2))
    for (const fiche of [FICHE, AUTRE_FICHE]) localStorage.setItem(cleAncienne(fiche), ancienne)
    localStorage.setItem(cle(AUTRE_FICHE), JSON.stringify([DALLE]))
    const { rerender } = monter()
    await screen.findByText(/^Vos devis proposent encore 2 éléments d'exemple/)
    rerender(ecran(AUTRE_FICHE))
    expect(lignes()).toEqual(['Dalle béton'])
    expect(screen.queryByRole('button', { name: 'Retirer l\'exemple' })).toBeNull()
  })

  it('exemple de l’ancienne copie des devis (pt) : un catalogue enregistré entre-temps par un autre onglet prend sa place, le bandeau s’en va', async () => {
    h.locale = 'pt'
    vi.mocked(fetch).mockResolvedValue(duServeur({}))
    localStorage.setItem(cleAncienne(FICHE), JSON.stringify(exempleAncienTelQuEnregistre('formulaire').slice(0, 1)))
    monter()
    await screen.findByText('Os seus orçamentos ainda propõem 1 elemento de exemplo adicionado automaticamente na criação da conta e nunca alterado. O que criou ou alterou não é afetado.')
    localStorage.setItem(CLE, JSON.stringify([DALLE]))
    cliquer('Remover o exemplo')
    cliquer('Confirmar')
    expect(toast).toHaveBeenCalledWith('O catálogo já não contém elementos de exemplo.')
    expect(lignes()).toEqual(['Dalle béton'])
    expect(screen.queryByRole('button', { name: 'Remover o exemplo' })).toBeNull()
  })
})

describe('Prestations BTP — ce qui est affiché', () => {
  it.each([
    ['aucun métier reconnu : tous les lots', {}, LOTS],
    ['métiers de la fiche : leurs lots seulement', { category: 'Électricien', specialties: ['PLOMBERIE'] }, ['Plomberie / CVC', 'Électricité']],
    ['métier dit par le nom ou la présentation', { company_name: 'Façades du Port', bio: 'Pose de fenêtres' }, ['Menuiseries', 'Peinture / Revêtements']],
    ['fiche encore vide : tous les lots', { company_name: '' }, LOTS],
  ])('lots proposés, %s', (_cas, fiche, attendus) => {
    const { container } = ouvrirEcran([], { ...FICHE, ...fiche } as unknown as Artisan)
    const onglets = [...container.querySelectorAll('.prest-lot-tab')]
    expect(onglets.map((o) => o.textContent)).toEqual(attendus)
    expect(onglets.map((o) => o.classList.contains('active'))).toEqual(attendus.map((_, i) => i === 0))
  })

  it('métiers de la fiche changés : le lot ouvert, plus proposé, laisse la place au premier', () => {
    const { container, rerender } = ouvrirEcran()
    cliquer('Couverture')
    rerender(ecran({ ...FICHE, category: 'Électricien' } as Artisan))
    expect(container.querySelector('.prest-lot-tab.active')).toHaveTextContent('Électricité')
  })

  it('recherche sans accents ni majuscules, sur le nom, la référence et le fournisseur ; les prestations, dans le lot ouvert seulement', () => {
    ouvrirEcran([
      DALLE, { ...DALLE, id: 4, name: 'Dallage extérieur' }, { ...DALLE, id: 5, name: 'Étanchéité', lot: 'couverture' }, CIMENT,
      { ...CIMENT, id: 8, name: 'Acier', ref: undefined, supplier: undefined },
    ])
    const chercher = (texte: string) => saisir(screen.getByPlaceholderText('Rechercher une prestation, un matériau…'), texte)
    expect(lignes()).toEqual(['Dalle béton', 'Dallage extérieur'])
    chercher('EXTERIEUR')
    expect(lignes()).toEqual(['Dallage extérieur'])
    chercher('etanch')
    expect(lignes()).toEqual(['Aucune prestation dans ce lot.'])
    cliquer('Couverture')
    expect(lignes()).toEqual(['Étanchéité'])
    cliquer(/Matériaux/)
    for (const texte of ['cem ii', 'etoile', 'CIMENT']) {
      chercher(texte)
      expect(lignes()).toEqual(['Ciment'])
    }
    chercher('  ')
    expect(lignes()).toEqual(['Ciment', 'Acier'])
  })

  it('tableaux des matériaux et des frais divers : prix, unités, valeurs absentes', () => {
    ouvrirEcran([
      CIMENT, { id: 8, name: 'Acier', type: 'mat', lot: 'gros_oeuvre', unit: 'kg', price: { min: 2, max: 2 }, priceAchat: null },
      { id: 9, name: 'Benne', type: 'frais', lot: 'gros_oeuvre', unit: 'u', price: { min: 250, max: 320 } },
      { id: 10, name: 'Déplacement', type: 'frais', lot: 'gros_oeuvre', unit: 'forfait', price: { min: 40, max: 40 } },
    ])
    cliquer(/Matériaux/)
    expect(cellules('Ciment')).toEqual(['Ciment', 'CEM II', 'sac', '8 €', '12 € – 12,50 €', 'Négoce Étoile'])
    expect(cellules('Acier')).toEqual(['Acier', '—', 'kg', '—', '2 €', '—'])
    cliquer(/Frais divers/)
    expect(cellules('Benne')).toEqual(['Benne', 'u', '250 € – 320 € / u', '300 € – 384 € / u'])
    expect(cellules('Déplacement')).toEqual(['Déplacement', 'forfait', '40 €', '48 €'])
  })

  it.each([
    ['fr', 'Unité', UNITES],
    ['pt', 'Unidade', [
      'm²', 'ml', 'm', 'm³', 'u', 'pç', 'cj', 'lote', 'pt', 'kg', 't', 'L', 'saco', 'rolo', 'palete', 'contentor', 'camião', 'h', 'dia', 'semana', 'vg',
    ]],
  ] as const)('unités proposées (%s) : ordre du chantier ; l’abréviation française est celle enregistrée', (locale, libelle, attendues) => {
    h.locale = locale
    ouvrirEcran()
    cliquer(/^\+ (Ajouter|Adicionar)$/)
    const { options } = champ(libelle) as HTMLSelectElement
    expect([...options].map((o) => o.text)).toEqual(attendues)
    expect([...options].map((o) => o.value)).toEqual(UNITES)
  })

  it('fenêtre d’ajout : vide à chaque ouverture, dans la vue et le lot ouverts ; fermée sans enregistrer, rien n’est écrit', () => {
    ouvrirEcran()
    cliquer('Couverture')
    cliquer('+ Ajouter')
    saisir(champ('Désignation *'), '   ')
    expect(within(fenetre()).getByRole('button', { name: 'Créer' })).toBeDisabled()
    saisir(champ('Désignation *'), 'Abandonnée')
    fireEvent.click(prix(PRIX_CLIENT).fourchette)
    saisir(prix(PRIX_CLIENT).haut, '90')
    cliquer('+ Ajouter', fenetre())
    fireEvent.click(fenetre())
    expect(fenetre()).not.toBeNull()
    // Clic à côté de la fenêtre.
    fireEvent.click(fenetre().parentElement!)
    expect(fenetre()).toBeNull()
    cliquer('+ Ajouter')
    expect(contenu()).toEqual(['', '', 'prest', 'couverture', 'm²', false, '0', '0'])
    cliquer('Annuler')
    // Matériau : premier lot de la société, pas celui ouvert dans les prestations.
    cliquer(/Matériaux/)
    cliquer('+ Ajouter')
    expect(contenu()).toEqual(['', 'mat', 'gros_oeuvre', 'm²', '', '', false, '0', '0', false, '0', '0'])
    cliquer('Annuler')
    expect(enregistre()).toBe(JSON.stringify([DALLE, CIMENT]))
  })
})
