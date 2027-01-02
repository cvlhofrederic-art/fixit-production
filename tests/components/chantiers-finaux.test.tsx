/**
 * Écran Chantiers du design final d'une société BTP (components/dashboard/final/chantiers), monté avec sa vraie logique :
 * seuls le serveur et la base sont simulés. Les écritures ont leurs propres essais (btp-chantiers-serveur, useChantiers) ;
 * ici, ce que l'écran montre et fait, dans les deux langues. Données fictives ; nous sommes le mercredi 2 décembre 2026,
 * lendemain d'un jour férié au Portugal.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'

vi.mock('@/lib/supabase', async () => (await import('../helpers/serveur-chantiers')).baseSimulee())
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))

import { toast } from 'sonner'
import { jugementDe } from '@/components/dashboard/final/chantiers/RentabiliteDuChantier'
import { montantDe, semaineEnMots, type LigneChantier } from '@/components/dashboard/final/chantiers/lignes'
import { autreCompte, bouton, CAVE, cliquer, deplier, GARAGE, ouvrir, preparer, ranger, VILLA, type Fiche } from '../helpers/chantiers-finaux'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import { etat } from '../helpers/serveur-chantiers'

beforeEach(preparer)
afterEach(ranger)

const chercher = (texte: string) => fireEvent.change(screen.getByRole('searchbox'), { target: { value: texte } })
/** Références des lignes montrées. */
const references = () => [...document.querySelectorAll('tr.ob-r')].map((ligne) => ligne.querySelector('.ref')?.textContent)
const detail = (id: string) => document.querySelector(`tr[data-for="${id}"]`) as HTMLElement
const lignesDuDetail = (id: string, selecteur: string) => [...detail(id).querySelectorAll(selecteur)].map((e) => propre([...e.childNodes].map((n) => n.textContent).join(' ')))
/** Chantier demandé : le seul sur un fond qui le distingue. */
const chantierMontre = () => document.querySelector('tr.ob-r.ax-h .ref')?.textContent
const statutDe = (nom: string) => screen.getByRole<HTMLSelectElement>('combobox', { name: new RegExp(`${nom}$`) })
const choisirStatut = async (nom: string, value: string) => { await act(async () => { fireEvent.change(statutDe(nom), { target: { value } }) }) }

