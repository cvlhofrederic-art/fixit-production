/**
 * Planning Gantt du design final, avec sa vraie logique (hook partagé avec l'écran actuel) : indicateurs, frise de tous
 * les chantiers ou d'un seul, tableau d'avancement, fenêtre « Nouvelle tâche », droits et lectures manquées. L'essai
 * des écritures compare ce que le serveur reçoit : l'application des salariés lit ces tâches.
 */
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'

vi.mock('@/lib/supabase', async () => (await import('../helpers/serveur-chantiers')).baseSimulee())
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))

import type { Chantier } from '@/components/dashboard/final/commun/chantier'
import AvancementDesTaches from '@/components/dashboard/final/gantt/AvancementDesTaches'
import { chantiersDuPlanning, tachesDecrites } from '@/components/dashboard/final/gantt/lignes'
import { bouton, CAVE, cliquer, GARAGE, MEMBRES, preparer, ranger, VILLA } from '../helpers/chantiers-finaux'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import {
  DEMOLICAO, DEVIS, enBase, envois, ESCAVACAO, fenetre, lignesDeLaFrise, ouvrirGantt, PINTURA, planifier, planifierTout, PORTAO, rattacher, REBOCO, tache, TELHAS,
} from '../helpers/gantt-final'
import { etat, repondre } from '../helpers/serveur-chantiers'

beforeEach(() => { preparer(); planifierTout(); rattacher(DEVIS) })
afterEach(ranger)

const puces = () => within(screen.getByRole('group', { name: /Obras a mostrar|Chantiers à afficher/ })).getAllByRole('button')
const curseur = (nom: string) => screen.getByRole('slider', { name: new RegExp(nom) })
const glisser = (nom: string, valeur: number) => act(async () => { fireEvent.change(curseur(nom), { target: { value: String(valeur) } }) })
const saisir = (nom: string, valeur: string) => act(async () => { fireEvent.change(fenetre().getByLabelText(nom), { target: { value: valeur } }) })
const nomsDesTaches = () => screen.queryAllByRole('slider').map((e) => e.getAttribute('aria-label')?.replace(/^(Avanço de|Avancement de) /, ''))

describe('indicateurs', () => {
  it('comptent les tâches des chantiers en cours ou en attente, en portugais', async () => {
    const { container } = await ouvrirGantt()
    expect(indicateurs(container)).toEqual([
      'Tarefas em curso 1 em 1 obra', 'Concluídas 1/5 20% do planeamento', 'Em atraso 1 CH-004', 'A terminar em 10 dias 2 próxima a 02/12',
    ])
  })
  it('et en français', async () => {
    const { container } = await ouvrirGantt('fr')
    expect(indicateurs(container)).toEqual([
      'Tâches en cours 1 sur 1 chantier', 'Terminées 1/5 20% du planning', 'En retard 1 CH-004', 'À finir sous 10 jours 2 prochaine le 02/12',
    ])
  })
  it('chaque pastille dit sa tâche, chaque case les chantiers du jour', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrirGantt()
    const [enCours, , enRetard, aTerminar] = container.querySelectorAll('.kpi')
    expect(bulles(enCours)).toEqual([['c-y', 'Reboco · CH-005 · 40 %']])
    expect(bulles(enRetard)).toEqual([['c-r', 'Portão · CH-004 · 60 %']])
    expect(bulles(aTerminar).slice(0, 4).map(([, texte]) => texte)).toEqual(['Qua 02/12 · CH-005', 'Qui 03/12 · nada previsto', 'Sex 04/12 · CH-005', 'Sáb 05/12 · nada previsto'])
  })
  it('sans retard, celui des retards passe au vert avec les tâches en cours', async () => {
    planifier(REBOCO)
    poserLesMiniGraphiques()
    const { container } = await ouvrirGantt('fr')
    expect(indicateurs(container)[2]).toBe('En retard 0 tout est dans les temps')
    expect(bulles(container.querySelectorAll('.kpi')[2])).toEqual([['c-g', 'Reboco · CH-005 · 40 %']])
  })
  it('une tâche finie ou en retard ne se finit pas « sous dix jours », ni celle du onzième jour', async () => {
    planifier({ ...REBOCO, avancement: 100 }, PORTAO, tache('t-7', 'c-villa', { fin: '2026-12-11' }), tache('t-8', 'c-villa', { fin: '2026-12-12' }))
    const { container } = await ouvrirGantt()
    expect(indicateurs(container)[3]).toBe('A terminar em 10 dias 1 próxima a 11/12')
  })
})

