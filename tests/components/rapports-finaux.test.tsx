/**
 * Écran Rapports de chantier du design final d'une société BTP (components/dashboard/final/rapports), monté avec sa vraie
 * logique : seules les routes, la lecture des chantiers et la fabrication du PDF sont simulées. Les règles partagées avec
 * l'écran actuel ont leurs propres tests (rapports-*, useRapports) ; ici, ce que l'écran montre et fait dans les deux langues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, within } from '@testing-library/react'
import {
  FICHE, MAINTENANT, UUID_A, UUID_B, laisserRepondre, preparerRapports, ranger, ranges, rapportRange, simulerRoutes, terminerRapports, type Routes,
} from '../helpers/ecran-rapports-simule'

const etat = vi.hoisted(() => ({ obras: [] as unknown[], succes: vi.fn(), erreur: vi.fn(), info: vi.fn() }))
vi.mock('sonner', () => ({ toast: { success: etat.succes, error: etat.erreur, info: etat.info } }))
vi.mock('@/lib/supabase', async () => (await import('../helpers/ecran-rapports-simule')).supabaseRapports())
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: () => ({ items: etat.obras, loading: false, error: null }) }))
vi.mock('@/lib/rapport-pdf', () => ({ generateRapportPDF: vi.fn() }))

import RapportsFinal from '@/components/dashboard/final/rapports/RapportsFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import { VITFIX_SOCIETE_PROFIL_ID } from '@/lib/pdf/modeles-societes'
import { generateRapportPDF } from '@/lib/rapport-pdf'
import { bulles, ferme, indicateurs, lignesDuTableau, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'
import { remplirLeStockage } from '../helpers/stockage-navigateur-plein'

type Props = Parameters<typeof RapportsFinal>[0]
type Langue = 'fr' | 'pt'

const DOCUMENTS = [
  { id: 'doc-1', docNumber: 'DEV-7', docType: 'devis', clientName: 'Mme Exemple', chantierId: 'o2', savedAt: '2026-10-02' },
  { id: 'doc-2', docNumber: 'FACT-3', docType: 'facture', clientName: 'M. Essai', savedAt: '2026-10-01' },
]
const PHOTOS = [
  { id: 'ph1', url: 'https://example.test/1.jpg', label: 'Façade', taken_at: '2026-11-01T10:00:00Z', lat: 41.1, lng: -8.6 },
  { id: 'ph2', url: 'https://example.test/2.jpg', label: '', taken_at: '2026-11-03T10:00:00Z' },
]
const BOOKINGS = [{
  id: 'b1', status: 'confirmed', booking_date: '2026-11-12', booking_time: '14:00:00', address: 'Rue Neuve', services: { name: 'Peinture' },
  notes: 'Client: Mme Importée | Tel: 0611111111 | Email: importee@example.test',
}]

/** Monte l'écran, sans attendre ce que le serveur répond. */
const monter = (langue: Langue, plus: Partial<Props> = {}) => render(
  <LanguageProvider initialLocale={langue}>
    <RapportsFinal {...{
      artisan: FICHE, droits: toutOuvrir, rubrique: 'Rubrica', aller: vi.fn(), bookings: [], services: [],
      documents: DOCUMENTS as unknown as Props['documents'], ...plus,
    }} />
  </LanguageProvider>,
)
/** Monte l'écran et laisse arriver la lecture en ligne (aucun rapport en ligne, sauf avis contraire). */
async function ouvrir(langue: Langue = 'pt', plus: Partial<Props> = {}, routes: Partial<Routes> = {}) {
  const appels = simulerRoutes({ rapports: { rapports: [] }, ecriture: { row: { id: UUID_B } }, photos: { data: PHOTOS }, ...routes })
  const { container } = monter(langue, plus)
  await laisserRepondre()
  return { container, ecritures: () => appels.filter(([appel]) => appel.startsWith('POST')).map(([, corps]) => corps as Record<string, unknown>) }
}
/** Retient les réponses à cet appel jusqu'à ce que la fonction rendue soit appelée. */
function retenir(debut: string): () => void {
  let liberer: () => void = () => {}
  const attente = new Promise<void>((fini) => { liberer = fini })
  const repondre = globalThis.fetch
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    if (`${init?.method ?? 'GET'} ${url}`.startsWith(debut)) await attente
    return repondre(url, init)
  })
  return liberer
}
const bouton = (nom: string | RegExp) => screen.getByRole('button', { name: nom })
const cliquer = async (nom: string | RegExp) => {
  fireEvent.click(bouton(nom))
  await laisserRepondre()
}
const fenetre = () => within(screen.getByRole('dialog'))
const champ = (nom: RegExp) => fenetre().getByLabelText<HTMLInputElement>(nom)
const saisir = (nom: RegExp, value: string) => fireEvent.change(champ(nom), { target: { value } })
const options = (nom: RegExp) => within(champ(nom)).getAllByRole('option').map((option) => option.textContent)

