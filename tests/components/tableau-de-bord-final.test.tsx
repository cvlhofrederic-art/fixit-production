/**
 * Tableau de bord final d'une société BTP (components/dashboard/final/tableau-de-bord), monté avec ses vrais calculs : seules
 * les lectures (listes, réglages, agenda, fiches des employés) sont simulées. Les règles ont leurs propres tests
 * (btp-painel, btp-accueil, btp-rappels-agenda, tableau-de-bord-final-alertes) ; ici, ce que l'écran montre dans les deux
 * langues, selon les droits du compte et pendant la lecture.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({
  locale: 'pt',
  tables: {} as Record<string, unknown[]>,
  vide: [] as unknown[],
  enLecture: new Set<string>(),
  enEchec: new Set<string>(),
  coupees: new Set<string>(),
  annoncees: new Set<string>(),
  reglages: { objectif_marge_pct: 25 },
  marges: {} as Record<string, number>,
  calculsDeMarge: 0,
  pays: [] as string[],
  seguros: null as unknown,
  lireAgenda: vi.fn(),
  fetchAuthentifie: vi.fn(),
  signalerChargementImpossible: vi.fn(),
}))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale }))
vi.mock('@/lib/hooks/use-btp-data', () => ({
  useBTPData: ({ table, annoncerEchecs = true }: { table: string; annoncerEchecs?: boolean }) => {
    if (annoncerEchecs) etat.annoncees.add(table)
    return {
      items: etat.tables[table] ?? etat.vide, loading: etat.enLecture.has(table), error: etat.enEchec.has(table) ? 'Erreur de chargement' : null,
      coupee: etat.coupees.has(table),
    }
  },
  useBTPSettings: () => ({
    settings: etat.reglages, loading: etat.enLecture.has('settings'), error: etat.enEchec.has('settings') ? 'Erreur de chargement' : null,
  }),
  signalerChargementImpossible: etat.signalerChargementImpossible,
}))
vi.mock('@/components/dashboard/btp/seguros/useSegurosAccueil', () => ({ useSegurosAccueil: () => etat.seguros }))
// Comme le vrai hook : le calcul ne change que si ses entrées changent.
vi.mock('@/hooks/dashboard/useRentabiliteObras', async () => {
  const { useCallback } = await vi.importActual<typeof import('react')>('react')
  return {
    useRentabiliteObras: ({ employes, reglages, depenses, pointages, paysSociete }: Record<string, unknown>) => {
      etat.pays.push(paysSociete as string)
      const getRenta = useCallback(({ id }: { id: string }) => {
        etat.calculsDeMarge += 1
        return id in etat.marges ? { margePrevuePct: etat.marges[id] } : null
        // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [employes, reglages, depenses, pointages, paysSociete])
      return { getRenta }
    },
  }
})
vi.mock('@/lib/btp/agenda-client', () => ({ EVENEMENT_AGENDA_MODIFIE: 'agenda-modifie', lireAgenda: etat.lireAgenda }))
vi.mock('@/lib/fetch-authentifie', () => ({ fetchAuthentifie: etat.fetchAuthentifie }))

import TableauDeBordFinal from '@/components/dashboard/final/tableau-de-bord/TableauDeBordFinal'
import { paroles, propre, texteDe } from '../helpers/ecran-final'

type Props = Parameters<typeof TableauDeBordFinal>[0]

const facture = (docNumber: string, clientName: string, montant: number, plus: Record<string, unknown> = {}) => ({
  id: docNumber, docNumber, docType: 'facture', status: 'envoye', clientName, docDate: '2026-12-02', paymentDue: '2027-01-15',
  lines: [{ description: 'Trabalhos', qty: 1, priceHT: montant, totalHT: montant }], ...plus,
})
const DOCUMENTS = [
  // Rattachée : ce client a deux obras, son nom ne suffirait pas à savoir laquelle.
  facture('FT-1', 'Cliente A', 12000, { docDate: '2026-11-10', status: 'paid', paidAt: '2026-12-01', chantierId: 'o1' }),
  facture('FT-2', 'Cliente B', 3000, { paymentDue: '2026-12-20' }),
  facture('AD-1', 'Cliente C', 1500, { factureSubType: 'acompte', parentInvoiceNumber: 'ORC-1' }),
  { id: 'b', docType: 'devis', status: 'brouillon', docNumber: '', clientName: 'Cliente D', docTitle: 'Muro de suporte' },
]
const evenement = (titre: string, date: string, plus: Record<string, unknown> = {}) => ({
  id: titre, agendaId: 'a1', type: 'rdv_physique', titre, date, journeeEntiere: false, heureDebut: '10:00', heureFin: null, interlocuteur: null,
  telephone: null, adresse: null, chantierId: null, notes: null, rappelMinutes: null, statut: 'prevu', ...plus,
})
const RESERVATIONS = [{
  id: 'r1', booking_date: '2026-12-24', booking_time: '09:00', status: 'confirmed', services: { name: 'Orçamento no local' }, client_name: 'Cliente E',
}] as unknown as Props['reservations']
const agendaAvec = (...evenements: unknown[]) => ({ ok: true, valeur: { disponible: true, ecriture: true, agendas: [], evenements, chantiers: [] } })

let numero = 0
const proprietes = (plus: Partial<Props> = {}): Props => {
  numero += 1 // une société par test : les lectures sont gardées d'une visite à l'autre
  return {
    artisan: { id: `fiche-${numero}`, user_id: `compte-${numero}`, company_name: 'Sociedade Exemplo', language: 'pt' } as unknown as Props['artisan'],
    reservations: [], demandes: [], lectureReservations: 'faite', relireReservations: vi.fn(),
    documents: DOCUMENTS as unknown as Props['documents'], lectureDocuments: 'faite', relireDocuments: vi.fn(),
    messagesNonLus: 0, expediteurs: [],
    droits: { ouvre: () => true, modifie: () => true },
    actions: [{ id: 'nouvelle_equipe' }, { id: 'nouveau_chantier' }, { id: 'nouveau_devis' }, { id: 'nouvelle_facture' }],
    lancerAction: vi.fn(), aller: vi.fn(), ...plus,
  }
}
const ouvrir = async (plus: Partial<Props> = {}) => {
  const p = proprietes(plus)
  // Comme dans la page : l'écran est ouvert quand la base répond, ou échoue, pour les devis et factures.
  const rendu = render(<TableauDeBordFinal {...p} lectureDocuments="en cours" />)
  rendu.rerender(<TableauDeBordFinal {...p} />)
  await waitFor(() => { expect(rendu.container.querySelector('.kpis')).not.toBeNull() })
  return { ...rendu, ...p, recues: p }
}
const carte = (titre: string) => screen.getByRole('heading', { level: 2, name: titre }).closest<HTMLElement>('.card')!
const indicateur = (libelle: string) => screen.getByText(libelle).closest<HTMLElement>('.kpi')!

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10, 0) })
  etat.locale = 'pt'
  etat.enLecture.clear()
  etat.enEchec.clear()
  etat.coupees.clear()
  etat.annoncees.clear()
  etat.pays = []
  etat.calculsDeMarge = 0
  etat.seguros = null
  etat.reglages = { objectif_marge_pct: 25 }
  etat.marges = { o1: 20, o2: 24.4, o4: 90 }
  etat.tables = {
    chantiers: [
      { id: 'o1', titre: 'Telhado', client: 'Cliente A', statut: 'En cours', budget: '20000', dateDebut: '2026-11-02', dateFin: '2026-12-18', membres_ids: ['m2', 'm1'] },
      { id: 'o2', titre: 'Muro', client: 'Cliente B', statut: 'En cours', budget: '', dateDebut: '2026-12-21', dateFin: '2027-01-29' },
      { id: 'o3', titre: 'Pintura', client: 'Cliente C', statut: 'En attente', budget: '8000', dateDebut: '2027-02-01', dateFin: '2027-02-26' },
      { id: 'o4', titre: 'Anulada', client: 'Cliente A', statut: 'Annulé', budget: '99000', dateDebut: '2026-12-22', dateFin: '2026-12-23' },
    ],
    membres: [
      { id: 'm1', prenom: 'Rui', nom: 'Alves', type_compte: 'chef_chantier', actif: true },
      { id: 'm2', prenom: 'Ana', nom: 'Costa', type_compte: 'ouvrier', actif: true },
      { id: 'm3', prenom: 'Ivo', nom: 'Dias', type_compte: 'conducteur_travaux', actif: true },
      { id: 'm4', prenom: 'Leo', nom: 'Reis', type_compte: 'ouvrier', actif: false },
    ],
    depenses: [{ id: 'd1', amount: 100.5 }, { id: 'd2', amount: 50 }],
    situations: [{ id: 's1', statut: 'validée' }, { id: 's2', statut: 'brouillon' }],
  }
  etat.lireAgenda.mockResolvedValue(agendaAvec(evenement('Visita técnica', '2026-12-22'), evenement('Depois', '2026-12-29'), evenement('Oculto', '2026-12-22', { agendaId: 'a2' })))
  etat.fetchAuthentifie.mockResolvedValue({ ok: true, json: async () => ({ membres: [] }) })
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.clear()
})

describe('ce que l’écran montre', () => {
  const LANGUES = {
    pt: {
      titre: 'Painel', sousTitre: 'Sociedade Exemplo · Semana 52, dezembro de 2026',
      indicateurs: ['Obras ativas 2 + 1 em espera', 'Faturação total das obras 16 500 € Adiantamentos: 1 500 €', 'Margem média 22,2% Objetivo: 25%', 'Colaboradores 3 1 encarregado + 1 operário'],
      jauge: ['Taxa de cobrança', 'Médio', '72,7%', '12 000 € de 16 500 €', 'Por receber4 500 €'],
      planning: ['Planeamento da semana', 'SegArranque: Muro', 'TerVisita técnica'],
      totaux: ['Autos de medição 2 1 validada / paga', 'Despesas 2 150,50 € total', 'Clientes 3 4 obras'],
      actions: ['Nova equipa', 'Nova obra', 'Criar orçamento', 'Nova fatura'], devis: 'Novo orçamento',
    },
    fr: {
      titre: 'Tableau de bord', sousTitre: 'Sociedade Exemplo · Semaine 52, décembre 2026',
      indicateurs: ['Chantiers actifs 2 + 1 en attente', 'CA total des chantiers 16 500 € Acomptes : 1 500 €', 'Marge moyenne 22,2% Objectif : 25 %', "Collaborateurs 3 1 chef d'équipe + 1 ouvrier"],
      jauge: ["Taux d'encaissement", 'Moyen', '72,7%', '12 000 € sur 16 500 €', 'Reste à encaisser4 500 €'],
      planning: ['Planning de la semaine', 'LunDémarrage : Muro', 'MarVisita técnica'],
      totaux: ['Situations de travaux 2 1 validée / payée', 'Dépenses 2 150,50 € au total', 'Clients 3 4 chantiers'],
      actions: ['Nouvelle équipe', 'Nouveau chantier', 'Créer un devis', 'Nouvelle facture'], devis: 'Nouveau devis',
    },
  } as const

  it.each(['pt', 'fr'] as const)('en %s : mêmes chiffres, mots de cette langue', async (locale) => {
    etat.locale = locale
    localStorage.setItem(`vitfix_btp_agendas_masques_fiche-${numero + 1}`, JSON.stringify(['a2']))
    const attendu = LANGUES[locale]
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: attendu.titre })).toBeInTheDocument()
    expect(container.querySelector('.page-head .sub')).toHaveTextContent(attendu.sousTitre)
    expect([...container.querySelectorAll('.kpi')].map(texteDe)).toEqual(attendu.indicateurs)
    for (const morceau of attendu.jauge) expect(carte(attendu.jauge[0])).toHaveTextContent(morceau)
    // Obra annulée, agenda masqué et semaine suivante : absents.
    const [titrePlanning, ...lignes] = attendu.planning
    expect([...carte(titrePlanning).querySelectorAll('.pl')].map((l) => l.textContent?.replace(/\s+/g, ' '))).toEqual(lignes)
    expect([...container.querySelectorAll('.mini3 > *')].map(texteDe)).toEqual(attendu.totaux)
    expect([...container.querySelectorAll('.qa-grid b')].map((b) => b.textContent)).toEqual(attendu.actions)
    expect([...container.querySelectorAll('.qa-grid > a')].map((a) => a.className)).toEqual(['qa y', 'qa', 'qa', 'qa'])
    expect(screen.getByRole('button', { name: attendu.devis })).toBeInTheDocument()
  })

  it('chantiers en cours : chef d’équipe, retard en jours de travail, tiret sans chef', async () => {
    await ouvrir()
    const lignes = within(carte('Obras em curso')).getAllByRole('row').slice(1)
    expect(lignes).toHaveLength(2)
    expect(lignes[0]).toHaveTextContent(/^TelhadoRui Alves100%18\/12 · Atrasada 3 dias úteis$/)
    expect(within(lignes[0]).getByTitle('Atrasada 3 dias úteis')).toBeInTheDocument()
    expect(lignes[1]).toHaveTextContent(/^Muro—\d+%29\/01 · /)
  })

  it('dates ou client absents : un tiret, jamais « 0% », et un chantier sans client n’est pas un client', async () => {
    etat.tables.chantiers = [
      { id: 'o1', titre: 'Telhado', client: 'Cliente A', statut: 'En cours', budget: '', dateDebut: '2026-11-02' },
      { id: 'o2', titre: 'Muro', client: '', statut: 'En cours', budget: '', dateDebut: '', dateFin: '2027-01-29' },
      { id: 'o3', titre: 'Pintura', client: ' cliente a', statut: 'En cours', budget: '', dateDebut: '2026-12-21', dateFin: '2027-01-29' },
    ]
    const { container } = await ouvrir()
    const lignes = within(carte('Obras em curso')).getAllByRole('row').slice(1).map((l) => l.textContent)
    expect(lignes).toEqual(['Telhado———', expect.stringMatching(/^Muro——29\/01\s·/), expect.stringMatching(/^Pintura—\d+%29\/01\s·/)])
    expect(container.querySelector('.mini3 > :last-child')).toHaveTextContent('Clientes13 obras')
  })

  it('une pastille par collaborateur actif, le directeur d’abord ; chefs d’équipe et ouvriers comptés à part', async () => {
    etat.tables.membres = [...etat.tables.membres, { id: 'm5', prenom: 'Eva', nom: 'Lima', type_compte: 'ouvrier', actif: true }]
    await ouvrir()
    const pastilles = [...indicateur('Colaboradores').querySelectorAll('.kx > i')]
    expect(pastilles.map((p) => p.className)).toEqual(['c-b', 'c-a', 'c-y', 'c-y'])
    expect(indicateur('Colaboradores')).toHaveTextContent('1 encarregado + 2 operários')
  })

  it('cinq chantiers, six lignes de la semaine, quatre factures : le reste est derrière les liens', async () => {
    const nombreux = (combien: number) => Array.from({ length: combien }, (_, i) => i + 1)
    etat.tables.chantiers = nombreux(7).map((n) => ({ id: `o${n}`, titre: `Obra ${n}`, client: 'Cliente A', statut: 'En cours', budget: '', dateDebut: '2026-11-02', dateFin: '2027-01-29' }))
    etat.lireAgenda.mockResolvedValue(agendaAvec(...nombreux(9).map((n) => evenement(`Visita ${n}`, '2026-12-22'))))
    const documents = nombreux(6).map((n) => facture(`FT-${n}`, `Cliente ${n}`, n * 1000)) as unknown as Props['documents']
    const { container } = await ouvrir({ documents })
    const lus = (selecteur: string) => [...container.querySelectorAll(selecteur)].map((e) => e.textContent)
    expect(lus('.t-obra')).toEqual(nombreux(5).map((n) => `Obra ${n}`))
    expect(lus('.pl-t')).toEqual(nombreux(6).map((n) => `Visita ${n}`))
    expect(lus('.ax-li > span:first-child')).toEqual(['Cliente 6', 'Cliente 5', 'Cliente 4', 'Cliente 3'])
    expect(indicateur('Obras ativas')).toHaveTextContent('7')
  })

  it('la semaine, dans l’ordre des heures ; ni réservation ni rendez-vous annulé', async () => {
    const reservation = (nom: string, heure: string, status: string) => ({ id: nom, booking_date: '2026-12-22', booking_time: heure, status, services: { name: nom } })
    etat.tables.chantiers = []
    etat.lireAgenda.mockResolvedValue(agendaAvec(
      evenement('Tarde', '2026-12-22', { heureDebut: '15:00' }), evenement('Manhã', '2026-12-22', { heureDebut: '08:30' }),
      evenement('Dia inteiro', '2026-12-22', { journeeEntiere: true }), evenement('Anulado', '2026-12-22', { statut: 'annule' }),
    ))
    const reservations = [reservation('Orçamento no local', '11:00', 'confirmed'), reservation('Desistiu', '09:00', 'cancelled')]
    const { container } = await ouvrir({ reservations: reservations as unknown as Props['reservations'] })
    expect([...container.querySelectorAll('.pl-t')].map((l) => l.textContent)).toEqual(['Dia inteiro', 'Manhã', 'Orçamento no local', 'Tarde'])
  })

  it('devis à faire : le client se reconnaît à son nom entier, celui de sa demande comme celui du devis', async () => {
    const demande = (id: string, client: string) => ({ id, artisan_id: 'a', status: 'pending', services: { name: 'Pintura' }, notes: `Client: ${client} | Tel: 0` })
    const devis = { id: 'd', docType: 'devis', status: 'envoye', docNumber: 'ORC-1', clientName: 'Sr. Exemplo' }
    const { container } = await ouvrir({
      demandes: [demande('b1', 'Sr. Exemplo'), demande('b2', 'Sr. Modelo')] as unknown as Props['demandes'], documents: [devis] as unknown as Props['documents'],
    })
    expect([...container.querySelectorAll('.al[href*="devis"] small')].map((l) => l.textContent)).toEqual(['Pintura · Sr. Modelo'])
  })

  it('mini graphiques : les chiffres de la société, mois après mois', async () => {
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      const rang = this.parentElement ? [...this.parentElement.children].indexOf(this) : 0
      return this.classList.contains('kx') ? new DOMRect(0, 0, 60, 40) : new DOMRect(rang * 10, 0, 10, 40)
    })
    await ouvrir()
    /** Infobulle du mini graphique à chaque dizaine de pixels : un mois ou une personne. */
    const bulles = (libelle: string, combien: number) => {
      const kx = indicateur(libelle).querySelector('.kx')!
      return Array.from({ length: combien }, (_, i) => {
        fireEvent.pointerMove(kx, { clientX: i * 10 + 5, clientY: 5 })
        return kx.querySelector('.kx-tip')?.textContent?.replace(/\s/g, ' ')
      })
    }
    expect(bulles('Obras ativas', 6)).toEqual(['Julho · 0 ativas', 'Agosto · 0 ativas', 'Setembro · 0 ativas', 'Outubro · 0 ativas', 'Novembro · 1 ativa', 'Dezembro · 2 ativas'])
    expect(bulles('Faturação total das obras', 6).slice(-2)).toEqual(['Fim de novembro · 12 000 €', 'Fim de dezembro · 16 500 €'])
    expect(bulles('Margem média', 1)).toEqual(['Objetivo 25 % · desvio -2,8 p.p.'])
    expect(bulles('Colaboradores', 3)).toEqual(['Ivo Dias · Diretor de obra', 'Rui Alves · Encarregado', 'Ana Costa · Operário'])
  })

  it('le graphique se lit au clavier et passe en cumulé', async () => {
    await ouvrir()
    const zone = screen.getByRole('slider', { name: /Setas esquerda e direita/ })
    fireEvent.keyDown(zone, { key: 'ArrowLeft' })
    const infobulle = zone.querySelector('.ax-tip')
    expect(infobulle).toHaveTextContent('Dezembro de 2026Faturado4 500 €Recebido12 000 €')
    fireEvent.click(screen.getByRole('button', { name: 'Acumulado' }))
    expect(infobulle).toHaveTextContent('Fim de dezembro de 2026Faturado16 500 €Recebido12 000 €')
    fireEvent.keyDown(zone, { key: 'Escape' })
    expect(infobulle).not.toHaveClass('on')
  })

  it('marge sous l’objectif : à surveiller ; objectif atteint : bon ; aucun chantier chiffrable : tiret', async () => {
    const { rerender, container: _, ...p } = await ouvrir()
    const pastille = () => indicateur('Margem média').querySelector('.kpi-ic')
    /** Une dépense de plus, qui change la marge des chantiers. */
    const nouvellesMarges = (marges: Record<string, number>) => {
      etat.marges = marges
      etat.tables = { ...etat.tables, depenses: [...etat.tables.depenses, { id: 'nova', amount: 1 }] }
      rerender(<TableauDeBordFinal {...p} />)
    }
    expect(pastille()).toHaveClass('k-warn')
    nouvellesMarges({ o1: 25 })
    expect(pastille()).toHaveClass('k-ok')
    nouvellesMarges({ o1: 30.5 })
    const graphique = indicateur('Margem média').querySelector('.kx')!
    fireEvent.pointerMove(graphique, { clientX: 1, clientY: 1 })
    expect(graphique.querySelector('.kx-tip')).toHaveTextContent('Objetivo 25 % · desvio +5,5 p.p.')
    nouvellesMarges({})
    expect(indicateur('Margem média')).toHaveTextContent('—')
    expect(pastille()).toHaveClass('k-n')
  })

  it('douze mois sur un téléphone : un nom sur deux, à partir du mois en cours ; avec la place, tous', async () => {
    const largeur = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(276)
    const documents = [...DOCUMENTS, facture('FT-0', 'Cliente A', 700, { docDate: '2026-01-05' })] as unknown as Props['documents']
    const { container, unmount } = await ouvrir({ documents })
    const mois = () => [...container.querySelectorAll<HTMLElement>('.ax-x span')]
    expect(mois().filter((m) => m.style.visibility !== 'hidden').map((m) => m.textContent)).toEqual(['Fev', 'Abr', 'Jun', 'Ago', 'Out', 'Dez'])
    expect(mois()).toHaveLength(12)
    unmount()
    largeur.mockReturnValue(700)
    const { container: large } = await ouvrir({ documents })
    expect(large.querySelectorAll('.ax-x span[style]')).toHaveLength(0)
  })

  it('des factures arrivent pendant le passage en cumulé : le graphique montre leurs mois', async () => {
    const { rerender, container, ...p } = await ouvrir()
    // Passage arrêté à sa première image.
    Object.defineProperty(Element.prototype, 'animate', { configurable: true, value: () => null })
    vi.spyOn(globalThis, 'requestAnimationFrame').mockReturnValue(0)
    try {
      expect(container.querySelectorAll('.ax-bar')).toHaveLength(6)
      fireEvent.click(screen.getByRole('button', { name: 'Acumulado' }))
      const documents = [...DOCUMENTS, facture('FT-0', 'Cliente A', 700, { docDate: '2026-03-05' })] as unknown as Props['documents']
      rerender(<TableauDeBordFinal {...p} documents={documents} />)
      expect(container.querySelectorAll('.ax-bar')).toHaveLength(10)
      expect(container.querySelectorAll('.ax-chart .ax-dot')).toHaveLength(10)
    } finally {
      Reflect.deleteProperty(Element.prototype, 'animate')
    }
  })

  it('Alt, Ctrl ou Cmd avec une flèche : le raccourci du navigateur passe, le graphique ne bouge pas', async () => {
    await ouvrir()
    const zone = screen.getByRole('slider', { name: /Setas esquerda e direita/ })
    for (const touche of ['altKey', 'ctrlKey', 'metaKey']) {
      expect(fireEvent.keyDown(zone, { key: 'ArrowLeft', [touche]: true }), touche).toBe(true)
    }
    expect(zone.querySelector('.ax-tip')).not.toHaveClass('on')
    expect(fireEvent.keyDown(zone, { key: 'ArrowLeft' })).toBe(false)
  })

  it('l’axe parle en euros sous mille, et ne montre rien au-dessus de zéro quand il n’y a rien', async () => {
    const { container, rerender, ...p } = await ouvrir({ documents: [facture('FT-5', 'Cliente A', 230)] as unknown as Props['documents'] })
    const axe = () => [...container.querySelectorAll('.ax-y span')].map((g) => g.textContent)
    expect(axe()).toEqual(['0', '50\u00a0€', '100\u00a0€', '150\u00a0€', '200\u00a0€', '250\u00a0€'])
    const ancienne = [facture('FT-1', 'Cliente A', 230, { docDate: '2025-06-02', status: 'paid', paidAt: '2025-06-20' })]
    rerender(<TableauDeBordFinal {...p} documents={ancienne as unknown as Props['documents']} />)
    expect(axe()).toEqual(['0'])
  })

  it('aucune facture émise : le graphique et la jauge le disent, sans 0 %', async () => {
    await ouvrir({ documents: [] })
    for (const titre of ['Faturação e recebimentos', 'Taxa de cobrança']) expect(carte(titre)).toHaveTextContent('Nenhuma fatura emitida')
    expect(indicateur('Faturação total das obras')).toHaveTextContent('Adiantamentos: —')
  })

  it.each([
    ['pt', 'Taxa de cobrança', 'Tudo o que foi faturado foi anulado por notas de crédito'],
    ['fr', "Taux d'encaissement", 'Tout ce qui a été facturé est annulé par des avoirs'],
  ])('en %s, factures toutes annulées par des avoirs : la phrase juste, pas « aucune facture »', async (locale, titre, phrase) => {
    etat.locale = locale
    const documents = [
      facture('FT-9', 'Cliente A', 1000),
      facture('NC-9', 'Cliente A', -1000, { factureSubType: 'avoir', parentInvoiceNumber: 'FT-9' }),
    ]
    await ouvrir({ documents: documents as unknown as Props['documents'] })
    expect(carte(titre)).toHaveTextContent(phrase)
  })

  it('le pays vient de la fiche de la société, pas de la langue de l’écran', async () => {
    etat.locale = 'fr'
    await ouvrir()
    expect(new Set(etat.pays)).toEqual(new Set(['PT']))
  })
})

