// « Mon espace (A minha área) » du design final : ce que voit un salarié de sa fiche, de ses documents, de ses heures et de ses
// droits. Rien n'est supposé : une donnée non transmise ne s'affiche pas, une lecture en échec se dit.

import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ReactNode } from 'react'
import type { DocumentSalarieEcran } from '@/lib/btp/documents-salaries'
import type { EspaceSalarie } from '@/lib/btp/espace-salarie'
import type { PointageEcran } from '@/lib/btp/pointage-regles'
import { bulles, indicateurs, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

const etat = vi.hoisted(() => ({ langue: 'fr', archives: true, lecturesPointage: 0, envoisPointage: 0, pointage: null as unknown }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.langue, LanguageProvider: ({ children }: { children: ReactNode }) => children }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }))
vi.mock('@/components/dashboard/btp/espace-salarie/api-documents', () => ({
  chargerEspaceSalarie: vi.fn(), listerDocuments: vi.fn(), retirerDocument: vi.fn(), deposerDocument: vi.fn(), telechargerDocument: vi.fn(), ouvrirDocument: vi.fn(),
  telechargerTout: vi.fn(), telechargerDocuments: vi.fn(), toutTelechargerDisponible: () => etat.archives,
}))
vi.mock('@/components/dashboard/btp/pointage/useContextePointage', () => ({
  enTetes: async () => ({}),
  useContextePointage: () => {
    etat.lecturesPointage += 1
    return { ...(etat.pointage as object), envoyer: async () => { etat.envoisPointage += 1 } }
  },
}))
vi.mock('@/components/dashboard/btp/pointage/usePointageAuto', () => ({ usePointageAuto: () => { throw new Error('pointage automatique interdit ici') } }))

import { toast } from 'sonner'
import * as api from '@/components/dashboard/btp/espace-salarie/api-documents'
import MinhaAreaFinal from '@/components/dashboard/final/minha-area/MinhaAreaFinal'

const FICHE = 'fiche-1'
const doc = (id: string, titre: string, autres: Partial<DocumentSalarieEcran> = {}): DocumentSalarieEcran => ({
  id, membreId: FICHE, categorie: 'autre', titre, periode: null, nomFichier: `${id}.pdf`, typeMime: 'application/pdf', taille: 2048,
  deposeParSalarie: false, consulteLe: null, creeLe: '2031-01-10T09:00:00Z', ...autres,
})
const PAIE = doc('d-paie', 'Paie essai', { categorie: 'fiche_paie', periode: '2031-02-01', creeLe: '2031-03-01T09:00:00Z' })
const PAIE_LUE = doc('d-paie-lue', 'Paie ancienne', { categorie: 'fiche_paie', periode: '2031-01-01', creeLe: '2031-02-01T09:00:00Z', consulteLe: '2031-02-03T09:00:00Z' })
const CONTRAT = doc('d-contrat', 'Contrat essai', { categorie: 'contrat', creeLe: '2029-05-04T09:00:00Z', consulteLe: '2029-05-05T09:00:00Z' })
const AVENANT = doc('d-avenant', 'Avenant essai', { categorie: 'avenant', creeLe: '2030-05-04T09:00:00Z' })
const ENVOYE = doc('d-envoye', 'Arrêt essai', { categorie: 'justificatif', deposeParSalarie: true })
const REGLEMENT = doc('d-reglement', 'Règlement essai', { membreId: null, categorie: 'reglement' })
const ESPACE: EspaceSalarie = {
  rattachement: 'relie', email: 'ana@exemple.test', societe: { nom: 'Société essai', pays: 'FR' },
  fiche: { id: FICHE, prenom: 'Ana', nom: 'Costa', typeCompte: 'ouvrier', rolePerso: 'Peintre', typeContrat: 'cdd', heuresHebdo: 37.5, categorie: '' },
  documents: [PAIE, PAIE_LUE, CONTRAT, AVENANT, ENVOYE], documentsEntreprise: [REGLEMENT], documentsDisponibles: true,
  heures: [{ mois: '2031-03', heures: 40.5, jours: 5, ouverts: 1 }, { mois: '2031-02', heures: 151, jours: 20, ouverts: 0 }],
}
const pointage = (id: string, date: string, autres: Partial<PointageEcran> = {}) => ({
  id, date, chantierNom: 'Chantier Lilas', heureArrivee: '08:00:00', heureDepart: '16:30:00', heuresTravaillees: 8, ...autres,
}) as PointageEcran
const pointages = (historique: PointageEcran[] | null, erreur: string | null = null) => {
  const recharger = vi.fn(async () => {})
  etat.pointage = { contexte: historique && { historique }, erreur, chargement: false, recharger }
  return recharger
}

