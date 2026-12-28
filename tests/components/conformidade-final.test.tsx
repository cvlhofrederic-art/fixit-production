/**
 * Écran Conformité du design final d'une société BTP (components/dashboard/final/conformidade), monté avec sa vraie
 * logique : seul le réseau est simulé. La logique partagée avec l'écran actuel a ses propres essais
 * (conformite-ecran-actuel) ; ici, ce que l'écran montre et fait dans les deux langues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ succes: vi.fn(), erreur: vi.fn(), session: { access_token: 'jeton' } }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: etat.session } }) } } }))

import ConformidadeFinal from '@/components/dashboard/final/conformidade/ConformidadeFinal'
import IndicateursConformite from '@/components/dashboard/final/conformidade/IndicateursConformite'
import { lignesDe } from '@/components/dashboard/final/conformidade/lignes'
import { organismeDe } from '@/components/dashboard/final/conformidade/types'
import { documentsAExpirer } from '@/lib/btp/accueil'
import { LanguageProvider } from '@/lib/i18n/context'
import { EVENEMENT_STOCKAGE_RESTAURE } from '@/lib/storage-sync-evenement'
import { DOCUMENTS_COMMUNS, WALLET_PAR_METIER } from '@/lib/walletConformite'
import { getWalletDocumentsPt } from '@/lib/wallet-conformite-pt'
import { bulles, ferme, indicateurs, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

type Props = Parameters<typeof ConformidadeFinal>[0]
type Langue = 'fr' | 'pt'

const PROJET = 'https://projet.supabase.co'
const url = (nom: string) => `${PROJET}/storage/v1/object/sign/artisan-documents/wallet/${nom}?token=velho`
const depose = (nom: string, plus: Record<string, unknown> = {}) => ({ url: url(nom), uploadedAt: '2026-11-02T09:00:00.000Z', name: nom, ...plus })
const police = (typeAssurance: string, echeance: string, plus: Record<string, unknown> = {}) => (
  { id: echeance, categorie: 'societe', typeAssurance, echeance, assureur: 'Seguradora Exemplo', numeroPolice: 'AP-1', ...plus })

// Une fiche par essai : les dépôts en cours sont gardés hors de l'écran, d'un essai à l'autre.
let fiche = ''
let numero = 0
const cle = () => `fixit_wallet_${fiche}`
const ranger = (documents: unknown) => localStorage.setItem(cle(), JSON.stringify(documents))
const ranges = () => JSON.parse(localStorage.getItem(cle()) ?? '{}') as Record<string, Record<string, unknown>>

/** Réponses du serveur, changées par chaque essai. */
const envoi = vi.fn<(id: string) => Promise<Response>>()
const lecture = vi.fn<(id: string) => Promise<Response>>()
const liens = vi.fn<(valeurs: string[]) => Response>()
const seguros = vi.fn<() => Response>()
const synchros = () => vi.mocked(fetch).mock.calls.filter(([route]) => route === '/api/wallet-sync').map(([, init]) => JSON.parse(init!.body as string) as unknown)

const ouvrir = (langue: Langue = 'fr', plus: Partial<Props> = {}, societe: Record<string, unknown> = {}) => render(
  <LanguageProvider initialLocale={langue}>
    <ConformidadeFinal {...{
      artisan: { id: fiche, user_id: 'compte-1', company_name: 'Sociedade Exemplo', language: 'pt', ...societe } as unknown as Props['artisan'],
      droits: toutOuvrir, rubrique: 'Rubrique', aller: vi.fn(), ...plus,
    }} />
  </LanguageProvider>,
)
/** Laisse finir les réponses du serveur déjà parties. */
const attendre = () => act(async () => { await new Promise((fin) => setTimeout(fin, 20)) })

const ligne = (nom: string) => [...document.querySelectorAll<HTMLElement>('.cf-r')].find((une) => une.querySelector('b')?.textContent?.startsWith(nom))!
/** Tout ce que dit une ligne, sans ses boutons. */
const dit = (nom: string) => [...ligne(nom).querySelectorAll('.cf-m > :not(.cf-bar), .st')].map((e) => propre(e.textContent))
const boutonDe = (nom: string, libelle: RegExp) => within(ligne(nom)).getByRole('button', { name: libelle })
const cliquer = (bouton: HTMLElement) => act(async () => { fireEvent.click(bouton) })
const bouton = (nom: string) => screen.getByRole('button', { name: nom })
const fenetre = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
const deposer = (nom: string, fichier: File) => act(async () => {
  fireEvent.change(ligne(nom).querySelector('input[type="file"]')!, { target: { files: [fichier] } })
})
const pdf = (nom = 'nova.pdf') => new File(['%PDF'], nom, { type: 'application/pdf' })
const photo = () => new File(['x'], 'nova.jpg', { type: 'image/jpeg' })
const lu = (antiFraud: Record<string, unknown>, validTo?: string) => async () => Response.json({ scan: { antiFraud, extractedData: { validTo } } })

const KBIS = 'Certificat permanent'
const SOCIAL = 'Attestation de régularité Sécurité sociale'
const RC = 'Assurance responsabilité civile'
const ACCIDENTS = 'Assurance accidents du travail'

beforeEach(() => {
  vi.clearAllMocks()
  fiche = `fiche-${++numero}`
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', PROJET)
  envoi.mockImplementation(async (id) => Response.json({ url: url(`${fiche}-${id}-novo`) }))
  lecture.mockImplementation(lu({ nameMatch: true, nameOnDoc: 'Sociedade Exemplo', dateValid: true }, '2027-06-30'))
  liens.mockImplementation((valeurs) => Response.json({ liens: valeurs.map((valeur) => valeur.replace('velho', 'fresco')) }))
  seguros.mockImplementation(() => Response.json({ disponible: true, aujourdhui: '2026-12-23', viaturas: [], seguros: [] }))
  vi.stubGlobal('fetch', vi.fn(async (route: string, init?: RequestInit) => {
    if (route === '/api/upload') return envoi(String((init!.body as FormData).get('folder')).split('/')[2])
    if (route === '/api/wallet-scan') return lecture((JSON.parse(init!.body as string) as { docKey: string }).docKey)
    if (route === '/api/stockage/liens') return liens((JSON.parse(init!.body as string) as { valeurs: string[] }).valeurs)
    return route.startsWith('/api/btp/seguros') ? seguros() : Response.json({})
  }))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  localStorage.clear()
})