beforeEach(() => {
  preparerRapports()
  vi.clearAllMocks()
  // CH-001 est le chantier créé le premier.
  etat.obras = [{ id: 'o2', titre: 'Peinture du hall', created_at: '2026-02-01' }, { id: 'o1', titre: 'Autre', created_at: '2026-01-01' }]
  ranger(
    rapportRange({ id: 'rap_1', rapportNumber: 'RAP-2026-001', interventionDate: '2026-09-02', sentStatus: 'envoye', sentAt: '2026-09-03T10:00:00Z' }),
    rapportRange({ id: UUID_A, rapportNumber: 'RAP-2026-003', interventionDate: '2026-11-10', clientName: 'M. Essai', motif: 'Réfection', status: 'a_reprendre', refDevisFact: 'DEV-7', clientEmail: 'essai@example.test' }),
    rapportRange({ id: 'rap_2', rapportNumber: 'RAP-2026-002', interventionDate: '2026-11-10', status: 'en_cours' }),
  )
})
afterEach(terminerRapports)

describe('ce que montre l’écran', () => {
  it('en portugais : l’intervention la plus récente d’abord, puis le dernier numéro', async () => {
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Relatórios de obra' })).toBeInTheDocument()
    expect(indicateurs(container)).toEqual([
      'Total de relatórios 3 1 concluído', 'Enviados ao cliente 1/3 33,3% do total', 'Por enviar 2 Mme Exemple', 'Esta semana 2 2 clientes',
    ])
    expect(lignesDuTableau().map((ligne) => ligne.slice(0, 6))).toEqual([
      ['RAP-2026-003CH-002', 'M. Essai', 'Réfection', '10/11/2026', 'A retomar', 'Não enviado'],
      ['RAP-2026-002', 'Mme Exemple', 'Fuite', '10/11/2026', 'Em curso', 'Não enviado'],
      ['RAP-2026-001', 'Mme Exemple', 'Fuite', '02/09/2026', 'Concluído', 'Enviado'],
    ])
    // « Marquer comme envoyé » disparaît une fois envoyé.
    expect(lignesDuTableau().map((ligne) => ligne[6])).toEqual(['Marcar como enviadoEmail', 'Marcar como enviadoEmail', 'Email'])
  })

  it('en français : mêmes chiffres, mots français', async () => {
    const { container } = await ouvrir('fr')
    expect(screen.getByRole('heading', { level: 1, name: 'Rapports de chantier' })).toBeInTheDocument()
    expect(indicateurs(container)).toEqual(['Rapports 3 1 terminé', 'Envoyés au client 1/3 33,3% du total', 'À envoyer 2 Mme Exemple', 'Cette semaine 2 2 clients'])
    expect(within(screen.getByRole('table')).getAllByRole('columnheader').map((th) => th.textContent)).toEqual(['Réf.', 'Client', 'Motif', 'Date', 'Statut', 'Envoi', 'Actions'])
    expect(lignesDuTableau()[0].slice(4)).toEqual(['À reprendre', 'Non envoyé', 'Marquer comme envoyéE-mail'])
  })

  it('les mini graphiques : une barre par mois depuis le premier rapport, une pastille par rapport à envoyer, une case par jour', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrir('fr')
    const [total, envoyes, aEnvoyer, semaine] = container.querySelectorAll('.kpi')
    expect(bulles(total).map(([, texte]) => texte)).toEqual(['Août · 0', 'Septembre · 1', 'Octobre · 0', 'Novembre · 2'])
    expect(bulles(envoyes)[0][1]).toBe('1 sur 3')
    expect(bulles(aEnvoyer)).toEqual([['c-a', 'RAP-2026-002 · Mme Exemple'], ['c-a', 'RAP-2026-003 · M. Essai']])
    expect(bulles(semaine)).toHaveLength(7)
    expect(bulles(semaine).slice(0, 2)).toEqual([[undefined, 'Lun 09/11 · aucun'], ['c-b', 'Mar 10/11 · 2 rapports']])
  })

  it('cette semaine : du lundi au dimanche ; le même client écrit autrement compte une fois, un rapport sans client n’en est pas un', async () => {
    ranger(...[['2026-11-08', 'Avant'], ['2026-11-09', 'Mme Éxemple'], ['2026-11-15', 'MME EXEMPLE'], ['2026-11-12', ''], ['2026-11-16', 'Après']]
      .map(([interventionDate, clientName], i) => rapportRange({ id: `rap_${i}`, interventionDate, clientName })))
    const { container } = await ouvrir('fr')
    expect(indicateurs(container)[3]).toBe('Cette semaine 3 1 client')
  })

  it('tout envoyé : l’indicateur repasse au vert avec les derniers rapports', async () => {
    poserLesMiniGraphiques()
    ranger(...Array.from({ length: 12 }, (_, i) => rapportRange({ id: `rap_${i}`, rapportNumber: `RAP-2026-${String(i + 1).padStart(3, '0')}`, sentStatus: 'envoye' })))
    const { container } = await ouvrir()
    expect(indicateurs(container)[2]).toBe('Por enviar 0 tudo enviado')
    const tuile = container.querySelectorAll('.kpi')[2]
    expect(tuile.querySelector('.kpi-ic')).toHaveClass('k-ok')
    const pastilles = bulles(tuile)
    expect(pastilles).toHaveLength(10)
    expect(pastilles[9]).toEqual(['c-g', 'RAP-2026-012 · Mme Exemple'])
  })

  it('un rapport de l’assistant, sans numéro, client ni date, et un statut inconnu : rien d’inventé', async () => {
    ranger({ id: 'rap_9', motif: '', status: 'brouillon', travaux: [], materiaux: [] })
    const { container } = await ouvrir('fr')
    expect(lignesDuTableau()).toEqual([['—', 'Client non défini', '—', '—', 'brouillon', 'Non envoyé', 'Marquer comme envoyéE-mail']])
    expect(screen.getByText('brouillon')).toHaveClass('st', 'mute')
    // Sans numéro, client ni motif, ses boutons et l'indicateur le nomment quand même.
    expect(bouton('Télécharger Rapport')).toBeInTheDocument()
    expect(indicateurs(container)[2]).toBe('À envoyer 1 Rapport')
    await cliquer('Modifier Rapport')
    expect(fenetre().getByRole('heading', { level: 2 })).toHaveTextContent(/^Rapport$/)
  })

  it('un rapport de l’assistant dont les travaux sont un seul texte : il s’ouvre, s’imprime et s’enregistre ; sa date illisible se demande', async () => {
    ranger({ id: 'rapport_9', clientName: 'Fontaine', motif: 'Fuite', interventionDate: 'mardi', status: 'termine', travaux: 'Joints\nPeinture' })
    await ouvrir('fr')
    await cliquer('Télécharger Fontaine')
    expect(vi.mocked(generateRapportPDF).mock.lastCall?.[0]).toMatchObject({ travaux: ['Joints', 'Peinture'], materiaux: [] })
    await cliquer('Modifier Fontaine')
    expect(champ(/^Travaux réalisés/)).toHaveValue('Joints\nPeinture')
    await cliquer('Enregistrer')
    expect(fenetre().getByRole('alert')).toHaveTextContent("Indiquez la date de l'intervention.")
    saisir(/^Date/, '2026-11-10')
    await cliquer('Enregistrer')
    expect(ranges()).toMatchObject([{ id: 'rapport_9', interventionDate: '2026-11-10', travaux: ['Joints', 'Peinture'] }])
  })

  it('recherche sans accent : référence, client, motif ou numéro de chantier', async () => {
    await ouvrir('fr')
    const chercher = (value: string) => fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un rapport' }), { target: { value } })
    for (const [texte, attendus] of [['refection', ['003']], ['ch-002', ['003']], ['EXEMPLE', ['002', '001']], ['2026-001', ['001']]] as const) {
      chercher(texte)
      expect(lignesDuTableau().map(([reference]) => reference?.slice(9, 12)), texte).toEqual(attendus)
    }
    chercher('introuvable')
    expect(screen.getByText('Aucun résultat.')).toBeInTheDocument()
  })
})