describe('ce que montre l’écran', () => {
  it('en portugais : nombres, indicateurs et tableau', async () => {
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { level: 1, name: 'Obras' })).toBeInTheDocument()
    expect(propre(container.querySelector('.page-head .sub')?.textContent)).toBe('Gestão das suas obras: 3 ativas')
    expect(indicateurs(container)).toEqual([
      'Em curso 2 1 em espera', 'Valor em curso 11 000 € 2 000 € já faturados', 'Avanço médio 63 % obras em curso', 'Fins em 10 dias 1 1 em atraso',
    ])
    expect(screen.getAllByRole('button', { pressed: true })).toHaveLength(1)
    expect([...container.querySelectorAll('.chip')].map((e) => propre(e.textContent))).toEqual(['Todas 5', 'Em curso 2', 'Pendentes 1', 'Concluídas 1'])
    expect(screen.getAllByRole('columnheader').map((e) => propre(e.textContent))).toEqual(['Ref.', 'Obra', 'Encarregado', 'Início', 'Fim', 'Avanço', 'Estado', 'Valor'])
    const [villa, garagem, cave, telhado, muro] = lignesDuTableau().filter((ligne) => ligne.length > 1)
    expect(villa.slice(0, 5)).toEqual(['CH-005', expect.stringMatching(/Cliente Alfa(Meteorologia)?$/), 'João Peixoto', '30/11/2026', expect.stringContaining('04/12/2026')])
    expect([villa[5], villa[7]]).toEqual(['25%', '10 000 €'])
    expect(garagem).toEqual(expect.arrayContaining(['CH-004', '100%', '1 000 €']))
    expect(cave).toEqual(['CH-003', expect.any(String), '—', '—', '—', '0%', expect.any(String), '—'])
    expect([telhado[2], telhado[5], muro[5]]).toEqual(['—', '100%', '—'])
  })

  it('en français : les mêmes choses, sans un mot de portugais', async () => {
    const { container } = await ouvrir('fr')
    expect(propre(container.querySelector('.page-head .sub')?.textContent)).toBe('Gestion de vos chantiers : 3 actifs')
    expect(indicateurs(container)).toEqual([
      'En cours 2 1 en attente', 'Montant en cours 11 000 € 2 000 € déjà facturés', 'Avancement moyen 63 % chantiers en cours', 'Fins sous 10 jours 1 1 en retard',
    ])
    expect([...container.querySelectorAll('.chip')].map((e) => propre(e.textContent))).toEqual(['Tous 5', 'En cours 2', 'En attente 1', 'Terminés 1'])
    expect(screen.getAllByRole('columnheader').map((e) => propre(e.textContent))).toEqual(['Réf.', 'Chantier', "Chef d'équipe", 'Début', 'Fin', 'Avancement', 'Statut', 'Montant'])
    expect(within(statutDe('CH-005')).getAllByRole('option').map((e) => e.textContent)).toEqual(['En attente', 'En cours', 'Terminé', 'Annulé'])
    await deplier('CH-005')
    await deplier('CH-004')
    const portugais = /\b(obra|obras|atraso|dias?|orçamento|fatura|valor|lucro|equipa|morada|em curso|encarregado|nenhum)\b/i
    expect(paroles(container).filter((texte) => portugais.test(texte))).toEqual([])
  })

  it('sous le nom : le client, puis ce qui manque, la position GPS et l’alerte météo que cela rend muette', async () => {
    await ouvrir('fr')
    const [villa, garage, cave] = [...document.querySelectorAll('tr.ob-r .ob-n')]
    expect(villa.querySelector('.ob-cli')?.textContent).toBe('Cliente Alfa')
    expect(villa.querySelectorAll('.ob-al')).toHaveLength(1)
    expect(within(villa as HTMLElement).queryByText(/aucune alerte ne part/)).toBeNull()
    expect([...garage.querySelectorAll('.ob-al')].map((e) => e.getAttribute('title'))).toEqual(['Pas de position GPS pour le pointage', 'Alerte météo sans position GPS : aucune alerte ne part'])
    expect(garage.querySelector('.ob-cli')?.textContent).toBe('Cliente Beta')
    expect(cave.querySelector('.ob-cli')).toBeNull()
  })

  it('infobulles des indicateurs', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrir()
    const [enCours, valeur, , fins] = container.querySelectorAll('.kpi')
    expect(bulles(enCours)).toEqual([['c-r', 'CH-004 · 2 dias úteis de atraso'], ['c-a', 'CH-005 · fim a 04/12'], ['c-n', 'CH-003 · em espera']])
    expect(bulles(valeur).map(([, texte]) => texte)).toEqual(['CH-005 · 10 000 €', 'CH-004 · 1 000 €'])
    expect(bulles(fins).map(([, texte]) => texte).slice(0, 4)).toEqual(['Em atraso · CH-004', 'Qua 02/12 · nada previsto', 'Qui 03/12 · nada previsto', 'Sex 04/12 · CH-005'])
  })

  it('« Fins sous 10 jours » : en vert sans fin proche, en orange avec, en rouge au premier retard', async () => {
    const ton = () => document.querySelector('.kpi:nth-child(4) .kpi-ic')?.className
    const essayer = async (...chantiers: Fiche[]) => {
      autreCompte()
      etat.base.chantiers = chantiers
      const { unmount } = await ouvrir()
      const lu = ton()
      unmount()
      return lu
    }
    expect(await essayer({ ...VILLA, date_fin: '2027-02-01' })).toContain('k-ok')
    expect(await essayer(VILLA)).toContain('k-warn')
    // Dix jours, aujourd'hui compris : le 11 en est, le 12 non.
    expect(await essayer({ ...VILLA, date_fin: '2026-12-11' })).toContain('k-warn')
    expect(await essayer({ ...VILLA, date_fin: '2026-12-12' })).toContain('k-ok')
    expect(await essayer(VILLA, GARAGE)).toContain('k-bad')
  })
})