describe('ce que montre l’écran', () => {
  const JEU = () => ({
    kbis: depose('registo.pdf', { expiryDate: '2027-07-21' }), urssaf: depose('ss.pdf', { expiryDate: '2027-02-06' }),
    seguro_acidentes_trabalho: depose('at.pdf', { expiryDate: '2026-12-22' }), rc_pro: depose('rc.pdf'),
    statuts_societe: depose('pacto.pdf'), alvara_impic: depose('alvara.pdf', { expiryDate: '2026-12-23' }),
  })

  it('les lignes en français : obligatoires d’abord, organisme, fichier, validité, statut et assureur', async () => {
    ranger(JEU())
    seguros.mockImplementation(() => Response.json({
      disponible: true, aujourdhui: '2026-12-23', viaturas: [], seguros: [
        police('responsabilite_civile', '2026-06-01', { assureur: 'Antiga' }), police('responsabilite_civile', '2027-06-01'),
        police('accidents_travail', '2027-06-01', { numeroPolice: null }), police('tiers', '2030-01-01', { categorie: 'vehicule' }),
      ],
    }))
    ouvrir()
    await attendre()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Conformité réglementaire')
    expect(screen.getByRole('heading', { name: 'Documents · Portugal' })).toBeInTheDocument()
    expect(dit(KBIS)).toEqual(['Certificat permanent du registre du commerce', 'Obligatoire', 'Registre du commerce · registo.pdf', "Valide jusqu'au 21/07/2027 · 210 jours", 'Valide'])
    expect(dit(SOCIAL).slice(2)).toEqual(['Sécurité sociale · ss.pdf', "Valide jusqu'au 06/02/2027 · 45 jours", 'Expire bientôt'])
    expect(dit(ACCIDENTS).slice(2)).toEqual(['Assureur · at.pdf · Seguradora Exemplo', 'Expiré le 22/12/2026', 'Police délivrée par votre assureur', 'Expiré'])
    expect(dit(RC)).toEqual([RC, 'Assureur · rc.pdf · Seguradora Exemplo, police AP-1', 'Validité à indiquer', 'Police délivrée par votre assureur', 'Valide'])
    expect(dit('Licence IMPIC').slice(3)).toEqual(["Expire aujourd'hui", 'Expire bientôt'])
    expect(dit('Statuts').slice(2)).toEqual(['Registre du commerce · pacto.pdf', 'Sans date de validité', 'Valide'])
    expect(dit("Fiches d'aptitude")).toEqual(["Fiches d'aptitude médicale", 'Médecine du travail', 'Validité à indiquer', 'Délivrées par le service de médecine du travail', 'Manquant'])
    const obligatoires = [...document.querySelectorAll('.cf-r')].map((une) => une.querySelector('.cf-ob') !== null)
    expect(obligatoires).toEqual([...obligatoires].sort((a, b) => Number(b) - Number(a)))
  })

  it('les barres : un an les remplit, un bout reste au dernier jour, pleine sans durée, aucune sans date', () => {
    ranger(JEU())
    ouvrir()
    const barre = (nom: string) => ligne(nom).querySelector<HTMLElement>('.cf-bar i')?.style.width
    expect([KBIS, SOCIAL, ACCIDENTS, 'Statuts', RC, 'Fiches'].map(barre)).toEqual(['58%', '12%', '3%', '100%', undefined, undefined])
  })

  it('les gestes d’une ligne : le lien seulement s’il existe, la date sauf pour un document sans durée', () => {
    ranger(JEU())
    ouvrir()
    const noms = (nom: string) => [...ligne(nom).querySelectorAll('.cf-a > button, .cf-a > a')].map((e) => e.getAttribute('title') ?? propre(e.textContent))
    expect(noms(RC)).toEqual(['Remplacer (PDF ou image)', 'Voir', 'Retirer de la liste', 'Date de validité'])
    expect(noms('Attestation de régularité fiscale').slice(0, 2)).toEqual(['Téléverser (PDF ou image)', 'Date de validité'])
    expect(noms('Statuts').slice(0, 3)).toEqual(['Remplacer (PDF ou image)', 'Voir', 'Retirer de la liste'])
    expect(within(ligne('Statuts')).queryByRole('button', { name: /^Date de validité/ })).toBeNull()
    expect(within(ligne(KBIS)).getByRole('link').getAttribute('href')).toMatch(/^https:\/\/www\.gov\.pt\//)
  })

  it('en portugais, avec les mots du Portugal', () => {
    ranger(JEU())
    const { container } = ouvrir('pt')
    expect(dit('Declaração de situação contributiva')).toEqual([
      'Declaração de situação contributiva (Segurança Social)', 'Obrigatório', 'Segurança Social · ss.pdf', 'Válido até 06/02/2027 · 45 dias', 'Expira em breve',
    ])
    expect(dit('Seguro de responsabilidade civil').slice(2)).toEqual(['Validade por indicar', 'Apólice emitida pela sua seguradora', 'Válido'])
    expect(indicateurs(container)).toEqual([
      'Pontuação de conformidade 33 % obrigatórios por tratar', 'Documentos válidos 3/9 1 sem data de validade',
      'Próxima validade hoje Alvará ou certificado de empreiteiro (IMPIC)', 'Por tratar 4 Seguro de acidentes de trabalho',
    ])
    expect(container.textContent).not.toMatch(/Manquant|Valide|jours|Téléverser|Obligatoire/)
  })

  it('société française : ses documents, la condition sous le nom, et l’organisme français', () => {
    ouvrir('fr', {}, { language: 'fr', categories: ['plomberie'] })
    expect(screen.getByRole('heading', { name: 'Documents · France' })).toBeInTheDocument()
    expect(dit('Attestation de vigilance URSSAF')).toEqual(['Attestation de vigilance URSSAF', 'Obligatoire', 'URSSAF', 'Validité à indiquer', 'Manquant'])
    const conditions = WALLET_PAR_METIER.plomberie.documents.filter(({ condition }) => condition)
    expect(conditions.length).toBeGreaterThan(0)
    for (const { nom, condition } of conditions) expect(dit(nom)).toContain(condition)
    expect(document.querySelector('.interno')).toBeNull()
  })

  it('société française sans métier reconnu : l’écran le dit et mène au profil', () => {
    const aller = vi.fn()
    ouvrir('fr', { aller }, { language: 'fr' })
    expect(document.querySelector('.interno')?.textContent).toContain('Complétez votre profil')
    fireEvent.click(screen.getByRole('link', { name: 'Mon profil' }))
    expect(aller).toHaveBeenCalledWith('settings')
  })

  it.each([['fr', 'Autre document déposé : velho.pdf'], ['pt', 'Outro documento carregado: velho.pdf']] as const)('un document déposé hors de la liste reste visible en %s, à la fin', (langue, nom) => {
    ranger({ certiphyto: depose('velho.pdf') })
    ouvrir(langue, {}, { language: 'fr', categories: ['plomberie'] })
    expect([...document.querySelectorAll('.cf-r')].at(-1)?.querySelector('b')?.textContent).toBe(nom)
    // Ce nom peut être long : un indicateur le coupe au lieu de déborder.
    ranger({ certiphyto: depose('velho.pdf', { expiryDate: '2027-12-01' }) })
    act(() => { globalThis.dispatchEvent(new Event(EVENEMENT_STOCKAGE_RESTAURE)) })
    expect(screen.getByText(nom, { selector: '.kpi span' })).toHaveStyle({ overflowWrap: 'anywhere' })
  })

  it('lignes abîmées et stockage illisible : l’écran s’ouvre et ne perd rien', async () => {
    ranger({ kbis: null, urssaf: 'x', rc_pro: { url: url('a.pdf'), name: 5, expiryDate: 20270101, uploadedAt: {} }, attestation_fiscale: depose('b.pdf', { expiryDate: '2027-02-31' }), lixo: 3 })
    const { unmount } = ouvrir()
    expect([KBIS, SOCIAL, RC, 'Attestation de régularité fiscale'].map((nom) => dit(nom).at(-1))).toEqual(['Manquant', 'Manquant', 'Valide', 'Valide'])
    expect(dit('Attestation de régularité fiscale')).toContain('Validité à indiquer')
    await cliquer(boutonDe(RC, /^Voir/))
    expect(within(fenetre()!).getByText(RC, { selector: '.cf-ph b' })).toBeInTheDocument()
    unmount()
    localStorage.setItem(cle(), '{oups')
    ouvrir()
    expect(dit(KBIS).at(-1)).toBe('Manquant')
  })
})

describe('statuts et indicateurs', () => {
  it('les mêmes statuts que les alertes du tableau de bord, jour par jour et à toute heure', () => {
    const [demande] = DOCUMENTS_COMMUNS
    const ecarts: string[] = []
    for (const heure of [0, 9, 23]) {
      const maintenant = new Date(2026, 11, 23, heure, 30)
      for (let i = -3; i < 70; i++) {
        const expiryDate = `2${new Date(Date.UTC(2026, 11, 23 + i)).toISOString().slice(1, 10)}`
        const [{ etat: lu, jours = 0 }] = lignesDe({ demandes: [demande], deposes: { kbis: { url: 'x', expiryDate } }, legalForm: null, portugais: false, seguros: null, isPt: false, maintenant })
        const alerte = documentsAExpirer({ kbis: { expiryDate } }, maintenant).length > 0
        // Le tableau de bord écrit « Expiré le » dès que le jour est passé.
        const attendu = jours < 0 ? 'expire' : 'bientot'
        if (lu !== (alerte ? attendu : 'valide')) ecarts.push(`${expiryDate} à ${heure} h : ${lu}`)
      }
    }
    expect(ecarts).toEqual([])
  })

  it('les quatre indicateurs et leurs infobulles', async () => {
    poserLesMiniGraphiques()
    ranger({
      kbis: depose('a.pdf', { expiryDate: '2027-07-21' }), urssaf: depose('b.pdf', { expiryDate: '2027-02-06' }), statuts_societe: depose('c.pdf'),
      attestation_fiscale: { expiryDate: '2026-12-25' }, seguro_acidentes_trabalho: depose('d.pdf', { expiryDate: '2026-01-01' }),
    })
    const { container } = ouvrir()
    expect(indicateurs(container)).toEqual([
      'Score de conformité 22 % obligatoires à traiter', 'Documents valides 2/9 1 expire bientôt',
      'Prochaine échéance 45 jours Attestation de régularité Sécurité sociale', 'À régler 6 Assurance accidents du travail',
    ])
    const [score, valides, echeance, reste] = container.querySelectorAll('.kpi')
    expect(score.querySelector('.kpi-ic')?.className).toContain('k-bad')
    expect(bulles(valides).map(([couleur]) => couleur)).toEqual(['c-g', 'c-g', 'c-a', ...Array<string>(6).fill('c-r')])
    expect(bulles(valides)[2]).toEqual(['c-a', 'Attestation de régularité Sécurité sociale · Expire bientôt'])
    expect(bulles(echeance).map(([, texte]) => texte)).toEqual(['Attestation de régularité Sécurité sociale · 45 jours', 'Certificat permanent du registre du commerce · 210 jours'])
    expect(bulles(reste).slice(0, 3).map(([, texte]) => texte)).toEqual([
      'Assurance accidents du travail · Expiré', 'Attestation de régularité fiscale · Manquant', 'Licence IMPIC (alvará) · Manquant',
    ])
  })

  it('tout est en règle, puis rien n’est déposé', () => {
    const tous = getWalletDocumentsPt({ categories: [], legalForm: null, societeBtp: true }).docs
    ranger(Object.fromEntries(tous.map(({ id }) => [id, depose(`${id}.pdf`, { expiryDate: '2027-12-01' })])))
    const { container, unmount } = ouvrir()
    expect(indicateurs(container)).toEqual([
      'Score de conformité 100 % obligatoires à jour', 'Documents valides 9/9', 'Prochaine échéance 343 jours Certificat permanent du registre du commerce',
      'À régler 0 rien ne manque',
    ])
    unmount()
    localStorage.clear()
    expect(indicateurs(ouvrir().container)).toEqual([
      'Score de conformité 0 % obligatoires à traiter', 'Documents valides 0/9', 'Prochaine échéance — aucune date enregistrée',
      'À régler 9 Certificat permanent du registre du commerce',
    ])
    expect(bouton('Envoyer le dossier')).toBeDisabled()
  })

  it('à régler : un document qui dépend du chantier passe après ceux demandés à tous', () => {
    const lignes = lignesDe({
      demandes: [
        { ...DOCUMENTS_COMMUNS[0], id: 'gaz', nom: 'Gaz', condition: 'Si gaz' }, { ...DOCUMENTS_COMMUNS[1], id: 'label', nom: 'Label', obligatoire: false }, DOCUMENTS_COMMUNS[0],
      ],
      deposes: {}, legalForm: null, portugais: false, seguros: null, isPt: false, maintenant: new Date(),
    })
    expect(lignes.map(({ nom }) => nom)).toEqual(['Gaz', 'Extrait Kbis / RNE', 'Label'])
    const { container } = render(<LanguageProvider initialLocale="fr"><IndicateursConformite lignes={lignes} verifies={0} /></LanguageProvider>)
    expect(indicateurs(container).at(-1)).toBe('À régler 3 Extrait Kbis / RNE')
  })

  it('chaque document des deux pays a son organisme', () => {
    const sans = (documents: readonly { id: string }[], portugais: boolean) => documents.map(({ id }) => id).filter((id) => !organismeDe(id, portugais, true))
    expect(sans(getWalletDocumentsPt({ categories: [], legalForm: null, societeBtp: true }).docs, true)).toEqual([])
    // Le ramoneur prouve lui-même sa qualification : aucun organisme ne la délivre.
    expect(new Set(sans(Object.values(WALLET_PAR_METIER).flatMap(({ documents }) => documents), false))).toEqual(new Set(['carte_ramoneur']))
  })
})

describe('dépôt', () => {
  it('la date lue est proposée, et enregistrée seulement par « Enregistrer »', async () => {
    ouvrir()
    await deposer(RC, pdf())
    await waitFor(() => expect(fenetre()).toBeInTheDocument())
    expect(ranges().rc_pro).toEqual({ url: url(`${fiche}-rc_pro-novo`), uploadedAt: new Date(2026, 11, 23, 10, 0).toISOString(), name: 'nova.pdf' })
    expect(dit(RC)).toContain('Document vérifié')
    const champ = screen.getByLabelText("Valide jusqu'au")
    expect(champ).toHaveValue('2027-06-30')
    expect(champ).toHaveAccessibleDescription('Date lue dans le document : vérifiez-la. Durée habituelle : 1 an.')
    await cliquer(bouton('Enregistrer'))
    expect(fenetre()).toBeNull()
    expect(ranges().rc_pro.expiryDate).toBe('2027-06-30')
    expect(etat.succes.mock.calls.map(([texte]) => texte as string)).toEqual(['Document déposé', 'Validité enregistrée : 30/06/2027'])
    expect(synchros()).toEqual([{ docKey: 'rc_pro', hasDocument: true, expiryDate: null }, { docKey: 'rc_pro', hasDocument: true, expiryDate: '2027-06-30' }])
  })

  it('remplacer un document expiré : l’ancienne date part, la fenêtre le dit et demande la nouvelle', async () => {
    lecture.mockImplementation(lu({ nameMatch: false, nameOnDoc: '' }))
    ranger({ rc_pro: depose('velha.pdf', { expiryDate: '2026-01-01', outro: 1 }) })
    ouvrir()
    await deposer(RC, pdf())
    await waitFor(() => expect(fenetre()).toBeInTheDocument())
    const champ = screen.getByLabelText("Valide jusqu'au")
    expect(champ).toHaveValue('')
    expect(champ).toHaveAccessibleDescription("Aucune date n'a été lue dans ce document. L'ancienne date (01/01/2026) était celle du fichier remplacé. Durée habituelle : 1 an.")
    await cliquer(bouton('Annuler'))
    expect(ranges().rc_pro).toMatchObject({ name: 'nova.pdf', outro: 1 })
    expect(ranges().rc_pro).not.toHaveProperty('expiryDate')
    expect(dit(RC)).toContain('Validité à indiquer')
    expect(dit(RC)).toContain("Document non vérifié : il n'a pas pu être lu")
  })

  it('une date saisie avant le dépôt l’attendait : elle reste', async () => {
    ranger({ rc_pro: { expiryDate: '2028-01-01' } })
    ouvrir()
    await deposer(RC, photo())
    await waitFor(() => expect(screen.getByLabelText("Valide jusqu'au")).toHaveValue('2028-01-01'))
    expect(ranges().rc_pro.expiryDate).toBe('2028-01-01')
    expect(synchros()).toEqual([{ docKey: 'rc_pro', hasDocument: true, expiryDate: '2028-01-01' }])
  })

  it('une image n’est jamais lue ni « vérifiée »', async () => {
    ouvrir('pt')
    await deposer('Seguro de responsabilidade civil', photo())
    await waitFor(() => expect(fenetre()).toBeInTheDocument())
    expect(screen.getByLabelText('Válido até')).toHaveAccessibleDescription('A data só é lida num PDF: indique-a. Duração habitual: 1 ano.')
    expect(lecture).not.toHaveBeenCalled()
    expect(document.querySelector('.cf-v')).toBeNull()
  })

  it('des statuts qui avaient une date, remplacés par une image : la date est redemandée, l’ancienne est rappelée', async () => {
    ranger({ statuts_societe: depose('a.pdf', { expiryDate: '2027-03-04' }) })
    ouvrir()
    await deposer('Statuts', photo())
    await waitFor(() => expect(fenetre()).toBeInTheDocument())
    expect(screen.getByLabelText("Valide jusqu'au")).toHaveAccessibleDescription(
      "La date ne se lit que dans un PDF : indiquez-la. L'ancienne date (04/03/2027) était celle du fichier remplacé.")
  })

  it('la fenêtre ouverte pendant la lecture ne dit pas encore qu’aucune date n’est lue ; puis la date enregistrée passe avant la date lue', async () => {
    let repondre: (reponse: Response) => void = () => {}
    lecture.mockImplementation(() => new Promise((fin) => { repondre = fin }))
    ouvrir('pt')
    await deposer('Plano de segurança', pdf())
    await waitFor(() => expect(dit('Plano de segurança')).toContain('A ler o documento…'))
    const dater = () => cliquer(boutonDe('Plano de segurança', /^Data de validade/)), champ = () => screen.getByLabelText('Válido até')
    await dater()
    expect(champ()).toHaveAccessibleDescription('Duração habitual: por obra.')
    await act(async () => { repondre(await lu({ nameMatch: true, nameOnDoc: 'X' }, '2027-06-30')()) })
    await waitFor(() => expect(champ()).toHaveValue('2027-06-30'))
    fireEvent.change(champ(), { target: { value: '2028-03-03' } })
    await cliquer(bouton('Guardar'))
    await dater()
    expect(champ()).toHaveValue('2028-03-03')
  })

  it('des statuts n’ont pas de date à demander', async () => {
    lecture.mockImplementation(lu({ nameMatch: true, nameOnDoc: 'Sociedade Exemplo' }))
    ouvrir()
    await deposer('Statuts', pdf())
    await waitFor(() => expect(dit('Statuts')).toContain('Document vérifié'))
    expect(fenetre()).toBeNull()
  })

  it('deux dépôts en même temps : aucun n’est perdu, et chacun demande sa date', async () => {
    const reponses = new Map<string, (reponse: Response) => void>()
    envoi.mockImplementation((id) => new Promise((repondre) => { reponses.set(id, repondre) }))
    ouvrir()
    await deposer(RC, pdf('rc.pdf'))
    await deposer(KBIS, pdf('kbis.pdf'))
    expect(dit(RC)).toContain('Envoi en cours…')
    for (const id of ['kbis', 'rc_pro']) await act(async () => { reponses.get(id)!(Response.json({ url: url(`${fiche}-${id}`) })) })
    await attendre()
    expect(Object.keys(ranges()).sort((a, b) => a.localeCompare(b))).toEqual(['kbis', 'rc_pro'])
    expect(within(fenetre()!).getByText(/Certificat permanent/)).toBeInTheDocument()
    await cliquer(bouton('Annuler'))
    expect(within(fenetre()!).getByText(RC)).toBeInTheDocument()
    await cliquer(bouton('Annuler'))
    expect(fenetre()).toBeNull()
  })

  it('l’écran quitté pendant l’envoi : au retour il est toujours en cours, puis le document est là', async () => {
    let repondre: (reponse: Response) => void = () => {}
    envoi.mockImplementation(() => new Promise((fin) => { repondre = fin }))
    const { unmount } = ouvrir()
    await deposer(RC, pdf())
    unmount()
    ouvrir()
    expect(dit(RC)).toContain('Envoi en cours…')
    // Un second envoi du même document ne part pas.
    await deposer(RC, pdf())
    expect(envoi).toHaveBeenCalledTimes(1)
    await act(async () => { repondre(Response.json({ url: url(`${fiche}-x`) })) })
    await attendre()
    expect(dit(RC)).toEqual(expect.arrayContaining(['Assureur · nova.pdf', 'Document vérifié', 'Valide']))
  })

  it('retiré pendant la lecture : ni « déposé », ni date demandée', async () => {
    let repondre: (reponse: Response) => void = () => {}
    lecture.mockImplementation(() => new Promise((fin) => { repondre = fin }))
    ouvrir()
    await deposer(RC, pdf())
    await waitFor(() => expect(dit(RC)).toContain('Lecture du document…'))
    await cliquer(boutonDe(RC, /^Retirer de la liste/))
    await cliquer(bouton('Retirer'))
    etat.succes.mockClear()
    await act(async () => { repondre(await lu({ nameMatch: true, nameOnDoc: 'X' }, '2027-06-30')()) })
    await attendre()
    expect(fenetre()).toBeNull()
    expect(etat.succes).not.toHaveBeenCalled()
    // La date lue dans le fichier retiré ne vaut pas pour le prochain.
    await cliquer(boutonDe(RC, /^Date de validité/))
    expect(screen.getByLabelText("Valide jusqu'au")).toHaveValue('')
    expect(screen.getByLabelText("Valide jusqu'au")).toHaveAccessibleDescription('Durée habituelle : 1 an.')
  })

  it.each([['touchée', '2029-05-05'], ['non touchée', undefined]] as const)('fenêtre de date ouverte pendant l’envoi, %s : une seule fenêtre, et rien de tapé ne se perd', async (_cas, tapee) => {
    let repondre: (reponse: Response) => void = () => {}
    envoi.mockImplementation(() => new Promise((fin) => { repondre = fin }))
    ranger({ rc_pro: depose('velha.pdf', { expiryDate: '2026-01-01' }) })
    ouvrir()
    await deposer(RC, pdf())
    await cliquer(boutonDe(RC, /^Date de validité/))
    const champ = () => screen.getByLabelText("Valide jusqu'au")
    expect(champ()).toHaveValue('2026-01-01')
    expect(champ()).toHaveAccessibleDescription('Durée habituelle : 1 an.')
    if (tapee) fireEvent.change(champ(), { target: { value: tapee } })
    await act(async () => { repondre(Response.json({ url: url(`${fiche}-x`) })) })
    await attendre()
    // Sans saisie, la date du fichier remplacé laisse la place à celle lue dans le nouveau.
    expect(champ()).toHaveValue(tapee ?? '2027-06-30')
    await cliquer(bouton('Annuler'))
    expect(fenetre()).toBeNull()
  })

  it('une lecture sans réponse n’attend pas pour toujours', async () => {
    vi.spyOn(console, 'warn').mockReturnValue()
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0), shouldAdvanceTime: true })
    lecture.mockImplementation(() => new Promise(() => {}))
    ouvrir()
    await deposer(RC, pdf())
    await waitFor(() => expect(dit(RC)).toContain('Lecture du document…'))
    await act(async () => { await vi.advanceTimersByTimeAsync(46_000) })
    expect(dit(RC)).toContain("Document non vérifié : il n'a pas pu être lu")
    expect(boutonDe(RC, /^Remplacer/)).not.toHaveAttribute('aria-disabled')
  })

  it.each([
    ['refus du serveur', async () => Response.json({ error: 'Trop de demandes' }, { status: 429 })],
    ['réseau coupé', async () => { throw new TypeError('Failed to fetch') }],
    ['page d’erreur', async () => new Response('<html>', { status: 413 })],
  ] as const)('%s : un message, rien d’enregistré, l’ancien document reste', async (_cas, reponse) => {
    vi.spyOn(console, 'error').mockReturnValue()
    envoi.mockImplementation(reponse)
    ranger({ rc_pro: depose('velha.pdf', { expiryDate: '2027-12-01' }) })
    ouvrir('pt')
    await deposer('Seguro de responsabilidade civil', pdf())
    await waitFor(() => expect(etat.erreur).toHaveBeenCalledWith('Não foi possível enviar o documento'))
    expect(ranges()).toEqual({ rc_pro: depose('velha.pdf', { expiryDate: '2027-12-01' }) })
    expect(boutonDe('Seguro de responsabilidade civil', /^Substituir/)).not.toHaveAttribute('aria-disabled')
    expect(fenetre()).toBeNull()
  })

  it('stockage du navigateur plein : dit, et rien ne change', async () => {
    vi.spyOn(console, 'error').mockReturnValue()
    ranger({ kbis: depose('a.pdf') })
    ouvrir()
    remplirLeStockage()
    await deposer(RC, pdf())
    await waitFor(() => expect(etat.erreur).toHaveBeenCalledWith(expect.stringContaining('stockage plein')))
    expect(dit(RC).at(-1)).toBe('Manquant')
    expect(synchros()).toEqual([])
  })

  it.each(['{oups', '[]', '"texto"'])('copie qui ne se lit pas (%s) : le dépôt le dit, et ne l’efface pas', async (copie) => {
    vi.spyOn(console, 'error').mockReturnValue()
    localStorage.setItem(cle(), copie)
    ouvrir()
    await deposer(RC, pdf())
    await waitFor(() => expect(etat.erreur).toHaveBeenCalledWith(expect.stringContaining('stockage plein ou bloqué')))
    expect(localStorage.getItem(cle())).toBe(copie)
    expect(dit(RC).at(-1)).toBe('Manquant')
    expect(synchros()).toEqual([])
  })

  it('changé dans un autre onglet : relu avant d’écrire, et affiché dès que c’est signalé', async () => {
    ranger({ kbis: depose('a.pdf') })
    ouvrir()
    ranger({ kbis: depose('a.pdf'), urssaf: depose('b.pdf') })
    await deposer(RC, photo())
    await waitFor(() => expect(Object.keys(ranges())).toEqual(['kbis', 'urssaf', 'rc_pro']))
    ranger({ kbis: depose('a.pdf') })
    act(() => { globalThis.dispatchEvent(new Event(EVENEMENT_STOCKAGE_RESTAURE)) })
    expect(dit(SOCIAL).at(-1)).toBe('Manquant')
  })
})

