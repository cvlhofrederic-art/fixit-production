// Écran Références de chantier du design final : ce qu'il montre des références, des conditions et de la page publique,
// ce que chaque compte peut faire, et ce qu'il dit quand une lecture ou un geste échoue, dans les deux langues.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import ReferencesFinal from '@/components/dashboard/final/referencias/ReferencesFinal'
import type { Artisan } from '@/lib/types'
import { bulles, ferme, indicateurs, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

const etat = vi.hoisted(() => ({ langue: 'fr', lecture: async (_fiche: string) => ({ data: null as unknown, error: null as { code: string } | null }) }))
const toast = vi.hoisted(() => ({ warning: vi.fn(), error: vi.fn(), success: vi.fn() }))
vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: { getSession: async () => ({ data: { session: { access_token: 'jeton-essai' } } }) },
    from: () => ({ select: () => ({ eq: (_: string, fiche: string) => ({ single: () => etat.lecture(fiche) }) }) }),
  },
}))
vi.mock('sonner', () => ({ toast }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.langue, useTranslation: () => ({ t: (cle: string) => cle, locale: etat.langue }) }))

type Fiche = Artisan & { intervention_zones?: unknown; conditions_intervention?: unknown }
const SOCIETE = {
  id: 'fiche-1', user_id: 'compte-1', company_name: 'Société Exemple', slug: 'societe-exemple', bio: 'Maçonnerie depuis toujours.',
  intervention_zones: { regions: ['Nord'], departments: [], cities: ['Ville A'] },
} as unknown as Fiche
/** Membre de l'équipe : la fiche reçue est celle de sa société, sans tous ses champs. */
const MEMBRE = { id: 'compte-2', user_id: 'compte-2', fiche_societe_id: 'fiche-1', company_name: 'Société Exemple', slug: 'societe-exemple' } as unknown as Fiche
const CLE = 'fixit_portfolio_fiche-1'
const reference = (id: string, title: string, category: string, autres = {}) => ({ id, url: `https://essai.test/${id}.jpg`, title, category, uploadedAt: '2029-03-02T10:00:00.000Z', ...autres })
const REFERENCES = [
  reference('a', 'Mur A', 'Neuf', { montantHT: '1500', maitreOuvrage: 'Client A', corps: 'Pierre sèche' }),
  reference('b', 'Toit B', 'Charpente / Couverture', { montantHT: '4000,5' }),
  reference('c', 'Mur C', 'Neuf'),
]
const CONDITIONS = { delai_visite: { valeur: 48, unite: 'heures' }, visite: 'gratuite', visite_prix_ttc: null, visite_deduite: false, debut_travaux: '2030-05-20', rapport_assurance: true }

let envoi: () => Response | Promise<Response>
let enregistrement: () => Response
const json = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const envoisVers = (route: string) => vi.mocked(fetch).mock.calls.filter(([adresse, options]) => String(adresse) === route && options?.method === 'POST')
const conditionsEnvoyees = () => envoisVers('/api/artisan-settings').map(([, options]) => JSON.parse(String(options?.body)).conditions_intervention)

const poser = (liste: unknown, cle = CLE) => localStorage.setItem(cle, typeof liste === 'string' ? liste : JSON.stringify(liste))
const gardees = () => JSON.parse(localStorage.getItem(CLE) ?? 'null')
const lues = (conditions: unknown) => { etat.lecture = async () => ({ data: { conditions_intervention: conditions }, error: null }) }

type Entree = Partial<Parameters<typeof ReferencesFinal>[0]>
const ouvrir = async (props: Entree = {}) => {
  const vue = render(<ReferencesFinal artisan={SOCIETE} droits={toutOuvrir} aller={() => {}} rubrique="Paramètres" {...props} />)
  await waitFor(() => expect(screen.queryByText(/^(?:Chargement|A carregar)…$/)).toBeNull())
  return vue
}
const cartes = () => screen.queryAllByRole('figure')
const texteDesCartes = () => cartes().map((carte) => propre(carte.querySelector('figcaption')?.textContent))
const groupe = () => within(screen.getByRole('group', { name: 'Filtrer par catégorie' }))
const filtres = () => groupe().getAllByRole('button').map((bouton) => propre(bouton.textContent))
const fenetre = () => within(screen.queryByRole('alertdialog') ?? screen.getByRole('dialog'))
const cliquer = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }))
const valider = async (nom: string) => { await act(async () => { fireEvent.click(fenetre().getByRole('button', { name: nom })) }) }
const sansFenetre = () => expect(screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')).toBeNull()
const choisir = (container: HTMLElement, nom = 'mur_du-jardin.jpg', type = 'image/jpeg', taille?: number) => {
  const photo = new File(['x'], nom, { type, lastModified: 1 })
  if (taille) Object.defineProperty(photo, 'size', { value: taille })
  fireEvent.change(container.querySelector('input[type="file"]')!, { target: { files: [photo] } })
  return photo
}
const champ = (nom: RegExp) => screen.getByLabelText(nom)
const remplir = (nom: RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const apercu = (container: HTMLElement) => [...container.querySelectorAll('.cd-prev li')].map((ligne) => propre(ligne.textContent))
const enregistrerLesConditions = async () => { await act(async () => { cliquer('Enregistrer les conditions') }) }

beforeEach(() => {
  etat.langue = 'fr'
  localStorage.clear()
  poser(REFERENCES)
  lues(CONDITIONS)
  Object.values(toast).forEach((message) => message.mockClear())
  envoi = () => json({ url: 'https://essai.test/nouvelle.jpg' })
  enregistrement = () => json({ success: true })
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (adresse) => {
    if (String(adresse) === '/api/upload') return envoi()
    return String(adresse) === '/api/artisan-settings' ? enregistrement() : json({}, 404)
  })
  URL.createObjectURL = () => 'blob:http://localhost/apercu'
  URL.revokeObjectURL = () => {}
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 4, 15, 12) })
})
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

