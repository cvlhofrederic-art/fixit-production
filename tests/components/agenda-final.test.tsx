/**
 * Agenda du design final, avec sa vraie logique (hook partagé avec l'écran actuel) : ce qu'il montre dans les deux langues,
 * selon les droits et quand une lecture manque. Les gestes sont dans agenda-final-gestes.test.tsx.
 */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/lib/supabase', async () => (await import('../helpers/serveur-chantiers')).baseSimulee())
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/btp/agenda-client', async (original) => (await import('../helpers/serveur-agenda')).clientSimule(await original<object>()))

import { bouton, cliquer, colonnes, INVITE, lignesDe, ouvrirAgenda, preparer, reservation, type Props } from '../helpers/agenda-final'
import { ranger } from '../helpers/chantiers-finaux'
import { ferme, indicateurs, paroles, propre } from '../helpers/ecran-final'
import { etat, evenement } from '../helpers/serveur-agenda'
import { etat as chantiersDuServeur } from '../helpers/serveur-chantiers'

beforeEach(preparer)
afterEach(ranger)

const carte = (titre: string) => screen.getByRole('heading', { name: titre }).closest('article') as HTMLElement
const vue = (nom: string) => cliquer(bouton(nom))
const casesDuMois = (container: HTMLElement) => [...container.querySelectorAll<HTMLElement>('.agm-c')]
const caseDu = (container: HTMLElement, jour: string) => casesDuMois(container).find((une) => une.getAttribute('aria-label')?.includes(jour)) as HTMLElement