describe('lecture et droits', () => {
  it('aucun rapport : ni indicateur ni faux zéro, un bouton pour créer le premier', async () => {
    localStorage.clear()
    const { container } = await ouvrir('fr')
    expect(container.querySelector('.kpi')).toBeNull()
    expect(screen.queryByRole('table')).toBeNull()
    expect(screen.getByText('Aucun rapport')).toBeInTheDocument()
    fireEvent.click(bouton('Créer un rapport'))
    expect(fenetre().getByRole('heading', { name: 'Nouveau rapport' })).toBeInTheDocument()
    await laisserRepondre()
  })

  it.each([
    ['non lus', 'refus', 'Relatórios online não carregados'],
    ['coupés par le serveur', { rapports: [], plafondsAtteints: { rapports: 500 } }, 'Lista incompleta: os relatórios mais antigos não são apresentados'],
  ] as const)('rapports en ligne %s : ceux de l’appareil restent, sans faux total, et la liste le dit', async (_cas, rapports, phrase) => {
    const { container } = await ouvrir('pt', {}, { rapports })
    expect(lignesDuTableau()).toHaveLength(3)
    expect(container.querySelector('.list')).toHaveTextContent(phrase)
    expect(indicateurs(container)).toEqual(['Total de relatórios', 'Enviados ao cliente', 'Por enviar', 'Esta semana'].map((nom) => `${nom} — Lista incompleta`))
  })

  it('appareil vide et lecture en échec : des tirets, pas « aucun rapport »', async () => {
    localStorage.clear()
    const { container } = await ouvrir('fr', {}, { rapports: 'coupure' })
    expect(indicateurs(container)).toEqual(['Rapports — Non chargé', 'Envoyés au client — Non chargé', 'À envoyer — Non chargé', 'Cette semaine — Non chargé'])
    expect(container.querySelector('.list')).toHaveTextContent('Rapports en ligne non chargés')
    expect(screen.queryByText('Aucun rapport')).toBeNull()
  })

  it('tant que rien n’est lu, l’écran attend et ne laisse pas créer : le numéro repartirait du premier', async () => {
    localStorage.clear()
    simulerRoutes()
    monter('fr')
    expect(screen.getByRole('status')).toHaveTextContent('Chargement…')
    expect(bouton('Nouveau rapport')).toBeDisabled()
    await laisserRepondre()
    expect(bouton('Nouveau rapport')).toBeEnabled()
  })

  it('avec des rapports sur l’appareil : ils s’affichent, mais un rapport neuf attend ceux de la base pour prendre le numéro suivant', async () => {
    simulerRoutes({ rapports: { rapports: [{ id: UUID_B, titre: 'RAP-2026-041', date: '2026-11-12', contenu: { clientName: 'M. Collègue' }, status: 'termine' }] } })
    const liberer = retenir('GET /api/btp?table=rapports')
    const { container } = monter('fr')
    await laisserRepondre()
    expect(lignesDuTableau()).toHaveLength(3)
    expect(bouton('Nouveau rapport')).toBeDisabled()
    expect(container.querySelector('.list')).not.toHaveTextContent('non chargés')
    liberer()
    await laisserRepondre()
    expect(lignesDuTableau()).toHaveLength(4)
    await cliquer('Nouveau rapport')
    expect(screen.getByText('RAP-2026-042')).toBeInTheDocument()
  })

  it('base muette : passé le délai, on peut créer, et la liste dit qu’elle n’est peut-être pas entière', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ now: MAINTENANT })
    simulerRoutes()
    retenir('GET /api/btp?table=rapports')
    const { container } = monter('pt')
    expect(bouton('Novo relatório')).toBeDisabled()
    await act(() => vi.advanceTimersByTimeAsync(8000))
    expect(bouton('Novo relatório')).toBeEnabled()
    expect(container.querySelector('.list')).toHaveTextContent('Relatórios online não carregados')
  })

  it('lecture seule : aucun bouton qui écrit ; le rapport se consulte et se télécharge', async () => {
    const { ecritures } = await ouvrir('fr', { droits: ferme({ modules: ['rapports'], ecrans: ['devis'] }), bookings: BOOKINGS as unknown as Props['bookings'] })
    expect(screen.getByText('Lecture seule')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Nouveau|Modifier|Supprimer|Marquer|E-mail/ })).toBeNull()
    await cliquer('Consulter RAP-2026-003')
    expect(fenetre().queryByRole('button', { name: /Enregistrer|Ajouter|Import/ })).toBeNull()
    expect(champ(/^Nom/)).toHaveAttribute('readonly')
    expect(champ(/^Statut/)).toBeDisabled()
    // L'écran Devis est fermé à ce compte : le document se lit, sans lien.
    expect(fenetre().queryByRole('link')).toBeNull()
    expect(fenetre().getByText('Voir le devis')).toBeInTheDocument()
    expect(fenetre().getByText('Aucune photo associée à ce rapport.')).toBeInTheDocument()
    await cliquer('Télécharger PDF')
    expect(generateRapportPDF).toHaveBeenCalledTimes(1)
    expect(ecritures()).toEqual([])
  })
})