describe('Références de chantier : ce que montre l’écran', () => {
  it('compte les références, leurs montants, leurs photos et la disponibilité', async () => {
    const { container } = await ouvrir()
    expect(screen.getByText('Portfolio des travaux réalisés · Société Exemple')).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([
      'Projets présentés 3 dans 2 catégories', 'Montant réalisé 5 500,50 € HT, sur 2 projets', 'Photos réelles 3/3 portfolio complet', 'Disponible dès le 20/05 visite sous 48 h, gratuite',
    ])
  })

  it('détaille chaque indicateur dans son graphique, les montants du plus grand au plus petit', async () => {
    const { container } = await ouvrir()
    poserLesMiniGraphiques()
    const [projets, montants, photos, jours] = container.querySelectorAll('.kpi')
    expect(bulles(projets)).toEqual([['c-gx', 'Mur A'], ['c-tx', 'Toit B'], ['c-gx', 'Mur C']])
    expect(bulles(montants).map(([, texte]) => texte)).toEqual(['Toit B · 4 000,50 €', 'Mur A · 1 500 €'])
    expect(bulles(photos)[0]).toEqual(['c-g', 'Mur A · photo'])
    const cases = bulles(jours)
    expect(cases).toHaveLength(14)
    expect(cases.filter(([couleur]) => couleur === 'c-b')).toEqual([['c-b', 'Lun 20/05 · disponible']])
  })

  it('montre de chaque référence ce qui est renseigné', async () => {
    await ouvrir()
    expect(texteDesCartes()).toEqual(['Mur ANeufClient A · 1 500 € HT', "Toit BCharpente / CouvertureMaître d'ouvrage non indiqué · 4 000,50 € HT", "Mur CNeufMaître d'ouvrage non indiqué"])
  })

  it('filtre par catégorie, et revient à toutes quand la catégorie se vide', async () => {
    await ouvrir()
    expect(filtres()).toEqual(['Toutes 3', 'Charpente / Couverture 1', 'Neuf 2'])
    fireEvent.click(groupe().getByRole('button', { name: /Charpente/ }))
    expect(texteDesCartes()).toHaveLength(1)
    cliquer('Retirer Toit B')
    await valider('Retirer de la liste')
    expect(filtres()).toEqual(['Toutes 2', 'Neuf 2'])
    expect(groupe().getByRole('button', { name: /Toutes/ })).toHaveAttribute('aria-pressed', 'true')
    expect(texteDesCartes()).toHaveLength(2)
  })

  it('dit sur chaque photo l’année de son ajout, et détaille au plus vingt-quatre références dans les graphiques', async () => {
    poser(Array.from({ length: 30 }, (_, rang) => reference(`n${rang}`, `Mur ${rang}`, 'Neuf', { montantHT: '10' })))
    const { container } = await ouvrir()
    poserLesMiniGraphiques()
    expect(screen.getByRole('button', { name: 'Agrandir Mur 0' })).toHaveAttribute('title', 'Ajouté en 2029')
    expect([...container.querySelectorAll('.kpi')].slice(0, 3).map((indicateur) => bulles(indicateur).length)).toEqual([24, 24, 24])
    expect(indicateurs(container).slice(0, 3)).toEqual(['Projets présentés 30 dans 1 catégorie', 'Montant réalisé 300 € HT, sur 30 projets', 'Photos réelles 30/30 portfolio complet'])
  })

  it('ouvre une référence en grand, avec sa spécialité et le jour de son ajout', async () => {
    await ouvrir()
    cliquer('Agrandir Mur A')
    expect(fenetre().getByRole('heading')).toHaveTextContent('Mur A')
    expect(fenetre().getByText('Ajouté le 02/03/2029')).toBeInTheDocument()
    expect(fenetre().getAllByRole('definition').map((e) => propre(e.textContent))).toEqual(['Neuf', 'Client A', '1 500 € HT', 'Pierre sèche'])
    fireEvent.click(fenetre().getAllByRole('button', { name: 'Fermer' })[1])
    sansFenetre()
  })

  it('la fenêtre ouverte suit sa référence : lien frais arrivé après, puis retrait dans un autre onglet', async () => {
    let repondre = (_liens: Response) => {}
    const autres = vi.mocked(fetch).getMockImplementation()!
    vi.mocked(fetch).mockImplementation((adresse, options) => (String(adresse) === '/api/stockage/liens' ? new Promise((fin) => { repondre = fin }) : autres(adresse, options)))
    await ouvrir()
    cliquer('Agrandir Mur A')
    fireEvent.error(fenetre().getByRole('img', { name: 'Mur A' }))
    expect(fenetre().queryByRole('img', { name: 'Mur A' })).toBeNull()
    await act(async () => { repondre(json({ liens: ['https://essai.test/frais-a.jpg'] })) })
    expect(fenetre().getByRole('img', { name: 'Mur A' })).toHaveAttribute('src', 'https://essai.test/frais-a.jpg')
    poser(REFERENCES.slice(1))
    act(() => { globalThis.dispatchEvent(new Event('storage')) })
    sansFenetre()
    expect(texteDesCartes()).toHaveLength(2)
  })

  it('nouvel appareil : les références du compte s’affichent dès que sa sauvegarde est revenue', async () => {
    poser([])
    await ouvrir()
    expect(cartes()).toHaveLength(0)
    poser(REFERENCES)
    act(() => { globalThis.dispatchEvent(new Event('vitfix:stockage-restaure')) })
    expect(texteDesCartes()).toHaveLength(3)
  })

  it('le total est la somme des montants affichés, au centime', async () => {
    poser(['10.004', '20.004', '0.001'].map((montantHT, rang) => reference(`m${rang}`, `Mur ${rang}`, 'Neuf', { montantHT })))
    const { container } = await ouvrir()
    expect(texteDesCartes().map((texte) => texte?.split(' · ')[1])).toEqual(['10 € HT', '20 € HT', undefined])
    expect(indicateurs(container)[1]).toBe('Montant réalisé 30 € HT, sur 2 projets')
  })

  it('en portugais, traduit les catégories sans changer ce qui est rangé, et ne laisse aucun mot français', async () => {
    etat.langue = 'pt'
    poser(REFERENCES.map((r) => ({ ...r, title: 'Obra', maitreOuvrage: undefined })))
    const { container } = await ouvrir({ artisan: { ...SOCIETE, bio: 'Texto', company_name: 'Empresa' }, rubrique: 'Definições' })
    expect(indicateurs(container)).toEqual([
      'Projetos mostrados 3 em 2 categorias', 'Valor realizado 5 500,50 € sem IVA, em 2 projetos', 'Fotografias reais 3/3 portefólio completo', 'Disponível a partir de 20/05 visita em 48 h, gratuita',
    ])
    expect(within(screen.getByRole('group', { name: 'Filtrar por categoria' })).getAllByRole('button').map((b) => propre(b.textContent))).toEqual([
      'Todas 3', 'Estruturas de madeira / Coberturas 1', 'Construção nova 2',
    ])
    const francais = /\b(?:chantier|références|visite|devis|travaux|photo|enregistrer|retirer|dès|sous|projets?)\b/i
    expect(paroles(container).filter((parole) => francais.test(parole))).toEqual([])
  })
})

