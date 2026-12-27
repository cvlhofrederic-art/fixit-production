// Tableaux de lignes de l'éditeur final de devis et de factures (Lignes) : ce qu'ils montrent, chaque geste, et ce qui
// s'enregistre. Les règles de calcul sont celles des hooks du formulaire actuel, sous les vraies sections.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const langue = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (original) => ({
  traducteurPour: (await original<typeof import('@/lib/i18n/context')>()).traducteurPour,
  useTranslation: () => ({ t: (cle: string) => cle, locale: langue.locale }),
  useLocale: () => langue.locale,
}))
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())

import { toast } from 'sonner'
import { ID_TABLE_ACOMPTES_DEDUITS } from '@/lib/devis-totals'
import { propre } from '../helpers/ecran-final'
import { banc, chiffrer, choixDe, cliquer, ecrire, ligne, ouvrir, sections, SOCIETE_PT, tableau } from '../helpers/editeur-lignes'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

formulaireIsoleParTest()
beforeEach(() => { langue.locale = 'fr' })

const MAIN = "Main d'œuvre"
const PRESTATIONS = [
  { id: 'p1', name: 'Pose de carrelage', price_ht: 45, price_ttc: 45, active: true, description: '[unit:m2]', validation_status: 'approved' },
  { id: 'p2', name: 'Peinture des murs', price_ht: 0, price_ttc: 0, active: true, description: '', validation_status: 'approved' },
]
const rempli = { docType: 'devis', status: 'brouillon', lines: [ligne(1, 'Ravalement', { qty: 2, priceHT: 100 })], materialLines: [], fraisLines: [] }

describe('document neuf', () => {
  it('trois tableaux nommés ; les matériaux et les frais, encore vierges, se montrent vides', async () => {
    const { container } = await ouvrir()
    expect(sections(container).slice(0, 3)).toEqual([MAIN, 'Matériaux', 'Frais annexes'])
    expect(propre(tableau(MAIN).getByText('1 ligne').textContent)).toBe('1 ligne')
    for (const nom of ['Matériaux', 'Frais annexes']) {
      expect(tableau(nom).getByText('vide')).toBeInTheDocument()
      expect(tableau(nom).getByText('Aucune ligne pour le moment')).toBeInTheDocument()
    }
    expect(tableau('Matériaux').getByRole('button', { name: 'Importer un devis fournisseur' })).toBeEnabled()
    expect(tableau(MAIN).queryByRole('button', { name: 'Importer un devis fournisseur' })).toBeNull()
  })

  it('« Ligne » ouvre la ligne vierge que le logiciel tient déjà prête, et y met le clavier', async () => {
    await ouvrir()
    cliquer('Ligne', tableau('Matériaux'))
    expect(banc.ed.materialLines).toHaveLength(1)
    expect(tableau('Matériaux').getByLabelText('Désignation, ligne 1')).toHaveFocus()
    // Éliminée sans rien y écrire : le tableau redevient vide, il ne disparaît pas.
    cliquer('Supprimer la ligne 1', tableau('Matériaux'))
    expect(tableau('Matériaux').getByText('vide')).toBeInTheDocument()
    expect(banc.ed.materialLinesEnabled).toBe(true)
  })

  it('en portugais, pour une société portugaise : ses taux, et pas de remise', async () => {
    langue.locale = 'pt'
    const { container } = await ouvrir({ societe: SOCIETE_PT })
    expect(sections(container).slice(0, 3)).toEqual(['Mão de obra', 'Materiais', 'Despesas acessórias'])
    const entetes = [...container.querySelectorAll('section:first-of-type thead th')].map((e) => propre(e.textContent))
    expect(entetes).toEqual(['Designação', 'Qt.', 'Un.', 'P. unit. s/ IVA', 'IVA', '', 'Total', ''])
    expect(choixDe(tableau('Mão de obra').getByLabelText('Taxa de IVA, linha 1'))).toEqual(['23 %', '13 %', '6 %', '0 %'])
    expect(screen.queryByLabelText('Desconto, linha 1')).toBeNull()
  })

  it.each([
    ['pt', ['pç', 'cj', 'lote', 'saco', 'rolo', 'vg'], ['pce', 'ens', 'lot', 'sac']], ['fr', ['pce', 'ens', 'lot', 'sac', 'rouleau', 'forfait'], ['pç', 'cj']],
  ] as const)('unités, écran %s : les abréviations de la langue, celles que le PDF écrit', async (locale, attendues, etrangeres) => {
    langue.locale = locale
    await ouvrir({ societe: locale === 'pt' ? SOCIETE_PT : undefined })
    const unites = choixDe(screen.getByLabelText(locale === 'pt' ? 'Unidade, linha 1' : 'Unité, ligne 1'))
    expect(unites).toEqual(expect.arrayContaining([...attendues]))
    expect(unites.filter((unite) => (etrangeres as readonly (string | undefined)[]).includes(unite))).toEqual([])
  })

  it('écran français, société portugaise : mots français, taux portugais, pas de remise', async () => {
    await ouvrir({ societe: SOCIETE_PT })
    expect(choixDe(screen.getByLabelText('Taux de TVA, ligne 1'))).toEqual(['23 %', '13 %', '6 %', '0 %'])
    expect(screen.queryByLabelText('Remise, ligne 1')).toBeNull()
  })
})