const rendre = (espace: Partial<EspaceSalarie> = {}) => { vi.mocked(api.chargerEspaceSalarie).mockResolvedValue({ ok: true, espace: { ...ESPACE, ...espace } }) }
const fiche = (autres: Partial<NonNullable<EspaceSalarie['fiche']>>) => rendre({ fiche: { ...ESPACE.fiche!, ...autres } })
async function ouvrir(onNouveauxChange = vi.fn()) {
  const vue = render(<div className="vfx v5-ct"><MinhaAreaFinal artisan={{ id: 'compte-1' } as never} droits={toutOuvrir} aller={vi.fn()} rubrique="Compte" onNouveauxChange={onNouveauxChange} /></div>)
  await waitFor(() => expect(vue.container.querySelector('.se-tabs, .ma-c')).not.toBeNull())
  return { ...vue, onNouveauxChange }
}
const onglet = (nom: RegExp) => fireEvent.click(screen.getByRole('tab', { name: nom }))
const carte = (titre: string) => screen.getByRole('heading', { level: 2, name: titre }).closest('article') as HTMLElement
const titres = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
const documentsDe = (titre: string) => [...carte(titre).querySelectorAll('.dc-l > li')].map((li) => propre([...li.querySelectorAll('b, .st')].map((e) => e.textContent).join(' | ')))

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2031, 2, 14, 12) })
  Object.assign(etat, { langue: 'fr', archives: true, lecturesPointage: 0, envoisPointage: 0 })
  rendre()
  pointages([pointage('p2', '2031-03-13'), pointage('p1', '2031-02-28', { heuresTravaillees: 7.5 }), pointage('p0', '2031-02-27')])
  vi.mocked(api.telechargerDocument).mockResolvedValue({ ok: true })
  vi.mocked(api.ouvrirDocument).mockResolvedValue({ ok: true })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('en-tête et indicateurs', () => {
  it('son nom, son rôle, son métier, sa société ; ni aperçu, ni choix d’un collaborateur, ni retour aux équipes', async () => {
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Mon espace')
    expect([...container.querySelectorAll('.ma-sub > *')].map((e) => e.textContent)).toEqual(['Ana Costa', 'Ouvrier', 'Peintre', 'Société essai'])
    expect(container.querySelector('.ma-prev, select')).toBeNull()
    expect(screen.queryByText(/Équipes/)).toBeNull()
  })

  it('quatre chiffres : ses justificatifs ne comptent pas, le contrat n’a pas d’ancienneté', async () => {
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([
      'À consulter 2 sur 4 documents', 'Heures enregistrées 15,5 h 14 derniers jours',
      'Contrat CDD contrat ajouté le 04/05/2029', 'Dernier bulletin Février ajouté le 01/03/2031',
    ])
    expect(container).not.toHaveTextContent(/depuis le/)
  })

  it('en portugais, les mêmes', async () => {
    etat.langue = 'pt'
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual([
      'Por consultar 2 de 4 documentos', 'Horas registadas 15,5 h últimos 14 dias',
      'Contrato CTC (a termo) contrato adicionado a 04/05/2029', 'Último recibo Fevereiro adicionado a 01/03/2031',
    ])
  })

  it('infobulles : chaque document, chaque jour, chaque année, chaque mois de paie', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrir()
    const [aConsulter, heures, contrat, bulletin] = [...container.querySelectorAll('.kpi')].map(bulles)
    expect(aConsulter).toEqual([['c-n', 'Contrat essai'], ['c-a', 'Avenant essai'], ['c-n', 'Paie ancienne'], ['c-a', 'Paie essai']])
    expect(heures).toHaveLength(15)
    expect(heures.map(([, texte]) => texte)).toEqual(expect.arrayContaining(['Ven 28/02 · 7,5 h', 'Jeu 13/03 · 8 h', 'Ven 14/03 · 0 h']))
    expect(contrat).toEqual([['c-y', '2029 · contrat ajouté le 04/05/2029'], ['c-y', '2030 · contrat dans votre espace'], ['c-y', '2031 · contrat dans votre espace']])
    expect(bulletin.map(([couleur]) => couleur)).toEqual([undefined, undefined, undefined, 'c-y', 'c-y', undefined])
    expect(bulletin[4][1]).toBe('Février · ajouté le 01/03/2031')
    expect(bulletin[5][1]).toBe('Mars · aucun bulletin')
  })

  it('fiche presque vide : des tirets et « Non indiqué », aucune valeur inventée', async () => {
    rendre({ fiche: { ...ESPACE.fiche!, rolePerso: 'Ouvrier', typeContrat: '' as never, heuresHebdo: null as never, typeCompte: 'astronaute' as never }, documents: [], documentsEntreprise: [], heures: [], societe: { nom: '', pays: 'FR' } })
    pointages([])
    const { container } = await ouvrir()
    expect([...container.querySelectorAll('.ma-sub > *')].map((e) => e.textContent)).toEqual(['Ana Costa', 'Ouvrier'])
    expect(indicateurs(container)).toEqual(['À consulter 0 aucun document', 'Heures enregistrées 0 h 14 derniers jours', 'Contrat — Non indiqué', 'Dernier bulletin — aucun bulletin'])
    expect(container.querySelector('.kpi-ic')).toHaveClass('k-n')
    expect(screen.getAllByText('Aucun document.')).toHaveLength(4)
    expect(within(carte('Bulletins de salaire')).getByRole('button')).toBeDisabled()
    onglet(/^Mon contrat/)
    expect(propre(container.querySelector('dl')?.textContent)).toBe('NomAna CostaFonctionOuvrierType de contratNon indiquéDurée hebdomadaireNon indiquéEmployeur—')
    expect(screen.queryByRole('button', { name: 'Télécharger le contrat' })).toBeNull()
    expect(screen.getByText(/pas encore été ajouté/)).toBeInTheDocument()
  })

  it('bulletin d’une autre année : l’année s’écrit ; contrat sans document : pas de légende', async () => {
    rendre({ documents: [{ ...PAIE, periode: '2030-12-01' }] })
    const { container } = await ouvrir()
    expect(indicateurs(container).slice(2)).toEqual(['Contrat CDD', 'Dernier bulletin Décembre 2030 ajouté le 01/03/2031'])
  })
})