describe('Références de chantier : liste abîmée ou illisible', () => {
  it('garde les références lisibles, compte juste, et range une catégorie inconnue avec « Autre »', async () => {
    poser([null, 'texte', { id: 7, title: 12, category: {}, montantHT: 'beaucoup', url: 'pas une adresse', uploadedAt: 3 }, reference('d', 'Mur D', 'Piscine', { montantHT: 200 }), reference('e', 'Mur E', 'Neuf', { montantHT: '-50' })])
    const { container } = await ouvrir()
    expect(texteDesCartes()).toEqual([
      "Sans désignationAutreMaître d'ouvrage non indiqué", "Mur DPiscineMaître d'ouvrage non indiqué · 200 € HT", "Mur ENeufMaître d'ouvrage non indiqué",
    ])
    expect(filtres()).toEqual(['Toutes 3', 'Neuf 1', 'Autre 2'])
    expect(indicateurs(container).slice(1, 3)).toEqual(['Montant réalisé 200 € HT, sur 1 projet', 'Photos réelles 2/3 1 photo à remplacer'])
    // Sans identifiant lisible, le navigateur ne saurait pas laquelle retirer.
    expect(screen.queryByRole('button', { name: 'Retirer Sans désignation' })).toBeNull()
  })

  it('deux références au même identifiant : chacune s’ouvre', async () => {
    poser([reference('a', 'Mur A', 'Neuf'), reference('a', 'Mur B', 'Neuf')])
    await ouvrir()
    cliquer('Agrandir Mur B')
    expect(fenetre().getByRole('heading')).toHaveTextContent('Mur B')
  })

  it.each(['{abîmé', '{"a":1}', 'null'])('liste illisible (%s) : le dit, sans permettre d’écrire par-dessus', async (contenu) => {
    poser(contenu)
    const { container } = await ouvrir()
    expect(screen.getByRole('alert')).toHaveTextContent("n'ont pas pu être lues")
    expect(screen.queryByRole('button', { name: /Ajouter/ })).toBeNull()
    expect(container.querySelector('input[type="file"]')).toBeNull()
    expect(screen.queryByText('Aucun chantier de référence')).toBeNull()
    expect(localStorage.getItem(CLE)).toBe(contenu)
  })

  it('compte sans référence : ni indicateur ni filtre, et un bouton pour la première', async () => {
    localStorage.clear()
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { name: 'Aucun chantier de référence' })).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([])
    expect(screen.queryByRole('group', { name: 'Filtrer par catégorie' })).toBeNull()
    const fichier = vi.spyOn(container.querySelector<HTMLInputElement>('input[type="file"]')!, 'click')
    cliquer('Ajouter le premier chantier')
    expect(fichier).toHaveBeenCalledOnce()
    expect(localStorage.getItem(CLE)).toBeNull()
  })

  it('aucun montant : un tiret, pas « 0 € »', async () => {
    poser([reference('a', 'Mur A', 'Neuf')])
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe('Montant réalisé — aucun montant indiqué')
  })
})