describe('une ligne', () => {
  it('désignation, description, quantité, unité, prix à quatre décimales et taux', async () => {
    await ouvrir()
    ecrire(screen.getByLabelText('Désignation, ligne 1'), 'Enduit\nde façade')
    ecrire(screen.getByLabelText('Description, ligne 1'), 'Deux passes')
    chiffrer(screen.getByLabelText('Quantité, ligne 1'), '12,5')
    ecrire(screen.getByLabelText('Unité, ligne 1'), 'm2')
    chiffrer(screen.getByLabelText('Prix unitaire HT, ligne 1'), '9,0909')
    ecrire(screen.getByLabelText('Taux de TVA, ligne 1'), '10')
    expect(banc.ed.lines[0]).toMatchObject({ description: 'Enduit de façade', lineDetail: 'Deux passes', qty: 12.5, unit: 'm2', priceHT: 9.0909, tvaRate: 10 })
    const montants = ['Total HT, ligne 1', 'Total TTC, ligne 1'].map((nom) => propre(screen.getByLabelText<HTMLInputElement>(nom).value))
    expect(montants).toEqual(['113,64 €', '125 €'])
  })

  it('total hors taxe ou taxe comprise saisi : le prix unitaire suit', async () => {
    await ouvrir({ ouvert: rempli })
    chiffrer(screen.getByLabelText('Total HT, ligne 1'), '500')
    expect(banc.ed.lines[0].priceHT).toBe(250)
    chiffrer(screen.getByLabelText('Total TTC, ligne 1'), '240')
    expect(banc.ed.lines[0].priceHT).toBe(100)
  })

  it('remise en %, passée en €, puis total qui ne se corrige plus', async () => {
    await ouvrir({ ouvert: rempli })
    const remise = screen.getByLabelText('Remise, ligne 1')
    expect(screen.queryByRole('button', { name: 'Passer en €' })).toBeNull()
    chiffrer(remise, '10')
    expect(banc.ed.lines[0].remise).toEqual({ type: 'pourcentage', valeur: 10 })
    expect(screen.queryByLabelText('Total HT, ligne 1')).toBeNull()
    expect(screen.getByTitle('Total après remise')).toHaveTextContent('180 €')
    fireEvent.focus(remise)
    cliquer('Passer en €')
    expect(banc.ed.lines[0].remise).toEqual({ type: 'montant', valeur: 20 })
    chiffrer(remise, '0')
    expect(banc.ed.lines[0].remise).toBeUndefined()
  })

  it('étapes une par une, Entrée ajoute la suivante, quinze au plus', async () => {
    await ouvrir({ ouvert: rempli })
    cliquer('Ajouter une étape à la ligne 1')
    expect(screen.getByLabelText('Étape 1, ligne 1')).toHaveFocus()
    ecrire(screen.getByLabelText('Étape 1, ligne 1'), 'Lavage')
    fireEvent.keyDown(screen.getByLabelText('Étape 1, ligne 1'), { key: 'Enter' })
    ecrire(screen.getByLabelText('Étape 2, ligne 1'), 'Finition')
    cliquer("Supprimer l'étape 1")
    expect(banc.ed.lines[0].etapes?.map(({ designation }) => designation)).toEqual(['Finition'])
    for (let n = 1; n < 15; n += 1) cliquer('Ajouter une étape à la ligne 1')
    expect(banc.ed.lines[0].etapes).toHaveLength(15)
    expect(screen.queryByRole('button', { name: 'Ajouter une étape à la ligne 1' })).toBeNull()
    expect(screen.getByText('Maximum 15 étapes par prestation')).toBeInTheDocument()
  })

  it('la dernière ligne du premier tableau ne se supprime pas', async () => {
    await ouvrir({ ouvert: rempli })
    cliquer('Ligne', tableau(MAIN))
    expect(screen.getByLabelText('Désignation, ligne 2')).toHaveFocus()
    cliquer('Supprimer la ligne 2')
    cliquer('Supprimer la ligne 1')
    expect(banc.ed.lines).toHaveLength(1)
    expect(toast.error).toHaveBeenCalled()
  })

  it('un matériau n’a pas d’étapes', async () => {
    await ouvrir()
    cliquer('Ligne', tableau('Matériaux'))
    expect(tableau('Matériaux').queryByRole('button', { name: /étape/ })).toBeNull()
  })
})