describe('lecture', () => {
  it('en échec : la raison ; « Réessayer » relit ; rien n’est annoncé au menu avant', async () => {
    vi.mocked(api.chargerEspaceSalarie).mockResolvedValueOnce({ ok: false, code: 'reseau' })
    const { onNouveauxChange } = await ouvrir()
    expect(screen.getByText(/Connexion impossible/)).toBeInTheDocument()
    expect(onNouveauxChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }))
    await screen.findByText('Paie essai')
    expect(screen.queryByText(/Connexion impossible/)).toBeNull()
    await waitFor(() => expect(onNouveauxChange).toHaveBeenLastCalledWith(2))
  })

  it('documents pas encore en service : le dit, et n’annonce pas « 0 à consulter »', async () => {
    rendre({ documentsDisponibles: false, documents: [], documentsEntreprise: [] })
    const { container } = await ouvrir()
    expect(screen.getByText(/pas encore activés/)).toBeInTheDocument()
    expect(indicateurs(container)[0]).toBe('À consulter — Non chargé')
    expect(indicateurs(container)[3]).toBe('Dernier bulletin — Non chargé')
    expect(screen.queryByRole('heading', { name: 'Envoyer un justificatif' })).toBeNull()
    onglet(/^Mon contrat/)
    expect(within(carte('Contrat et avenants')).getByText(/pas encore activés/)).toBeInTheDocument()
    expect(screen.queryByText(/pas encore été ajouté/)).toBeNull()
  })
})