describe('vérification', () => {
  it.each([
    ['nom retrouvé', { nameMatch: true, nameOnDoc: 'X' }, 'Document vérifié', 'cf-v ok'],
    ['numéro fiscal retrouvé', { nameMatch: false, nameOnDoc: '(non détecté)', siretMatch: true }, 'Document vérifié', 'cf-v ok'],
    ['aucun nom dans le texte', { nameMatch: false, nameOnDoc: '(non détecté)', suspicious: false }, "Document non vérifié : nom de l'entreprise introuvable", ''],
    ['PDF illisible', { nameMatch: false, nameOnDoc: '', suspicious: false }, "Document non vérifié : il n'a pas pu être lu", ''],
    ['date passée', { nameMatch: true, nameOnDoc: 'X', dateValid: false, suspicious: false }, 'Document non vérifié : date de validité dépassée', ''],
    ['autre nom', { nameMatch: false, nameOnDoc: 'Y', suspicious: true }, "Document suspect : nom de l'entreprise introuvable", 'cf-v suspeito'],
    ['autre numéro', { nameMatch: true, siretMatch: false, suspicious: true }, "Document suspect : numéro fiscal d'une autre entreprise", 'cf-v suspeito'],
    ['autre document', { nameMatch: true, typeCorrect: false, suspicious: true }, 'Document suspect : ne correspond pas au document demandé', 'cf-v suspeito'],
  ])('%s', async (_cas, antiFraud, attendu, classe) => {
    lecture.mockImplementation(lu(antiFraud))
    ouvrir()
    await deposer(RC, pdf())
    await waitFor(() => expect(dit(RC)).toContain(attendu))
    expect(within(ligne(RC)).getByText(attendu).className).toBe(classe)
  })

  it.each([['serveur en panne', async () => { throw new TypeError('Failed to fetch') }], ['lecture refusée', async () => Response.json({ error: 'x' }, { status: 429 })]] as const)(
    '%s : le document reste déposé, et n’est pas dit vérifié', async (_cas, reponse) => {
      vi.spyOn(console, 'warn').mockReturnValue()
      lecture.mockImplementation(reponse)
      ouvrir('pt')
      await deposer('Seguro de responsabilidade civil', pdf())
      await waitFor(() => expect(dit('Seguro de responsabilidade civil')).toContain('Documento não verificado: não foi possível lê-lo'))
      expect(ranges().rc_pro.name).toBe('nova.pdf')
      expect(etat.erreur).not.toHaveBeenCalled()
    })

  it('une lecture ne vaut plus une fois le document retiré', async () => {
    ouvrir()
    await deposer(RC, pdf())
    await waitFor(() => expect(fenetre()).toBeInTheDocument())
    await cliquer(bouton('Annuler'))
    act(() => {
      ranger({ rc_pro: depose('outra.pdf') })
      globalThis.dispatchEvent(new Event(EVENEMENT_STOCKAGE_RESTAURE))
    })
    expect(dit(RC)).not.toContain('Document vérifié')
  })
})