describe('les deux langues', () => {
  /** Ce qui s'écrit pareil dans les deux langues : les noms saisis par la société, et rien d'autre. */
  const SAISI = new Set([
    'Telhado', 'Muro', 'Terraço', 'Rui Alves', 'Ana Costa', 'Ivo Dias', 'Ana Dias', 'Cliente B', 'Cliente C', 'Cliente D', 'Visita técnica', 'Oculto',
  ])
  const RIEN = { droits: { ouvre: () => false, modifie: () => false }, actions: [] }
  const AFFECTE = { ouvre: () => true, modifie: (module: string) => module === 'home' }

  it.each<[cas: string, props: Partial<Props>, preparer: () => void]>([
    ['tout est rempli', { messagesNonLus: 2, expediteurs: ['Ana Dias'] }, () => {
      const termine = { id: 'o5', titre: 'Terraço', client: 'Cliente Z', statut: 'Terminé', budget: '900', dateDebut: '2026-11-02', dateFin: '2026-11-20' }
      etat.tables.chantiers = [...etat.tables.chantiers.slice(0, 4), termine]
      etat.lireAgenda.mockResolvedValue(agendaAvec(evenement('Visita técnica', '2026-12-23', { type: 'autre', heureDebut: '16:00', rappelMinutes: 60 })))
      etat.seguros = { disponible: true, gestion: true, aujourdhui: '2026-12-23', viaturas: [], seguros: [{ id: 's', categorie: 'societe', viaturaId: null, objet: null, typeAssurance: 'flotte', assureur: null, echeance: '2027-01-06' }] }
    }],
    ['devis à faire et papiers', { demandes: [{ id: 'b1', artisan_id: 'a', status: 'pending', booking_date: '2026-12-24' }] as unknown as Props['demandes'] }, () => {
      etat.tables.chantiers = []
      localStorage.setItem(`fixit_wallet_fiche-${numero + 1}`, JSON.stringify({ urssaf: { name: 'x', expiryDate: '2026-12-20' }, rc_pro: { name: 'y', expiryDate: '2027-01-05' } }))
    }],
    ['rien encore', { documents: [] }, () => { etat.tables = {}; etat.lireAgenda.mockResolvedValue(agendaAvec()) }],
    ['compte sans accès', RIEN, () => {}],
    ['compte affecté à des chantiers', { droits: AFFECTE }, () => {}],
    ['rien ne répond', { documents: [], lectureDocuments: 'en échec' }, () => {
      for (const table of ['chantiers', 'membres', 'depenses', 'situations', 'settings']) etat.enEchec.add(table)
      etat.tables = {}
      etat.lireAgenda.mockResolvedValue({ ok: false, code: 'http_500' })
      vi.spyOn(console, 'warn').mockImplementation(() => {})
    }],
  ])('%s : aucun texte ne reste le même d’une langue à l’autre', async (_cas, props, preparer) => {
    const dits: string[][] = []
    for (const locale of ['pt', 'fr']) {
      etat.locale = locale
      preparer()
      const { container, unmount } = await ouvrir(props)
      // Infobulles ouvertes, graphique dans ses deux vues.
      container.querySelectorAll('.kx').forEach((kx) => fireEvent.pointerMove(kx, { clientX: 1, clientY: 1 }))
      const zone = container.querySelector('.ax-area')
      if (zone) fireEvent.keyDown(zone, { key: 'ArrowRight' })
      const mensuel = paroles(container)
      container.querySelectorAll('.ax-chart .tog3 button:not(.on)').forEach((bouton) => fireEvent.click(bouton))
      dits.push([...mensuel, ...paroles(container)])
      unmount()
    }
    const [enPortugais, enFrancais] = dits
    expect(Math.min(enPortugais.length, enFrancais.length)).toBeGreaterThan(20)
    expect([...new Set(enFrancais)].filter((texte) => enPortugais.includes(texte) && !SAISI.has(texte))).toEqual([])
  })
})