describe('tous les chantiers', () => {
  it('la frise va du premier commencé au dernier, chaque tâche sous son chantier ; ni terminés ni sans dates', async () => {
    const { container } = await ouvrirGantt()
    expect(lignesDeLaFrise(container)).toEqual(['CH-004 Garagem 100%', 'Portão', 'CH-005 Terraço 25%', 'Demolição', 'Reboco', 'Pintura'])
    expect(container.querySelector('.sub')?.textContent).toBe('Vista geral das obras: Novembro → Maio 2027')
    expect([...container.querySelectorAll('.pg-mh > span')].map((mois) => mois.textContent)).toEqual(['Novembro2026', 'Dezembro', 'Janeiro2027', 'Fevereiro', 'Março', 'Abril', 'Maio'])
    expect(container.querySelector('.pg-mh .cur')?.textContent).toBe('Dezembro')
  })
  it('une barre est posée sur ses jours, le dernier compris', async () => {
    await ouvrirGantt()
    // De novembre à mai, 212 jours : le garage occupe du 23 au 27 novembre.
    const { left, width } = bouton(/^CH-004 · Garagem: \d/).style
    expect([Number.parseFloat(left), Number.parseFloat(width)]).toEqual([Number(((22 / 212) * 100).toFixed(3)), Number(((5 / 212) * 100).toFixed(3))])
  })
  it('un chantier sans dates est annoncé, avec le chemin pour les remplir ; ses tâches restent au tableau', async () => {
    const { props } = await ouvrirGantt('fr')
    expect(screen.getByText('1 chantier sans date de début ou de fin, hors de ce planning.')).toBeVisible()
    await cliquer(screen.getByRole('link', { name: 'Ouvrir Chantiers' }))
    expect(props.aller).toHaveBeenCalledWith('chantiers')
    expect(nomsDesTaches()).toEqual(['Portão', 'Demolição', 'Reboco', 'Pintura', 'Escavação'])
  })
  it('le tableau dit les jours, l’horaire, le devis, le responsable, le statut et le retard en jours travaillés', async () => {
    await ouvrirGantt()
    expect(lignesDuTableau().slice(0, 3)).toEqual([
      ['Portão', 'CH-004Garagem', '26/11 → 27/11/202608:00 às 17:00 · 2 dias úteis2 dias úteis de atraso', 'Atrasado', '60%'],
      ['DemoliçãoORC-3 · Responsável: Paulo Duarte', 'CH-005Terraço · Casa Lilás, Porto', '30/11 → 01/12/202608:00 às 17:00 · 1 dia útil', 'Concluído', '100%'],
      ['Reboco', 'CH-005Terraço · Casa Lilás, Porto', '30/11 → 02/12/202608:00 às 17:00 · 2 dias úteis', 'Em curso', '40%'],
    ])
    expect(propre(document.querySelector('.tf-cnt')?.textContent)).toBe('2planeado1em curso1concluído1atrasado')
  })
  it('un responsable porte la couleur de son métier ; un sous-traitant, celle de qui mène la tâche', async () => {
    await ouvrirGantt()
    expect(screen.getByText('Paulo Duarte')).toHaveClass('papel', 'po')
    expect(screen.getByText('Tintas do Ensaio, Lda')).toHaveClass('papel', 'pe')
  })
  it('une tâche d’avant les lignes de devis n’a ni numéro ni horaire', async () => {
    planifier(tache('t-9', 'c-villa', { heureDebut: undefined, heureFin: undefined, debut: '2026-12-03' }))
    await ouvrirGantt('fr')
    expect(lignesDuTableau()[0].slice(0, 3)).toEqual(['Tarefa t-9', 'CH-005Terraço · Casa Lilás, Porto', '03/12/20261 jour ouvré'])
  })
  it('l’infobulle, en français, dit aussi le devis et le responsable', async () => {
    await ouvrirGantt('fr')
    act(() => bouton(/^Demolição : /).focus())
    expect([...screen.getByRole('tooltip').children].map((e) => propre(e.textContent))).toEqual([
      'Demolição', 'CH-005 · ORC-3', '30/11 → 01/12/2026 · de 08:00 à 17:00', 'Responsable : Paulo Duarte', 'Terminé · avancement 100 %',
    ])
  })
  it('l’infobulle d’une barre suit la souris et le clavier, et s’efface au défilement', async () => {
    const { container } = await ouvrirGantt()
    fireEvent.mouseOver(bouton(/^Portão: /), { clientX: 300 })
    expect([...screen.getByRole('tooltip').children].map((e) => propre(e.textContent))).toEqual(['Portão', 'CH-004', '26/11 → 27/11/2026 · 08:00 às 17:00', 'Atrasado · avanço 60%'])
    fireEvent.scroll(container.querySelector('.v5-ct')!)
    expect(screen.queryByRole('tooltip')).toBeNull()
    act(() => bouton(/^CH-005 · .*: \d/).focus())
    expect(propre(screen.getByRole('tooltip').textContent)).toBe('CH-005 · Terraço · Casa Lilás, Porto30/11/2026 → 04/12/202625% do tempo decorrido')
    act(() => bouton(/^CH-005 · .*: \d/).blur())
    expect(screen.queryByRole('tooltip')).toBeNull()
  })
})