describe('date, retrait et « Voir »', () => {
  it('« Annuler » ne change pas la date ; vide, elle la retire ; une année à deux chiffres est refusée', async () => {
    ranger({ rc_pro: depose('a.pdf', { expiryDate: '2027-03-04' }) })
    ouvrir()
    const saisir = async (date: string) => {
      if (!fenetre()) await cliquer(boutonDe(RC, /^Date de validité/))
      fireEvent.change(screen.getByLabelText("Valide jusqu'au"), { target: { value: date } })
    }
    await saisir('2028-01-01')
    await cliquer(bouton('Annuler'))
    expect(ranges().rc_pro.expiryDate).toBe('2027-03-04')
    await saisir('0027-01-01')
    await cliquer(bouton('Enregistrer'))
    expect(within(fenetre()!).getByRole('alert').textContent).toBe("Vérifiez l'année.")
    expect(screen.getByLabelText("Valide jusqu'au")).toBeInvalid()
    await saisir('')
    await cliquer(bouton('Enregistrer'))
    expect(ranges().rc_pro.expiryDate).toBe('')
    expect(etat.succes).toHaveBeenLastCalledWith('Date de validité retirée')
    expect(dit(RC)).toContain('Validité à indiquer')
    // Plus de date à retirer : le bouton dit ce qui manque.
    etat.succes.mockClear()
    await saisir('')
    await cliquer(bouton('Enregistrer'))
    expect(within(fenetre()!).getByRole('alert').textContent).toBe('Indiquez la date de validité.')
    expect(etat.succes).not.toHaveBeenCalled()
  })

  it('retirer : la fenêtre dit que le fichier reste sur le serveur, et demande avant d’agir', async () => {
    ranger({ rc_pro: depose('a.pdf'), kbis: depose('b.pdf') })
    ouvrir()
    await cliquer(boutonDe(RC, /^Retirer de la liste/))
    expect(propre(fenetre()?.querySelector('.dlg-p')?.textContent)).toBe(
      `Retirer « a.pdf » de « ${RC} » ? Le document passe à « Manquant ». Le fichier reste gardé sur le serveur.`)
    expect(document.body.textContent).not.toMatch(/Supprimer/)
    await cliquer(bouton('Annuler'))
    expect(ranges()).toHaveProperty('rc_pro')
    await cliquer(boutonDe(RC, /^Retirer de la liste/))
    await cliquer(bouton('Retirer'))
    expect(ranges()).toEqual({ kbis: depose('b.pdf') })
    expect(dit(RC).at(-1)).toBe('Manquant')
    expect(synchros()).toEqual([{ docKey: 'rc_pro', hasDocument: false, expiryDate: null }])
    await waitFor(() => expect(boutonDe(RC, /^Téléverser/)).toHaveFocus())
  })

  it('retirer un document hors de la liste : sa ligne part, il n’est pas dit « manquant »', async () => {
    ranger({ certiphyto: depose('velho.pdf') })
    ouvrir('pt')
    await cliquer(boutonDe('Outro documento', /^Retirar da lista/))
    expect(propre(fenetre()?.querySelector('.dlg-p')?.textContent)).toBe(
      'Retirar «velho.pdf» de «Outro documento carregado: velho.pdf»? O ficheiro continua guardado no servidor.')
    await cliquer(bouton('Retirar'))
    expect(ligne('Outro documento')).toBeUndefined()
    await waitFor(() => expect(document.querySelector('.cf-r:last-child .cf-a button')).toHaveFocus())
  })

  it('retrait refusé par le navigateur : la fenêtre reste et le document aussi', async () => {
    vi.spyOn(console, 'error').mockReturnValue()
    ranger({ rc_pro: depose('a.pdf') })
    ouvrir()
    await cliquer(boutonDe(RC, /^Retirer de la liste/))
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('bloqué', 'SecurityError') })
    await cliquer(bouton('Retirer'))
    expect(fenetre()).toBeInTheDocument()
    expect(etat.erreur).toHaveBeenCalledWith(expect.stringContaining('stockage plein'))
    expect(dit(RC).at(-1)).toBe('Valide')
  })

  it('« Voir » : le PDF s’ouvre à part avec un lien frais, l’image se voit dans la fenêtre', async () => {
    const ouvrirUnOnglet = vi.spyOn(window, 'open').mockReturnValue(null)
    ranger({ rc_pro: depose('a.pdf', { expiryDate: '2027-03-04' }), kbis: depose('b.jpg') })
    ouvrir()
    await attendre()
    await cliquer(boutonDe(RC, /^Voir/))
    expect([...fenetre()!.querySelectorAll('dl > div')].map((e) => propre(e.textContent))).toEqual([
      'OrganismeAssureur', 'StatutValide', 'Validité04/03/2027', 'Vérification—',
    ])
    expect(propre(fenetre()!.querySelector('.cf-ph')?.textContent)).toBe('a.pdfDéposé le 02/11/2026Ouvrir le fichier')
    await cliquer(bouton('Ouvrir le fichier'))
    expect(ouvrirUnOnglet).toHaveBeenCalledWith(url('a.pdf').replace('velho', 'fresco'), '_blank', 'noopener,noreferrer')
    await cliquer(fenetre()!.querySelector<HTMLElement>('#dlgOk')!)
    await cliquer(boutonDe(KBIS, /^Voir/))
    const image = within(fenetre()!).getByRole('img', { name: /^Certificat permanent/ })
    expect(image).toHaveAttribute('src', url('b.jpg').replace('velho', 'fresco'))
    fireEvent.error(image)
    expect(within(fenetre()!).queryByRole('img', { name: /^Certificat permanent/ })).toBeNull()
  })

  it('« Voir » : une adresse étrangère au stockage n’est pas ouverte, et l’écran le dit', async () => {
    const ouvrirUnOnglet = vi.spyOn(window, 'open').mockReturnValue(null)
    vi.spyOn(console, 'warn').mockReturnValue()
    liens.mockImplementation(() => Response.json({ liens: [null] }))
    ranger({ rc_pro: depose('a.jpg', { url: 'javascript:alert(1)' }) })
    ouvrir('pt')
    await cliquer(boutonDe('Seguro de responsabilidade civil', /^Ver/))
    expect(fenetre()!.querySelector('img')).toBeNull()
    await cliquer(bouton('Abrir o ficheiro'))
    expect(ouvrirUnOnglet).not.toHaveBeenCalled()
    expect(within(fenetre()!).getByRole('alert').textContent).toBe('Não foi possível abrir este ficheiro.')
  })
})