describe('indicateurs', () => {
  it('le jour compte tout, chantiers compris, et le détail retrouve le total', async () => {
    etat.chantiers = etat.chantiers.map((un) => (un.chantierId === 'c-villa' ? { ...un, dateDebut: '2026-12-02' } : un))
    const { container } = await ouvrirAgenda('fr', { bookings: [reservation('r-1'), reservation('r-2', { booking_date: '2026-12-02', status: 'confirmed' })] })
    const [jour] = container.querySelectorAll('.kpi')
    expect(jour.querySelector('.num, b')?.textContent).toBe('4')
    expect([...jour.querySelectorAll('.ax-tp')].map((e) => propre(e.getAttribute('aria-label')))).toEqual([
      "Réservations d'aujourd'hui : 1", "Débuts et fins de chantier d'aujourd'hui : 1", "Appels d'aujourd'hui : 1", "Sur place aujourd'hui : 1", "Réunions d'aujourd'hui : 0",
    ])
  })
  it('réservations, fins proches et retards, en français puis en portugais', async () => {
    const francais = await ouvrirAgenda()
    expect(indicateurs(francais.container).slice(1)).toEqual(['Réservations à valider 1 demande de client', 'Fins de chantier dans les 7 jours 1 CH-005', 'Chantiers en retard 1 CH-004 (3 jours ouvrés)'])
    francais.unmount()
    const { container } = await ouvrirAgenda('pt')
    expect(indicateurs(container).slice(1)).toEqual(['Reservas por validar 1 pedido de cliente', 'Fins de obra em 7 dias 1 CH-005', 'Obras atrasadas 1 CH-004 (2 dias úteis)'])
  })
  it("les réservations d'un compte invité ne sont pas lues : « Pas d'accès », jamais 0, ni calque ni légende", async () => {
    const { container } = await ouvrirAgenda('fr', { artisan: INVITE as unknown as Props['artisan'], bookings: [] })
    expect(indicateurs(container)[1]).toContain("Pas d'accès")
    expect(within(carte('Rendez-vous en attente de validation')).queryByText('Aucune demande à valider.')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Réservations clients' })).toBeNull()
    expect(container.querySelector('.legend')?.textContent).not.toContain('Réservation client')
  })
  it('des réservations pas lues ne donnent pas 0', async () => {
    const { container } = await ouvrirAgenda('fr', { bookings: [], lectureReservations: 'erreur' as Props['lectureReservations'] })
    expect(indicateurs(container)[0]).not.toMatch(/ 2 /)
    expect(indicateurs(container)[1]).not.toMatch(/ 0 /)
    expect(within(carte('Rendez-vous en attente de validation')).queryByText('Aucune demande à valider.')).toBeNull()
  })
})

describe('semaine et jour', () => {
  it('sept jours du lundi au dimanche ; un rendez-vous a la hauteur de sa durée, deux simultanés se partagent la place', async () => {
    const { container } = await ouvrirAgenda()
    expect(screen.getByRole('heading', { name: 'Semaine du 30/11 au 06/12/2026' })).toBeTruthy()
    expect(colonnes(container)).toEqual([[], [], ['10:00 VisiteMme Exemple', '10:30 RelanceM. Test'], ['15:00 Devis sur placeJean Essai'], ['Journée entière Salon'], [], []])
    const [visite, relance, attente] = container.querySelectorAll<HTMLElement>('.ag-ev')
    // 44 px par heure depuis 7 h : 75 minutes, puis une heure par défaut quand la fin n'est pas connue.
    expect([visite.style.top, visite.style.height, relance.style.top, relance.style.height]).toEqual(['132px', '53px', '154px', '42px'])
    expect([visite.style.left, relance.style.left]).toEqual(['calc(0% + 3px)', 'calc(50% + 3px)'])
    expect(attente.className).toContain('pend')
    expect(container.querySelectorAll('.agg-col')[2].className).toContain('today')
  })
  it("le début et la fin des chantiers se lisent en tête de leur jour, et s'ouvrent", async () => {
    const { container, props } = await ouvrirAgenda('pt')
    expect(lignesDe(container, '.ag-ob')).toEqual(['Início · CH-005 · Cliente Alfa', 'Fim · CH-005 · Cliente Alfa'])
    await cliquer(container.querySelector('.ag-ob')!)
    await cliquer(within(screen.getByRole('dialog')).getByRole('button', { name: /obra/i }))
    expect(props.ouvrirChantier).toHaveBeenCalledWith('c-villa')
  })
  it('une heure tôt, tard ou après minuit reste dans la grille', async () => {
    etat.evenements = [evenement('tot', { heureDebut: '05:30', heureFin: '06:00' })]
    const { container } = await ouvrirAgenda('fr', { bookings: [reservation('nuit', { booking_date: '2026-12-02', booking_time: '23:00:00', duration_minutes: 180, status: 'confirmed' })] })
    const heures = lignesDe(container, '.agg-hr span')
    expect([heures[0], heures[heures.length - 1]]).toEqual(['05:00', '23:00'])
    const nuit = container.querySelectorAll<HTMLElement>('.ag-ev')[1]
    expect(Number.parseFloat(nuit.style.top) + Number.parseFloat(nuit.style.height)).toBeLessThanOrEqual(heures.length * 44)
    await cliquer(nuit)
    expect(screen.getByRole('dialog').textContent).toContain('23:00 à 02:00')
  })
  it("la date en tête ouvre le jour seul ; « Aujourd'hui » et les flèches s'y déplacent", async () => {
    await ouvrirAgenda('pt')
    await cliquer(bouton('Ver o dia Sex 04/12/2026'))
    expect(screen.getByRole('heading', { name: 'Sexta-feira, 04/12/2026' })).toBeTruthy()
    await cliquer(bouton('Seguinte'))
    expect(screen.getByRole('heading', { name: 'Sábado, 05/12/2026' })).toBeTruthy()
    await cliquer(within(document.querySelector<HTMLElement>('.cal-nav')!).getByRole('button', { name: 'Hoje' }))
    expect(screen.getByRole('heading', { name: 'Quarta-feira, 02/12/2026' })).toBeTruthy()
  })
  it("les semaines du passage à l'heure d'été et d'hiver gardent sept jours différents", async () => {
    vi.setSystemTime(new Date(2027, 2, 28, 10))
    etat.evenements = [evenement('ete', { date: '2027-03-28', heureDebut: '09:00', heureFin: '10:00' })]
    const { container, unmount } = await ouvrirAgenda('fr', { bookings: [] })
    expect(lignesDe(container, '.agg-hd b')).toEqual(['22/03', '23/03', '24/03', '25/03', '26/03', '27/03', '28/03'])
    expect(colonnes(container)[6]).toEqual(['09:00 Rendez-vous ete'])
    unmount()
    vi.setSystemTime(new Date(2026, 9, 25, 10))
    const hiver = await ouvrirAgenda('fr', { bookings: [] })
    await cliquer(bouton('Suivant'))
    expect(lignesDe(hiver.container, '.agg-hd b')).toEqual(['26/10', '27/10', '28/10', '29/10', '30/10', '31/10', '01/11'])
  })
})

describe('mois', () => {
  it('quatre lignes par jour, les suivantes dans la bulle de « +2 »', async () => {
    etat.evenements = Array.from({ length: 6 }, (_, i) => evenement(`e-${i}`, { heureDebut: `${10 + i}:00`, heureFin: null, titre: `Point ${i}` }))
    const { container } = await ouvrirAgenda('fr', { bookings: [] })
    await vue('Mois')
    expect(screen.getByRole('heading', { name: 'Décembre 2026' })).toBeTruthy()
    expect(casesDuMois(container)).toHaveLength(35)
    const aujourdhui = caseDu(container, 'Mer 02/12/2026')
    expect(lignesDe(aujourdhui, '.agm-e')).toEqual(['10:00 Point 0', '11:00 Point 1', '12:00 Point 2', '13:00 Point 3'])
    await cliquer(within(aujourdhui).getByRole('button', { name: '2 de plus le Mer 02/12/2026' }))
    expect(screen.getByRole('dialog').textContent).toContain('Point 4')
  })
  it('au téléphone, toucher un jour ouvre tout ce qui y figure, à la ligne touchée', async () => {
    vi.stubGlobal('innerWidth', 390)
    vi.stubGlobal('matchMedia', (requete: string) => ({ matches: requete.includes('max-width'), addEventListener: vi.fn(), removeEventListener: vi.fn() }))
    const { container } = await ouvrirAgenda('pt')
    await vue('Mês')
    const jour = caseDu(container, 'Qua 02/12/2026')
    await cliquer(jour.querySelectorAll('.agm-e')[1])
    expect(screen.getByRole('dialog').textContent).toContain('Relance')
    expect(jour.className).toContain('ax-bo')
  })
})

describe('listes', () => {
  it('fins des chantiers : retard en jours de travail, puis les délais ; chaque ligne ouvre sa bulle', async () => {
    const { container } = await ouvrirAgenda()
    expect(lignesDe(container, '.ag-cron li')).toEqual(['Cliente Beta · GaragemCH-004 · fin Ven 27/11/2026En retard de 3 jours ouvrés', 'Cliente Alfa · TerraçoCH-005 · fin Ven 04/12/2026Encore 2 jours'])
    expect(within(carte('Calendrier de fin des chantiers')).getByText('2 chantiers actifs')).toBeTruthy()
    fireEvent.keyDown(bouton('Cliente Beta · Garagem'), { key: 'Enter' })
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('Garagem'))
  })
  it('« Afficher plus » montre la suite, sans jamais dire « + n autres » sans pouvoir les lire', async () => {
    etat.chantiers = Array.from({ length: 14 }, (_, i) => ({ ...etat.chantiers[0], chantierId: `x-${i}`, titre: `Chantier ${i}`, dateFin: '2026-12-20' }))
    const { container } = await ouvrirAgenda()
    expect(container.querySelectorAll('.ag-cron li')).toHaveLength(12)
    await cliquer(bouton('Afficher plus (2)'))
    expect(container.querySelectorAll('.ag-cron li')).toHaveLength(14)
  })
  it('rappels des sept prochains jours, celui de chaque type avec ses mots', async () => {
    etat.evenements = [...etat.evenements, evenement('loin', { date: '2026-12-09', rappelMinutes: 1440 }), evenement('trop loin', { date: '2026-12-09', rappelMinutes: 15 }), evenement('annule', { rappelMinutes: 0, statut: 'annule' })]
    const { container } = await ouvrirAgenda('pt')
    expect(lignesDe(container, '.ag-lb li')).toEqual([
      'Qua 02/12 · 09:0010:00 · reunião presencial, 1 rue du Test · com Mme ExempleVisite · aviso 1 h antes',
      'Qua 02/12 · 10:1510:30 · chamada telefónica para M. Test (910 000 002)Relance · aviso 15 min antes',
      'Qui 03/12 · 08:00Fim da obra amanhã: CH-005 · Cliente AlfaTerraço · termina a 04/12/2026',
      'Ter 08/12 · 10:0010:00 · reunião com participantes por indicarRendez-vous loin · aviso na véspera',
    ])
  })
  it('un agenda décoché ne se montre plus et ne sonne plus ; ce choix reste sur cet appareil', async () => {
    const { container, props } = await ouvrirAgenda()
    await cliquer(screen.getByRole('checkbox', { name: 'Terrain' }))
    expect(colonnes(container)[2]).toEqual(['10:30 RelanceM. Test'])
    expect(lignesDe(container, '.ag-lb li').join()).not.toContain('Visite')
    expect(localStorage.getItem(`vitfix_btp_agendas_masques_${props.artisan.id}`)).toBe('["a-2"]')
    await cliquer(screen.getByRole('checkbox', { name: 'Début et fin des chantiers' }))
    await cliquer(screen.getByRole('checkbox', { name: 'Réservations clients' }))
    expect(container.querySelectorAll('.ag-ob, .ag-ev.pend')).toHaveLength(0)
  })
  it('demandes des clients : date, client et adresse', async () => {
    const { container } = await ouvrirAgenda('pt', { bookings: [reservation('r-1'), reservation('r-2', { booking_date: null, booking_time: null, address: 'A definir' })] })
    expect(lignesDe(container, '.ag-pend .ag-pd')).toEqual(['—Devis sur placeJean Essai · data por definir', 'QuiDevis sur placeJean Essai · 03/12/2026 às 15:00 · 2 rue du Test'])
  })
})