describe('actions d’une ligne', () => {
  it('PDF : un second appui est ignoré pendant sa création ; un échec se dit', async () => {
    let finir: () => void = () => {}
    vi.mocked(generateRapportPDF).mockImplementationOnce(() => new Promise((fini) => { finir = () => fini(undefined as never) }))
    await ouvrir('fr')
    await cliquer('Télécharger RAP-2026-003')
    expect(bouton('Télécharger RAP-2026-003')).toHaveAttribute('aria-busy', 'true')
    await cliquer('Télécharger RAP-2026-002')
    expect(generateRapportPDF).toHaveBeenCalledTimes(1)
    await act(async () => finir())
    expect(etat.succes).toHaveBeenCalledWith('PDF RAP-2026-003 généré')
    vi.mocked(generateRapportPDF).mockRejectedValueOnce(new Error('police absente'))
    await cliquer('Télécharger RAP-2026-002')
    expect(etat.erreur).toHaveBeenCalledTimes(1)
    expect(etat.succes).toHaveBeenCalledTimes(1)
  })

  it('marquer envoyé : écrit en ligne, la ligne et les indicateurs suivent', async () => {
    const { container, ecritures } = await ouvrir()
    await cliquer('Marcar como enviado RAP-2026-003')
    expect(ecritures().map(({ action, id }) => [action, id])).toEqual([['update', UUID_A]])
    expect(etat.succes).toHaveBeenCalledWith('RAP-2026-003 marcado como enviado')
    expect(lignesDuTableau()[0][5]).toBe('Enviado')
    expect(indicateurs(container)[1]).toBe('Enviados ao cliente 2/3 66,7% do total')
  })

  it('refus de la base : annoncé dans la langue de l’écran ; un rapport que l’assistant a rangé entre-temps n’est pas perdu', async () => {
    await ouvrir('pt', {}, { ecriture: 'refus' })
    ranger(...ranges(), rapportRange({ id: 'rapport_9' }))
    await cliquer('Marcar como enviado RAP-2026-003')
    expect(etat.erreur.mock.calls.map(([message]) => message)).toEqual(['Alteração guardada neste dispositivo: não foi possível atualizar a cópia online do relatório.'])
    expect(etat.succes).not.toHaveBeenCalled()
    expect(ranges()).toHaveLength(4)
    expect(lignesDuTableau()).toHaveLength(4)
  })

  it('courriel : préparé dans la langue de l’écran, puis marqué envoyé ; refusé par la base, pas de message de réussite', async () => {
    const ouvrirLien = vi.spyOn(window, 'open').mockReturnValue(null)
    await ouvrir('fr')
    await cliquer('E-mail RAP-2026-003')
    expect(decodeURIComponent(String(ouvrirLien.mock.lastCall?.[0]))).toMatch(/^mailto:essai@example\.test\?subject=Rapport RAP-2026-003/)
    expect(etat.succes).toHaveBeenCalledWith('E-mail préparé et RAP-2026-003 marqué comme envoyé')
    expect(ranges()[1]).toMatchObject({ sentStatus: 'envoye' })
    simulerRoutes({ ecriture: 'refus' })
    await cliquer('E-mail RAP-2026-003')
    expect(etat.succes).toHaveBeenCalledTimes(1)
    expect(etat.erreur).toHaveBeenCalledTimes(1)
  })

  it('courriel d’un rapport sans numéro ni adresse : rien ne s’écrit « undefined »', async () => {
    const ouvrirLien = vi.spyOn(window, 'open').mockReturnValue(null)
    ranger({ id: 'rap_9', motif: 'Visite', status: 'termine', travaux: [], materiaux: [] })
    await ouvrir()
    await cliquer('Email Visite')
    expect(ouvrirLien.mock.lastCall?.[0]).not.toContain('undefined')
    expect(etat.succes).toHaveBeenCalledWith('E-mail preparado e Relatório marcado como enviado')
  })

  it('supprimer : après confirmation ; refusé par la base, le rapport et la fenêtre restent', async () => {
    await ouvrir('fr', {}, { ecriture: 'refus' })
    await cliquer('Supprimer RAP-2026-003')
    const confirmation = screen.getByRole('alertdialog', { name: 'Supprimer le rapport' })
    expect(propre(confirmation.textContent)).toContain('Le rapport RAP-2026-003 va être supprimé. Les photos associées restent dans la galerie, sans rapport.')
    await cliquer('Supprimer')
    expect(etat.erreur).toHaveBeenCalledTimes(1)
    expect(etat.succes).not.toHaveBeenCalled()
    expect(ranges()).toHaveLength(3)
    simulerRoutes({ ecriture: {} })
    await cliquer('Supprimer')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(etat.succes).toHaveBeenCalledWith('Rapport RAP-2026-003 supprimé')
    expect(ranges().map(({ rapportNumber }) => rapportNumber)).toEqual(['RAP-2026-001', 'RAP-2026-002'])
  })
})