describe('dossier', () => {
  const adresses: string[] = []
  beforeEach(() => {
    adresses.length = 0
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) { adresses.push(this.href) })
  })
  const preparer = async (langue: Langue, adresse: string) => {
    fireEvent.change(screen.getByRole('textbox'), { target: { value: adresse } })
    await cliquer(bouton(langue === 'pt' ? 'Enviar o dossier' : 'Envoyer le dossier'))
    await attendre()
  }

  it.each([
    ['fr', ` (expiré le 01/01/2026) : ${url('b.pdf').replace('velho', 'fresco')}\n\nCes liens s'ouvrent pendant 7 jours.\n\nCordialement`, 'E-mail préparé pour cliente@example.com avec 2 documents : envoyez-le depuis votre messagerie'],
    ['pt', ` (expirou a 01/01/2026): ${url('b.pdf').replace('velho', 'fresco')}\n\nEstes links abrem durante 7 dias.\n\nCom os melhores cumprimentos`, 'E-mail preparado para cliente@example.com com 2 documentos: envie-o a partir do seu programa de e-mail'],
  ] as const)('en %s : tous les documents déposés, liens frais, les expirés dits', async (langue, extrait, message) => {
    ranger({ kbis: depose('a.pdf'), rc_pro: depose('b.pdf', { expiryDate: '2026-01-01' }) })
    ouvrir(langue)
    await preparer(langue, 'cliente@example.com')
    expect(adresses).toHaveLength(1)
    const texte = decodeURIComponent(adresses[0])
    expect(texte).toMatch(/^mailto:cliente@example\.com\?subject=/)
    expect(texte).toContain(extrait)
    expect(texte).toContain(url('a.pdf').replace('velho', 'fresco'))
    expect(texte).not.toContain('velho')
    expect(etat.succes).toHaveBeenCalledWith(message)
  })

  it.each(['', 'cliente'])('adresse « %s » : l’écran le dit et y ramène, rien ne s’ouvre', async (adresse) => {
    ranger({ kbis: depose('a.pdf') })
    ouvrir()
    await preparer('fr', adresse)
    expect(adresses).toEqual([])
    expect(etat.erreur).toHaveBeenCalledWith('Indiquez un e-mail valide')
    expect(screen.getByRole('textbox')).toHaveFocus()
    expect(screen.getByRole('textbox')).toBeInvalid()
  })

  it('liens non préparés : aucun e-mail avec des liens morts', async () => {
    vi.spyOn(console, 'warn').mockReturnValue()
    liens.mockImplementation(() => Response.json({}, { status: 500 }))
    ranger({ kbis: depose('a.pdf') })
    ouvrir()
    await preparer('fr', 'cliente@example.com')
    expect(adresses).toEqual([])
    expect(etat.erreur).toHaveBeenCalledWith("Les liens des documents n'ont pas pu être préparés. Réessayez.")
  })

  it.each([
    ['tous sans lien frais', () => [null, null], 'Não foi possível preparar os links dos documentos. Tente novamente.'],
    ['un seul sans lien frais', (valeurs: string[]) => [valeurs[0].replace('velho', 'fresco'), null],
      'O link de «Seguro de responsabilidade civil» já não abre: carregue de novo este documento, ou retire-o da lista.'],
  ] as const)('%s : jamais un lien mort dans l’e-mail', async (_cas, rendus, message) => {
    liens.mockImplementation((valeurs) => Response.json({ liens: rendus(valeurs) }))
    ranger({ kbis: depose('a.pdf'), rc_pro: depose('b.pdf') })
    ouvrir('pt')
    await preparer('pt', 'cliente@example.com')
    expect(adresses).toEqual([])
    expect(etat.erreur).toHaveBeenCalledWith(message)
  })
})