describe('ouvrir et créer', () => {
  it('cartes, lignes et totaux ouvrent leur écran', async () => {
    const { aller, container } = await ouvrir()
    const ecrans = [...container.querySelectorAll('.kpi, .mini3 > a, .pl, .ax-li, .link')].map((lien) => {
      fireEvent.click(lien)
      return vi.mocked(aller).mock.lastCall?.[0]
    })
    expect(ecrans).toEqual([
      'chantiers', 'compta_btp', 'rentabilite', 'equipes', 'revenus', 'revenus', 'chantiers', 'gantt', 'gantt', 'gantt',
      'situations', 'rentabilite', 'portail_client',
    ])
  })

  it('compte sans le Gantt ni les Revenus : les lignes ouvrent un écran qu’il a', async () => {
    const fermes = new Set(['gantt', 'revenus'])
    const ouvre = (ecran: string) => !fermes.has(ecran)
    const { container, unmount } = await ouvrir({ droits: { ouvre, modifie: () => true } })
    const adresses = (racine: HTMLElement) => ['.pl', '.ax-li'].map((ligne) => racine.querySelector(ligne)?.getAttribute('href'))
    expect(adresses(container)).toEqual(['/pt/pro/dashboard/?p=calendar', '/pt/pro/dashboard/?p=factures'])
    unmount()
    fermes.add('calendar')
    expect(adresses((await ouvrir({ droits: { ouvre, modifie: () => true } })).container)[0]).toBe('/pt/pro/dashboard/?p=chantiers')
  })

  it('une action rapide ouvre son formulaire ; dans un nouvel onglet, son écran', async () => {
    const { lancerAction, aller } = await ouvrir({ actions: [{ id: 'nouveau_chantier' }, { id: 'nouveau_devis' }] })
    expect(screen.queryByText('Nova equipa')).toBeNull()
    fireEvent.click(screen.getByRole('link', { name: 'Nova obra' }))
    fireEvent.click(screen.getByRole('button', { name: 'Novo orçamento' }))
    expect(vi.mocked(lancerAction).mock.calls).toEqual([['nouveau_chantier'], ['nouveau_devis']])
    expect(aller).not.toHaveBeenCalled()
    expect(screen.getByRole('link', { name: 'Nova obra' })).toHaveAttribute('href', '/pt/pro/dashboard/?p=chantiers')
  })
})