describe('lire une ligne', () => {
  it.each([
    [[1, 2, 3, 4, 5], 'Seg a Sex', 'Lun à ven'], [[1, 2, 3, 4, 5, 6], 'Seg a Sáb', 'Lun à sam'],
    [[1, 2, 3], 'Seg Ter Qua', 'Lun Mar Mer'], [[1, 2, 4, 5, 6], 'Seg Ter Qui Sex Sáb', 'Lun Mar Jeu Ven Sam'],
  ] as const)('semaine %j : « %s », « %s »', (jours, pt, fr) => {
    expect([semaineEnMots(jours, true), semaineEnMots(jours, false)]).toEqual([pt, fr])
  })

  it.each([[1_250.5, 1_250.5], ['1250.50', 1_250.5], [null, 0], ['à voir', 0]])('montant %j : %j', (budget, attendu) => {
    expect(montantDe({ fiche: { budget } } as unknown as LigneChantier)).toBe(attendu)
  })
})

describe('trier et chercher', () => {
  it('filtres, recherche sans accents dans le numéro, le nom, le client, l’adresse et le chef ; le numéro ne change pas', async () => {
    await ouvrir()
    await cliquer(bouton(/Concluídas/))
    expect(references()).toEqual(['CH-002'])
    await cliquer(bouton(/Todas/))
    for (const [texte, trouves] of [['terraco', ['CH-005']], ['cliente alfa', ['CH-005', 'CH-002']], ['peixoto beta', ['CH-004']], ['ch-003', ['CH-003']], ['ensaio 1', ['CH-005', 'CH-003', 'CH-002', 'CH-001']]] as const) {
      chercher(texte)
      expect(references()).toEqual(trouves)
    }
    chercher('nada disso')
    expect(references()).toEqual([])
    expect(screen.getByText('Nenhum resultado.')).toBeInTheDocument()
  })

  it('la recherche trouve aussi le statut, les dates, le montant et les mots sous le nom', async () => {
    await ouvrir()
    for (const [texte, trouves] of [
      ['anulada', ['CH-001']], ['27/11/2026', ['CH-004']], ['11000', []], ['1000 garagem', ['CH-004']], ['10 000 € terraço', ['CH-005']],
      ['gps', ['CH-004']], ['meteorologia', ['CH-005', 'CH-004']],
    ] as const) {
      chercher(texte)
      expect([texte, references()]).toEqual([texte, trouves])
    }
  })

  it('une ligne abîmée reste lisible, et n’arrête ni l’écran ni la recherche', async () => {
    etat.base.chantiers = [VILLA, { id: 'c-abime', titre: null, client: null, adresse: null, statut: 'inconnu', date_debut: 'demain', date_fin: '2026-13-45', budget: 'beaucoup', membres_ids: 'm-paul', jours_travail: 'x', equipe_par_jour: null, sous_taches: 'x' }]
    await ouvrir()
    expect(references()).toHaveLength(2)
    // Statut inconnu : le premier de la liste, comme avant ; dates et valeur illisibles : des tirets.
    expect(lignesDuTableau().filter((ligne) => ligne.length > 1)[1]).toEqual(['CH-002', 'sem GPS', '—', '—', '—', '0%', expect.stringContaining('Pendente'), '—'])
    await deplier('CH-002')
    expect(detail('c-abime').querySelector('.ob-rent')).toBeNull()
    chercher('terraço')
    expect(references()).toHaveLength(1)
  })
})

describe('statut dans la ligne', () => {
  it('part aussitôt et se voit ; pendant l’envoi, un second choix ne part pas', async () => {
    await ouvrir()
    let repondre = () => {}
    etat.attente = new Promise((resolve) => { repondre = resolve })
    await choisirStatut('CH-005', 'Terminé')
    expect(statutDe('CH-005').value).toBe('Terminé')
    expect(statutDe('CH-005')).toHaveAttribute('aria-busy', 'true')
    await choisirStatut('CH-005', 'Annulé')
    expect(etat.ecritures).toEqual([{ table: 'chantiers_btp', action: 'update', id: 'c-villa', data: { statut: 'Terminé' } }])
    await act(async () => { repondre() })
    await waitFor(() => expect(statutDe('CH-005')).toHaveAttribute('aria-busy', 'false'))
    expect(statutDe('CH-005').value).toBe('Terminé')
    expect(statutDe('CH-005').className).toContain('e-conc')
  })

  it('refusé : la raison du serveur s’affiche et l’ancien statut revient', async () => {
    await ouvrir('fr')
    etat.refus = 'Réservé au gérant.'
    await choisirStatut('CH-005', 'Annulé')
    await waitFor(() => expect(statutDe('CH-005').value).toBe('En cours'))
    expect(toast.error).toHaveBeenCalledWith('Réservé au gérant.', expect.anything())
  })
})