describe('documents', () => {
  it('rubriques de la maquette, puis ses envois et l’envoi ; aucun suivi sous l’entreprise ni sous ses envois', async () => {
    rendre({ documents: [...ESPACE.documents, doc('d-inconnu', 'Rubrique inconnue', { categorie: 'nouveaute' as never })] })
    await ouvrir()
    expect(titres()).toEqual(['Bulletins de salaire', 'Contrat de travail', 'Attestations et autres documents', "Documents de l'entreprise", 'Justificatifs envoyés', 'Envoyer un justificatif'])
    expect(documentsDe('Bulletins de salaire')).toEqual(['Paie essai | Nouveau', 'Paie ancienne | Consulté le 03/02/2031'])
    expect(documentsDe('Attestations et autres documents')).toEqual(['Rubrique inconnue | Nouveau'])
    expect(documentsDe("Documents de l'entreprise")).toEqual(['Règlement essai'])
    expect(documentsDe('Justificatifs envoyés')).toEqual(['Arrêt essai'])
    expect(screen.getAllByRole('button', { name: /^Retirer/ })).toHaveLength(1)
  })

  it('ouvrir le marque consulté, à l’onglet et au menu ; un refus, non', async () => {
    vi.mocked(api.ouvrirDocument).mockResolvedValueOnce({ ok: false, code: 'introuvable' })
    const { container, onNouveauxChange } = await ouvrir()
    expect(container.querySelector('.kpi-ic')).toHaveClass('k-warn')
    const ouvrirPaie = () => fireEvent.click(screen.getByRole('button', { name: /^Ouvrir.*Paie essai/ }))
    ouvrirPaie()
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(documentsDe('Bulletins de salaire')[0]).toBe('Paie essai | Nouveau')
    ouvrirPaie()
    await waitFor(() => expect(documentsDe('Bulletins de salaire')[0]).toBe('Paie essai | Consulté le 14/03/2031'))
    await waitFor(() => expect(onNouveauxChange).toHaveBeenLastCalledWith(1))
    expect(screen.getByRole('tab', { name: 'Documents1' })).toBeInTheDocument()
  })

  it('second clic pendant l’attente : le document n’est demandé qu’une fois, et le bouton garde le focus', async () => {
    let repondre = (_r: { ok: true }) => {}
    vi.mocked(api.telechargerDocument).mockReturnValue(new Promise((ok) => { repondre = ok }))
    await ouvrir()
    const bouton = screen.getByRole('button', { name: /^Télécharger.*Paie essai/ })
    bouton.focus()
    fireEvent.click(bouton)
    fireEvent.click(bouton)
    expect(bouton).toHaveAttribute('aria-disabled', 'true')
    expect(bouton).toHaveFocus()
    await act(async () => { repondre({ ok: true }) })
    expect(api.telechargerDocument).toHaveBeenCalledTimes(1)
    expect(bouton).toHaveAttribute('aria-disabled', 'false')
  })

  it('« Tout télécharger » : la rubrique seule, et seul ce que le serveur a donné devient consulté', async () => {
    vi.mocked(api.telechargerDocuments).mockImplementation(async (documents, { onDemande }) => {
      onDemande?.(documents[0])
      return { ok: true, telecharges: 1, echecs: [] }
    })
    const { onNouveauxChange } = await ouvrir()
    fireEvent.click(screen.getByRole('button', { name: 'Tout télécharger (ZIP) · Bulletins de salaire' }))
    await waitFor(() => expect(onNouveauxChange).toHaveBeenLastCalledWith(1))
    const [documents, { nomArchive }] = vi.mocked(api.telechargerDocuments).mock.calls[0]
    expect(documents.map(({ id }) => id)).toEqual(['d-paie', 'd-paie-lue'])
    expect(nomArchive).toMatch(/^Bulletins_de_salaire_Ana_Costa_/)
    expect(documentsDe('Contrat de travail')).toEqual(['Contrat essai | Consulté le 05/05/2029', 'Avenant essai | Nouveau'])
    expect(api.telechargerTout).not.toHaveBeenCalled()
  })

  it('tout consulté : en vert ; un second clic pendant l’archive n’en demande pas une autre', async () => {
    rendre({ documents: [PAIE_LUE] })
    let finir = (_r: { ok: true; telecharges: number; echecs: string[] }) => {}
    vi.mocked(api.telechargerDocuments).mockReturnValue(new Promise((ok) => { finir = ok }))
    const { container } = await ouvrir()
    expect(container.querySelector('.kpi-ic')).toHaveClass('k-ok')
    const archive = screen.getByRole('button', { name: 'Tout télécharger (ZIP) · Bulletins de salaire' })
    fireEvent.click(archive)
    fireEvent.click(archive)
    expect(archive).toHaveAttribute('aria-busy', 'true')
    await act(async () => { finir({ ok: true, telecharges: 1, echecs: [] }) })
    expect(api.telechargerDocuments).toHaveBeenCalledTimes(1)
    expect(archive).toHaveAttribute('aria-busy', 'false')
  })

  it('application mobile : pas d’archive, chaque document se télécharge encore', async () => {
    etat.archives = false
    await ouvrir()
    expect(screen.queryByRole('button', { name: /ZIP/ })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Télécharger.*Règlement essai/ }))
    await waitFor(() => expect(api.telechargerDocument).toHaveBeenCalledWith('d-reglement'))
  })
})