describe('entrée de l’écran', () => {
  it('le graphique et la jauge s’animent avec leur carte, même quand l’écran attendait ses données', async () => {
    const jouees: Array<{ element: Element; delai: number; duree: number }> = []
    Object.defineProperty(Element.prototype, 'animate', {
      configurable: true,
      value(this: Element, _etapes: Keyframe[], { delay, duration }: { delay: number; duration: number }) {
        jouees.push({ element: this, delai: delay, duree: duration })
        return { finished: Promise.resolve() }
      },
    })
    // jsdom ne met rien en page : tout est à l'écran.
    vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} })
    vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([new DOMRect()] as unknown as DOMRectList)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 300, 100))
    try {
      etat.enLecture.add('chantiers')
      const p = proprietes()
      const { container, rerender } = render(<TableauDeBordFinal {...p} />)
      await act(async () => { await new Promise((suite) => { setTimeout(suite, 20) }) })
      expect(container.querySelector('.kpis')).toBeNull()
      etat.enLecture.clear()
      rerender(<TableauDeBordFinal {...p} />)
      /** Départ, depuis celui du bloc, et durée de l'animation de chaque élément. */
      const entrees = (selecteur: string, depuis: number) => [...container.querySelectorAll(selecteur)].map((element) => {
        const jouee = jouees.filter((j) => j.element === element)
        expect(jouee, selecteur).toHaveLength(1)
        return [jouee[0].delai - depuis, jouee[0].duree]
      })
      const debutDe = (selecteur: string) => jouees.find((j) => j.element === container.querySelector(selecteur))!.delai
      const graphique = debutDe('.ax-bar')
      expect(entrees('.ax-bar', graphique)).toEqual([0, 1, 2, 3, 4, 5].map((i) => [i * 65, 760]))
      expect(entrees('.ax-svg .ln', graphique)).toEqual([[420, 1100]])
      expect(entrees('.ax-chart .ax-dot.last', graphique)).toEqual([[1420, 420]])
      expect(entrees('.ax-chart .ax-pill', graphique)).toEqual([[1250, 460]])
      const jauge = debutDe('.tk.on')
      expect(entrees('.tk.on', jauge)).toEqual(Array.from({ length: 30 }, (_, i) => [i * 28, 420]))
      expect(entrees('.ax-li', jauge)).toEqual([[620, 460], [710, 460]])
      expect(entrees('.ax-li:first-of-type .ax-seg i.on', jauge)[0]).toEqual([820, 180])
      expect(entrees('.ax-li .due b', jauge)).toEqual([[940, 400], [1030, 400]])
      expect(jouees.some(({ element }) => element.matches('.tk:not(.on)'))).toBe(false)
      // Le taux et le reste comptent depuis zéro.
      expect([...container.querySelectorAll('.ax-gv b, .ax-rest b')].map((b) => b.textContent)).toEqual(['0,0%', '0\u00a0€'])
    } finally {
      Reflect.deleteProperty(Element.prototype, 'animate')
      vi.unstubAllGlobals()
    }
  })
})