describe('ligne dépliée', () => {
  it('documents du chantier, dans l’ordre, avec leur date, leur montant et leur état ; adresse et employés dessous', async () => {
    await ouvrir()
    await deplier('CH-005')
    expect(bouton(/Detalhes de CH-005/)).toHaveAttribute('aria-expanded', 'true')
    expect(lignesDuDetail('c-villa', '.docs-l > li')).toEqual([
      expect.stringMatching(/ORC-3.*Orçamento.*10 000 €.*Adjudicado/), expect.stringMatching(/FT-7.*Fatura · 01\/12\/2026.*2 000 €.*Paga/),
    ])
    expect(lignesDuDetail('c-villa', '.ob-docs > .cap')).toEqual(['Morada da obra: Rua do Ensaio 1, 4000-001 Porto', 'Também na obra: Paulo Duarte'])
    await deplier('CH-003')
    expect(lignesDuDetail('c-cave', '.ob-docs > .cap')).toContain('Nenhum documento associado.')
    // Ni valeur ni dates : pas de rentabilité à dire.
    expect(detail('c-cave').querySelector('.ob-rent')).toBeNull()
    await deplier('CH-005')
    expect(detail('c-villa')).not.toBeVisible()
  })

  it('rentabilité : bénéfice, marge et chaque poste ; les matériaux sans facture sont une estimation, et cela se dit', async () => {
    etat.base.depenses = [{ id: 'dep-1', chantier_id: 'c-villa', label: 'Gasóleo', amount: 100, category: 'carburant', date: '2026-12-01', notes: null }]
    await ouvrir('fr')
    await deplier('CH-005')
    const bloc = detail('c-villa').querySelector('.ob-rent') as HTMLElement
    const montants = [...bloc.querySelectorAll('.fr-l b')].map((e) => Number(propre(e.textContent)?.replace(/[^\d,]/g, '').replace(',', '.')))
    const benefice = Number(propre(bloc.querySelector('.fr-t b')?.textContent)?.replace(/[^\d,]/g, '').replace(',', '.'))
    expect(montants.reduce((total, montant) => total + montant, benefice)).toBeCloseTo(10_000, 0)
    const [main, materiaux, carburant, peages] = lignesDuDetail('c-villa', '.fr-l > li')
    expect(main).toMatch(/^Main-d'œuvre 4 jours/)
    expect(materiaux).toMatch(/^Matériaux \(estimation 15 %\) 1 500 € 15%/)
    expect(carburant).toMatch(/^Carburant 100 € 1%/)
    expect(peages).toMatch(/0 € —$/)
    expect(propre(bloc.querySelector('.fr-d')?.textContent)).toBe('Jours de travail : Lun à ven · 4 jours ouvrés')
    expect(bloc.querySelector('.fr-b')).toHaveAccessibleName(/Matériaux\s: 1/)
  })

  it.each([['fr', 'Main-d\'œuvre 4 jours, dont 1 pointé', '4 jours, dont 1 pointé'], ['pt', 'Mão de obra 4 dias, dos quais 1 registado', '4 dias, dos quais 1 registado']] as const)(
    'jours pointés (%s) : la rangée ne montre que les jours, la suite se lit au survol et à la voix', async (langue, texte, survol) => {
      etat.base.pointages = [{ id: 'p-1', chantier_id: 'c-villa', membre_id: 'm-paul', employe: 'Paulo Duarte', date: '2026-11-30', heure_arrivee: '08:00', heure_depart: '17:00', heures_travaillees: 8, pause_minutes: 60 }]
      await ouvrir(langue)
      await deplier('CH-005')
      expect(lignesDuDetail('c-villa', '.fr-l > li')[0]).toMatch(new RegExp(`^${texte} `))
      const precision = detail('c-villa').querySelector('.fr-l small') as HTMLElement
      expect(propre(precision.title)).toBe(survol)
      expect(propre(precision.firstChild?.textContent)).toBe(survol.split(',')[0])
      expect(precision.querySelector('.ax-sr')).toHaveTextContent(survol.slice(survol.indexOf(',')))
    },
  )

  it.each([[-1, -5, 'neg'], [10, 24.9, 'baixa'], [10, 25, 'boa']])('bénéfice %d, marge %d %% : %s', (beneficeActuel, margePrevuePct, fond) => {
    expect(jugementDe({ beneficeActuel, margePrevuePct } as Parameters<typeof jugementDe>[0]).fond).toBe(fond)
  })

  it('retard : ses jours et ce qu’ils coûtent ; sans jour perdu, pas de retard mais de quoi prolonger', async () => {
    // Fini dimanche dernier (chantier du dimanche seul) : aucun jour de travail perdu depuis.
    etat.base.chantiers = [VILLA, GARAGE, { ...CAVE, id: 'c-dimanche', statut: 'En cours', date_debut: '2026-11-22', date_fin: '2026-11-29', jours_travail: { semaine: [7] } }]
    await ouvrir('fr')
    const [enRetard, sansPerte] = [GARAGE, { id: 'c-dimanche' }].map(({ id }) => id as string)
    for (const reference of references()) if (reference) await deplier(reference)
    expect(lignesDuDetail(enRetard, '.ob-atraso span')).toEqual([expect.stringMatching(/^3 jours ouvrés de retard = −\S+.*€ \(−.*€\/jour\)$/)])
    expect(within(detail(enRetard)).getAllByRole('button', { name: 'Prolonger' })).toHaveLength(1)
    expect(detail(sansPerte).querySelector('.ob-atraso')).toBeNull()
    expect(within(detail(sansPerte)).getAllByRole('button', { name: 'Prolonger' })).toHaveLength(1)
    expect(within(detail('c-villa')).queryByRole('button', { name: 'Prolonger' })).toBeNull()
  })

  it('chaque geste de la ligne a son bouton ; sans droit sur les devis, rien pour en associer un', async () => {
    await ouvrir()
    await deplier('CH-005')
    const boutons = () => within(detail('c-villa')).getAllByRole('button').map((e) => propre(e.textContent))
    expect(boutons()).toEqual(['Associar orçamento', 'Documentos para a equipa', 'Editar', 'Eliminar'])
    cleanup()
    await ouvrir('pt', { droits: ferme({ modules: ['devis'] }) })
    await deplier('CH-005')
    expect(boutons()).toEqual(['Documentos para a equipa', 'Editar', 'Eliminar'])
  })
})

describe('ce qui n’a pas été lu, ou que ce compte n’a pas', () => {
  it('employés non lus : ni chef, ni main-d’œuvre, ni bénéfice, et la raison', async () => {
    etat.base.membres = null
    await ouvrir('fr')
    await deplier('CH-005')
    expect(lignesDuDetail('c-villa', '.fr-t > div > b')).toEqual(['—', '10 000 €'])
    expect(lignesDuDetail('c-villa', '.fr-t > .st')).toEqual(['Non chargé'])
    expect(detail('c-villa').querySelector('.fr-b')).toBeNull()
    expect(lignesDuDetail('c-villa', '.fr-l > li')[0]).toBe("Main-d'œuvre — —")
  })

  it('comptabilité fermée : les dépenses manquent, donc le bénéfice aussi ; factures fermées : pas de « déjà facturé »', async () => {
    const { container } = await ouvrir('fr', { droits: ferme({ ecrans: ['factures', 'devis'], modules: ['compta_btp'] }) })
    expect(indicateurs(container)[1]).toBe('Montant en cours 11 000 €')
    await deplier('CH-005')
    expect(lignesDuDetail('c-villa', '.fr-t > div > b')[0]).toBe('—')
    expect(lignesDuDetail('c-villa', '.fr-t > .st')).toEqual(["Pas d'accès"])
    expect(lignesDuDetail('c-villa', '.ob-docs > .cap')[0]).toBe("Pas d'accès")
  })

  it('dépenses coupées par le serveur, ou pas encore lues : ni bénéfice ni poste, et la raison', async () => {
    etat.base.depenses = [{ id: 'dep-1', chantier_id: 'c-villa', label: 'Areia', amount: 100, category: 'materiaux', date: '2026-12-01', notes: null }]
    etat.coupees = ['depenses']
    await ouvrir('fr')
    await deplier('CH-005')
    const benefice = () => [...lignesDuDetail('c-villa', '.fr-t > div > b').slice(0, 1), ...lignesDuDetail('c-villa', '.fr-t > .st')]
    expect(benefice()).toEqual(['—', 'Liste incomplète'])
    expect(lignesDuDetail('c-villa', '.fr-l > li')[1]).toBe('Matériaux — —')
    cleanup()
    autreCompte()
    etat.coupees = []
    const repondre = vi.mocked(fetch).getMockImplementation() as typeof fetch
    vi.mocked(fetch).mockImplementation((url, options) => (String(url).endsWith('=depenses') ? new Promise(() => undefined) : repondre(url, options)))
    await ouvrir('fr')
    await deplier('CH-005')
    expect(benefice()).toEqual(['—', 'Non chargé'])
  })

  it('factures fermées, devis ouverts : les devis se montrent, mais « aucun document » ne se dit pas', async () => {
    await ouvrir('fr', { droits: ferme({ ecrans: ['factures'] }) })
    await deplier('CH-005')
    await deplier('CH-004')
    expect(detail('c-villa').querySelectorAll('.docs-l > li').length).toBeGreaterThan(0)
    expect(lignesDuDetail('c-garage', '.ob-docs > .cap')[0]).toBe("Pas d'accès")
  })

  it('liste coupée par le serveur : ni numéro, ni nombre, ni total, et cela se dit', async () => {
    etat.coupees = ['chantiers']
    const { container } = await ouvrir()
    expect(references().filter(Boolean)).toEqual([])
    expect(propre(container.querySelector('.page-head .sub')?.textContent)).toBe('Gestão das suas obras')
    expect(indicateurs(container)[1]).toBe('Valor em curso — Lista incompleta')
    expect(propre(container.querySelector('.chip')?.textContent)).toBe('Todas')
    expect(screen.getAllByText('Lista incompleta').length).toBeGreaterThan(1)
  })

  it('liste non lue : l’écran le dit au lieu de montrer une liste vide, et « Réessayer » la relit', async () => {
    etat.base.chantiers = null
    await ouvrir('fr')
    expect(screen.getByText('Non chargé')).toBeInTheDocument()
    expect(screen.queryByText('Aucun chantier')).toBeNull()
    etat.base.chantiers = [VILLA]
    await cliquer(bouton('Réessayer'))
    await waitFor(() => expect(references()).toEqual(['CH-001']))
  })

  it('aucun chantier : de quoi créer le premier', async () => {
    etat.base.chantiers = []
    await ouvrir()
    expect(screen.getByText('Nenhuma obra')).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: 'Nova obra' })).toHaveLength(1)
    expect(document.querySelector('.kpi')).toBeNull()
  })
})

