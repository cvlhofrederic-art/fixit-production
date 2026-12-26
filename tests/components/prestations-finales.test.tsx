/**
 * Écran Prestations du design final d'une société BTP (components/dashboard/final/prestations), monté avec sa vraie logique
 * et le catalogue rangé dans le navigateur : seules la base et la table `services` sont simulées. Les règles partagées avec
 * l'écran actuel ont leurs propres essais (usePrestationsBtp, btp-prestations) ; ici, ce que l'écran montre et fait dans les
 * deux langues.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { devis } from '../helpers/documents-btp'
import { bulles, ferme, indicateurs, lignesDuTableau, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'
import { ecrituresServices, viderTableServices } from '../helpers/table-services-simulee'

vi.mock('@/lib/supabase', async () => (await import('../helpers/table-services-simulee')).clientServices())
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'jeton-test' }))
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())

import { toast } from 'sonner'
import PrestationsFinal from '@/components/dashboard/final/prestations/PrestationsFinal'
import { exempleAncienTelQuEnregistre } from '@/lib/btp/catalogue-exemple-ancien'
import { LanguageProvider } from '@/lib/i18n/context'

type Props = Parameters<typeof PrestationsFinal>[0]
type Langue = 'fr' | 'pt'

const CLE = 'fixit_prestations_btp_v5_fiche-1'
const fixe = (prix: number) => ({ min: prix, max: prix })
const LAJE = {
  id: 1, name: 'Laje de betão', type: 'prest', lot: 'gros_oeuvre', unit: 'm²', price: { min: 450, max: 900 }, description: 'Cofragem incluída',
  etapes: [{ label: 'Cofragem', price: 20, unit: 'ml' }, { label: 'Betonagem', price: 35, unit: 'm³' }], supabase_id: 'svc-laje',
}
const MURO = { id: 2, name: 'Muro de tijolo', type: 'prest', lot: 'gros_oeuvre', unit: 'jour', price: fixe(12.5), supabase_id: 'svc-muro' }
const PINTURA = { id: 3, name: 'Pintura interior', type: 'prest', lot: 'peinture', unit: 'forfait', price: fixe(0), supabase_id: 'svc-pintura' }
const TUBO = { id: 4, name: 'Tubo de cobre', type: 'mat', lot: 'plomberie', unit: 'ml', price: fixe(14.96), priceAchat: fixe(10), ref: 'TB-22', supplier: 'Canalizações Exemplo' }
const TINTA = { id: 5, name: 'Tinta plástica', type: 'mat', lot: 'peinture', unit: 'L', price: { min: 26, max: 30 }, priceAchat: { min: 20, max: 25 } }
const AREIA = { id: 6, name: 'Areia', type: 'mat', lot: 'gros_oeuvre', unit: 't', price: fixe(8), priceAchat: fixe(0) }
const ANDAIME = { id: 7, name: 'Aluguer de andaime', type: 'frais', lot: 'gros_oeuvre', unit: 'semaine', price: fixe(380) }
const CATALOGUE = [LAJE, MURO, PINTURA, TUBO, TINTA, AREIA, ANDAIME]

const DEVIS = [
  devis('ORC-1', 1000, { status: 'signe', docTitle: 'Pintura da escola' }), devis('ORC-2', 500.5, { status: 'signe', docTitle: 'Pintura exterior' }),
  devis('ORC-3', 4000, { status: 'signe', docTitle: 'Trabalhos diversos' }), devis('ORC-4', 9000, { docTitle: 'Telhado' }),
]
const FICHE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Sociedade Exemplo', legal_form: 'Lda', language: 'pt' }

const ranger = (...elements: object[]) => localStorage.setItem(CLE, JSON.stringify(elements))
const ranges = (): Array<Record<string, unknown>> => JSON.parse(localStorage.getItem(CLE) ?? '[]')
const ouvrir = (langue: Langue = 'pt', { artisan, ...plus }: Partial<Omit<Props, 'artisan'>> & { artisan?: object } = {}) => render(
  <LanguageProvider initialLocale={langue}>
    <PrestationsFinal {...{
      artisan: { ...FICHE, ...artisan } as unknown as Props['artisan'], droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(),
      documents: DEVIS as unknown as Props['documents'], lectureDocuments: 'faite', relireDocuments: vi.fn(), ...plus,
    }} />
  </LanguageProvider>,
)

const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const cliquer = (nom: string | RegExp) => act(async () => { fireEvent.click(bouton(nom)) })
const dialogue = () => within(screen.getByRole('dialog'))
const champ = (nom: RegExp) => dialogue().getByLabelText<HTMLInputElement>(nom)
const saisir = (nom: RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const etapes = () => dialogue().queryAllByLabelText<HTMLInputElement>(/^(Etapa|Étape) \d+$/)
const colonnes = () => within(screen.getByRole('table')).getAllByRole('columnheader').map((th) => propre(th.textContent))
const chercher = (texte: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: texte } })
const carte = (container: HTMLElement, classe: string) => [...container.querySelectorAll(`.${classe} li`)].map((li) => propre(li.textContent))

formulaireIsoleParTest()
beforeEach(() => {
  vi.clearAllMocks()
  viderTableServices()
  ranger(...CATALOGUE)
})

describe('indicateurs', () => {
  it('en portugais et en français, mêmes chiffres', () => {
    const portugais = ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Serviços' })).toBeInTheDocument()
    expect(portugais.container.querySelector('.page-head .sub')).toHaveTextContent('Catálogo de serviços e materiais: é o que os seus clientes veem')
    expect(indicateurs(portugais.container)).toEqual([
      'Serviços 3 em 2 lotes', 'Materiais 3 2 com preço de compra e de venda', 'Margem média dos materiais 40 % Referência: 50%',
      'Despesas diversas 1 nunca mostradas aos clientes',
    ])
    portugais.unmount()
    const { container } = ouvrir('fr')
    expect(container.querySelector('.page-head .sub')).toHaveTextContent("Catalogue de prestations et matériaux : c'est ce que voient vos clients")
    expect(indicateurs(container)).toEqual([
      'Prestations 3 dans 2 lots', "Matériaux 3 2 avec prix d'achat et de vente", 'Marge moyenne des matériaux 40 % Repère : 50 %',
      'Dépenses diverses 1 jamais montrées aux clients',
    ])
  })

  it('mini graphiques : une barre par lot, une pastille par matériau et par dépense, l’écart au repère', () => {
    poserLesMiniGraphiques()
    const { container } = ouvrir()
    const [prestations, materiaux, marge, depenses] = container.querySelectorAll('.kpi')
    expect(bulles(prestations).map(([, texte]) => texte)).toEqual([
      'Estrutura e alvenaria · 2', 'Cobertura · 0', 'Canalização / AVAC · 0', 'Eletricidade · 0', 'Carpintaria e caixilharia · 0', 'Pintura / Revestimentos · 1',
    ])
    // 49,6 % s'affiche « 50 % » : vert. Un prix d'achat à 0 est un prix absent : gris.
    expect(bulles(materiaux)).toEqual([['c-g', 'Tubo de cobre · +50 %'], ['c-a', 'Tinta plástica · +30 %'], ['c-n', 'Areia']])
    expect(bulles(depenses)).toEqual([['c-k', 'Aluguer de andaime · 380 €']])
    expect(marge.querySelector('.kpi-ic')).toHaveClass('k-warn')
    fireEvent.pointerMove(marge.querySelector('.kx')!, { clientX: 5, clientY: 5 })
    expect(propre(marge.querySelector('.kx-tip')?.textContent)).toBe('Referência 50 % · desvio −10,2 p.p.')
  })

  it('la barre du lot ouvert est en avant ; aucune hors de la vue des prestations', async () => {
    const { container } = ouvrir()
    const enAvant = () => [...container.querySelectorAll('.kx-bars .b')].map((barre) => barre.classList.contains('on'))
    await cliquer('Cobertura 0')
    expect(enAvant()).toEqual([false, true, false, false, false, false])
    await cliquer('Materiais')
    expect(enAvant()).not.toContain(true)
  })

  it('marge qui atteint le repère : vert ; tous les matériaux ont leurs deux prix : sans compte', () => {
    ranger(TUBO)
    const { container } = ouvrir('fr')
    expect(indicateurs(container).slice(1, 3)).toEqual(["Matériaux 1 avec prix d'achat et de vente", 'Marge moyenne des matériaux 50 % Repère : 50 %'])
    expect(container.querySelectorAll('.kpi')[2].querySelector('.kpi-ic')).toHaveClass('k-ok')
  })

  it('catalogue vide : des zéros, un tiret pour la marge, ni carte ni tableau, de quoi ajouter', async () => {
    ranger()
    const { container } = ouvrir('fr', { documents: [] })
    expect(indicateurs(container)).toEqual(['Prestations 0', 'Matériaux 0', 'Marge moyenne des matériaux —', 'Dépenses diverses 0 jamais montrées aux clients'])
    expect(screen.queryByRole('table')).toBeNull()
    expect(container.querySelector('.es-an, .es-bh')).toBeNull()
    expect(screen.getByText('Aucune prestation dans ce lot.')).toBeInTheDocument()
    await cliquer('Ajouter une prestation (Structure et maçonnerie)')
    expect(champ(/^Catégorie/)).toHaveValue('prest')
  })
})

describe('liste', () => {
  it('prestations du lot ouvert : fourchette, centimes, prix à 0, TVA du pays de la société', async () => {
    ouvrir()
    expect(colonnes()).toEqual(['Serviço', 'Unidade', 'Preço s/ IVA', 'Preço c/ IVA (IVA 23 %)', 'Ações'])
    expect(lignesDuTableau()).toEqual([
      ['Laje de betãoCofragem incluída', 'm²', '450 € a 900 € / m²', '553,50 € a 1 107 €', ''], ['Muro de tijolo', 'dia', '12,50 € / dia', '15,38 €', ''],
    ])
    await cliquer('Pintura / Revestimentos 1')
    expect(lignesDuTableau()).toEqual([['Pintura interior', 'vg', 'Sob orçamento', '—', '']])
  })

  it('en français, la TVA reste celle de la fiche, pas celle de la langue', () => {
    const portugaise = ouvrir('fr')
    expect(colonnes()[3]).toBe('Prix TTC (TVA 23 %)')
    expect(lignesDuTableau()[0].slice(1, 4)).toEqual(['m²', '450 € à 900 € / m²', '553,50 € à 1 107 €'])
    portugaise.unmount()
    const francaise = ouvrir('pt', { artisan: { language: 'fr', legal_form: 'SAS' } })
    expect(colonnes()[3]).toBe('Preço c/ IVA (IVA 20 %)')
    expect(lignesDuTableau()[1][3]).toBe('15 €')
    francaise.unmount()
    ouvrir('fr', { artisan: { language: 'fr', legal_form: 'EI' } })
    expect(colonnes()[3]).toBe('Prix TTC')
  })

  it('matériaux : référence, prix d’achat et de vente, marge en couleur, fournisseur', async () => {
    const { container } = ouvrir('fr')
    await cliquer('Matériaux')
    expect(colonnes()).toEqual(['Désignation du matériau', 'Réf. / Marque', 'Unité', "Prix d'achat HT", 'Prix de vente HT', 'Fournisseur', 'Actions'])
    expect(lignesDuTableau()).toEqual([
      ['Tubo de cobre', 'TB-22', 'ml', '10 €', '14,96 € +50 %', 'Canalizações Exemplo', ''], ['Tinta plástica', '—', 'L', '20 € à 25 €', '26 € à 30 € +30 %', '—', ''],
      ['Areia', '—', 't', '—', '8 €', '—', ''],
    ])
    expect([...container.querySelectorAll('.st-mg')].map((e) => e.className)).toEqual(['st ok st-mg', 'st warn st-mg'])
  })

  it('dépenses : le bandeau du catalogue interne, le prix TTC, les actions ; aucune carte sous la liste', async () => {
    const { container } = ouvrir()
    await cliquer('Despesas diversas')
    expect(container.querySelector('.interno')).toHaveTextContent('Catálogo internoEstas despesas nunca são mostradas aos clientes.')
    expect(lignesDuTableau()).toEqual([['Aluguer de andaime', 'semana', '380 €', '467,40 €', '']])
    expect(bouton('Editar Aluguer de andaime')).toBeInTheDocument()
    expect(container.querySelector('.es-an, .es-bh')).toBeNull()
  })

  it('un lot hors des métiers de la société est proposé s’il contient une prestation, même inconnu', async () => {
    ranger(LAJE, { ...MURO, lot: 'ancien_lot' })
    ouvrir('fr', { artisan: { category: 'Électricien' } })
    expect(screen.getByRole('group', { name: 'Spécialité / Lot' }).textContent).toBe('Structure et maçonnerie 1Électricité 0ancien_lot 1')
    await cliquer('ancien_lot 1')
    expect(lignesDuTableau()[0][0]).toBe('Muro de tijolo')
  })

  it('en français, les lots portent les noms de ce design, dans la liste comme dans la fenêtre', async () => {
    const noms = ['Structure et maçonnerie', 'Couverture', 'Plomberie / CVC', 'Électricité', 'Menuiserie et châssis', 'Peinture / Revêtements']
    ouvrir('fr')
    const choix = within(screen.getByRole('group', { name: 'Spécialité / Lot' })).getAllByRole('button')
    expect(choix.map(({ textContent }) => textContent?.replace(/ \d+$/, ''))).toEqual(noms)
    await cliquer('Ajouter')
    const [liste] = dialogue().getAllByRole<HTMLSelectElement>('combobox', { name: /^Spécialité/ })
    expect([...liste.options].map(({ text }) => text)).toEqual(noms)
  })

  it('la recherche filtre la vue ouverte et reste quand on en change', async () => {
    ouvrir()
    chercher('MURO')
    expect(lignesDuTableau().map(([nom]) => nom)).toEqual(['Muro de tijolo'])
    // Le nombre d'un lot reste celui de ses prestations.
    expect(bouton('Estrutura e alvenaria 2')).toBeInTheDocument()
    await cliquer('Materiais')
    expect(screen.getByRole('status')).toHaveTextContent('Nenhum resultado.')
    expect(screen.queryByText('Nenhum material no catálogo.')).toBeNull()
    chercher('tb-22')
    expect(lignesDuTableau().map(([nom]) => nom)).toEqual(['Tubo de cobre'])
  })
})

describe('cartes', () => {
  it('devis signés par famille de travaux, un titre inconnu dans les autres travaux ; prestations par lot', () => {
    const { container } = ouvrir()
    expect(carte(container, 'es-bh')).toEqual(['Outros trabalhos1 orçamento assinado4 000 €', 'Pintura e casas de banho2 orçamentos assinados1 500,50 €'])
    expect(container.querySelector('.anel-c')).toHaveTextContent('3serviços')
    expect(carte(container, 'es-an').map((texte) => texte?.replace(/\d+ %$/, ''))).toEqual(['Estrutura e alvenaria2 serviços', 'Pintura / Revestimentos1 serviço'])
  })

  it('sept familles de travaux ou plus : les six plus gros montants', () => {
    const titres = ['Pintura', 'Telhado', 'Muro', 'Canalização', 'Quadro elétrico', 'Impermeabilização', 'Trabalhos diversos']
    const { container } = ouvrir('pt', {
      documents: titres.map((docTitle, i) => devis(`ORC-${i}`, 1000 + i, { status: 'signe', docTitle })) as unknown as Props['documents'],
    })
    const barres = carte(container, 'es-bh')
    expect(barres).toHaveLength(6)
    expect(barres.join()).not.toContain('Pintura')
  })

  it.each([
    ['aucun devis signé', { documents: [DEVIS[3]] as unknown as Props['documents'] }],
    ['devis fermés à ce compte', { droits: ferme({ ecrans: ['devis'] }) }],
    ['devis pas encore lus', { lectureDocuments: 'en cours' as const }],
  ])('%s : le catalogue par lot reste seul', (_, plus) => {
    const { container } = ouvrir('fr', plus)
    expect(container.querySelector('.es-bh')).toBeNull()
    expect(container.querySelector('.anel-c')).toHaveTextContent('3prestations')
    expect(container.querySelector('.es-r2')).toBeNull()
  })
})

describe('ajouter et modifier', () => {
  it('une prestation neuve, dans le lot ouvert, avec ses étapes et une fourchette', async () => {
    ouvrir()
    await cliquer('Pintura / Revestimentos 1')
    await cliquer('Adicionar')
    expect(champ(/^Especialidade/)).toHaveValue('peinture')
    saisir(/^Designação/, 'Pintura de portões')
    saisir(/^Descrição/, ' Acabamento mate ')
    // Sans étape, une ligne vide attend : la remplir en crée une.
    fireEvent.change(etapes()[0], { target: { value: 'Lixar' } })
    fireEvent.click(dialogue().getByRole('button', { name: 'Adicionar' }))
    expect(etapes()[1]).toHaveFocus()
    fireEvent.change(etapes()[1], { target: { value: 'Pintar' } })
    fireEvent.click(champ(/^Intervalo · Preço de venda/))
    saisir(/^Preço de venda s\/ IVA|^Preço mínimo/, '7.5')
    saisir(/^Preço máximo/, '9')
    await cliquer('Criar')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Serviço criado')
    expect(ranges()[7]).toMatchObject({
      id: 8, name: 'Pintura de portões', type: 'prest', lot: 'peinture', price: { min: 7.5, max: 9 }, description: 'Acabamento mate',
      etapes: [{ label: 'Lixar', unit: 'm²' }, { label: 'Pintar', unit: 'm²' }],
    })
    expect(lignesDuTableau()[1][0]).toBe('Pintura de portõesAcabamento mate')
    await waitFor(() => expect(ecrituresServices().map(({ operation }) => operation)).toEqual(['insert']))
  })

  it('créée dans un autre lot que celui ouvert : l’écran la montre, et la fenêtre suivante repart vide', async () => {
    ouvrir('fr')
    await cliquer('Ajouter')
    saisir(/^Désignation/, 'Peinture de portail')
    saisir(/^Spécialité/, 'peinture')
    await cliquer('Créer')
    expect(bouton('Peinture / Revêtements 2')).toHaveAttribute('aria-pressed', 'true')
    expect(lignesDuTableau().map(([nom]) => nom)).toEqual(['Pintura interior', 'Peinture de portail'])
    await cliquer('Structure et maçonnerie 2')
    await cliquer('Ajouter')
    expect(champ(/^Désignation/)).toHaveValue('')
  })

  it('une saisie gardée puis enregistrée ne revient pas', async () => {
    ouvrir('fr')
    await cliquer('Ajouter')
    saisir(/^Désignation/, 'Chape')
    await cliquer('Fermer')
    await cliquer('Ajouter')
    expect(champ(/^Désignation/)).toHaveValue('Chape')
    await cliquer('Créer')
    await cliquer('Ajouter')
    expect(champ(/^Désignation/)).toHaveValue('')
  })

  it('un matériau : ses champs propres, son prix d’achat en fourchette ; l’écran s’ouvre sur sa vue', async () => {
    ouvrir('fr')
    chercher('laje')
    await cliquer('Ajouter')
    saisir(/^Catégorie/, 'mat')
    expect(dialogue().queryByLabelText(/^Description/)).toBeNull()
    expect(etapes()).toHaveLength(0)
    saisir(/^Désignation/, 'Enduit')
    saisir(/^Référence/, 'EN-1')
    saisir(/^Fournisseur/, 'Négoce Exemple')
    fireEvent.click(champ(/^Fourchette · Prix d'achat/))
    saisir(/^Prix d'achat maximum/, '6')
    fireEvent.change(dialogue().getByLabelText("Prix d'achat minimum"), { target: { value: '4' } })
    fireEvent.change(dialogue().getByLabelText('Prix de vente HT'), { target: { value: '8' } })
    await cliquer('Créer')
    expect(ranges()[7]).toMatchObject({ name: 'Enduit', type: 'mat', price: fixe(8), priceAchat: { min: 4, max: 6 }, ref: 'EN-1', supplier: 'Négoce Exemple' })
    expect(toast.success).toHaveBeenCalledWith('Matériau créé')
    expect(bouton('Matériaux')).toHaveAttribute('aria-pressed', 'true')
    // La recherche l'aurait caché.
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(lignesDuTableau()[3]).toEqual(['Enduit', 'EN-1', 'm²', '4 € à 6 €', '8 € +100 %', 'Négoce Exemple', ''])
    expect(ecrituresServices()).toEqual([])
  })

  it('modifier garde le prix et l’unité cachés de chaque étape, même après en avoir retiré une', async () => {
    ouvrir('fr')
    await cliquer('Modifier Laje de betão')
    expect(champ(/^Désignation/)).toHaveValue('Laje de betão')
    expect(champ(/^Prix minimum|^Prix de vente HT/)).toHaveValue(450)
    fireEvent.change(etapes()[1], { target: { value: 'Coulage' } })
    fireEvent.click(dialogue().getByRole('button', { name: "Supprimer l'étape 1" }))
    expect(etapes().map((e) => e.value)).toEqual(['Coulage'])
    expect(etapes()[0]).toHaveFocus()
    await cliquer('Enregistrer')
    expect(ranges()[0]).toEqual({ ...LAJE, priceAchat: null, etapes: [{ label: 'Coulage', price: 35, unit: 'm³' }] })
    expect(toast.success).toHaveBeenCalledWith('Modifications enregistrées')
  })

  it('les aides de l’écran actuel restent au survol : prix vendu au client, fourchette', async () => {
    ouvrir('fr')
    await cliquer('Modifier Muro de tijolo')
    expect(champ(/^Prix de vente HT/)).toHaveAttribute('title', "Prix vendu au client. Les étapes s'ajoutent automatiquement aux devis.")
    expect(dialogue().getByRole('checkbox').closest('label')).toHaveAttribute('title', expect.stringContaining('« Fourchette » affiche une plage'))
    expect(dialogue().getByRole('checkbox')).toHaveAccessibleDescription(expect.stringContaining('« Fourchette »'))
    expect(screen.getByRole('dialog').querySelector('.cap')).toBeNull()
  })

  it('un lot et une unité que les listes n’ont pas restent choisis', async () => {
    ranger({ ...TUBO, lot: 'ancien_lot', unit: 'baril' })
    ouvrir('fr')
    await cliquer('Matériaux')
    await cliquer('Modifier Tubo de cobre')
    expect([champ(/^Spécialité/).value, champ(/^Unité/).value]).toEqual(['ancien_lot', 'baril'])
  })

  it('un ancien catalogue aux prix absents ou en texte s’affiche et se modifie', async () => {
    ranger({ ...TUBO, price: undefined }, { ...TINTA, price: { min: '26', max: '26' }, priceAchat: { min: '20', max: '20' } })
    ouvrir('fr')
    await cliquer('Matériaux')
    expect(lignesDuTableau().map((ligne) => ligne.slice(3, 5))).toEqual([['10 €', '—'], ['20 €', '26 € +30 %']])
    await cliquer('Modifier Tinta plástica')
    expect([champ(/^Prix d'achat HT/).value, champ(/^Prix de vente HT/).value]).toEqual(['20', '26'])
  })

  it('ce qu’il faut corriger : le nom, un prix négatif, une fourchette à l’envers ; le champ fautif prend le curseur', async () => {
    ouvrir('fr')
    await cliquer('Ajouter')
    await cliquer('Créer')
    expect(screen.getByRole('alert')).toHaveTextContent('Indiquez une désignation.')
    expect(champ(/^Désignation/)).toHaveFocus()
    saisir(/^Désignation/, 'Chape')
    expect(screen.queryByRole('alert')).toBeNull()
    saisir(/^Prix de vente HT/, '-1')
    await cliquer('Créer')
    expect(screen.getByRole('alert')).toHaveTextContent('Un prix ne peut pas être négatif.')
    saisir(/^Prix de vente HT/, '30')
    fireEvent.click(champ(/^Fourchette/))
    saisir(/^Prix maximum/, '20')
    await cliquer('Créer')
    expect(screen.getByRole('alert')).toHaveTextContent('Le prix maximum est inférieur au prix minimum.')
    expect(champ(/^Prix maximum/)).toHaveFocus()
    expect(ranges()).toHaveLength(7)
  })

  it('stockage plein : rien ne change, la fenêtre reste ouverte et le dit', async () => {
    ouvrir('fr')
    await cliquer('Ajouter')
    saisir(/^Désignation/, 'Chape liquide')
    remplirLeStockage()
    await cliquer('Créer')
    expect(screen.getByRole('alert')).toHaveTextContent("Ce navigateur n'a pas pu enregistrer (stockage plein ou bloqué) : rien n'a été modifié.")
    expect(champ(/^Désignation/)).toHaveValue('Chape liquide')
    expect(lignesDuTableau()).toHaveLength(2)
    expect(toast.success).not.toHaveBeenCalled()
    expect(ecrituresServices()).toEqual([])
  })

  it('fermée sans enregistrer, chaque fenêtre retrouve sa saisie ; on peut revenir à la version enregistrée', async () => {
    ouvrir('fr')
    await cliquer('Modifier Muro de tijolo')
    saisir(/^Désignation/, 'Muro novo')
    await cliquer('Fermer')
    await cliquer('Modifier Laje de betão')
    expect(champ(/^Désignation/)).toHaveValue('Laje de betão')
    await cliquer('Fermer')
    await cliquer('Modifier Muro de tijolo')
    expect(champ(/^Désignation/)).toHaveValue('Muro novo')
    expect(screen.getByRole('dialog')).toHaveTextContent('Ces modifications ne sont pas encore enregistrées.')
    await cliquer('Revenir à la version enregistrée')
    expect(champ(/^Désignation/)).toHaveValue('Muro de tijolo')
    expect(ranges()[1]).toEqual(MURO)
  })

  it('un élément ajouté dans un autre onglet n’est pas écrasé', async () => {
    ouvrir('fr')
    await cliquer('Modifier Muro de tijolo')
    ranger(...CATALOGUE, { ...ANDAIME, id: 8, name: 'Autre onglet' })
    saisir(/^Désignation/, 'Muro novo')
    await cliquer('Enregistrer')
    expect(ranges().map(({ name }) => name)).toEqual(['Laje de betão', 'Muro novo', 'Pintura interior', 'Tubo de cobre', 'Tinta plástica', 'Areia', 'Aluguer de andaime', 'Autre onglet'])
  })
})

describe('supprimer', () => {
  it('se confirme : la fenêtre nomme l’élément, puis il quitte le catalogue et la fiche publique', async () => {
    ouvrir()
    await cliquer('Eliminar Muro de tijolo')
    expect(screen.getByRole('alertdialog', { name: 'Eliminar serviço' })).toHaveTextContent('O serviço Muro de tijolo vai ser eliminado. Esta ação não pode ser anulada.')
    await cliquer('Cancelar')
    expect(ranges()).toHaveLength(7)
    await cliquer('Eliminar Muro de tijolo')
    await cliquer('Eliminar')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(ranges().map(({ id }) => id)).toEqual([1, 3, 4, 5, 6, 7])
    expect(toast.success).toHaveBeenCalledWith('Item eliminado do catálogo: Muro de tijolo')
    await waitFor(() => expect(ecrituresServices()).toEqual([{ operation: 'delete', filtres: [['id', 'svc-muro']] }]))
  })

  it('refusé par le navigateur : rien n’est supprimé, la fenêtre le dit', async () => {
    ouvrir('fr')
    await cliquer('Supprimer Muro de tijolo')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('refusé', 'SecurityError') })
    await cliquer('Supprimer')
    expect(screen.getByRole('alertdialog')).toHaveTextContent("rien n'a été modifié")
    expect(lignesDuTableau()).toHaveLength(2)
    expect(ecrituresServices()).toEqual([])
  })

  it('ancien exemple : le bandeau le propose, une fenêtre le confirme', async () => {
    const [exemple] = exempleAncienTelQuEnregistre('module')
    ranger({ ...LAJE, id: 99 }, exemple)
    const { container } = ouvrir('fr')
    await cliquer("Retirer l'exemple")
    expect(ranges()).toHaveLength(2)
    await cliquer('Retirer')
    expect(ranges().map(({ id }) => id)).toEqual([99])
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(container.querySelector('.interno')).toBeNull()
  })
})

describe('selon le compte et la lecture', () => {
  it('compte en lecture : l’étiquette, aucun bouton qui écrit', async () => {
    const [exemple] = exempleAncienTelQuEnregistre('module')
    ranger(...CATALOGUE, { ...exemple, id: 90 })
    ouvrir('fr', { droits: ferme({ modules: ['motifs'] }) })
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^(Ajouter|Modifier|Supprimer|Retirer)/ })).toBeNull()
    expect(colonnes()).not.toContain('Actions')
    await cliquer('Matériaux')
    expect(colonnes()).toHaveLength(6)
  })

  it('catalogue illisible : aucun faux zéro, rien à ajouter, et de quoi réessayer', async () => {
    localStorage.clear()
    vi.mocked(fetch).mockRejectedValue(new TypeError('Failed to fetch'))
    const { container } = ouvrir('fr')
    expect(container.querySelector('.kpi')).toBeNull()
    expect(await screen.findByText("Le catalogue n'a pas pu être lu.")).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([
      'Prestations — Non chargé', 'Matériaux — Non chargé', 'Marge moyenne des matériaux — Non chargé', 'Dépenses diverses — Non chargé',
    ])
    expect(screen.queryByRole('button', { name: 'Ajouter' })).toBeNull()
    ranger(LAJE)
    await cliquer('Réessayer')
    expect(lignesDuTableau().map(([nom]) => nom)).toEqual(['Laje de betãoCofragem incluída'])
  })
})