describe('droits et lectures manquées', () => {
  it('en lecture seule : tout se lit, rien ne se modifie', async () => {
    etat.ecriture = false
    const { container } = await ouvrirAgenda('fr', { droits: ferme({ modules: ['calendar'] }) })
    expect(screen.queryByRole('button', { name: /(?:Nouveau rendez-vous|Absence|agenda)$/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /Accepter|Refuser/ })).toBeNull()
    await cliquer(container.querySelector('.agg-s')!)
    expect(screen.queryByRole('dialog')).toBeNull()
    await cliquer(container.querySelector('.ag-ev')!)
    await cliquer(bouton('Ouvrir le rendez-vous'))
    expect(screen.getByRole('dialog').textContent).toContain('Portail bleu')
    expect(screen.queryByRole('button', { name: /Modifier|Supprimer|Annuler|Marquer/ })).toBeNull()
  })
  it('chantiers fermés à ce compte : pas un retard à 0, ni calque', async () => {
    etat.chantiers = []
    const { container } = await ouvrirAgenda('fr', { droits: ferme({ modules: ['chantiers'] }) })
    expect(indicateurs(container).slice(2).every((texte) => texte.includes("Pas d'accès"))).toBe(true)
    expect(container.querySelector('.ag-cron')).toBeNull()
    expect(screen.queryByRole('checkbox', { name: 'Début et fin des chantiers' })).toBeNull()
  })
  it("liste des chantiers coupée : ni retards ni fins comptés, et « Au moins » au-dessus de ceux qu'on a", async () => {
    chantiersDuServeur.coupees = ['chantiers']
    const { container } = await ouvrirAgenda()
    expect(indicateurs(container).slice(2)).toEqual(['Fins de chantier dans les 7 jours — Liste incomplète', 'Chantiers en retard — Liste incomplète'])
    expect(within(carte('Calendrier de fin des chantiers')).getByText('Au moins 2 chantiers actifs')).toBeTruthy()
  })
  it('agenda jamais lu : le dit, et « Réessayer » relit', async () => {
    etat.panne = () => 'reseau'
    const { container } = await ouvrirAgenda()
    expect(container.textContent).toContain('Connexion impossible.')
    expect(container.querySelector('.kpi')).toBeNull()
    etat.panne = () => null
    await cliquer(bouton('Réessayer'))
    await waitFor(() => expect(container.querySelector('.ag-ev')).not.toBeNull())
  })
  it("une panne inconnue du serveur parle d'une lecture, pas d'un enregistrement", async () => {
    etat.panne = () => 'erreur_serveur'
    const { container } = await ouvrirAgenda('pt')
    expect(container.textContent).toContain('Não foi possível carregar a agenda.')
    expect(bouton('Tentar novamente')).toBeTruthy()
  })
  it("un accès refusé n'invite pas à réessayer", async () => {
    etat.panne = () => 'acces_refuse'
    const { container } = await ouvrirAgenda('pt')
    expect(container.textContent).toContain('A agenda não lhe está aberta.')
    expect(screen.queryByRole('button', { name: 'Tentar novamente' })).toBeNull()
  })
  it('une semaine pas lue ne se montre pas vide', async () => {
    const { container } = await ouvrirAgenda()
    etat.panne = (du) => (du === '2026-12-07' ? 'reseau' : null)
    await cliquer(bouton('Suivant'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('Connexion impossible.'))
    expect(container.querySelector('.agg')).toBeNull()
    expect(container.textContent).toContain("Cette période n'a pas été chargée.")
    expect(container.querySelectorAll('.kpi')).toHaveLength(4)
  })
  it("les prochains jours pas lus : l'écran le dit, et « Réessayer » les relit", async () => {
    etat.panne = (du) => (du === '2026-12-02' ? 'erreur_serveur' : null)
    const { container } = await ouvrirAgenda()
    expect(screen.getByRole('alert').textContent).toContain("L'agenda n'a pas pu être chargé.")
    expect(indicateurs(container)[0]).toContain('Non chargé')
    etat.panne = () => null
    await cliquer(bouton('Réessayer'))
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull())
    expect(indicateurs(container)[0]).not.toContain('Non chargé')
  })
  it('base pas encore à jour : les rendez-vous sont fermés, pas les absences', async () => {
    Object.assign(etat, { disponible: false, ecriture: false, agendas: [], evenements: [] })
    await ouvrirAgenda()
    expect(screen.getByRole('alert').textContent).toContain('la base de données doit être mise à jour')
    expect(screen.queryByRole('button', { name: 'Nouveau rendez-vous' })).toBeNull()
    expect(bouton('Absence')).toBeTruthy()
  })
  it('compte vide : chaque bloc le dit, dans les deux langues', async () => {
    Object.assign(etat, { agendas: [], evenements: [], chantiers: [] })
    const { container, unmount } = await ouvrirAgenda('fr', { bookings: [] })
    expect(lignesDe(container, '.vazio')).toEqual(['Aucun chantier actif avec une date de fin.', 'Aucun rappel dans les 7 prochains jours.', 'Aucune demande à valider.'])
    expect(container.textContent).toContain("Le premier rendez-vous crée l'Agenda de la société.")
    unmount()
    const portugais = await ouvrirAgenda('pt', { bookings: [] })
    expect(lignesDe(portugais.container, '.vazio')).toEqual(['Sem obras ativas com data de fim.', 'Sem lembretes nos próximos 7 dias.', 'Nenhum pedido por validar.'])
  })
  it('des lignes abîmées ne cassent rien', async () => {
    etat.chantiers = [{ ...etat.chantiers[0], chantierId: 'inconnu', dateFin: '0206-12-01', dateDebut: 'demain' }]
    etat.evenements = [evenement('sans agenda', { agendaId: 'disparu', heureFin: '09:00' })]
    const { container } = await ouvrirAgenda('fr', { bookings: [reservation('r-1', { booking_date: 'x', booking_time: '99:99', services: null, notes: null })] })
    expect(container.querySelectorAll('.ag-ev')).toHaveLength(1)
    expect(container.querySelector('.ag-cron')).toBeNull()
    expect(lignesDe(container, '.ag-pend .ag-pd')).toEqual(['—Interventiondate à fixer · 2 rue du Test'])
  })
})

it("rien n'est resté en français dans l'écran portugais", async () => {
  const { container } = await ouvrirAgenda('pt')
  await vue('Mês')
  const francais = /\b(le|du|des|aujourd|chantiers?|rendez|rappels?|jours?|semaine|mois|absence|réservation|valider|heure)\b/i
  const donnees = /Rendez-vous|Devis sur place|rue du Test/
  expect(paroles(container).filter((texte) => francais.test(texte) && !donnees.test(texte))).toEqual([])
  await act(async () => undefined)
})