describe('compte qui ne fait que lire', () => {
  const lecture = { droits: ferme({ modules: ['chantiers', 'compta_btp'], ecrans: ['clients', 'devis', 'factures'] }) }

  it('ses chantiers et leur adresse, sans client, chef, montant, documents ni bouton qui écrit', async () => {
    etat.base.chantiers = [{ ...VILLA, client: undefined, budget: undefined }]
    const { container } = await ouvrir('pt', lecture)
    expect(screen.getAllByRole('columnheader').map((e) => propre(e.textContent))).toEqual(['Obra', 'Início', 'Fim', 'Avanço', 'Estado'])
    expect([...container.querySelectorAll('.ob-cli')].map((e) => e.textContent)).toEqual(['Rua do Ensaio 1, 4000-001 Porto'])
    expect(propre(container.querySelector('.page-head')?.textContent)).toContain('Só leitura')
    expect(container.querySelector('.kpi')).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(within(screen.getByRole('table')).queryAllByRole('button')).toEqual([])
    expect(screen.queryByRole('button', { name: 'Nova obra' })).toBeNull()
  })

  it('aucun chantier attribué : à qui le dire ; une création demandée est servie sans rien ouvrir', async () => {
    etat.base.chantiers = []
    const { props } = await ouvrir('fr', { ...lecture, creationDemandee: true })
    expect(screen.getByText('Aucun chantier attribué')).toBeInTheDocument()
    expect(props.creationServie).toHaveBeenCalled()
    expect(screen.queryByRole('button', { name: /Nouveau chantier/ })).toBeNull()
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('montrer un chantier précis', () => {
  it('demandé par un autre écran : sa ligne se déplie et se voit, malgré le filtre et la recherche', async () => {
    const { changer, props } = await ouvrir()
    await cliquer(bouton(/Concluídas/))
    chercher('telhado')
    await changer({ chantierDemande: 'c-garage' })
    expect(references()).toHaveLength(5)
    expect(screen.getByRole('searchbox')).toHaveValue('')
    expect(detail('c-garage').querySelector('.ob-det')).not.toBeNull()
    expect(chantierMontre()).toBe('CH-004')
    expect(props.chantierServi).toHaveBeenCalled()
  })

  it('demandé dès l’arrivée : servi une fois la liste lue ; inconnu, la liste reste comme elle est', async () => {
    const { props, changer } = await ouvrir('pt', { chantierDemande: 'c-toit' })
    await waitFor(() => expect(chantierMontre()).toBe('CH-002'))
    expect(props.chantierServi).toHaveBeenCalled()
    await changer({ chantierDemande: 'c-parti' })
    expect(chantierMontre()).toBe('CH-002')
    // Repliée, sa ligne n'a plus rien de particulier.
    await deplier('CH-002')
    expect(chantierMontre()).toBeUndefined()
  })

  it('depuis la bulle d’un indicateur : client à appeler, adresse, chef, puis « Ver a obra »', async () => {
    etat.base.equipes = [{ id: 'e-1', nom: 'Equipa Norte', chantier_id: 'c-villa' }]
    etat.clients = [{ id: 'k-1', name: 'cliente beta', phone: '+351 910 000 002' }]
    const { container } = await ouvrir()
    await cliquer(within(container.querySelector('.kpi') as HTMLElement).getByRole('button', { name: /CH-005/ }))
    const bulle = () => screen.getByRole('dialog')
    expect(bulle()).toHaveTextContent(/Cliente Alfa/)
    expect(within(bulle()).getByRole('link', { name: /910 000 001/ })).toHaveAttribute('href', 'tel:+351910000001')
    expect(bulle()).toHaveTextContent(/João Peixoto/)
    expect(bulle()).toHaveTextContent(/Equipa Norte/)
    expect(bulle()).toHaveTextContent(/Faltam 2 dias/)
    await cliquer(within(bulle()).getByRole('button', { name: 'Ver a obra' }))
    expect(chantierMontre()).toBe('CH-005')
    expect(bouton(/Detalhes de CH-005/)).toHaveFocus()
    expect(detail('c-villa').querySelector('.ob-det')).not.toBeNull()
  })
})

describe('la ligne demandée à l’écran', () => {
  /** Zone de 800 px sous une barre de 100 px ; ligne et détail à `haut`, sur `hauteur` pixels. */
  const mesurer = (haut: number, hauteur: number) => vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    if (this.classList.contains('v5-ct')) return new DOMRect(0, 100, 1000, 800)
    return this.classList.contains('ob-d') ? new DOMRect(0, haut + 80, 1000, hauteur - 80) : new DOMRect(0, haut, 1000, 80)
  })

  it.each([
    ['au milieu', 1_000, 400, 700], ['par son début quand elle est plus haute que l’écran', 1_000, 1_200, 884],
  ])('%s', async (_cas, haut, hauteur, attendu) => {
    const { changer, container } = await ouvrir()
    mesurer(haut, hauteur)
    await changer({ chantierDemande: 'c-toit' })
    expect(container.querySelector('.v5-ct')?.scrollTop).toBe(attendu)
  })
})

describe('« Nouveau chantier » de la recherche rapide', () => {
  it('la liste reste derrière la fenêtre, qui relit devis et employés ; fermée, le clavier revient au bouton', async () => {
    await ouvrir()
    const repondre = vi.mocked(fetch).getMockImplementation() as typeof fetch
    vi.mocked(fetch).mockImplementation((url, options) => (String(url).endsWith('=membres') ? new Promise(() => undefined) : repondre(url, options)))
    const nova = bouton('Nova obra')
    nova.focus()
    await cliquer(nova)
    expect(references()).toHaveLength(5)
    await cliquer(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fechar' }))
    expect(nova).toHaveFocus()
  })

  it('servie une fois, et la page le sait', async () => {
    const { props } = await ouvrir('pt', { creationDemandee: true })
    expect(props.creationServie).toHaveBeenCalled()
  })
})