describe('droits', () => {
  // Le Rétro garde une entrée dès qu'on y touche la date d'un document, même sans fichier.
  it.each([['fr', 'Ces documents sont dans le compte du gérant'], ['pt', 'Estes documentos estão na conta do gerente']] as const)('compte invité qui n’a rien déposé, %s : un message, aucun score', (langue, phrase) => {
    ranger({ kbis: { expiryDate: '2027-03-04' } })
    const { container } = ouvrir(langue, {}, { fiche_societe_id: 'fiche-de-la-societe' })
    expect(screen.getByText(phrase)).toBeInTheDocument()
    expect(container.querySelector('.kpi, .cf-r, .cf-dos')).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })

  it.each([
    ['fr', 'Ces documents sont dans le compte du gérant', 'Cette liste est celle de votre compte. Les documents du gérant restent dans le sien.', 'Manquant'],
    ['pt', 'Estes documentos estão na conta do gerente', 'Esta lista é a da sua conta. Os documentos do gerente ficam na respetiva conta.', 'Em falta'],
  ] as const)('compte invité qui en avait déposé, %s : il les retrouve ; le dernier retiré, il peut en déposer un autre, puis le message revient', async (langue, message, note, manquant) => {
    ranger({ rc_pro: depose('a.pdf') })
    const { unmount } = ouvrir(langue, {}, { fiche_societe_id: 'fiche-de-la-societe' })
    expect(screen.getByText(note)).toBeInTheDocument()
    expect(screen.queryByText(message)).toBeNull()
    expect(document.querySelectorAll('.cf-r')).not.toHaveLength(0)
    expect(document.querySelector('.cf-list')?.textContent).toContain('a.pdf')
    localStorage.removeItem(cle())
    await act(async () => { globalThis.dispatchEvent(new Event('storage')) })
    const lignes = [...document.querySelectorAll('.cf-r')]
    expect(lignes).not.toHaveLength(0)
    expect(lignes.filter((une) => !une.textContent?.includes(manquant))).toEqual([])
    expect(document.querySelectorAll('input[type="file"]')).not.toHaveLength(0)
    expect(screen.getByText(note)).toBeInTheDocument()
    unmount()
    ouvrir(langue, {}, { fiche_societe_id: 'fiche-de-la-societe' })
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(screen.queryByText(note)).toBeNull()
  })

  it('lecture seule : voir et obtenir, sans rien changer', () => {
    ranger({ rc_pro: depose('a.pdf') })
    ouvrir('fr', { droits: ferme({ modules: ['wallet'] }) })
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(within(ligne(RC)).getAllByRole('button').map((un) => un.title)).toEqual(['Voir'])
    expect(document.querySelector('input[type="file"]')).toBeNull()
    expect(screen.getByRole('textbox')).toBeDisabled()
    expect(bouton('Envoyer le dossier')).toBeDisabled()
  })

  it('sans l’écran Assurances : rien n’est demandé ni dit', async () => {
    ranger({ rc_pro: depose('a.pdf') })
    ouvrir('fr', { droits: ferme({ ecrans: ['seguros'] }) })
    await attendre()
    expect(seguros).not.toHaveBeenCalled()
    expect(dit(RC)).toContain('Assureur · a.pdf')
  })
})