describe('un seul chantier', () => {
  it('se choisit, montre son avancement et ses seules tâches, puis l’on revient à tous', async () => {
    const { container } = await ouvrirGantt()
    expect(puces().map((puce) => propre(puce.textContent))).toEqual(['Todas as obras 2', 'CH-004Garagem', 'CH-005Terraço'])
    await cliquer(puces()[2])
    expect(container.querySelector('.sub')?.textContent).toBe('Uma obra de cada vez, semana a semana')
    expect(propre(container.querySelector('.pg-um')?.textContent)).toContain('CH-005TerraçoCliente Alfa · Casa Lilás, Porto')
    expect(propre(container.querySelector('.pg-u2')?.textContent)).toContain('30/11 → 04/12/2026faltam 2 dias')
    // Le 1er décembre ne se travaille pas : un jour sur quatre est passé, et les travaux comptent 1 jour à 100 %, 2 à 40 %, 2 à venir.
    expect(propre(container.querySelector('.pg-u3')?.textContent)).toBe('Tempo decorrido25 %Trabalho feito36 %Adiantada')
    expect(lignesDeLaFrise(container)).toEqual(['A obra 25%', 'Demolição PD 100%', 'Reboco 40%', 'Pintura TE 0%'])
    expect(indicateurs(container).map((texte) => texte.split(' ').at(-1))).toEqual(['tarefas', 'planeamento', 'prazo', '02/12'])
    expect(nomsDesTaches()).toEqual(['Demolição', 'Reboco', 'Pintura'])
    await cliquer(puces()[0])
    expect(nomsDesTaches()).toHaveLength(5)
  })
  it('depuis la frise, l’écran remonte aux choix et le clavier suit', async () => {
    const { container } = await ouvrirGantt('fr')
    const zone = container.querySelector('.v5-ct')!
    zone.scrollTop = 500
    vi.spyOn(container.querySelector('.pg-esc')!, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -300, 10, 10))
    await cliquer(bouton(/CH-004 · Garagem : afficher seulement ce chantier/))
    expect(zone.scrollTop).toBe(500 - 300 - 84)
    expect(puces()[1]).toHaveFocus()
    expect(puces()[1]).toHaveAttribute('aria-pressed', 'true')
  })
  it('les flèches font le tour des chantiers', async () => {
    const { container } = await ouvrirGantt()
    const nom = () => container.querySelector('.pg-ut h2')?.textContent
    await cliquer(puces()[1])
    await cliquer(bouton('Obra anterior'))
    expect(nom()).toBe('CH-005Terraço')
    await cliquer(bouton('Obra seguinte'))
    expect(nom()).toBe('CH-004Garagem')
  })
  it('hors délai : ses jours de retard, et aucune promesse', async () => {
    const { container } = await ouvrirGantt('fr')
    await cliquer(puces()[1])
    expect(propre(container.querySelector('.pg-u2')?.textContent)).toContain('jours ouvrés de retard')
    expect(container.querySelector('.pg-u3 .st')?.textContent).toBe('Hors délai')
  })
  it.each([
    ['en attente, la date passée', { statut: 'En attente', date_debut: '2026-10-05', date_fin: '2026-10-16' }, 'délai dépassé'],
    ['en cours, fini aujourd’hui', { date_fin: '2026-12-02' }, 'reste 0 jour'],
    ['à venir', { statut: 'En attente', date_debut: '2026-12-03' }, 'démarre dans 1 jour'],
  ])('délai d’un chantier %s', async (_, plus, attendu) => {
    etat.base.chantiers = [{ ...VILLA, ...plus }]
    const { container } = await ouvrirGantt('fr')
    await cliquer(puces()[1])
    expect(container.querySelectorAll('.pg-u2 .pg-tag')[1].textContent).toBe(attendu)
  })
  it('deux employés du même nom comptent pour deux', async () => {
    etat.base.membres = [...MEMBRES, { ...MEMBRES[0], id: 'm-homonyme' }]
    etat.base.chantiers = [{ ...VILLA, membres_ids: [MEMBRES[0].id, 'm-homonyme'] }]
    const { container } = await ouvrirGantt()
    await cliquer(puces()[1])
    expect(container.querySelector('.pg-eq')).toHaveAttribute('title', 'Paulo Duarte, Paulo Duarte')
    expect(vi.mocked(console.error).mock.calls.flat().filter((mot) => String(mot).includes('same key'))).toEqual([])
  })
  it('l’équipe se lit en initiales si ce compte la reçoit ; « Ouvrir le chantier » y mène', async () => {
    const { container, props } = await ouvrirGantt('fr')
    await cliquer(puces()[2])
    expect(container.querySelector('.pg-eq')).toHaveAttribute('title', 'Paulo Duarte, João Peixoto')
    await cliquer(bouton('Ouvrir le chantier'))
    expect(props.ouvrirChantier).toHaveBeenCalledWith('c-villa')
  })
  it('sans droit sur les équipes ni sur les chantiers : ni initiales, ni bouton', async () => {
    const { container } = await ouvrirGantt('fr', { droits: ferme({ modules: ['equipes'] }), ouvrirChantier: undefined })
    await cliquer(puces()[2])
    expect(container.querySelector('.pg-eq')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Ouvrir le chantier' })).toBeNull()
  })
  it('sans tâche : ni indicateurs ni tableau, et le chantier est déjà choisi dans la fenêtre', async () => {
    planifier(REBOCO)
    const { container } = await ouvrirGantt()
    await cliquer(puces()[1])
    expect([container.querySelectorAll('.kpi').length, screen.queryByRole('table'), container.querySelector('.pg-u3 .st')]).toEqual([0, null, null])
    expect(screen.getByText('Nenhuma tarefa planeada nesta obra')).toBeVisible()
    await cliquer(bouton('Planear uma tarefa'))
    expect(fenetre().getByLabelText('Obra')).toHaveValue('c-garage')
  })
  it('week-ends et jours fériés du pays du chantier sont grisés', async () => {
    const { container } = await ouvrirGantt()
    await cliquer(puces()[2])
    // Quatre semaines depuis le lundi 30 novembre : quatre week-ends, le 1er, le 8 et le 25 décembre.
    expect([...container.querySelectorAll('.pg-ov.bk s')].map((e) => e.className)).toEqual(['fe', '', 'fe', '', '', 'fe', ''])
    expect([...container.querySelectorAll('.pg-mh b')].map((e) => e.textContent)).toEqual(['S49', 'S50', 'S51', 'S52'])
  })
  it('un nom sans espace se coupe : titre, indicateur, tableau et infobulle ne sortent pas de l’écran', async () => {
    const nom = 'Impermeabilização'.repeat(7)
    planifier({ ...PORTAO, nom })
    const { container } = await ouvrirGantt()
    await cliquer(puces()[1])
    act(() => container.querySelector<HTMLElement>('.pg-bt')!.focus())
    const seCoupe = (e: Element | null | undefined) => e?.closest<HTMLElement>('[style*="overflow-wrap"]')?.style.overflowWrap
    expect([container.querySelector('.pg-ut h2'), within(container.querySelector<HTMLElement>('.kpis, .kpi')!.parentElement!).getAllByText(nom)[0], container.querySelector('.tf-n b'), screen.getByRole('tooltip')].map(seCoupe))
      .toEqual(['anywhere', 'anywhere', 'anywhere', 'anywhere'])
  })
  it('un chantier demandé à l’ouverture se montre seul', async () => {
    const { container } = await ouvrirGantt('pt', { chantierVoulu: 'c-garage' })
    expect(container.querySelector('.pg-ut h2')?.textContent).toBe('CH-004Garagem')
  })
})