describe('catalogue', () => {
  const ouvrirLeCatalogue = (nom: string) => cliquer('Catalogue Services', tableau(nom))

  it('la prestation remplit la ligne encore vierge, avec son prix et son unité', async () => {
    await ouvrir({ services: PRESTATIONS })
    ouvrirLeCatalogue(MAIN)
    const fenetre = within(screen.getByRole('dialog'))
    expect(fenetre.getByText('à chiffrer')).toBeInTheDocument()
    cliquer(/Pose de carrelage/, fenetre)
    await waitFor(() => expect(banc.ed.lines[0]).toMatchObject({ description: 'Pose de carrelage', priceHT: 45, unit: 'm2' }))
    expect(banc.ed.lines).toHaveLength(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Ligne ajoutée : Pose de carrelage')
  })

  it('lignes déjà écrites : une de plus par défaut, ou celle que l’on choisit de remplacer', async () => {
    await ouvrir({ ouvert: rempli, services: PRESTATIONS })
    ouvrirLeCatalogue(MAIN)
    cliquer(/Pose de carrelage/, within(screen.getByRole('dialog')))
    await waitFor(() => expect(banc.ed.lines.map(({ description }) => description)).toEqual(['Ravalement', 'Pose de carrelage']))
    expect(toast.success).toHaveBeenLastCalledWith('Ligne ajoutée : Pose de carrelage')
    ouvrirLeCatalogue(MAIN)
    ecrire(screen.getByLabelText('Ligne à remplir'), '1')
    cliquer(/Peinture des murs/, within(screen.getByRole('dialog')))
    await waitFor(() => expect(banc.ed.lines.map(({ description }) => description)).toEqual(['Peinture des murs', 'Pose de carrelage']))
    expect(toast.success).toHaveBeenLastCalledWith('Ligne remplacée : Peinture des murs')
  })

  it('dans les frais, l’élément arrive sur une ligne neuve sans rien effacer', async () => {
    await ouvrir({ ouvert: { ...rempli, fraisLines: [ligne(4, 'Benne', { priceHT: 90 })] }, services: PRESTATIONS })
    ouvrirLeCatalogue('Frais annexes')
    cliquer(/Pose de carrelage/, within(screen.getByRole('dialog')))
    await waitFor(() => expect(banc.ed.fraisLines).toHaveLength(2))
    expect(banc.ed.fraisLines).toMatchObject([{ id: 4, description: 'Benne', priceHT: 90 }, { id: 5, description: 'Pose de carrelage', priceHT: 45, unit: 'm2' }])
  })

  it('le nom ne se coupe pas au milieu d’un mot, sauf un mot démesuré', async () => {
    const demesure = 'Remplacementcompletdelatoiture'
    await ouvrir({ services: [{ ...PRESTATIONS[0], id: 'p3', name: 'Rénovation de salle de bains' }, { ...PRESTATIONS[0], id: 'p4', name: demesure }] })
    ouvrirLeCatalogue(MAIN)
    const fenetre = within(screen.getByRole('dialog'))
    expect(fenetre.getByText('Rénovation de salle de bains').style.overflowWrap).toBe('')
    expect(fenetre.getByText(demesure).style.overflowWrap).toBe('anywhere')
  })

  it('catalogue vide : dit où créer un élément', async () => {
    await ouvrir()
    ouvrirLeCatalogue('Matériaux')
    if (banc.ed.allMaterials.length > 0) return expect(screen.getByRole('dialog')).toBeInTheDocument()
    return expect(screen.getByText(/Aucun élément dans le catalogue/)).toBeInTheDocument()
  })
})

describe('tableaux', () => {
  it('un tableau de plus, nommé, avec l’unité de sa nature', async () => {
    await ouvrir()
    cliquer('Ajouter un tableau')
    const fenetre = within(screen.getByRole('dialog'))
    // Sans nom : la fenêtre le dit, au lieu d'un bouton gris sans explication.
    cliquer('Créer le tableau', fenetre)
    expect(await fenetre.findByRole('alert')).toHaveTextContent('Donnez un nom au tableau.')
    expect(fenetre.getByLabelText(/^Nom/)).toBeInvalid()
    expect(banc.ed.customTables).toHaveLength(0)
    ecrire(fenetre.getByLabelText(/^Nom/), 'Électricité')
    ecrire(fenetre.getByLabelText(/^Contenu/), 'material')
    await waitFor(() => expect(fenetre.getByRole('button', { name: 'Créer le tableau' })).toBeEnabled())
    cliquer('Créer le tableau', fenetre)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(banc.ed.customTables).toMatchObject([{ name: 'ÉLECTRICITÉ', category: 'material' }])
    expect(tableau('ÉLECTRICITÉ').getByText('1 ligne')).toBeInTheDocument()
  })

  it('renommé, en capitales comme sur le document', async () => {
    await ouvrir()
    ecrire(tableau('Matériaux').getByLabelText('Nom du tableau'), 'Fournitures')
    expect(banc.ed.materialLinesName).toBe('FOURNITURES')
  })

  it('masqué puis rétabli, ses lignes gardées', async () => {
    const { container } = await ouvrir({ ouvert: { ...rempli, materialLines: [ligne(1, 'Enduit', { priceHT: 20 })] } })
    cliquer('Ajouter un tableau')
    fireEvent.click(screen.getByRole('switch', { name: /Matériaux/ }))
    expect(sections(container)).not.toContain('Matériaux')
    fireEvent.click(screen.getByRole('switch', { name: /Matériaux/ }))
    expect(sections(container)).toContain('Matériaux')
    expect(banc.ed.materialLines[0].description).toBe('Enduit')
  })

  it('un tableau ajouté encore vierge s’élimine d’un clic ; rempli, il le demande', async () => {
    const tables = [{ id: 'a', name: 'VIERGE', category: 'labor', lines: [ligne(1, '')] }, { id: 'b', name: 'ISOLATION', category: 'labor', lines: [ligne(1, 'Isolant')] }]
    await ouvrir({ ouvert: { ...rempli, customTables: tables } })
    cliquer('Supprimer le tableau', tableau('VIERGE'))
    expect(banc.ed.customTables.map(({ id }) => id)).toEqual(['b'])
    cliquer('Supprimer le tableau', tableau('ISOLATION'))
    const question = within(screen.getByRole('alertdialog'))
    expect(question.getByText(/« ISOLATION » et ses lignes/)).toBeInTheDocument()
    expect(banc.ed.customTables).toHaveLength(1)
    await act(async () => { cliquer('Supprimer', question) })
    expect(banc.ed.customTables).toHaveLength(0)
  })

  it('supprimer au clavier : le clavier passe au bouton voisin, puis à ce qui permet d’en ajouter, jamais au haut de la page', async () => {
    const tables = [{ id: 'a', name: 'VIERGE', category: 'labor', lines: [ligne(1, '')] }, { id: 'b', name: 'ZINC', category: 'labor', lines: [ligne(1, 'Gouttière')] }]
    await ouvrir({ ouvert: { ...rempli, lines: [ligne(1, 'Un'), ligne(2, 'Deux'), ligne(3, 'Trois')], customTables: tables } })
    const auClavier = (nom: string, dans: ReturnType<typeof tableau>) => {
      dans.getByRole('button', { name: nom }).focus()
      cliquer(nom, dans)
    }
    auClavier('Supprimer la ligne 1', tableau(MAIN))
    expect(tableau(MAIN).getByRole('button', { name: 'Supprimer la ligne 1' })).toHaveFocus()
    auClavier('Supprimer la ligne 2', tableau(MAIN))
    expect(tableau(MAIN).getByRole('button', { name: 'Supprimer la ligne 1' })).toHaveFocus()
    // Dernière ligne : elle emporte son tableau.
    auClavier('Supprimer la ligne 1', tableau('ZINC'))
    await waitFor(() => expect(screen.getByRole('button', { name: 'Ajouter un tableau' })).toHaveFocus())
    auClavier('Supprimer le tableau', tableau('VIERGE'))
    expect(screen.getByRole('button', { name: 'Ajouter un tableau' })).toHaveFocus()
  })

  it('acomptes déduits d’une facture de solde : prix négatif, sans remise', async () => {
    const deduits = [{ id: ID_TABLE_ACOMPTES_DEDUITS, name: 'ACOMPTES DÉDUITS', category: 'frais', lines: [ligne(1, 'Acompte 1', { priceHT: -300 })] }]
    await ouvrir({ genre: 'facture', ouvert: { ...rempli, docType: 'facture', customTables: deduits } })
    const table = tableau('ACOMPTES DÉDUITS')
    expect(table.queryByLabelText('Remise, ligne 1')).toBeNull()
    chiffrer(table.getByLabelText('Prix unitaire HT, ligne 1'), '-250')
    expect(banc.ed.customTables[0].lines[0].priceHT).toBe(-250)
    // Dans un tableau ordinaire, un prix négatif ne passe pas.
    chiffrer(tableau(MAIN).getByLabelText('Prix unitaire HT, ligne 1'), '-250')
    expect(banc.ed.lines[0].priceHT).toBe(0)
  })

  it('import d’un devis de fournisseur : le fichier choisi part à la lecture', async () => {
    await ouvrir()
    const zone = tableau('Matériaux').getByLabelText('Importer un devis fournisseur', { selector: 'input' })
    expect(zone).toHaveAttribute('accept', '.pdf,image/jpeg,image/png,image/webp')
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ result: { lignes: [] } })))
    fireEvent.change(zone, { target: { files: [new File(['x'], 'devis.png', { type: 'image/png' })] } })
    expect(tableau('Matériaux').getByRole('button', { name: 'Analyse en cours…' })).toBeDisabled()
    await waitFor(() => expect(fetch).toHaveBeenCalledWith('/api/supplier-invoice-scan', expect.objectContaining({ method: 'POST' })))
    await waitFor(() => expect(tableau('Matériaux').getByRole('button', { name: 'Importer un devis fournisseur' })).toBeEnabled())
  })
})