describe('justificatifs', () => {
  it('retrait : la question d’abord ; « Annuler » ne fait rien ; un refus garde le document et dit pourquoi', async () => {
    vi.mocked(api.retirerDocument).mockResolvedValueOnce({ ok: false, code: 'retrait_refuse' }).mockResolvedValueOnce({ ok: true })
    await ouvrir()
    const demander = () => fireEvent.click(screen.getByRole('button', { name: /^Retirer.*Arrêt essai/ }))
    demander()
    const question = () => screen.getByRole('alertdialog')
    expect(question()).toHaveAccessibleName(/^Retirer «\sArrêt essai\s»\s\?/)
    fireEvent.click(within(question()).getByRole('button', { name: 'Annuler' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(api.retirerDocument).not.toHaveBeenCalled()
    demander()
    fireEvent.click(within(question()).getByRole('button', { name: 'Retirer' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledTimes(1))
    expect(documentsDe('Justificatifs envoyés')[0]).toBe('Arrêt essai')
    fireEvent.click(within(question()).getByRole('button', { name: 'Retirer' }))
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Justificatifs envoyés' })).toBeNull())
    expect(vi.mocked(api.retirerDocument).mock.calls).toEqual([['d-envoye'], ['d-envoye']])
  })

  it('un justificatif ajouté par la société ne se retire pas d’ici', async () => {
    rendre({ documents: [ENVOYE, doc('d-societe', 'Certificat reçu', { categorie: 'justificatif' })] })
    await ouvrir()
    expect(documentsDe('Justificatifs envoyés')).toEqual(['Arrêt essai', 'Certificat reçu | Nouveau'])
    expect(screen.getAllByRole('button', { name: /^Retirer/ })).toHaveLength(1)
  })

  it('envoi : le fichier choisi attend même en changeant d’onglet, part une seule fois, puis se range avec les autres', async () => {
    const neuf = doc('d-neuf', 'Certificat essai', { categorie: 'justificatif', deposeParSalarie: true, creeLe: '2031-03-14T11:00:00Z' })
    vi.mocked(api.deposerDocument).mockResolvedValue({ ok: true, document: neuf })
    const { container } = await ouvrir()
    fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'c.pdf', { type: 'application/pdf' })] } })
    expect(within(carte('Envoyer un justificatif')).queryByRole('button', { name: /Téléverser/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Envoyer' })).toHaveFocus()
    fireEvent.change(screen.getByLabelText('Titre (facultatif)'), { target: { value: 'Certificat' } })
    onglet(/^Mes droits/)
    onglet(/^Documents/)
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
    await waitFor(() => expect(documentsDe('Justificatifs envoyés')).toEqual(['Certificat essai', 'Arrêt essai']))
    expect(api.deposerDocument).toHaveBeenCalledTimes(1)
    expect(vi.mocked(api.deposerDocument).mock.calls[0][0]).toMatchObject({ membreId: FICHE, categorie: 'justificatif', titre: 'Certificat', mois: undefined })
    await waitFor(() => expect(screen.getByRole('button', { name: /Téléverser/ })).toHaveFocus())
  })
})

it('envoi en cours : le titre ne se change plus, et un refus rend la saisie entière', async () => {
  let repondre = (_r: { ok: false; code: string }) => {}
  vi.mocked(api.deposerDocument).mockReturnValue(new Promise((ok) => { repondre = ok }))
  const { container } = await ouvrir()
  fireEvent.change(container.querySelector('input[type=file]')!, { target: { files: [new File(['x'], 'c.pdf', { type: 'application/pdf' })] } })
  const titre = screen.getByLabelText('Titre (facultatif)')
  fireEvent.change(titre, { target: { value: 'Certificat' } })
  expect(titre).not.toHaveAttribute('readonly')
  fireEvent.click(screen.getByRole('button', { name: 'Envoyer' }))
  expect(titre).toHaveAttribute('readonly')
  await act(async () => { repondre({ ok: false, code: 'reseau' }) })
  expect(toast.error).toHaveBeenCalledTimes(1)
  expect(titre).not.toHaveAttribute('readonly')
  expect(titre).toHaveValue('Certificat')
  expect(screen.getByText('c.pdf')).toBeInTheDocument()
})

describe('contrat', () => {
  it('ce que dit la fiche, sans horaire ni date de début ; télécharger prend le contrat, pas l’avenant', async () => {
    fiche({ categorie: 'Peintre qualifié' })
    const { container } = await ouvrir()
    onglet(/^Mon contrat/)
    expect(propre(container.querySelector('dl')?.textContent)).toBe('NomAna CostaFonctionOuvrier · Peintre qualifiéType de contratCDDDurée hebdomadaire37,5 h par semaineEmployeurSociété essai')
    expect(screen.getByText(/votre contrat signé et votre fiche de paie font foi/)).toBeInTheDocument()
    expect(documentsDe('Contrat et avenants')).toEqual(['Contrat essai | Consulté le 05/05/2029', 'Avenant essai | Nouveau'])
    fireEvent.click(screen.getByRole('button', { name: 'Télécharger le contrat' }))
    await waitFor(() => expect(api.telechargerDocument).toHaveBeenCalledWith('d-contrat'))
  })
})

describe('heures', () => {
  it('quatorze jours, du plus récent au plus ancien, puis par mois avec les pointages à fermer', async () => {
    pointages([
      pointage('p4', '2031-03-14', { heureDepart: null, heuresTravaillees: 0 }), pointage('p3', '2031-03-13'),
      pointage('p2', '2031-03-12', { heureDepart: null, heuresTravaillees: 0, chantierNom: '' }), pointage('p1', '2031-02-27'),
    ])
    await ouvrir()
    onglet(/^Mes heures/)
    const [jours, mois] = screen.getAllByRole('table')
    const textes = (table: HTMLElement) => within(table).getAllByRole('row').slice(1).map((l) => within(l).getAllByRole('cell').map((c) => propre(c.textContent)))
    expect(textes(jours)).toEqual([
      ['Ven 14/03', 'Chantier Lilas', '08:00', 'En cours', '—'], ['Jeu 13/03', 'Chantier Lilas', '08:00', '16:30', '8 h'], ['Mer 12/03', '—', '08:00', 'Départ non pointé', '—'],
    ])
    expect(textes(mois)).toEqual([['Mars 2031', '1 pointage ouvert', '5', '40,5 h'], ['Février 2031', '—', '20', '151 h']])
    expect(within(carte('14 derniers jours')).getByText(/enregistrées/)).toHaveTextContent('8 h enregistrées')
  })

  it('un pointage ouvert ne compte pas, même s’il porte des heures : le total, le jour et le mois disent la même chose', async () => {
    poserLesMiniGraphiques()
    pointages([pointage('p2', '2031-03-14', { heureDepart: null, heuresTravaillees: 6 }), pointage('p1', '2031-03-14', { heuresTravaillees: 3.25 }), pointage('p0', '2031-03-13', { heuresTravaillees: -2 })])
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe('Heures enregistrées 3,25 h 14 derniers jours')
    expect(bulles(container.querySelectorAll('.kpi')[1])[14][1]).toBe('Ven 14/03 · 3,25 h')
  })

  it('non lues : « Non chargé », pas zéro ; le reste de l’écran marche ; réessayer relit', async () => {
    const relire = pointages(null, 'acces')
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe('Heures enregistrées — Non chargé')
    expect(documentsDe('Contrat de travail')).toHaveLength(2)
    onglet(/^Mes heures/)
    expect(within(carte('14 derniers jours')).queryByText(/enregistrées/)).toBeNull()
    fireEvent.click(within(carte('14 derniers jours')).getByRole('button', { name: 'Réessayer' }))
    expect(relire).toHaveBeenCalledTimes(1)
    expect(within(carte('Par mois')).getAllByRole('row')).toHaveLength(3)
  })

  it('liste coupée par le serveur : « Liste incomplète », jamais un total faux', async () => {
    pointages(Array.from({ length: 100 }, (_, i) => pointage(`p${i}`, '2031-03-13', { heuresTravaillees: 0.5 })))
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe('Heures enregistrées — Liste incomplète')
    onglet(/^Mes heures/)
    expect(within(carte('14 derniers jours')).getByText('Liste incomplète')).toBeInTheDocument()
    expect(readFileSync('app/api/btp/pointage/route.ts', 'utf8')).toMatch(/order\('heure_arrivee', \{ ascending: false \}\)\s*\.limit\(100\)/)
  })

  it('cent pointages, dont un plus ancien que les 14 jours : ceux-là sont entiers, le total s’affiche', async () => {
    pointages(Array.from({ length: 100 }, (_, i) => pointage(`p${i}`, i === 99 ? '2031-02-27' : '2031-03-13', { heuresTravaillees: 0.5 })))
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe('Heures enregistrées 49,5 h 14 derniers jours')
  })

  it('aucune heure : le dit, dans les deux tableaux', async () => {
    rendre({ heures: [] })
    pointages([pointage('p1', '2031-02-27')])
    await ouvrir()
    onglet(/^Mes heures/)
    expect(screen.getByText('Aucune heure enregistrée ces 14 derniers jours.')).toBeInTheDocument()
    expect(screen.getByText('Aucune heure enregistrée sur les 12 derniers mois.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('ouvrir l’écran ne pointe pas', async () => {
    await ouvrir()
    onglet(/^Mes heures/)
    expect(etat.lecturesPointage).toBeGreaterThan(0)
    expect(etat.envoisPointage).toBe(0)
  })
})

describe('droits', () => {
  it.each([
    ['fr', 'PT', 'Férias e subsídios', 'pt'], ['pt', 'FR', 'Congés payés', 'fr'], ['fr', 'FR', 'Congés payés', 'fr'],
  ] as const)('écran %s, société %s : « %s », jamais la loi de la langue', async (langue, pays, rubrique, attendu) => {
    etat.langue = langue
    rendre({ societe: { nom: 'Société essai', pays } })
    const { container } = await ouvrir()
    onglet(/direitos|droits/)
    expect(screen.getByText(rubrique).closest('[lang]')).toHaveAttribute('lang', attendu)
    expect(container.querySelectorAll('.ma-dir small').length).toBeGreaterThan(8)
    const liens = [...container.querySelectorAll<HTMLAnchorElement>('a.dm-lk')]
    expect(liens.length).toBeGreaterThan(0)
    expect(liens.every((lien) => lien.href.startsWith('https://') && lien.rel === 'noopener noreferrer')).toBe(true)
  })

  it('pays de la société non lu : aucune loi montrée au hasard, et de quoi relire', async () => {
    rendre({ societe: { nom: '', pays: null } })
    const { container } = await ouvrir()
    onglet(/^Mes droits/)
    expect(container.querySelector('.ma-dir')).toBeNull()
    rendre()
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Réessayer' })) })
    expect(container.querySelector('.ma-dir')).not.toBeNull()
  })
})

describe('compte sans fiche', () => {
  it.each([
    ['aucun', 'fr', 'pas encore relié'], ['ambigu', 'fr', 'Deux fiches employé'], ['aucun', 'pt', 'ainda não está associada'], ['ambigu', 'pt', 'Duas fichas'],
  ] as const)('%s, %s : quoi demander, les documents de l’entreprise et les droits ; ni chiffres, ni heures, ni envoi', async (rattachement, langue, phrase) => {
    etat.langue = langue
    rendre({ rattachement, fiche: null, documents: [], heures: [] })
    const { container } = await ouvrir()
    expect(screen.getByText(new RegExp(phrase))).toHaveTextContent('ana@exemple.test')
    expect(container.querySelector('.kpi, input[type=file]')).toBeNull()
    expect(container.querySelector('.ma-sub')).toHaveTextContent(/^Société essai$/)
    expect(titres()).toEqual([langue === 'pt' ? 'Documentos da empresa' : "Documents de l'entreprise"])
    expect(etat.lecturesPointage).toBe(0)
    onglet(/contrat/i)
    expect(screen.getByText(new RegExp(phrase))).toBeInTheDocument()
    expect(screen.queryByText('Règlement essai')).toBeNull()
    onglet(/direitos|droits/)
    expect(container.querySelector('.ma-dir')).not.toBeNull()
  })
})

it('en portugais : aucun mot français, les tableaux compris', async () => {
  etat.langue = 'pt'
  rendre({ societe: { nom: 'Empresa ensaio', pays: 'PT' } })
  const { container } = await ouvrir()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('A minha área')
  expect(titres()).toEqual(['Recibos de vencimento', 'Contrato de trabalho', 'Declarações e outros documentos', 'Documentos da empresa', 'Justificativos enviados', 'Enviar um justificativo'])
  for (const nom of [/contrato/, /horas/, /direitos/, /^Documentos/]) {
    onglet(nom)
    expect(container.textContent).not.toMatch(/télécharg|consult[ée] le|heures|jours|salarié|employeur|aucun/i)
  }
  onglet(/horas/)
  expect(screen.getAllByRole('table')).toHaveLength(2)
  expect(enTetesDe(container)).toEqual(['Dia', 'Obra', 'Entrada', 'Saída', 'Horas', 'Mês', 'Por fechar', 'Dias registados', 'Horas'])
})
const enTetesDe = (container: HTMLElement) => [...container.querySelectorAll('th')].map((th) => th.textContent)