describe('avancer et supprimer', () => {
  it('un curseur qu’on fait glisser part une seule fois, avec toutes les tâches du seul chantier touché', async () => {
    await ouvrirGantt()
    // Plus lent que l'attente d'un seul envoi : chaque pas la recommence.
    for (const valeur of [45, 50, 55]) {
      await glisser('Reboco', valeur)
      await act(async () => { await new Promise((fait) => { setTimeout(fait, 350) }) })
    }
    expect(curseur('Reboco')).toHaveAttribute('aria-valuetext', '55%, Em curso')
    await waitFor(() => expect(envois()).toEqual([['c-villa', ['Demolição', 'Reboco', 'Pintura']]]), { timeout: 3000 })
    expect(enBase('c-villa')).toEqual([DEMOLICAO, { ...REBOCO, avancement: 55 }, PINTURA])
    expect(enBase('c-toit')).toEqual([TELHAS])
  })
  it('une tâche supprimée quitte la base, seule, et le dit', async () => {
    await ouvrirGantt('fr')
    await cliquer(bouton('Supprimer la tâche Reboco'))
    expect(curseur('Pintura')).toHaveFocus()
    expect(toast.success).toHaveBeenCalledWith('Tâche supprimée : Reboco')
    await waitFor(() => expect(enBase('c-villa')).toEqual([DEMOLICAO, PINTURA]), { timeout: 3000 })
    expect([enBase('c-garage'), enBase('c-cave')]).toEqual([[PORTAO], [ESCAVACAO]])
  })
  it('quitter l’écran juste après enregistre quand même', async () => {
    const { unmount } = await ouvrirGantt()
    await glisser('Portão', 80)
    unmount()
    await waitFor(() => expect(enBase('c-garage')).toEqual([{ ...PORTAO, avancement: 80 }]))
  })
  it('écriture refusée : un message le dit', async () => {
    etat.refus = 'interdit'
    await ouvrirGantt()
    await glisser('Portão', 80)
    await waitFor(() => expect(toast.error).toHaveBeenCalled(), { timeout: 3000 })
  })
})