describe('droits du compte', () => {
  it('lecture seule : l’étiquette, aucun bouton de création', async () => {
    await ouvrir({ droits: { ouvre: () => true, modifie: (module) => module !== 'home' } })
    expect(screen.getByText('Só leitura')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Novo orçamento' })).toBeNull()
    expect(screen.queryByText('Ações rápidas')).toBeNull()
  })

  it('listes fermées : « Sem acesso » et un tiret, jamais un faux zéro ni un lien vers un écran fermé', async () => {
    const { container } = await ouvrir({ droits: { ouvre: (ecran) => ecran === 'equipes', modifie: () => false } })
    for (const libelle of ['Obras ativas', 'Faturação total das obras', 'Margem média', 'Colaboradores']) {
      expect(indicateur(libelle)).toHaveTextContent(`${libelle}—Sem acesso`)
    }
    for (const titre of ['Faturação e recebimentos', 'Taxa de cobrança', 'Obras em curso', 'Planeamento da semana']) {
      expect(carte(titre)).toHaveTextContent('Sem acesso')
    }
    expect([...container.querySelectorAll('.mini3 > *')].map((t) => [t.tagName, t.querySelector('b')?.textContent])).toEqual([['ARTICLE', '—'], ['ARTICLE', '—'], ['ARTICLE', '—']])
    expect(screen.getAllByRole('link').map((l) => l.getAttribute('href'))).toEqual(['/pt/pro/dashboard/?p=equipes'])
    // Ni le coût des employés ni l'agenda ne sont demandés au serveur.
    expect(etat.fetchAuthentifie).not.toHaveBeenCalled()
    expect(etat.lireAgenda).not.toHaveBeenCalled()
  })

  // Le serveur ne rend alors que les chantiers où ce compte est affecté : l'écran ne les donne pas pour ceux de la société.
  it.each([
    ['pt', 'Obras ativas', 'atribuídas a si', 'Obras em curso', 'Não lhe está atribuída nenhuma obra em curso', 'Sem acesso'],
    ['fr', 'Chantiers actifs', 'qui vous sont affectés', 'Chantiers en cours', 'Aucun chantier en cours ne vous est affecté', "Pas d'accès"],
  ])('en %s, chantiers en lecture seule : « les vôtres », sans montant ni nombre de clients', async (locale, actifs, legende, titre, aucun, ferme) => {
    etat.locale = locale
    const droits = { ouvre: () => true, modifie: (module: string) => module === 'home' }
    const { container, unmount } = await ouvrir({ droits })
    expect(indicateur(actifs)).toHaveTextContent(`${actifs}2${legende}`)
    expect(within(carte(titre)).getByText('Telhado')).toBeInTheDocument()
    expect([...container.querySelectorAll('.kpi .cap')].map((l) => l.textContent)).toEqual([legende, ferme, ferme, ferme])
    unmount()
    etat.tables.chantiers = etat.tables.chantiers.slice(0, 1)
    const seul = await ouvrir({ droits })
    expect(indicateur(actifs)).toHaveTextContent(`${actifs}1${locale === 'pt' ? 'atribuída a si' : 'qui vous est affecté'}`)
    seul.unmount()
    etat.tables.chantiers = []
    await ouvrir({ droits })
    expect(carte(titre)).toHaveTextContent(aucun)
  })

  it.each(['chantiers', 'equipes', 'pointage', 'compta_btp', 'settings'])('%s pas entièrement ouvert : la marge ne se calcule pas sur une partie des données', async (ferme) => {
    await ouvrir({ droits: { ouvre: () => true, modifie: (module) => module !== ferme } })
    expect(indicateur('Margem média')).toHaveTextContent(/^Margem média—Sem acesso$/)
    expect(etat.fetchAuthentifie).not.toHaveBeenCalled()
  })

  it('chantiers ouverts, factures fermées : pas de total calculé sans elles', async () => {
    await ouvrir({ documents: [], droits: { ouvre: (ecran) => ecran !== 'factures', modifie: () => true } })
    expect(indicateur('Faturação total das obras')).toHaveTextContent('Sem acesso')
    expect(indicateur('Margem média')).toHaveTextContent('22,2%')
  })

  it('sans agenda : les réservations des clients n’y paraissent pas non plus', async () => {
    const { rerender, container: _, ...p } = await ouvrir({ reservations: RESERVATIONS })
    expect(carte('Planeamento da semana')).toHaveTextContent('Orçamento no local · Cliente E')
    rerender(<TableauDeBordFinal {...p} droits={{ ouvre: (ecran) => ecran !== 'calendar', modifie: () => true }} />)
    expect(carte('Planeamento da semana')).not.toHaveTextContent('Cliente E')
    expect(carte('Planeamento da semana')).toHaveTextContent('Arranque: Muro')
  })
})

describe('pendant la lecture', () => {
  const attendre = () => screen.queryByRole('status', { name: '' })?.textContent

  it.each(['chantiers', 'membres', 'depenses', 'situations'])('%s pas encore lus : « A carregar… », aucun chiffre', (table) => {
    etat.enLecture.add(table)
    const { container } = render(<TableauDeBordFinal {...proprietes()} />)
    expect(attendre()).toBe('A carregar…')
    expect(container.querySelector('.kpi, .mini3')).toBeNull()
  })

  // La copie du navigateur peut être incomplète (factures créées sur un autre appareil) : jamais montrée comme le total.
  it('devis et factures pas encore lus : l’écran attend la base ; après huit secondes, la copie du navigateur et un message', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    const p = proprietes({ documents: DOCUMENTS.slice(0, 1) as unknown as Props['documents'], lectureDocuments: 'en cours' })
    const { container, rerender } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(7900) })
    expect(container.querySelector('.kpi')).toBeNull()
    expect(etat.signalerChargementImpossible).not.toHaveBeenCalled()
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(carte('Taxa de cobrança')).toHaveTextContent('12 000 € de 12 000 €')
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
    rerender(<TableauDeBordFinal {...p} documents={DOCUMENTS as unknown as Props['documents']} lectureDocuments="faite" />)
    expect(carte('Taxa de cobrança')).toHaveTextContent('12 000 € de 16 500 €')
  })

  it('agenda trop lent : après huit secondes l’écran s’ouvre, puis l’agenda arrive', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    let repondre = (_: unknown) => {}
    etat.lireAgenda.mockReturnValue(new Promise((resoudre) => { repondre = resoudre }))
    const { container } = render(<TableauDeBordFinal {...proprietes()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(7900) })
    expect(container.querySelector('.kpi')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    // Ce que l'on sait s'affiche : le chantier qui démarre, sans attendre les rendez-vous.
    expect(carte('Planeamento da semana')).toHaveTextContent('Arranque: Muro')
    expect(carte('Planeamento da semana')).not.toHaveTextContent('Visita técnica')
    await act(async () => { repondre(agendaAvec(evenement('Visita técnica', '2026-12-22'))); await vi.advanceTimersByTimeAsync(0) })
    expect(carte('Planeamento da semana')).toHaveTextContent('Visita técnica')
  })

  it('rendez-vous des clients pas encore lus : l’écran les attend', async () => {
    const p = proprietes({ lectureReservations: 'en cours' })
    const { container, rerender } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await new Promise((suite) => { setTimeout(suite, 20) }) })
    expect(container.querySelector('.kpis')).toBeNull()
    rerender(<TableauDeBordFinal {...p} reservations={RESERVATIONS} lectureReservations="faite" />)
    expect(carte('Planeamento da semana')).toHaveTextContent('Orçamento no local · Cliente E')
    expect(etat.signalerChargementImpossible).not.toHaveBeenCalled()
  })

  it('rendez-vous des clients en échec avant l’ouverture : relus une fois, attendus, message seulement au second échec', async () => {
    etat.tables.chantiers = []
    etat.lireAgenda.mockResolvedValue(agendaAvec())
    const p = proprietes({ documents: [], lectureReservations: 'en échec' })
    const { container, rerender } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await new Promise((suite) => { setTimeout(suite, 20) }) })
    expect(container.querySelector('.kpis')).toBeNull()
    expect(etat.signalerChargementImpossible).not.toHaveBeenCalled()
    rerender(<TableauDeBordFinal {...p} lectureReservations="en cours" />)
    rerender(<TableauDeBordFinal {...p} />)
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
    expect(carte('Planeamento da semana')).toHaveTextContent('Não carregado')
    expect(p.relireReservations).toHaveBeenCalledTimes(1)
  })

  // Sans eux, « rien cette semaine » cacherait un rendez-vous, et « aucune alerte » une demande de devis.
  it('rendez-vous des clients sans réponse, puis en échec : ni « semaine libre » ni « aucune alerte »', async () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    etat.tables.chantiers = []
    etat.lireAgenda.mockResolvedValue(agendaAvec())
    const p = proprietes({ documents: [], lectureReservations: 'en cours' })
    const { rerender } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(8100) })
    const nonCharges = () => ['Planeamento da semana', 'Alertas de obra'].filter((titre) => carte(titre).textContent?.includes('Não carregado'))
    expect(nonCharges()).toHaveLength(2)
    expect(etat.signalerChargementImpossible).not.toHaveBeenCalled()
    rerender(<TableauDeBordFinal {...p} lectureReservations="en échec" />)
    expect(nonCharges()).toHaveLength(2)
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
    // Un rendez-vous connu s'affiche quand même.
    rerender(<TableauDeBordFinal {...p} reservations={RESERVATIONS} lectureReservations="en échec" />)
    expect(carte('Planeamento da semana')).toHaveTextContent('Orçamento no local · Cliente E')
    rerender(<TableauDeBordFinal {...p} />)
    rerender(<TableauDeBordFinal {...p} lectureReservations="faite" />)
    expect(nonCharges()).toEqual([])
    // Sans agenda, sa semaine n'en dépend plus ; les demandes de devis, elles, manquent toujours.
    rerender(<TableauDeBordFinal {...p} lectureReservations="en échec" droits={{ ouvre: (ecran) => ecran !== 'calendar', modifie: () => true }} />)
    expect(nonCharges()).toEqual(['Alertas de obra'])
  })

  it.each([
    ['fiches des employés', () => { etat.fetchAuthentifie.mockReturnValue(new Promise(() => {})) }],
    ['réglages', () => { etat.enLecture.add('settings') }],
    ['pointages', () => { etat.enLecture.add('pointages') }],
  ])('%s sans réponse : la marge le dit, jamais calculée avec un coût ou un objectif au hasard', async (_cas, sansReponse) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    sansReponse()
    render(<TableauDeBordFinal {...proprietes()} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(8100) })
    expect(indicateur('Margem média')).toHaveTextContent(/^Margem média—Não carregado$/)
    expect(indicateur('Obras ativas')).toHaveTextContent('2')
  })

  it('la marge, long calcul jour par jour, attend que tout soit lu', async () => {
    etat.tables.pointages = [{ id: 'p1', chantier_id: 'o1', date: '2026-12-01' }]
    etat.enLecture.add('pointages')
    const p = proprietes()
    const { rerender } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await new Promise((suite) => { setTimeout(suite, 50) }) })
    expect(etat.fetchAuthentifie).toHaveBeenCalled()
    expect(etat.calculsDeMarge).toBe(0)
    etat.enLecture.clear()
    rerender(<TableauDeBordFinal {...p} />)
    await waitFor(() => { expect(indicateur('Margem média')).toHaveTextContent('22,2%') })
    // Une fois par chantier non annulé ; les mêmes listes relues au serveur ne relancent rien.
    expect(etat.calculsDeMarge).toBe(3)
    etat.tables = structuredClone(etat.tables)
    etat.reglages = { ...etat.reglages }
    rerender(<TableauDeBordFinal {...p} />)
    expect(etat.calculsDeMarge).toBe(3)
  })

  it('un rendez-vous ajouté ailleurs dans le logiciel paraît sans recharger', async () => {
    await ouvrir()
    etat.lireAgenda.mockResolvedValue(agendaAvec(evenement('Nova reunião', '2026-12-24')))
    act(() => { window.dispatchEvent(new Event('agenda-modifie')) })
    await waitFor(() => { expect(carte('Planeamento da semana')).toHaveTextContent('Nova reunião') })
  })

  it('deux lectures de l’agenda qui se croisent : la plus récente reste', async () => {
    let premiere = (_: unknown) => {}
    etat.lireAgenda.mockReturnValueOnce(new Promise((resoudre) => { premiere = resoudre }))
    render(<TableauDeBordFinal {...proprietes()} />)
    etat.lireAgenda.mockResolvedValue(agendaAvec(evenement('Nova reunião', '2026-12-24')))
    act(() => { window.dispatchEvent(new Event('agenda-modifie')) })
    await waitFor(() => { expect(carte('Planeamento da semana')).toHaveTextContent('Nova reunião') })
    await act(async () => { premiere(agendaAvec(evenement('Reunião antiga', '2026-12-24'))); await Promise.resolve() })
    expect(carte('Planeamento da semana')).toHaveTextContent('Nova reunião')
    expect(carte('Planeamento da semana')).not.toHaveTextContent('Reunião antiga')
  })

  /** Titre des indicateurs, cartes et totaux qui affichent cette phrase. */
  const blocsOu = (container: HTMLElement, phrase = 'Não carregado') => [...container.querySelectorAll('.kpi, .card, .mini3 > *')]
    .filter((bloc) => bloc.textContent?.includes(phrase)).map((bloc) => bloc.querySelector('.kpi-l, .card-t, .tot-l')?.textContent)
  const NON_LUS = {
    chantiers: ['Obras ativas', 'Faturação total das obras', 'Margem média', 'Obras em curso', 'Clientes'],
    membres: ['Colaboradores'],
    depenses: ['Margem média', 'Despesas'],
    situations: ['Autos de medição'],
  }

  it.each(Object.entries(NON_LUS))('%s en échec : ces blocs le disent, les autres gardent leurs chiffres', async (table, attendus) => {
    etat.enEchec.add(table)
    etat.tables[table] = []
    const { container } = await ouvrir()
    expect(blocsOu(container)).toEqual(attendus)
  })

  // Le serveur ne rend que les lignes les plus récentes d'une longue liste, et le dit.
  it.each(Object.entries(NON_LUS))('%s : liste coupée, un tiret au lieu d’un total faux ; les chantiers connus restent affichés', async (table, attendus) => {
    etat.coupees.add(table)
    const { container } = await ouvrir()
    expect(blocsOu(container, 'Lista incompleta')).toEqual(attendus.filter((titre) => titre !== 'Obras em curso'))
    expect(carte('Obras em curso')).toHaveTextContent('Telhado')
  })

  // Une société qui pointe depuis des mois dépasse ce que le serveur rend : l'écran ne montre aucun pointage, il n'annonce donc pas une liste incomplète.
  it('pointages : coupés, la marge reste ; en échec, elle le dit ; aucun message sur une liste absente de l’écran', async () => {
    etat.coupees.add('pointages')
    const { unmount } = await ouvrir()
    await waitFor(() => { expect(indicateur('Margem média')).toHaveTextContent('22,2%') })
    unmount()
    etat.enEchec.add('pointages')
    const premiere = await ouvrir()
    expect(blocsOu(premiere.container)).toEqual(['Margem média'])
    premiere.unmount()
    // Relus en échec, la liste d'une visite d'avant reste en mémoire : la marge ne se calcule pas dessus.
    etat.tables.pointages = [{ id: 'p1', chantier_id: 'o1', date: '2026-12-01' }]
    const { container } = await ouvrir()
    expect(blocsOu(container)).toEqual(['Margem média'])
    expect([...etat.annoncees].sort((a, b) => a.localeCompare(b))).toEqual(['chantiers', 'depenses', 'membres', 'situations'])
  })

  it('numéro du chantier d’un rappel : seulement si toute la liste est connue, un rang serait faux sinon', async () => {
    const fin = { chantierId: 'o2', titre: 'Muro', client: 'Cliente B', dateFin: '2026-12-30', statut: 'En cours' }
    etat.lireAgenda.mockResolvedValue({ ok: true, valeur: { disponible: true, ecriture: true, agendas: [], evenements: [], chantiers: [fin] } })
    const rappel = async (props: Partial<Props> = {}) => {
      const { unmount } = await ouvrir(props)
      await waitFor(() => { expect(carte('Alertas de obra')).toHaveTextContent('Fim da obra daqui a 7 dias') })
      const texte = propre(carte('Alertas de obra').textContent)
      unmount()
      return texte
    }
    expect(await rappel()).toContain('7 dias: CH-002 · Cliente B')
    expect(await rappel({ droits: { ouvre: () => true, modifie: (module) => module !== 'chantiers' } })).toContain('7 dias: Cliente B')
    etat.coupees.add('chantiers')
    expect(await rappel()).toContain('7 dias: Cliente B')
  })

  it.each(Object.entries(NON_LUS))('%s sans réponse : l’écran s’ouvre après huit secondes, puis la liste arrive', async (table, attendus) => {
    vi.useFakeTimers({ now: new Date(2026, 11, 23, 10, 0) })
    const lignes = etat.tables[table]
    etat.enLecture.add(table)
    etat.tables[table] = []
    const p = proprietes()
    const { container, rerender } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await vi.advanceTimersByTimeAsync(7900) })
    expect(container.querySelector('.kpi')).toBeNull()
    await act(async () => { await vi.advanceTimersByTimeAsync(200) })
    expect(blocsOu(container)).toEqual(attendus)
    etat.enLecture.clear()
    etat.tables[table] = lignes
    rerender(<TableauDeBordFinal {...p} />)
    expect(blocsOu(container)).toEqual([])
  })

  it('liste relue en échec après une première visite : les lignes connues restent', async () => {
    etat.enEchec.add('chantiers')
    await ouvrir()
    expect(indicateur('Obras ativas')).toHaveTextContent('2')
  })

  it('devis et factures en échec : « non chargé », sans dire « aucune facture » ni accuser un oubli', async () => {
    etat.tables.chantiers = [{ id: 'o5', titre: 'Terraço', client: 'Cliente Z', statut: 'Terminé', budget: '900', dateDebut: '2026-11-02', dateFin: '2026-11-20' }]
    const { rerender, recues } = await ouvrir({ documents: [], lectureDocuments: 'en échec' })
    for (const titre of ['Faturação e recebimentos', 'Taxa de cobrança', 'Alertas de obra']) expect(carte(titre)).toHaveTextContent('Não carregado')
    expect(indicateur('Faturação total das obras')).toHaveTextContent('Não carregado')
    expect(etat.signalerChargementImpossible).toHaveBeenCalled()
    rerender(<TableauDeBordFinal {...recues} lectureDocuments="faite" />)
    expect(carte('Taxa de cobrança')).toHaveTextContent('Nenhuma fatura emitida')
    expect(carte('Alertas de obra')).toHaveTextContent('Terraço')
  })

  it('devis et factures en échec avant l’ouverture : relus et attendus, sans message ; s’ils échouent encore, le message', async () => {
    const p = proprietes({ lectureDocuments: 'en échec' })
    const { container, rerender } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await new Promise((suite) => { setTimeout(suite, 20) }) })
    expect(p.relireDocuments).toHaveBeenCalledTimes(1)
    expect(container.querySelector('.kpis')).toBeNull()
    rerender(<TableauDeBordFinal {...p} lectureDocuments="en cours" />)
    expect(container.querySelector('.kpis')).toBeNull()
    expect(etat.signalerChargementImpossible).not.toHaveBeenCalled()
    rerender(<TableauDeBordFinal {...p} />)
    expect(carte('Taxa de cobrança')).toHaveTextContent('72,7%')
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
  })

  it('devis et factures en échec : celles que ce navigateur garde s’affichent, avec un message ; pas celles d’un compte invité', async () => {
    const p = await ouvrir({ lectureDocuments: 'en échec' })
    expect(carte('Taxa de cobrança')).toHaveTextContent('72,7%')
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
    p.unmount()
    // Un salarié n'a dans son navigateur que ses propres documents ; la page lui donne déjà la raison du refus.
    await ouvrir({ lectureDocuments: 'en échec', artisan: { ...p.artisan, fiche_societe_id: 'fiche-de-la-societe' } })
    expect(carte('Taxa de cobrança')).toHaveTextContent('Não carregado')
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
  })

  it('agenda en échec : un message ; ni « semaine libre » ni « aucune alerte » tant que ses rendez-vous et ses rappels manquent', async () => {
    etat.lireAgenda.mockResolvedValue({ ok: false, code: 'http_500' })
    const journal = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { unmount } = await ouvrir()
    // Ce que l'on sait reste affiché.
    expect(carte('Planeamento da semana')).toHaveTextContent('Arranque: Muro')
    expect(etat.signalerChargementImpossible).toHaveBeenCalledTimes(1)
    expect(journal).toHaveBeenCalledWith(expect.stringContaining('agenda non lu'), 'http_500')
    unmount()
    etat.tables.chantiers = []
    const p = await ouvrir({ documents: [] })
    for (const titre of ['Planeamento da semana', 'Alertas de obra']) expect(carte(titre)).toHaveTextContent('Não carregado')
    p.unmount()
    // Un compte sans agenda n'attend rien de lui.
    await ouvrir({ documents: [], droits: { ouvre: (ecran) => ecran !== 'calendar', modifie: () => true } })
    for (const titre of ['Planeamento da semana', 'Alertas de obra']) expect(carte(titre)).not.toHaveTextContent('Não carregado')
  })

  it('objectif vidé dans les réglages : 20 %, comme dans la Comptabilité IA', async () => {
    etat.reglages = { objectif_marge_pct: 0 }
    await ouvrir()
    expect(indicateur('Margem média')).toHaveTextContent('Objetivo: 20%')
  })

  it('réglages en échec : ni marge ni objectif par défaut', async () => {
    etat.enEchec.add('settings')
    await ouvrir()
    expect(indicateur('Margem média')).toHaveTextContent(/^Margem média—Não carregado$/)
  })

  it('retour sur l’écran : ce qui a déjà été lu s’affiche sans attendre', async () => {
    const { unmount, container: _, ...p } = await ouvrir()
    unmount()
    etat.lireAgenda.mockReturnValue(new Promise(() => {}))
    etat.fetchAuthentifie.mockReturnValue(new Promise(() => {}))
    const { container } = render(<TableauDeBordFinal {...p} />)
    await act(async () => { await Promise.resolve() })
    expect(container.querySelector('.kpi')).not.toBeNull()
    expect(carte('Planeamento da semana')).toHaveTextContent('Visita técnica')
  })
})