describe('Références de chantier : ajout', () => {
  it('prend la photo, puis range la référence en tête, avec tout ce qui est saisi', async () => {
    const { container } = await ouvrir()
    fireEvent.click(groupe().getByRole('button', { name: /Neuf/ }))
    const photo = choisir(container)
    expect(champ(/Désignation/)).toHaveValue('mur du jardin')
    expect(fenetre().getByRole('img', { name: 'Aperçu' })).toHaveAttribute('src', 'blob:http://localhost/apercu')
    remplir(/^Catégorie/, 'Façade / ITE')
    remplir(/Maître d'ouvrage/, ' Client D ')
    remplir(/Montant HT/, '2500')
    remplir(/Spécialité/, 'Enduit')
    await valider('Ajouter ce chantier')
    sansFenetre()
    const [[, options]] = envoisVers('/api/upload')
    expect([...(options!.body as FormData).entries()]).toEqual([['file', photo], ['bucket', 'artisan-documents'], ['folder', 'portfolio/fiche-1']])
    expect(gardees()).toEqual([
      {
        id: String(Date.now()), url: 'https://essai.test/nouvelle.jpg', title: 'mur du jardin', category: 'Façade / ITE', uploadedAt: new Date().toISOString(),
        maitreOuvrage: 'Client D', montantHT: '2500', corps: 'Enduit',
      },
      ...REFERENCES,
    ])
    expect(filtres()[0]).toBe('Toutes 4')
    expect(texteDesCartes()).toHaveLength(4)
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Référence ajoutée')
  })

  it.each([
    ['désignation vide', /Désignation/, '  ', 'Indiquez la désignation du chantier.'],
    ['montant nul', /Montant HT/, '0', 'Indiquez un montant supérieur à zéro, ou laissez le champ vide.'],
  ])('%s : le dit, marque le champ et n’envoie rien', async (_, nom, valeur, message) => {
    const { container } = await ouvrir()
    choisir(container)
    remplir(nom, valeur)
    await valider('Ajouter ce chantier')
    expect(fenetre().getByRole('alert')).toHaveTextContent(message)
    expect(champ(nom)).toHaveAttribute('aria-invalid', 'true')
    expect(envoisVers('/api/upload')).toEqual([])
  })

  it.each([
    ['photo.heic', 'image/heic', undefined, '« photo.heic » : Format non accepté : utilisez une image JPEG, PNG, WebP ou GIF (pas HEIC).'],
    ['grande.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1, '« grande.jpg » : La photo dépasse 10 Mo : choisissez-en une plus légère.'],
  ])('%s est refusée avant l’envoi, avec la raison', async (nom, type, taille, message) => {
    const { container } = await ouvrir()
    choisir(container, nom, type, taille)
    sansFenetre()
    expect(propre(toast.error.mock.calls[0][0])).toBe(message)
    expect(fetch).not.toHaveBeenCalledWith('/api/upload', expect.anything())
  })

  it.each([
    [400, 'Format non accepté'], [401, 'La session a expiré'], [403, "ne permet pas d'ajouter"], [429, "Trop d'envois"], [500, "Le serveur n'a pas enregistré"],
  ])('réponse %i : garde la fenêtre et la saisie, et dit pourquoi', async (statut, message) => {
    envoi = () => json({ error: 'refus' }, statut)
    const { container } = await ouvrir()
    choisir(container)
    remplir(/Désignation/, 'Mur neuf')
    await valider('Ajouter ce chantier')
    expect(fenetre().getByRole('alert')).toHaveTextContent(message)
    expect(champ(/Désignation/)).toHaveValue('Mur neuf')
    expect(gardees()).toEqual(REFERENCES)
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('connexion coupée : le dit, sans rien ranger', async () => {
    envoi = () => { throw new TypeError('Failed to fetch') }
    const { container } = await ouvrir()
    choisir(container)
    await valider('Ajouter ce chantier')
    expect(fenetre().getByRole('alert')).toHaveTextContent('Connexion coupée')
    expect(gardees()).toEqual(REFERENCES)
  })

  it('pendant l’envoi, la saisie ne change plus ; l’écran quitté, un refus se dit en notification', async () => {
    let repondre = (_reponse: Response) => {}
    envoi = () => new Promise((fin) => { repondre = fin })
    const { container, unmount } = await ouvrir()
    choisir(container)
    expect(champ(/Désignation/)).not.toHaveAttribute('readonly')
    await valider('Ajouter ce chantier')
    for (const nom of [/Désignation/, /Maître d'ouvrage/, /Montant HT/, /Spécialité/]) expect(champ(nom)).toHaveAttribute('readonly')
    expect(champ(/^Catégorie/)).toBeDisabled()
    unmount()
    await act(async () => { repondre(json({ error: 'refus' }, 429)) })
    expect(propre(toast.error.mock.calls[0]?.[0])).toBe("« mur_du-jardin.jpg » : Trop d'envois en une minute. Patientez une minute.")
    expect(gardees()).toEqual(REFERENCES)
  })

  it('stockage plein : le dit, sans montrer une référence qui n’est pas gardée', async () => {
    const { container } = await ouvrir()
    choisir(container)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    await valider('Ajouter ce chantier')
    expect(fenetre().getByRole('alert')).toHaveTextContent('stockage plein')
    expect(texteDesCartes()).toHaveLength(3)
  })

  it('après l’ajout, la même photo repart d’une saisie vide', async () => {
    const { container } = await ouvrir()
    choisir(container)
    remplir(/Désignation/, '  Mur sud ')
    await valider('Ajouter ce chantier')
    expect(gardees()[0].title).toBe('Mur sud')
    choisir(container)
    expect(champ(/Désignation/)).toHaveValue('mur du jardin')
  })

  it('retrouve la saisie quand la même photo est choisie de nouveau, et repart de zéro avec une autre', async () => {
    const { container } = await ouvrir()
    choisir(container)
    remplir(/Désignation/, 'Mur sud')
    fireEvent.click(fenetre().getByRole('button', { name: 'Annuler' }))
    choisir(container)
    expect(champ(/Désignation/)).toHaveValue('Mur sud')
    fireEvent.click(fenetre().getByRole('button', { name: 'Annuler' }))
    // Même nom, autre fichier : les téléphones appellent souvent toutes leurs photos « image.jpg ».
    choisir(container, 'mur_du-jardin.jpg', 'image/jpeg', 2)
    expect(champ(/Désignation/)).toHaveValue('mur du jardin')
    fireEvent.click(fenetre().getByRole('button', { name: 'Annuler' }))
    choisir(container, 'toit.png', 'image/png')
    expect(champ(/Désignation/)).toHaveValue('toit')
  })

  it('garde ce qu’un autre onglet a ajouté pendant la saisie', async () => {
    const { container } = await ouvrir()
    choisir(container)
    const autre = reference('z', 'Mur Z', 'Neuf')
    poser([autre, ...REFERENCES])
    await valider('Ajouter ce chantier')
    expect(gardees().map((r: { id: string }) => r.id)).toEqual([String(Date.now()), 'z', 'a', 'b', 'c'])
  })

  it('l’écran quitté puis rouvert pendant l’envoi montre la référence dès qu’elle est rangée', async () => {
    let repondre = (_reponse: Response) => {}
    envoi = () => new Promise((fin) => { repondre = fin })
    const { container, unmount } = await ouvrir()
    choisir(container)
    await valider('Ajouter ce chantier')
    unmount()
    await ouvrir()
    expect(texteDesCartes()).toHaveLength(3)
    await act(async () => { repondre(json({ url: 'https://essai.test/nouvelle.jpg' })) })
    await waitFor(() => expect(texteDesCartes()).toHaveLength(4))
  })
})

describe('Références de chantier : retrait', () => {
  it('demande confirmation, puis donne le focus à la carte voisine', async () => {
    await ouvrir()
    cliquer('Retirer Mur A')
    expect(fenetre().getByText(/Sa photo reste gardée sur le serveur/)).toBeInTheDocument()
    expect(gardees()).toHaveLength(3)
    await valider('Retirer de la liste')
    sansFenetre()
    expect(gardees()).toEqual(REFERENCES.slice(1))
    expect(toast.success).toHaveBeenCalledExactlyOnceWith('Référence retirée')
    await waitFor(() => expect(screen.getByRole('button', { name: 'Agrandir Toit B' })).toHaveFocus())
  })

  it('annuler ne retire rien', async () => {
    await ouvrir()
    cliquer('Retirer Mur A')
    fireEvent.click(fenetre().getByRole('button', { name: 'Annuler' }))
    sansFenetre()
    expect(gardees()).toEqual(REFERENCES)
  })

  it('écriture refusée par le navigateur : la référence reste, et la fenêtre dit pourquoi', async () => {
    await ouvrir()
    cliquer('Retirer Mur A')
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('QuotaExceededError') })
    await valider('Retirer de la liste')
    expect(fenetre().getByText(/stockage plein ou bloqué/)).toBeInTheDocument()
    expect(texteDesCartes()).toHaveLength(3)
  })
})

describe('Références de chantier : page publique', () => {
  const profil = () => screen.getByRole('heading', { name: 'Profil public sur la Vitrine' }).closest('article')!

  it('montre ce que la société a renseigné, et mène à sa vraie page', async () => {
    await ouvrir()
    expect(profil().querySelector('.pp-top')).toHaveTextContent('SESociété ExempleNord · Ville A')
    expect([...profil().querySelectorAll('.pp-cond li')].map((ligne) => propre(ligne.textContent))).toEqual([
      'Visite gratuite sous 48 h', 'Disponible à partir du 20/05/2030 pour démarrer les travaux', 'Rapport technique pour votre assureur',
    ])
    for (const lien of [within(profil()).getByRole('link', { name: 'Aperçu' }), screen.getByRole('link', { name: 'profil public' })]) {
      expect(lien).toHaveAttribute('href', '/fr/artisan/societe-exemple')
      expect(lien).toHaveAttribute('target', '_blank')
    }
  })

  it('un champ vide se dit « Non renseigné » : aucune zone, aucun rayon et aucun texte inventés', async () => {
    lues(null)
    await ouvrir({ artisan: { id: 'fiche-1', user_id: 'compte-1' } as unknown as Fiche })
    expect(propre(profil().textContent)).toBe("Profil public sur la VitrineAperçuNon renseignéNon renseignéÀ proposNon renseignéConditions d'interventionNon renseigné")
  })

  it('montre la photo de profil, pas le logo ; illisible, les initiales la remplacent', async () => {
    await ouvrir({ artisan: { ...SOCIETE, profile_photo_url: 'https://essai.test/profil.jpg', logo_url: 'https://essai.test/logo.png' } })
    const image = profil().querySelector('img')!
    expect(image).toHaveAttribute('src', 'https://essai.test/profil.jpg')
    fireEvent.error(image)
    expect(profil().querySelector('.pp-logo')).toHaveTextContent('SE')
  })

  it('ne montre pas les horaires par prestation rangés à la fin du texte de présentation', async () => {
    await ouvrir({ artisan: { ...SOCIETE, bio: 'Maçonnerie depuis toujours. <!--DS:{"1":["a"]}-->' } })
    expect(within(profil()).getByText('Maçonnerie depuis toujours.')).toBeInTheDocument()
    expect(profil().textContent).not.toContain('DS:')
  })

  it('texte de présentation vide, horaires rangés seuls : « Non renseigné »', async () => {
    await ouvrir({ artisan: { ...SOCIETE, bio: ' <!--DS:{"1":["a"]}-->' } })
    expect(within(profil()).getAllByText('Non renseigné')).toHaveLength(1)
  })

  it('beaucoup de zones : trois, puis leur nombre', async () => {
    await ouvrir({ artisan: { ...SOCIETE, intervention_zones: { regions: ['A'], departments: ['B', null], cities: ['C', 'D', 'E'] } } as Fiche })
    expect(profil().querySelector('.pp-top small')).toHaveTextContent('A · B · C + 2 autres')
  })
})

describe('Références de chantier : conditions d’intervention', () => {
  it('part des conditions enregistrées et montre ce que lira le client', async () => {
    const { container } = await ouvrir()
    expect(champ(/Délai de visite/)).toHaveDisplayValue(/^48\sh$/)
    expect(champ(/^Visite$/)).toHaveDisplayValue('Gratuite')
    expect(champ(/Disponible pour démarrer/)).toHaveValue('2030-05-20')
    expect(champ(/Rapport technique/)).toHaveDisplayValue('Oui')
    remplir(/Délai de visite/, '1-semaines')
    remplir(/Rapport technique/, 'non')
    expect(apercu(container)).toEqual(['Visite gratuite sous 1 semaine', 'Disponible à partir du 20/05/2030 pour démarrer les travaux'])
    // La page publique, elle, ne change qu'à l'enregistrement.
    expect(container.querySelector('.pp-cond')).toHaveTextContent('Visite gratuite sous 48 h')
    await enregistrerLesConditions()
    expect(conditionsEnvoyees()).toEqual([{ ...CONDITIONS, delai_visite: { valeur: 1, unite: 'semaines' }, rapport_assurance: false }])
    expect(toast.success).toHaveBeenCalledExactlyOnceWith("Conditions d'intervention enregistrées")
    expect(container.querySelector('.pp-cond')).toHaveTextContent('Visite gratuite sous 1 semaine')
    expect(indicateurs(container)[3]).toBe('Disponible dès le 20/05 visite sous 1 semaine, gratuite')
  })

  it('deux clics de suite : un seul envoi', async () => {
    await ouvrir()
    remplir(/Rapport technique/, 'non')
    cliquer('Enregistrer les conditions')
    expect(screen.getByRole('button', { name: 'Enregistrement…' })).toHaveAttribute('aria-disabled', 'true')
    cliquer('Enregistrement…')
    await act(async () => {})
    expect(conditionsEnvoyees()).toHaveLength(1)
    expect(toast.success).toHaveBeenCalledOnce()
  })

  it('visite payante : demande son prix, et la déduction', async () => {
    const { container } = await ouvrir()
    remplir(/^Visite$/, 'payante')
    // Le prix manque encore : l'aperçu reste, sans rien inventer.
    expect(apercu(container)[0]).toBe('Visite payante sous 48 h')
    expect(apercu(container)).toHaveLength(3)
    await enregistrerLesConditions()
    expect(propre(toast.warning.mock.calls[0][0])).toBe("Indiquez le prix de la visite payante (jusqu'à 1 000 € TTC).")
    expect(champ(/Montant de la visite/)).toHaveFocus()
    expect(champ(/Montant de la visite/)).toHaveAttribute('aria-invalid', 'true')
    expect(conditionsEnvoyees()).toEqual([])
    remplir(/Montant de la visite/, '49,50')
    fireEvent.click(champ(/Déduit du montant des travaux/))
    expect(apercu(container)[0]).toBe('Visite payante sous 48 h : 49,50 € TTC, déduits du montant des travaux si le devis est accepté')
    await enregistrerLesConditions()
    expect(conditionsEnvoyees()).toEqual([{ ...CONDITIONS, visite: 'payante', visite_prix_ttc: 49.5, visite_deduite: true }])
    expect(indicateurs(container)[3]).toBe('Disponible dès le 20/05 visite sous 48 h, payante (49,50 €)')
  })

  it('garde un délai peu courant déjà enregistré, et refuse un délai laissé vide', async () => {
    lues({ ...CONDITIONS, delai_visite: { valeur: 3, unite: 'jours' } })
    await ouvrir()
    expect(champ(/Délai de visite/)).toHaveDisplayValue('Autre délai')
    expect(champ(/Visite sous/)).toHaveValue(3)
    expect(champ(/Unité/)).toHaveDisplayValue('Jours')
    remplir(/Délai de visite/, 'autre')
    remplir(/Visite sous/, '')
    await enregistrerLesConditions()
    expect(toast.warning).toHaveBeenCalledExactlyOnceWith('Indiquez un délai de visite entre 1 et 99.')
    expect(conditionsEnvoyees()).toEqual([])
  })

  it('sans date : « Dès maintenant », ou rien d’indiqué', async () => {
    const { container } = await ouvrir()
    expect(screen.queryByLabelText('Sans date')).toBeNull()
    remplir(/Disponible pour démarrer/, '')
    expect(champ(/Sans date/)).toHaveDisplayValue('Ne pas indiquer')
    remplir(/Sans date/, 'immediat')
    await enregistrerLesConditions()
    expect(conditionsEnvoyees()[0].debut_travaux).toBe('immediat')
    expect(indicateurs(container)[3]).toBe('Disponible dès le Dès maintenant visite sous 48 h, gratuite')
    expect(apercu(container)[1]).toBe('Disponible dès maintenant pour démarrer les travaux')
    remplir(/Sans date/, '')
    await enregistrerLesConditions()
    expect(indicateurs(container)[3]).toBe('Disponible dès le Non indiqué visite sous 48 h, gratuite')
  })

  it.each([
    ['date déjà passée', '2030-04-01', 'Dès maintenant'], ['date du jour', '2030-05-15', 'Dès maintenant'], ['date à plus d’un an', '2031-06-02', '02/06/2031'],
  ])('%s : dite sans tromper', async (_, debut, attendu) => {
    lues({ ...CONDITIONS, debut_travaux: debut })
    const { container } = await ouvrir()
    expect(indicateurs(container)[3]).toBe(`Disponible dès le ${attendu} visite sous 48 h, gratuite`)
  })

  it('visite payante sans prix lisible : ne l’invente pas', async () => {
    lues({ ...CONDITIONS, visite: 'payante', visite_prix_ttc: 'beaucoup' })
    const { container } = await ouvrir()
    expect(indicateurs(container)[3]).toBe('Disponible dès le 20/05 visite sous 48 h, payante')
    expect(container.querySelector('.pp-cond li')).toHaveTextContent(/^Visite payante sous 48\sh$/)
  })

  it('date à moitié tapée : attend la suite, et ne l’enregistre pas comme une date effacée', async () => {
    await ouvrir()
    const date = champ(/Disponible pour démarrer/)
    Object.defineProperty(date, 'validity', { value: { badInput: true }, configurable: true })
    fireEvent.change(date, { target: { value: '' } })
    expect(screen.queryByLabelText('Sans date')).toBeNull()
    await enregistrerLesConditions()
    expect(toast.warning.mock.calls[0][0]).toMatch(/^Choisissez une date/)
    expect(conditionsEnvoyees()).toEqual([])
    Object.defineProperty(date, 'validity', { value: { badInput: false }, configurable: true })
    fireEvent.blur(date)
    expect(champ(/Sans date/)).toHaveDisplayValue('Ne pas indiquer')
  })

  it('conditions illisibles : le formulaire reste fermé, on peut relire', async () => {
    etat.lecture = async () => ({ data: null, error: { code: 'PGRST301' } })
    const { container } = await ouvrir()
    expect(screen.getByRole('alert')).toHaveTextContent("Les conditions n'ont pas pu être lues")
    expect(champ(/Délai de visite/)).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Enregistrer les conditions' })).toBeNull()
    expect(indicateurs(container)[3]).toBe('Disponible dès le — Non chargé')
    expect(container.querySelector('.pp-card')).toHaveTextContent('Non chargées')
    lues(CONDITIONS)
    await act(async () => { cliquer('Réessayer') })
    expect(champ(/Délai de visite/)).toBeEnabled()
    expect(indicateurs(container)[3]).toBe('Disponible dès le 20/05 visite sous 48 h, gratuite')
  })

  it('date passée : la refuse, et dit comment choisir « Dès maintenant »', async () => {
    lues({ ...CONDITIONS, debut_travaux: '2030-04-01' })
    await ouvrir()
    const aide = 'Effacez la date pour choisir « Dès maintenant » ou ne rien indiquer'
    expect(screen.queryByText(aide)).toBeNull()
    await enregistrerLesConditions()
    expect(conditionsEnvoyees()).toEqual([])
    expect(screen.getByText(aide)).toBeInTheDocument()
    expect(champ(/Disponible pour démarrer/)).toHaveFocus()
  })

  it('conditions sans réponse : l’écran s’ouvre quand même, et propose de relire', async () => {
    vi.useFakeTimers({ now: new Date(2030, 4, 15, 12) })
    etat.lecture = () => new Promise(() => {})
    const { container } = render(<ReferencesFinal artisan={SOCIETE} droits={toutOuvrir} aller={() => {}} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(7900) })
    expect(cartes()).toHaveLength(0)
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(cartes()).toHaveLength(3)
    expect(screen.getByRole('alert')).toHaveTextContent("Les conditions n'ont pas pu être lues")
    expect(indicateurs(container)[3]).toBe('Disponible dès le — Non chargé')
    lues(CONDITIONS)
    await act(async () => { cliquer('Réessayer') })
    expect(champ(/Délai de visite/)).toBeEnabled()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('refus du serveur : le dit, garde la saisie et ne change pas la page publique', async () => {
    enregistrement = () => json({ error: 'refus' }, 500)
    const { container } = await ouvrir()
    remplir(/Délai de visite/, '24-heures')
    await enregistrerLesConditions()
    expect(toast.error).toHaveBeenCalledExactlyOnceWith('Erreur lors de la sauvegarde. Réessayez.')
    expect(toast.success).not.toHaveBeenCalled()
    expect(champ(/Délai de visite/)).toHaveDisplayValue(/^24\sh$/)
    expect(container.querySelector('.pp-cond')).toHaveTextContent('Visite gratuite sous 48 h')
  })
})

describe('Références de chantier : compte de l’équipe', () => {
  const membre = (autres = {}) => ({ ...MEMBRE, conditions_intervention: CONDITIONS, ...autres }) as Fiche

  it('montre ses propres références, le dit, et mène à la page de la société', async () => {
    poser([reference('m', 'Mur du membre', 'Neuf')], 'fixit_portfolio_compte-2')
    await ouvrir({ artisan: membre() })
    expect(texteDesCartes()).toEqual(["Mur du membreNeufMaître d'ouvrage non indiqué"])
    expect(screen.getByText(/Ces références sont celles de votre compte/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'profil public' })).toHaveAttribute('href', '/fr/artisan/societe-exemple')
    // Un champ que ce compte ne reçoit pas n'est pas « non renseigné ».
    expect(screen.getAllByText('Non affiché dans ce compte')).toHaveLength(2)
  })

  it('conditions absentes de la fiche reçue : lit celles de la société', async () => {
    etat.lecture = async (fiche) => ({ data: fiche === 'fiche-1' ? { conditions_intervention: CONDITIONS } : null, error: null })
    const { container } = await ouvrir({ artisan: MEMBRE })
    expect(container.querySelector('.pp-cond')).toHaveTextContent('Visite gratuite sous 48 h')
  })

  it('l’écran rouvert montre les conditions que ce compte vient d’enregistrer', async () => {
    const autreSociete = membre({ fiche_societe_id: 'fiche-9' })
    const { unmount } = await ouvrir({ artisan: autreSociete })
    remplir(/Délai de visite/, '72-heures')
    await enregistrerLesConditions()
    unmount()
    await ouvrir({ artisan: autreSociete })
    expect(champ(/Délai de visite/)).toHaveDisplayValue(/^72\sh$/)
  })

  it('sans droit sur les réglages : lit les conditions sans pouvoir les changer', async () => {
    await ouvrir({ artisan: membre(), droits: ferme({ modules: ['settings'] }) })
    expect(champ(/Délai de visite/)).toBeDisabled()
    expect(champ(/Délai de visite/)).toHaveDisplayValue(/^48\sh$/)
    expect(screen.queryByRole('button', { name: 'Enregistrer les conditions' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Ajouter un projet' })).toBeInTheDocument()
  })

  it('en lecture seule : regarde sans ajouter ni retirer', async () => {
    poser([reference('m', 'Mur du membre', 'Neuf')], 'fixit_portfolio_compte-2')
    const { container } = await ouvrir({ artisan: membre(), droits: ferme({ modules: ['portfolio', 'settings'] }) })
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Ajouter|Retirer/ })).toBeNull()
    expect(container.querySelector('input[type="file"]')).toBeNull()
    cliquer('Agrandir Mur du membre')
    expect(fenetre().getByRole('heading')).toHaveTextContent('Mur du membre')
  })
})