describe('nouvelle tâche', () => {
  const ouvrirLaFenetre = async (langue: 'pt' | 'fr' = 'pt', plus = {}) => {
    const rendu = await ouvrirGantt(langue, plus)
    await cliquer(puces()[2])
    await cliquer(bouton(langue === 'pt' ? 'Tarefa' : 'Tâche'))
    return rendu
  }

  it('propose le chantier, demain et la couleur ; rien ne part avant « Criar tarefa »', async () => {
    const { container } = await ouvrirLaFenetre()
    const champs = ['Obra', 'Linha do orçamento', 'Dia de início', 'Dia de fim', 'Hora de início', 'Hora de fim']
    expect(champs.map((nom) => (fenetre().getByLabelText<HTMLInputElement>(nom)).value)).toEqual(['c-villa', '', '2026-12-03', '2026-12-03', '08:00', '17:00'])
    const couleur = container.querySelector<HTMLElement>('.pg-ro .pg-bo')?.style.getPropertyValue('--c')
    expect(fenetre().getAllByRole('radio').filter((e) => (e as HTMLInputElement).checked).map((e) => (e as HTMLInputElement).value)).toEqual([couleur])
    expect(fenetre().getAllByRole('option').map((e) => e.textContent)).toEqual(['CH-004 · Garagem', 'CH-005 · Terraço · Casa Lilás, Porto', 'Escolher uma linha…', 'Impermeabilização (25 m2)', 'Ladrilhos (12 m2)'])
    expect(envois()).toEqual([])
  })
  it('créée, elle s’ajoute aux autres sous la forme que lit l’application des salariés', async () => {
    await ouvrirLaFenetre()
    await saisir('Linha do orçamento', 'd-3::1')
    await saisir('Dia de fim', '2026-12-04')
    await saisir('Responsável', ' Paulo Duarte ')
    await cliquer(bouton('Criar tarefa'))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Tarefa planeada: Ladrilhos')
    await waitFor(() => expect(envois()).toEqual([['c-villa', ['Demolição', 'Reboco', 'Pintura', 'Ladrilhos']]]), { timeout: 3000 })
    expect(enBase('c-villa').at(-1)).toEqual({
      id: expect.stringMatching(/^\d+$/), nom: 'Ladrilhos', chantierId: 'c-villa', responsable: 'Paulo Duarte', debut: '2026-12-03', fin: '2026-12-04', heureDebut: '08:00', heureFin: '17:00',
      avancement: 0, couleur: expect.stringMatching(/^#/), devisId: 'd-3', devisNumero: 'ORC-3', ligneId: '2', ligneIndex: 1,
    })
    expect(nomsDesTaches()).toContain('Ladrilhos')
  })
  it('fermée, elle garde sa saisie ; créée, la suivante repart de zéro', async () => {
    await ouvrirLaFenetre('fr')
    await saisir('Responsable', 'Rui')
    await saisir('Ligne du devis', 'd-3::0')
    await saisir('Jour de fin', '2026-12-09')
    await cliquer(bouton('Fermer'))
    await cliquer(bouton('Tâche'))
    expect([fenetre().getByLabelText('Responsable'), fenetre().getByLabelText('Ligne du devis')].map((e) => (e as HTMLInputElement).value)).toEqual(['Rui', 'd-3::0'])
    await cliquer(bouton('Créer la tâche'))
    await cliquer(bouton('Tâche'))
    expect(['Responsable', 'Ligne du devis', 'Jour de fin'].map((nom) => fenetre().getByLabelText<HTMLInputElement>(nom).value)).toEqual(['', '', '2026-12-03'])
  })
  it('un autre chantier repropose ce que personne n’a rempli, et rien d’autre', async () => {
    etat.base.chantiers = etat.base.chantiers!.map((fiche) => (fiche.id === 'c-garage' ? { ...fiche, date_debut: '2026-12-14', date_fin: '2026-12-18' } : fiche))
    const { container } = await ouvrirGantt()
    expect(lignesDeLaFrise(container)[0]).toContain('Terraço')
    await cliquer(bouton('Tarefa'))
    await saisir('Dia de fim', '2026-12-30')
    await saisir('Obra', 'c-garage')
    expect([fenetre().getByLabelText('Dia de início'), fenetre().getByLabelText('Dia de fim')].map((e) => (e as HTMLInputElement).value)).toEqual(['2026-12-14', '2026-12-30'])
  })
  it('depuis la vue d’un chantier, on passe à celui de la tâche créée', async () => {
    rattacher(DEVIS, { ...DEVIS, id: 'd-4', numero: 'ORC-4', chantier_id: 'c-garage' })
    const { container } = await ouvrirLaFenetre()
    await saisir('Obra', 'c-garage')
    await saisir('Linha do orçamento', 'd-4::0')
    await cliquer(bouton('Criar tarefa'))
    expect(container.querySelector('.pg-ut h2')?.textContent).toBe('CH-004Garagem')
  })
  it('ce qui manque se dit une chose à la fois, sur son champ', async () => {
    await ouvrirLaFenetre()
    const erreur = async () => { await cliquer(bouton('Criar tarefa')); return [fenetre().getByRole('alert').textContent, document.querySelector('.dlg [aria-invalid]')?.closest('.fld')?.querySelector('label')?.textContent] }
    expect(await erreur()).toEqual(['Escolha uma linha do orçamento.', 'Linha do orçamento'])
    await saisir('Linha do orçamento', 'd-3::0')
    expect(fenetre().queryByRole('alert')).toBeNull()
    await saisir('Dia de fim', '2026-12-01')
    expect(await erreur()).toEqual(['O dia de fim é anterior ao dia de início.', 'Dia de fim'])
    await saisir('Dia de início', '')
    expect(await erreur()).toEqual(['Indique o dia de início e o dia de fim.', 'Dia de início'])
    await saisir('Dia de início', '2026-12-01')
    await saisir('Hora de fim', '07:00')
    expect(await erreur()).toEqual(['A hora de fim tem de ser posterior à hora de início.', 'Hora de fim'])
    expect(envois()).toEqual([])
  })
  it('une ligne déjà planifiée le dit et reste au choix ; une couleur libre se choisit', async () => {
    planifier({ ...REBOCO, devisId: 'd-3', ligneId: '1', ligneIndex: 0 })
    await ouvrirLaFenetre('fr')
    const deja = fenetre().getByRole('option', { name: 'Impermeabilização (25 m2) · déjà planifiée' })
    expect(deja).toBeEnabled()
    await saisir('Ligne du devis', 'd-3::0')
    await act(async () => { fireEvent.change(fenetre().getByLabelText('Autre couleur'), { target: { value: '#123456' } }) })
    expect(fenetre().getAllByRole('radio').filter((e) => (e as HTMLInputElement).checked)).toHaveLength(0)
    await cliquer(bouton('Créer la tâche'))
    await waitFor(() => expect(enBase('c-villa')).toEqual([expect.objectContaining({ nom: 'Reboco' }), expect.objectContaining({ nom: 'Impermeabilização', couleur: '#123456' })]), { timeout: 3000 })
  })
  it('chantier sans devis : la fenêtre le dit et mène à ce chantier', async () => {
    rattacher()
    const { props } = await ouvrirLaFenetre('fr')
    expect(fenetre().getByRole('status')).toHaveTextContent("Ce chantier n'a aucun devis associé")
    expect(fenetre().queryByRole('button', { name: 'Créer la tâche' })).toBeNull()
    await cliquer(bouton('Associer un devis dans Chantiers'))
    expect(props.ouvrirChantier).toHaveBeenCalledWith('c-villa')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
  it('devis sans aucune ligne', async () => {
    rattacher({ ...DEVIS, items: [] })
    await ouvrirLaFenetre()
    expect(fenetre().getByRole('status')).toHaveTextContent('Os orçamentos desta obra não têm linhas.')
  })
  const invite = (reponse: () => Response) => {
    vi.mocked(globalThis.fetch).mockImplementation(async (url, init) => (String(url).startsWith('/api/pro/documents/chantiers') ? reponse() : repondre(url, init)))
    return { artisan: { id: 'moi', user_id: 'soc-invite', fiche_societe_id: 'fiche-soc', language: 'fr' } as never }
  }
  it('compte invité : ses devis viennent du serveur ; en échec, « Réessayer » relit', async () => {
    let enPanne = true
    await ouvrirLaFenetre('fr', invite(() => (enPanne ? Response.json({ error: 'panne' }, { status: 500 }) : Response.json({ devis: [DEVIS], factures: [] }))))
    expect(fenetre().getByRole('status')).toBeVisible()
    enPanne = false
    await cliquer(bouton('Réessayer'))
    expect(fenetre().getByRole('option', { name: 'Ladrilhos (12 m2)' })).toBeInTheDocument()
  })
  it('compte invité sans accès aux devis : la raison, et aucun bouton pour créer', async () => {
    await ouvrirLaFenetre('fr', invite(() => Response.json({ error: 'refus', code: 'aucun_droit' }, { status: 403 })))
    expect(fenetre().getByRole('status')).toHaveTextContent('Votre fonction dans l\'entreprise ne donne pas accès aux devis')
    expect(fenetre().queryByRole('button', { name: 'Créer la tâche' })).toBeNull()
  })
})

describe('droits et données manquantes', () => {
  it('lecture seule : les chantiers, sans leurs tâches ni aucun geste, même si ce navigateur en garde une copie', async () => {
    const { compteCourant } = await import('../helpers/chantiers-finaux')
    localStorage.setItem(`gantt_subtasks_${compteCourant().id}`, JSON.stringify([REBOCO]))
    planifier()
    const { container } = await ouvrirGantt('fr', { droits: ferme({ modules: ['chantiers', 'equipes'] }) })
    expect(screen.getByText('Lecture seule')).toBeVisible()
    expect(lignesDeLaFrise(container)).toEqual(['Garagem 100%', 'Terraço 25%'])
    expect([container.querySelectorAll('.kpi').length, screen.queryByRole('slider'), screen.queryByRole('button', { name: 'Tâche' })]).toEqual([0, null, null])
    expect(screen.getByText('Les tâches sont visibles par ceux qui gèrent les chantiers.')).toBeVisible()
    // Aucun « 0 planifié » : ces tâches existent peut-être.
    expect(container.querySelector('.tf-cnt')).toBeNull()
  })
  it('le tableau sans geste permis : un curseur qui ne bouge pas, et rien pour supprimer', async () => {
    const [chantier] = chantiersDuPlanning([{ id: 'c', titre: 'Terraço', actif: true, debut: null, fin: null, fiche: {} } as unknown as Chantier], { couleurs: new Map(), pays: 'PT' })
    render(<AvancementDesTaches taches={tachesDecrites([tache('t-1', 'c')], [chantier], new Date())} unSeul={false} filtre="" metierDuNom={() => undefined} />)
    expect(screen.getByRole('slider')).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Supprimer|Eliminar/ })).toBeNull()
  })
  it('chantiers non lus : le dire, et réessayer', async () => {
    const lignes = etat.base.chantiers
    etat.base.chantiers = null
    const { container } = await ouvrirGantt()
    expect(screen.getByText('Não carregado')).toBeVisible()
    expect(screen.queryByRole('button', { name: 'Tarefa' })).toBeNull()
    etat.base.chantiers = lignes
    await cliquer(bouton('Tentar novamente'))
    await waitFor(() => expect(lignesDeLaFrise(container)).toHaveLength(6))
  })
  it('liste coupée par le serveur : les tâches lues se montrent, aucun total', async () => {
    etat.coupees = ['chantiers']
    const { container } = await ouvrirGantt()
    expect([container.querySelectorAll('.kpi').length, propre(puces()[0].textContent)]).toEqual([0, 'Todas as obras'])
    expect(screen.getByText('Lista incompleta')).toBeVisible()
    expect(nomsDesTaches()).toContain('Reboco')
    expect(container.querySelector('.tf-cnt')).toBeNull()
    expect(screen.getByText('Pelo menos 1 obra sem data de início ou de fim, fora deste planeamento.')).toBeVisible()
  })
  it('liste coupée : un chantier lu a pourtant toutes ses tâches, ses nombres sont justes', async () => {
    etat.coupees = ['chantiers']
    const { container } = await ouvrirGantt('fr')
    await cliquer(puces()[2])
    expect(indicateurs(container)[1]).toContain('Terminées 1/3')
    expect(propre(container.querySelector('.tf-cnt')?.textContent)).toBe('1planifié1en cours1terminé0en retard')
    expect(screen.queryByText('Liste incomplète')).toBeNull()
  })
  it('aucun chantier : la frise le dit, et où en créer', async () => {
    etat.base.chantiers = []
    const { container } = await ouvrirGantt('fr')
    expect(container.querySelector('.pg-vz')?.textContent).toBe('Aucun chantier daté à terminer.')
    expect(screen.getByText('Aucune tâche planifiée.')).toBeVisible()
    expect(screen.getByRole('link', { name: 'Ouvrir Chantiers' })).toBeVisible()
    expect([screen.queryByRole('button', { name: 'Tâche' }), container.querySelector('.pg-esc')]).toEqual([null, null])
  })
  it('une ligne abîmée ne ferme pas l’écran : ce qui se lit se montre', async () => {
    const abimee = { id: 't-x', chantierId: 'c-villa', nom: null, debut: 'hier', fin: 12, avancement: 'beaucoup', couleur: 'red;' }
    etat.base.chantiers = [{ ...VILLA, sous_taches: [null, 7, abimee, REBOCO] }, { ...GARAGE, sous_taches: 'illisible' }, { ...CAVE, titre: null }]
    const { container } = await ouvrirGantt()
    expect(lignesDuTableau()).toHaveLength(2)
    expect(lignesDuTableau()[1].slice(2)).toEqual(['Sem datas', 'Planeado', '0%'])
    expect(lignesDeLaFrise(container)).toEqual(['CH-002 Garagem 100%', 'CH-003 Terraço 25%', 'Reboco'])
  })
  it('chaque langue a tous ses textes', async () => {
    const pt = await ouvrirGantt('pt')
    const enPortugais = new Set(paroles(pt.container))
    pt.unmount()
    preparer()
    planifierTout()
    const fr = await ouvrirGantt('fr')
    const communs = paroles(fr.container).filter((texte) => enPortugais.has(texte))
    // Restent communs : le nom d'un chantier, d'une tâche ou d'une personne, un numéro et une date.
    expect(communs.filter((texte) => !/^(CH-\d+|ORC-\d+|\d.*)$/.test(texte) && !/Garagem|Terraço|Demolição|Reboco|Pintura|Portão|Escavação|Cave|Paulo|Tintas|Rubrica|^Total$/.test(texte))).toEqual([])
  })
})