describe('fenêtre d’un rapport', () => {
  const remplir = () => {
    saisir(/^Nom/, 'Mme Neuve')
    saisir(/^Motif/, 'Fissure')
  }

  it('neuf : les valeurs de départ du logiciel, le numéro suivant ; pas d’import quand rien n’est importable', async () => {
    await ouvrir('fr')
    await cliquer('Nouveau rapport')
    expect(propre(screen.getByRole('dialog').querySelector('.rl-num')?.textContent)).toBe('Numérotation automatique : RAP-2026-004')
    expect([/^Statut/, /^Date/, /^Heure de début/, /^Heure de fin/, /^Nom/].map((nom) => champ(nom).value)).toEqual(['termine', '2026-11-15', '09:00', '', ''])
    expect(options(/^Statut/)).toEqual(['Terminé', 'En cours', 'À reprendre', 'Sous garantie'])
    expect(champ(/^Modèle/)).toBeDisabled()
    expect(options(/^Modèle/)).toEqual(["Rapport d'intervention (RAP)"])
    expect(fenetre().queryByLabelText('Import rapide')).toBeNull()
  })

  it('société au gabarit Vitfix : modèle et numéro « RT »', async () => {
    localStorage.clear()
    await ouvrir('pt', { artisan: { ...FICHE, id: VITFIX_SOCIETE_PROFIL_ID } })
    await cliquer('Novo relatório')
    expect(options(/^Modelo/)).toEqual(['Relatório técnico (RT)'])
    expect(screen.getByText('RT-2026-001')).toBeInTheDocument()
  })

  it('nom, date et motif sont obligatoires : un message, le curseur sur le champ, rien d’enregistré', async () => {
    const { ecritures } = await ouvrir()
    await cliquer('Novo relatório')
    for (const [manque, message, value] of [[/^Nome/, 'Indique o nome do cliente.', 'Mme Neuve'], [/^Data/, 'Indique a data da intervenção.', '2026-11-14'], [/^Motivo/, 'Descreva o motivo.', '  ']] as const) {
      if (value === '2026-11-14') saisir(/^Data/, '')
      await cliquer('Guardar')
      expect(fenetre().getByRole('alert')).toHaveTextContent(message)
      expect(champ(manque)).toHaveFocus()
      expect(champ(manque)).toHaveAttribute('aria-invalid', 'true')
      saisir(manque, value)
      expect(fenetre().queryByRole('alert')).toBeNull()
    }
    // Le bouton PDF contrôle aussi la saisie : un motif fait d'espaces ne compte pas.
    bouton('Descarregar PDF').focus()
    await cliquer('Descarregar PDF')
    expect(champ(/^Motivo/)).toHaveFocus()
    expect(ecritures()).toEqual([])
    expect(generateRapportPDF).not.toHaveBeenCalled()
  })

  it('enregistré : un seul rapport même au double clic, une ligne de texte par travail, sans les puces tapées', async () => {
    const { ecritures } = await ouvrir('fr')
    await cliquer('Nouveau rapport')
    remplir()
    saisir(/^Travaux réalisés/, '- Dépose\n\n• Pose\n-5 °C dehors')
    saisir(/^Matériaux utilisés/, 'Ciment\nSable')
    fireEvent.click(bouton('Enregistrer'))
    fireEvent.click(bouton('Télécharger PDF'))
    await laisserRepondre()
    expect(ecritures()).toHaveLength(1)
    expect(ranges()).toHaveLength(4)
    expect(ranges()[0]).toMatchObject({
      id: UUID_B, rapportNumber: 'RAP-2026-004', clientName: 'Mme Neuve', motif: 'Fissure', travaux: ['Dépose', 'Pose', '-5 °C dehors'], materiaux: ['Ciment', 'Sable'],
    })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(etat.succes.mock.calls).toEqual([['Rapport RAP-2026-004 enregistré']])
  })

  it('refus en ligne : une seule annonce, la fenêtre reste ; le nouvel essai ne crée pas un second rapport', async () => {
    const { ecritures } = await ouvrir('fr', {}, { ecriture: 'refus' })
    await cliquer('Nouveau rapport')
    remplir()
    await cliquer('Enregistrer')
    expect(etat.erreur).toHaveBeenCalledTimes(1)
    expect(etat.succes).not.toHaveBeenCalled()
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await cliquer('Enregistrer')
    expect(ranges()).toHaveLength(4)
    expect(ecritures().filter(({ action }) => action === 'insert')).toHaveLength(1)
    // Rien n'est parti en ligne : le message ne doit pas le laisser croire.
    expect(etat.succes).toHaveBeenCalledWith('Rapport RAP-2026-004 enregistré sur cet appareil')
  })

  it('stockage du navigateur plein : dit une fois, la fenêtre garde la saisie', async () => {
    await ouvrir()
    await cliquer('Novo relatório')
    saisir(/^Nome/, 'Mme Neuve')
    saisir(/^Motivo/, 'Fissure')
    remplirLeStockage()
    await cliquer('Guardar')
    expect(etat.erreur.mock.lastCall?.[0]).toMatch(/armazenamento deste navegador está cheio/)
    expect(etat.succes).not.toHaveBeenCalled()
    expect(champ(/^Nome/)).toHaveValue('Mme Neuve')
  })

  it('« Télécharger PDF » enregistre d’abord, puis imprime ce qui vient de l’être ; la fenêtre reste ouverte', async () => {
    const { ecritures } = await ouvrir('fr')
    await cliquer('Modifier RAP-2026-003')
    saisir(/^Motif/, 'Réfection complète')
    await cliquer('Télécharger PDF')
    expect(ecritures().map(({ action, id }) => [action, id])).toEqual([['update', UUID_A]])
    expect(vi.mocked(generateRapportPDF).mock.lastCall?.[0]).toMatchObject({ id: UUID_A, motif: 'Réfection complète' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('fermée avant d’enregistrer : la saisie et les photos reviennent, une seule fois, et le disent', async () => {
    await ouvrir('fr')
    await cliquer('Nouveau rapport')
    remplir()
    await cliquer('Ajouter des photos')
    fireEvent.click(fenetre().getByRole('checkbox', { name: 'Façade · GPS' }))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await cliquer('Nouveau rapport')
    expect(etat.info).toHaveBeenCalledWith('Modifications non enregistrées reprises')
    expect([champ(/^Nom/).value, champ(/^Motif/).value]).toEqual(['Mme Neuve', 'Fissure'])
    expect(fenetre().getByRole('checkbox', { name: 'Façade · GPS' })).toBeChecked()
    await cliquer('Enregistrer')
    expect(ranges()[0]).toMatchObject({ linkedPhotoIds: ['ph1'] })
    await cliquer('Nouveau rapport')
    expect(champ(/^Nom/)).toHaveValue('')
    expect(etat.info).toHaveBeenCalledTimes(1)
  })

  it('« Télécharger PDF » crée un rapport neuf : Échap attend la réponse, et ce qui s’écrit entre-temps se retrouve', async () => {
    await ouvrir('fr')
    await cliquer('Nouveau rapport')
    remplir()
    const liberer = retenir('POST /api/btp')
    await cliquer('Télécharger PDF')
    saisir(/^Observations/, 'Écrit pendant l’envoi')
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    liberer()
    await laisserRepondre()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    await cliquer('Modifier RAP-2026-004')
    expect(champ(/^Observations/)).toHaveValue('Écrit pendant l’envoi')
  })

  it('écrit pendant l’enregistrement : le rapport part, mais la fenêtre reste avec ce qui n’est pas encore enregistré', async () => {
    await ouvrir('fr')
    await cliquer('Modifier RAP-2026-003')
    const liberer = retenir('POST /api/btp')
    await cliquer('Enregistrer')
    saisir(/^Observations/, 'Ajouté trop tard')
    liberer()
    await laisserRepondre()
    expect(etat.succes).toHaveBeenCalledWith('Rapport RAP-2026-003 enregistré')
    expect(champ(/^Observations/)).toHaveValue('Ajouté trop tard')
    await cliquer('Enregistrer')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(ranges()[1]).toMatchObject({ observations: 'Ajouté trop tard' })
  })

  it('ouvert puis fermé sans rien changer : rien n’est à reprendre', async () => {
    await ouvrir('fr')
    await cliquer('Modifier RAP-2026-003')
    await cliquer('Fermer')
    await cliquer('Modifier RAP-2026-003')
    expect(etat.info).not.toHaveBeenCalled()
  })

  it('ce que le tableau ne montre pas s’y lit : date d’envoi, durée, travaux, lien vers le document', async () => {
    const aller = vi.fn()
    ranger(rapportRange({ id: 'rap_1', sentStatus: 'envoye', sentAt: '2026-11-03T10:00:00Z', travaux: ['Dépose', 'Pose'], refDevisFact: 'FACT-3', linkedDevisId: 'doc-1', siteAddress: 'Rue Haute' }))
    await ouvrir('fr', { aller })
    await cliquer('Modifier RAP-2026-001')
    expect(propre(screen.getByRole('dialog').querySelector('.rl-num')?.textContent)).toBe('Numérotation automatique : RAP-2026-001 · envoyé le 03/11/2026')
    expect(fenetre().getByText(/2h30/)).toHaveTextContent('Durée')
    expect(champ(/^Travaux réalisés/)).toHaveValue('Dépose\nPose')
    expect(champ(/^Adresse du chantier/)).toHaveValue('Rue Haute')
    expect(fenetre().getAllByRole('link').map((lien) => lien.textContent)).toEqual(['Voir la facture', 'Devis Mme Exemple'])
    fireEvent.click(fenetre().getByRole('link', { name: 'Voir la facture' }))
    expect(aller).toHaveBeenCalledWith('factures')
  })

  it('le devis choisi est aussi celui lié par l’assistant : un seul lien', async () => {
    ranger(rapportRange({ id: 'rap_1', refDevisFact: 'DEV-7', linkedDevisId: 'doc-1' }))
    await ouvrir('pt')
    await cliquer('Editar RAP-2026-001')
    expect(fenetre().getAllByRole('link').map((lien) => lien.textContent)).toEqual(['Ver o orçamento'])
  })

  it('un lien ne quitte pas l’écran tant que la saisie n’est pas enregistrée', async () => {
    const aller = vi.fn()
    await ouvrir('pt', { aller })
    await cliquer('Editar RAP-2026-003')
    saisir(/^Motivo/, 'Outro')
    fireEvent.click(fenetre().getByRole('link', { name: 'Ver o orçamento' }))
    expect(aller).not.toHaveBeenCalled()
    expect(etat.info).toHaveBeenCalledWith('Guarde o relatório antes de sair deste ecrã.')
  })

  it('associer : devis, factures, ou un autre numéro ; une référence hors liste reste affichée', async () => {
    ranger(rapportRange({ id: 'rap_1', refDevisFact: 'ANCIEN-9' }))
    await ouvrir('fr')
    await cliquer('Modifier RAP-2026-001')
    expect(options(/^Associer/)).toEqual(['Aucun', 'ANCIEN-9', 'DEV-7 · Mme Exemple', 'FACT-3 · M. Essai', 'Autre numéro…'])
    expect(champ(/^Associer/)).toHaveValue('ANCIEN-9')
    fireEvent.change(champ(/^Associer/), { target: { value: 'autre numéro' } })
    expect(champ(/^Numéro du devis/)).toHaveFocus()
    saisir(/^Numéro du devis/, 'EXT-12')
    await cliquer('Enregistrer')
    expect(ranges()[0]).toMatchObject({ refDevisFact: 'EXT-12' })
  })

  it('un client choisi dans la liste apporte ses coordonnées ; le même nom tapé ne touche à rien', async () => {
    localStorage.setItem('fixit_manual_clients_fiche-exemple', JSON.stringify([{ name: 'M. Connu', phone: '0622222222', email: 'connu@example.test', address: 'Rue Basse' }]))
    await ouvrir('fr')
    await cliquer('Nouveau rapport')
    fireEvent.input(champ(/^Nom/), { target: { value: 'M. Connu' }, inputType: 'insertText' })
    expect(champ(/^Téléphone/)).toHaveValue('')
    saisir(/^Nom/, '')
    fireEvent.input(champ(/^Nom/), { target: { value: 'M. Connu' }, inputType: 'insertReplacementText' })
    expect([champ(/^Téléphone/).value, champ(/^E-mail/).value, champ(/^Adresse$/).value]).toEqual(['0622222222', 'connu@example.test', 'Rue Basse'])
  })

  it('un nom mal écrit propose le client connu, un motif les prestations ; un appui les prend', async () => {
    localStorage.setItem('fixit_manual_clients_fiche-exemple', JSON.stringify([{ name: 'Dupont', phone: '0622222222' }]))
    await ouvrir('fr', { services: [{ id: 's1', name: 'Pose de carrelage' }] as unknown as Props['services'] })
    await cliquer('Nouveau rapport')
    saisir(/^Nom/, 'Dupond')
    fireEvent.click(within(screen.getByRole('group', { name: 'Clients au nom proche' })).getByRole('button', { name: 'Dupont' }))
    expect([champ(/^Nom/).value, champ(/^Téléphone/).value]).toEqual(['Dupont', '0622222222'])
    // Quitter le champ retire les propositions.
    saisir(/^Motif/, 'carrelag')
    expect(screen.getByRole('group', { name: 'Prestations proposées' })).toBeInTheDocument()
    fireEvent.blur(champ(/^Motif/))
    expect(screen.queryByRole('group', { name: 'Prestations proposées' })).toBeNull()
    saisir(/^Motif/, 'carrelage')
    fireEvent.click(within(screen.getByRole('group', { name: 'Prestations proposées' })).getByRole('button', { name: 'Pose de carrelage' }))
    expect(champ(/^Motif/)).toHaveValue('Pose de carrelage')
    expect(champ(/^Motif/)).toHaveFocus()
    expect(screen.queryByRole('group', { name: 'Prestations proposées' })).toBeNull()
  })

  it('import rapide : une intervention remplit la saisie ; sur un rapport de la liste, il s’ouvre par son bouton', async () => {
    localStorage.setItem('fixit_missions_gest_fiche-exemple', JSON.stringify([{ id: 'm1', type: 'Dégât des eaux', immeuble: 'Résidence Exemple', priorite: 'urgente' }]))
    await ouvrir('fr', { bookings: BOOKINGS as unknown as Props['bookings'] })
    await cliquer('Nouveau rapport')
    expect(options(/^Import rapide/)).toEqual(['Aucune importation', '12/11/2026 14:00 · Peinture · Mme Importée · Rue Neuve', 'Dégât des eaux · Résidence Exemple · urgent'])
    fireEvent.change(champ(/^Import rapide/), { target: { value: 'b1' } })
    await laisserRepondre()
    expect(etat.succes).toHaveBeenCalledWith('Données importées')
    expect([/^Nom/, /^Téléphone/, /^Date/, /^Heure de début/, /^Motif/, /^Adresse du chantier/].map((nom) => champ(nom).value)).toEqual([
      'Mme Importée', '0611111111', '2026-11-12', '14:00', 'Peinture', 'Rue Neuve',
    ])
    fireEvent.change(champ(/^Import rapide/), { target: { value: 'mission m1' } })
    await laisserRepondre()
    expect(champ(/^Motif/)).toHaveValue('Dégât des eaux')
    // « Aucune importation » après une mission : le client et le motif venus d'elle partent, comme dans l'écran actuel.
    fireEvent.change(champ(/^Import rapide/), { target: { value: '' } })
    await laisserRepondre()
    expect([champ(/^Nom/).value, champ(/^Motif/).value]).toEqual(['', ''])
    expect(etat.succes).toHaveBeenCalledTimes(2)
    await cliquer('Fermer')
    await cliquer('Modifier RAP-2026-003')
    expect(fenetre().queryByRole('combobox', { name: 'Import rapide' })).toBeNull()
    await cliquer('Import rapide')
    expect(fenetre().getByRole('combobox', { name: 'Import rapide' })).toHaveFocus()
  })

  it('photos : décochée, une photo garde sa place mais quitte le rapport ; sans légende, son jour', async () => {
    ranger(rapportRange({ id: 'rap_1', linkedPhotoIds: ['ph1', 'ph2', 'perdue'] }))
    await ouvrir()
    await cliquer('Editar RAP-2026-001')
    expect(fenetre().getAllByRole('checkbox').map((photo) => photo.closest('label')?.textContent)).toEqual(['Façade · GPS', '03/11/2026', 'Foto não carregada'])
    expect(fenetre().getByText('As fotos marcadas entram no PDF.')).toBeInTheDocument()
    fireEvent.click(fenetre().getByRole('checkbox', { name: 'Façade · GPS' }))
    expect(fenetre().getByRole('checkbox', { name: 'Façade · GPS' })).not.toBeChecked()
    await cliquer('Guardar')
    expect(ranges()[0]).toMatchObject({ linkedPhotoIds: ['ph2', 'perdue'] })
  })

  it('galerie vide ou non lue : l’un ne se dit pas pour l’autre', async () => {
    await ouvrir('fr', {}, { photos: 'coupure' })
    await cliquer('Modifier RAP-2026-003')
    expect(fenetre().getByText(/^Aucune photo associée à ce rapport\. Associez des photos/)).toBeInTheDocument()
    await cliquer('Ajouter des photos')
    expect(fenetre().getByText('Photos non chargées')).toBeInTheDocument()
    simulerRoutes({ photos: { data: [] } })
    await cliquer('Ajouter des photos')
    await cliquer('Ajouter des photos')
    expect(fenetre().getByText(/^Aucune photo de chantier disponible/)).toBeInTheDocument()
  })
})