describe('lecture', () => {
  const emis = {
    ...rempli, status: 'envoye', docNumber: 'DEV-1',
    lines: [
      ligne(1, 'Ravalement', { qty: 2, priceHT: 9.0909, lineDetail: 'Deux passes', etapes: [{ id: 'e', ordre: 1, designation: 'Lavage' }], remise: { type: 'pourcentage', valeur: 5 } }),
      ligne(2, ''),
    ],
  }

  it('des textes à la place des champs, sans ligne ni tableau vides, sans bouton', async () => {
    const { container } = await ouvrir({ ouvert: emis, lecture: true })
    const table = tableau(MAIN)
    expect(sections(container).filter((nom) => ['Matériaux', 'Frais annexes'].includes(nom ?? ''))).toEqual([])
    expect(within(screen.getByRole('region', { name: MAIN })).queryAllByRole('button')).toHaveLength(0)
    expect(table.getByText('Ravalement')).toHaveClass('oc-tx')
    expect(table.getByText(MAIN)).toHaveClass('oc-tnl')
    expect(table.getByLabelText('Description, ligne 1')).toHaveValue('Deux passes\n1. Lavage')
    expect([...container.querySelectorAll('section:first-of-type .oc-vl')].map((e) => propre(e.textContent))).toEqual(['2', 'u', '9,0909 €', '20 %', '5 %'])
    expect(screen.queryByRole('button', { name: 'Ajouter un tableau' })).toBeNull()
  })
})
