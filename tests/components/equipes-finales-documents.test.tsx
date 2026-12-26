/**
 * Écran Équipes du design final : documents d'une personne et de l'entreprise, et compte des documents pas encore
 * consultés, lu une fois l'écran affiché (components/dashboard/final/equipes).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: vi.fn() } } }))

import { toast } from 'sonner'
import { bulles, indicateurs, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import { attendre, bouton, champ, cliquer, demarrerLeServeur, documentDe, fenetre, ouvrir, personne, remplir, serveur } from '../helpers/equipes-btp'

const ANA = personne('m-ana', 'Ana', 'Costa')
const RUI = personne('m-rui', 'Rui', 'Lopes', { email: '' })
const LEO = personne('m-leo', 'Léo', 'Reis', { actif: false })
const RECIBO = documentDe('m-ana', 'Recibo de outubro', { categorie: 'fiche_paie', periode: '2026-10-01', consulteLe: '2026-11-03T10:00:00Z' })
const CONTRATO = documentDe('m-ana', 'Contrato', { typeMime: 'image/png' })
const BAIXA = documentDe('m-ana', 'Baixa', { categorie: 'justificatif', deposeParSalarie: true })

const lignes = () => [...document.querySelectorAll('.dc-s')].map((rubrique) => [
  propre(rubrique.querySelector('h3')?.textContent), ...[...rubrique.querySelectorAll('.dc-l > li .c2')].map((ligne) => [...ligne.children].map((e) => propre(e.textContent)).join(' | ')),
])
const compteur = (container: HTMLElement) => indicateurs(container)[3]
const documentsDe = (nom: string) => within(screen.getAllByRole('row').find((ligne) => ligne.textContent?.includes(nom))!).getByRole('button', { name: /^Document/ })
const fichier = (nom = 'ensaio.pdf', taille = 2048) => Object.defineProperty(new File(['x'], nom, { type: 'application/pdf' }), 'size', { value: taille })
const choisir = async (rubrique: string, f: File) => {
  fireEvent.change(champ(rubrique), { target: { files: [f] } })
  await attendre()
}
const dernierMessage = () => vi.mocked(toast.error).mock.lastCall?.[0]

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  demarrerLeServeur()
  Object.assign(serveur, { membres: [ANA, RUI, LEO], documents: { 'm-ana': [RECIBO, CONTRATO, BAIXA], entreprise: [documentDe(null, 'Regulamento', { categorie: 'reglement' })] } })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('documents à consulter', () => {
  it('compte ce que la gestion a déposé et que la personne n’a pas ouvert, une personne active après l’autre', async () => {
    const { container } = await ouvrir('fr')
    expect(serveur.demandes).toEqual(['GET ?membre=m-ana', 'GET ?membre=m-rui'])
    expect(compteur(container)).toBe('Documents à consulter 1 1 collaborateur concerné')
    expect(container.querySelectorAll('.kpi')[3].querySelector('.kpi-ic')).toHaveClass('k-warn')
    expect(propre(documentsDe('Ana').closest('td')?.textContent)).toBe('Documents1 à consulter')
    expect(propre(documentsDe('Rui').closest('td')?.textContent)).toBe('Documentsaucun document')
  })

  it('mini graphique : ceux à qui il reste à lire d’abord, puis ceux qui ont tout lu ou rien reçu', async () => {
    poserLesMiniGraphiques()
    serveur.documents = { 'm-ana': [RECIBO], 'm-rui': [documentDe('m-rui', 'Adenda')], 'm-eva': [] }
    serveur.membres = [ANA, RUI, personne('m-eva', 'Eva', 'Dias')]
    const { container } = await ouvrir()
    expect(bulles(container.querySelectorAll('.kpi')[3])).toEqual([['c-a', 'Rui Lopes · 1 por consultar'], ['c-g', 'Ana Costa · tudo consultado'], ['c-g', 'Eva Dias · sem documentos']])
  })

  it('un échec : pas de total, et aucune demande de plus', async () => {
    serveur.enPanne.add('m-ana')
    const { container } = await ouvrir()
    expect(compteur(container)).toBe('Documentos por consultar — Não carregado')
    expect(serveur.demandes).toEqual(['GET ?membre=m-ana'])
  })

  it('plus de soixante personnes : rien n’est demandé, et l’indicateur le dit', async () => {
    serveur.membres = Array.from({ length: 61 }, (_, i) => personne(`m-${i}`, 'Pessoa', String(i)))
    const { container } = await ouvrir('fr')
    expect(compteur(container)).toBe('Documents à consulter — plus de 60 personnes : voir chacune')
    expect(serveur.demandes).toEqual([])
  })

  it('beaucoup de personnes : une pause entre deux demandes, « chargement… » pendant ce temps, arrêt en quittant', async () => {
    serveur.membres = Array.from({ length: 31 }, (_, i) => personne(`m-${i}`, 'Pessoa', String(i)))
    const { container, unmount } = await ouvrir('fr')
    expect(serveur.demandes).toHaveLength(1)
    expect(compteur(container)).toBe('Documents à consulter — chargement…')
    await attendre(1300)
    expect(serveur.demandes).toHaveLength(2)
    unmount()
    await attendre(10_000)
    expect(serveur.demandes).toHaveLength(2)
  })

  it('rouvert aussitôt, l’écran garde les comptes ; deux minutes plus tard, il les relit', async () => {
    const premier = await ouvrir()
    premier.unmount()
    const second = await ouvrir()
    expect(serveur.demandes).toHaveLength(2)
    expect(compteur(second.container)).toBe('Documentos por consultar 1 para 1 colaborador')
    second.unmount()
    await attendre(121_000)
    await ouvrir()
    expect(serveur.demandes).toHaveLength(4)
  })
})

describe('documents d’une personne', () => {
  it('en portugais : rangés par rubrique, avec leur suivi', async () => {
    await ouvrir()
    await cliquer(documentsDe('Ana'))
    expect(fenetre()).toHaveTextContent('Documentos · Ana Costa')
    expect(lignes()).toEqual([
      ['Recibos de vencimento', 'Recibo de outubro | outubro de 2026 · Carregado a 05/10/2026 · 2 KB | Consultado em 03/11/2026'],
      ['Contrato de trabalho', 'Contrato | Carregado a 05/10/2026 · 2 KB | Ainda não consultado'],
      ['Declarações e outros documentos'],
      ['Justificativos enviados', 'Baixa | Carregado a 05/10/2026 · 2 KB | Enviado pelo colaborador'],
    ])
    expect(fenetre()).not.toHaveTextContent('não tem e-mail')
  })

  it('en français, sans e-mail sur la fiche : la personne ne verra rien, et c’est dit', async () => {
    await ouvrir('fr')
    await cliquer(documentsDe('Rui'))
    expect(fenetre()).toHaveTextContent("Cette fiche n'a pas d'e-mail : le collaborateur ne verra pas ces documents.")
    expect(lignes()).toEqual([['Bulletins de salaire'], ['Contrat de travail'], ['Attestations et autres documents']])
    expect(screen.queryByRole('button', { name: 'Tout télécharger' })).toBeNull()
  })

  it('une catégorie sans rubrique se range avec les autres documents', async () => {
    serveur.documents['m-ana'] = [documentDe('m-ana', 'Nota', { categorie: 'note_service' })]
    await ouvrir()
    await cliquer(documentsDe('Ana'))
    expect(lignes()[2][1]).toContain('Nota')
  })

  it.each(['Recibo de vencimento de outubro de 2026', 'Recibo · Outubro 2026'])('le mois ne se répète pas quand le titre le dit déjà : %s', async (titre) => {
    serveur.documents['m-ana'] = [documentDe('m-ana', titre, { categorie: 'fiche_paie', periode: '2026-10-01' })]
    await ouvrir()
    await cliquer(documentsDe('Ana'))
    expect(lignes()[0][1]).toBe(`${titre} | Carregado a 05/10/2026 · 2 KB | Ainda não consultado`)
  })

  it('lecture en échec : la raison, et de quoi réessayer', async () => {
    serveur.enPanne.add('m-ana')
    await ouvrir('fr')
    await cliquer(documentsDe('Ana'))
    expect(lignes()).toEqual([])
    serveur.enPanne.clear()
    await cliquer('Réessayer')
    expect(lignes()).toHaveLength(4)
  })

  it('un bulletin déposé : le mois écoulé est proposé, puis il entre dans la liste et dans le compte', async () => {
    const { container } = await ouvrir('fr')
    await cliquer(documentsDe('Ana'))
    expect(screen.queryByRole('button', { name: 'Envoyer au collaborateur' })).toBeNull()
    const f = fichier('novembre.pdf')
    await choisir('Bulletins de salaire', f)
    expect(champ(/^Mois/)).toHaveValue('2026-11')
    remplir('Titre (facultatif)', 'Bulletin essai')
    await cliquer('Envoyer au collaborateur')
    expect(serveur.depots).toEqual([{ fichier: f, membreId: 'm-ana', categorie: 'fiche_paie', titre: 'Bulletin essai', mois: '2026-11', langue: 'fr' }])
    expect(lignes()[0].join()).toContain('Bulletin essai')
    expect(screen.queryByRole('button', { name: 'Envoyer au collaborateur' })).toBeNull()
    expect(compteur(container)).toBe('Documents à consulter 2 1 collaborateur concerné')
  })

  it('sans mois, ou trop lourd : rien ne part, la saisie reste', async () => {
    await ouvrir('fr')
    await cliquer(documentsDe('Ana'))
    await choisir('Bulletins de salaire', fichier())
    remplir(/^Mois/, '')
    await cliquer('Envoyer au collaborateur')
    expect(champ(/^Mois/)).toHaveAttribute('aria-invalid', 'true')
    remplir(/^Mois/, '2026-09')
    expect(champ(/^Mois/)).not.toHaveAttribute('aria-invalid', 'true')
    await choisir('Bulletins de salaire', fichier('enorme.pdf', 11 * 1024 * 1024))
    await cliquer('Envoyer au collaborateur')
    expect(vi.mocked(toast.error)).toHaveBeenCalledTimes(2)
    expect(serveur.depots).toEqual([])
    expect(fenetre()).toHaveTextContent('enorme.pdf')
  })

  it('envoi refusé, puis fenêtre fermée : le fichier et sa saisie sont là à la réouverture, pour cette personne seule', async () => {
    await ouvrir()
    await cliquer(documentsDe('Ana'))
    await choisir('Contrato de trabalho', fichier('adenda.pdf'))
    remplir('Tipo de documento', 'avenant')
    remplir('Título (opcional)', 'Adenda ensaio')
    serveur.refus = { status: 503, error: 'serveur' }
    await cliquer('Enviar ao colaborador')
    expect(dernierMessage()).toBeTruthy()
    await cliquer('Fechar')
    await cliquer(documentsDe('Rui'))
    expect(screen.queryByRole('button', { name: 'Enviar ao colaborador' })).toBeNull()
    await cliquer('Fechar')
    await cliquer(documentsDe('Ana'))
    expect([champ('Tipo de documento').value, champ('Título (opcional)').value]).toEqual(['avenant', 'Adenda ensaio'])
    expect(fenetre()).toHaveTextContent('adenda.pdf')
    await cliquer('Não enviar adenda.pdf')
    expect(fenetre()).not.toHaveTextContent('adenda.pdf')
    await cliquer('Fechar')
    await cliquer(documentsDe('Ana'))
    expect(fenetre()).not.toHaveTextContent('adenda.pdf')
  })

  it('pendant l’envoi : un seul dépôt, et la fenêtre reste', async () => {
    let finir = () => {}
    serveur.attente = new Promise((ok) => { finir = ok })
    await ouvrir()
    await cliquer(documentsDe('Ana'))
    await choisir('Contrato de trabalho', fichier())
    await cliquer('Enviar ao colaborador')
    fireEvent.submit(fenetre()!)
    fireEvent.keyDown(window, { key: 'Escape' })
    await attendre()
    expect(fenetre()).not.toBeNull()
    expect(serveur.demandes.filter((demande) => demande.startsWith('POST'))).toHaveLength(1)
    await act(async () => { finir() })
    await attendre()
    expect(serveur.depots).toHaveLength(1)
  })

  it('retirer : à confirmer ; un refus laisse le document', async () => {
    const { container } = await ouvrir('fr')
    await cliquer(documentsDe('Ana'))
    await cliquer('Retirer Contrato')
    expect(fenetre()).toHaveTextContent('Retirer Contrato ? Le collaborateur ne le verra plus. Cette action est irréversible.')
    serveur.refus = { status: 503, error: 'serveur' }
    await cliquer('Retirer')
    expect(screen.getByRole('alert')).toHaveTextContent("Rien n'a été supprimé.")
    serveur.refus = undefined
    await cliquer('Retirer')
    expect(serveur.demandes.filter((demande) => demande.startsWith('DELETE'))).toEqual(['DELETE ?id=doc-Contrato', 'DELETE ?id=doc-Contrato'])
    expect(lignes()[1]).toEqual(['Contrat de travail'])
    expect(compteur(container)).toBe('Documents à consulter 0 0 collaborateur concerné')
  })

  it('ouvrir et télécharger demandent chacun leur adresse', async () => {
    vi.stubGlobal('open', vi.fn(() => null))
    await ouvrir()
    await cliquer(documentsDe('Ana'))
    await cliquer('Descarregar Contrato')
    await cliquer('Abrir Contrato')
    const adresses = serveur.demandes.filter((demande) => demande.includes('doc-Contrato'))
    expect(adresses[0]).toBe('GET /doc-Contrato?telecharger=1')
    expect(adresses.length).toBeGreaterThan(1)
    expect(bouton('Descarregar tudo')).toBeEnabled()
  })
})

describe('documents de l’entreprise', () => {
  it('visibles par tous : aucun suivi, un dépôt va à tout le monde', async () => {
    await ouvrir()
    await cliquer('Documentos da empresa')
    expect(lignes()).toEqual([['Visíveis por todos os colaboradores', 'Regulamento | Carregado a 05/10/2026 · 2 KB']])
    await choisir('Visíveis por todos os colaboradores', fichier())
    remplir('Tipo de documento', 'convention')
    await cliquer('Enviar a todos os colaboradores')
    expect(serveur.depots).toEqual([expect.objectContaining({ membreId: 'entreprise', categorie: 'convention' })])
  })
})
