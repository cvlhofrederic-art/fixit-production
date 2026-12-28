// tests/components/equipes-ecran.test.tsx — écran « Équipes » de la société BTP (EquipesBTPV2), en français et en portugais.
//
// Ce que chaque bouton envoie au serveur (méthode, adresse, contenu exact), les calculs de la fiche et des listes, les
// échecs, les réponses en retard et ce que le navigateur garde. Écrits sur l'écran d'avant la sortie de sa logique dans
// des hooks (26/12/2026) : ils décrivent aussi ses défauts, qui ne sont pas corrigés ici.
// Ouverture par la recherche rapide et Échap : btp-creation-recherche-rapide.test.tsx.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { Artisan } from '@/lib/types'

const etat = vi.hoisted(() => ({ langue: 'fr' as 'fr' | 'pt' }))

vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }) } },
}))
vi.mock('sonner', () => ({ toast: { warning: vi.fn(), error: vi.fn(), success: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.langue, useTranslation: () => ({ t: (cle: string) => cle }) }))

import { toast } from 'sonner'
import EquipesBTPV2 from '@/components/dashboard/EquipesBTPV2'

type Ligne = Record<string, unknown>
interface Envoi { url: string; methode: string; corps: Ligne }

const reponse = (corps: unknown, status = 200) => new Response(JSON.stringify(corps), { status })
const accepte = () => reponse({ row: { id: 'neuf' } }, 201)
const refuse = () => reponse({ error: 'Refus du serveur.' }, 400)

let tables: Record<string, Ligne[]>
let envois: Envoi[]
let ecriture: () => Response | Promise<Response>
let lecture: (table: string) => Response

const SALARIE: Ligne = {
  id: 'm-1', prenom: 'Ana', nom: 'Costa', telephone: '910000001', email: 'ana@exemple.test', type_compte: 'chef_chantier',
  role_perso: 'Pedreira', equipe_id: 'e-2', cout_horaire: 12, charges_pct: 24, salaire_brut_mensuel: 1200, salaire_net_mensuel: 1068,
  charges_salariales_pct: 11, charges_patronales_pct: 24, type_contrat: 'cdi', heures_hebdo: 40, panier_repas_jour: 9,
  indemnite_trajet_jour: 3.5, prime_mensuelle: 50, actif: true, created_at: '2026-01-02T00:00:00Z',
}
/** Fiche presque vide : la lecture lui donne 25 € de l'heure, 35 heures et des charges de 22 et 45 %. */
const SANS_SALAIRE: Ligne = { id: 'm-2', prenom: 'Rui', nom: 'Lopes', type_compte: 'ouvrier', type_contrat: 'stage', actif: true }
const INACTIF: Ligne = { id: 'm-3', prenom: 'Zoé', nom: 'Pinto', type_compte: 'gerant', type_contrat: 'cdi', cout_horaire: 30, actif: false }
const EQUIPE: Ligne = { id: 'e-1', nom: 'Equipa Norte', metier: 'Peinture', chantier_id: 'c-1', membreIds: ['m-2', 'm-1', 'm-3'] }

beforeEach(() => {
  etat.langue = 'fr'
  localStorage.clear()
  tables = { membres: [], equipes: [] }
  envois = []
  ecriture = accepte
  lecture = table => reponse(table === 'settings' ? { settings: { company_type: 'lda' } } : { [table]: tables[table] ?? [] })
  vi.mocked(toast.error).mockClear()
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (init?.method) {
      envois.push({ url: String(url), methode: init.method, corps: JSON.parse(String(init.body)) })
      return ecriture()
    }
    return lecture(new URL(String(url), 'https://vitfix.io').searchParams.get('table') ?? '')
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => { vi.restoreAllMocks() })

// Un compte par rendu : les lectures sont gardées en cache par compte.
let rang = 0
async function ouvrir(pays: 'pt' | 'fr' = 'pt') {
  rang += 1
  const artisan = { id: `fiche-eq-${rang}`, user_id: `compte-eq-${rang}`, language: pays } as unknown as Artisan
  const { container } = render(<EquipesBTPV2 artisan={artisan} orgRole="pro_societe" />)
  await waitFor(() => expect(container.textContent).not.toMatch(/Chargement\.\.\.|A carregar\.\.\./))
  return container
}

const clic = (nom: string | RegExp) => fireEvent.click(screen.getByRole('button', { name: nom }))
/** Champ placé sous son libellé (les libellés de cet écran ne sont pas reliés à leur champ). */
const champ = (libelle: string | RegExp) => screen.getByText(libelle, { selector: 'label' }).parentElement!.querySelector<HTMLInputElement>('input, select')!
const saisir = (libelle: string | RegExp, valeur: string) => fireEvent.change(champ(libelle), { target: { value: valeur } })
const valeurs = (...libelles: string[]) => libelles.map(l => champ(l).value)
const texte = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim()
/** Lignes du tableau des actifs, cellule par cellule, sans la colonne des boutons. */
const lignes = () => within(screen.getByRole('table')).getAllByRole('row').slice(1)
  .map(l => within(l).getAllByRole('cell').slice(0, -1).map(texte))
const corps = () => envois.map(e => e.corps)
/** Avertissements et encadrés sous les champs de salaire. */
const alertes = (racine: Element) => [...racine.querySelectorAll('.eq-finances .encadre-doux')].map(texte)
  .filter(t => /SMIC|minim|mínimo|Incoh|Incoer|supérieur ou|superior ao/.test(t ?? '') && !/^Décompo|^Decompo/.test(t ?? ''))

const SALAIRES = ['Salaire NET (€)', 'Salaire BRUT (€)', 'Coût horaire (€)']

describe('fiche d’un membre : ce qui part au serveur', () => {
  it('création : une seule requête, tous les champs, et la fiche suivante est vierge', async () => {
    await ouvrir()
    clic('+ Membre')
    saisir('Prénom *', ' Paul ')
    saisir('Nom *', 'Durand')
    saisir('Rôle / Spécialité', 'Maçon')
    saisir('Téléphone', '0600000000')
    saisir('Email', 'paul@exemple.test')
    clic(/Données financières/)
    saisir('Salaire NET (€)', '1000')
    saisir('Panier repas/jour (€)', '9.5')
    saisir('Indemnité trajet/jour (€)', '4')
    saisir('Prime mensuelle (€)', '60')
    const bouton = screen.getByRole('button', { name: 'Ajouter' })
    fireEvent.click(bouton)
    expect(bouton).toHaveTextContent('...')
    fireEvent.click(bouton)
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(envois).toEqual([{
      url: '/api/btp', methode: 'POST',
      corps: {
        table: 'membres_btp', action: 'insert',
        data: {
          prenom: ' Paul ', nom: 'Durand', telephone: '0600000000', email: 'paul@exemple.test', type_compte: 'ouvrier', role_perso: 'Maçon',
          equipe_id: null, cout_horaire: 6.48, charges_pct: 24, salaire_brut_mensuel: 1124, salaire_net_mensuel: 1000,
          charges_salariales_pct: 11, charges_patronales_pct: 24, type_contrat: 'cdi', heures_hebdo: 40, panier_repas_jour: 9.5,
          indemnite_trajet_jour: 4, prime_mensuelle: 60, actif: true,
        },
      },
    }])
    clic('+ Membre')
    expect(valeurs('Prénom *', 'Nom *', 'Téléphone')).toEqual(['', '', ''])
    expect(screen.queryByText('Heures/semaine')).toBeNull()
  })

  it('prénom ou nom vide : bouton éteint, rien ne part', async () => {
    await ouvrir()
    clic('+ Membre')
    saisir('Prénom *', 'Paul')
    saisir('Nom *', '   ')
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeDisabled()
    clic('Ajouter')
    expect(envois).toEqual([])
  })

  it('modification : la fiche entière repart, contrat impossible remplacé par le premier du métier', async () => {
    tables = { membres: [SALARIE, SANS_SALAIRE], equipes: [EQUIPE, { id: 'e-2', nom: 'Equipa Sul' }] }
    await ouvrir()
    fireEvent.click(screen.getAllByRole('button', { name: 'Modifier' })[1])
    expect(valeurs('Type de contrat', 'Heures/semaine', 'Coût horaire (€)', 'Salaire NET (€)')).toEqual(['cdi', '35', '25', ''])
    saisir('Équipe', 'e-2')
    clic('Sauvegarder')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(corps()).toEqual([{
      table: 'membres_btp', action: 'update', id: 'm-2',
      data: {
        prenom: 'Rui', nom: 'Lopes', telephone: null, email: null, type_compte: 'ouvrier', role_perso: null, equipe_id: 'e-2', cout_horaire: 25,
        charges_pct: 45, salaire_brut_mensuel: null, salaire_net_mensuel: null, charges_salariales_pct: 22, charges_patronales_pct: 45,
        type_contrat: 'cdi', heures_hebdo: 35, panier_repas_jour: 0, indemnite_trajet_jour: 0, prime_mensuelle: 0, actif: true,
      },
    }])
  })

  it('modification refusée : la fenêtre et la saisie restent, la raison du serveur s’affiche', async () => {
    tables.membres = [SALARIE]
    ecriture = refuse
    await ouvrir()
    clic('Modifier')
    saisir('Prénom *', 'Anabela')
    clic('Sauvegarder')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Refus du serveur.', { id: 'btp-ecriture-membres_btp' }))
    expect(champ('Prénom *').value).toBe('Anabela')
    expect(screen.getByRole('button', { name: 'Sauvegarder' })).toBeEnabled()
  })

  it('réponse en retard : elle ferme et vide la fiche ouverte entre-temps', async () => {
    let repondre = (_r: Response) => {}
    ecriture = () => new Promise<Response>(ok => { repondre = ok })
    await ouvrir()
    clic('+ Membre')
    saisir('Prénom *', 'Paul')
    saisir('Nom *', 'Durand')
    clic('Ajouter')
    await waitFor(() => expect(envois).toHaveLength(1))
    clic('Annuler')
    clic('+ Membre')
    saisir('Prénom *', 'Autre')
    // Un seul envoi à la fois : le bouton de la seconde fiche attend la réponse de la première.
    expect(screen.getByRole('button', { name: '...' })).toBeDisabled()
    await act(async () => { repondre(accepte()) })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    clic('+ Membre')
    expect(champ('Prénom *').value).toBe('')
  })

  it('désactiver et réactiver n’envoient que « actif » ; deux clics, deux envois', async () => {
    tables.membres = [SALARIE, INACTIF]
    await ouvrir()
    clic('Désactiver')
    clic('Désactiver')
    fireEvent.click(screen.getByTitle('Réactiver'))
    await waitFor(() => expect(envois).toHaveLength(3))
    expect(corps()).toEqual([
      { table: 'membres_btp', action: 'update', id: 'm-1', data: { actif: false } },
      { table: 'membres_btp', action: 'update', id: 'm-1', data: { actif: false } },
      { table: 'membres_btp', action: 'update', id: 'm-3', data: { actif: true } },
    ])
  })

  it('suppression : rien avant la confirmation ; refusée, la personne reste dans la liste', async () => {
    tables.membres = [SALARIE]
    ecriture = refuse
    await ouvrir()
    clic('Supprimer')
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }))
    expect(envois).toEqual([])
    clic('Supprimer')
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer' }).slice(-1)[0])
    expect(screen.queryByText('Confirmer la suppression')).toBeNull()
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Refus du serveur.', { id: 'btp-ecriture-membres_btp' }))
    expect(corps()).toEqual([{ table: 'membres_btp', action: 'delete', id: 'm-1' }])
    expect(lignes()).toHaveLength(1)
  })
})

describe('fiche d’un membre : calculs', () => {
  const ouvrirSalaire = async (pays: 'pt' | 'fr' = 'pt') => {
    const container = await ouvrir(pays)
    clic('+ Membre')
    clic(/Données financières/)
    return container
  }

  it('mode Auto : net, brut et coût horaire se suivent, la source commande', async () => {
    await ouvrirSalaire()
    expect(valeurs('Heures/semaine', 'Charges salariales (%)', 'Charges patronales (%)', ...SALAIRES)).toEqual(['40', '11', '24', '', '', '0'])
    saisir('Salaire BRUT (€)', '1200')
    expect(valeurs(...SALAIRES)).toEqual(['1068', '1200', '6.92'])
    saisir('Charges salariales (%)', '20')
    expect(valeurs(...SALAIRES)).toEqual(['960', '1200', '6.92'])
    saisir('Heures/semaine', '20')
    expect(valeurs(...SALAIRES)).toEqual(['960', '1200', '13.85'])
    saisir('Salaire NET (€)', '1000')
    expect(valeurs(...SALAIRES)).toEqual(['1000', '1250', '14.42'])
    saisir('Charges salariales (%)', '10')
    expect(valeurs(...SALAIRES)).toEqual(['1000', '1111', '12.82'])
    saisir('Coût horaire (€)', '10')
    expect(valeurs(...SALAIRES)).toEqual(['780', '867', '10'])
    saisir('Charges salariales (%)', '30')
    expect(valeurs(...SALAIRES)).toEqual(['780', '867', '10'])
    // Un champ vidé n'efface pas les deux autres ; des charges vides ou à zéro reviennent à 22 et 45 %.
    saisir('Salaire NET (€)', '')
    expect(valeurs(...SALAIRES)).toEqual(['', '867', '10'])
    saisir('Charges salariales (%)', '0')
    saisir('Charges patronales (%)', '0')
    saisir('Heures/semaine', '')
    expect(valeurs('Heures/semaine', 'Charges salariales (%)', 'Charges patronales (%)')).toEqual(['40', '22', '45'])
  })

  it('mode Manuel : chaque champ est libre, et le mode reste choisi pour la fiche suivante', async () => {
    const container = await ouvrirSalaire()
    clic('Manuel')
    saisir('Salaire BRUT (€)', '2000')
    saisir('Salaire NET (€)', '1000')
    saisir('Coût horaire (€)', '7')
    saisir('Heures/semaine', '30')
    saisir('Charges salariales (%)', '15')
    expect(valeurs('Heures/semaine', ...SALAIRES)).toEqual(['30', '1000', '2000', '7'])
    expect(alertes(container)).toEqual(['Incohérence : avec 15% de charges salariales, brut 2000€ devrait donner net ~1700€ (écart : 700€)'])
    clic('Annuler')
    clic('+ Membre')
    clic(/Données financières/)
    expect(screen.getByText(/^Mode manuel/)).toBeInTheDocument()
  })

  it('changer de type de compte : contrat et charges du gérant, puis retour à ceux d’un salarié', async () => {
    await ouvrirSalaire()
    saisir('Type de contrat', 'apprenti')
    saisir('Type de compte', 'secretaire')
    const releve = () => valeurs('Type de contrat', 'Charges salariales (%)', 'Charges patronales (%)')
    expect(releve()).toEqual(['apprenti', '11', '24'])
    saisir('Type de compte', 'gerant')
    expect(releve()).toEqual(['independant', '0', '24'])
    expect(champ('Type de contrat')).toBeDisabled()
    saisir('Type de compte', 'conducteur_travaux')
    expect(releve()).toEqual(['cdi', '11', '24'])
  })

  it('salaire minimum : les deux séries d’alertes, selon le pays de la société', async () => {
    const container = await ouvrirSalaire()
    saisir('Salaire BRUT (€)', '800')
    expect(alertes(container)).toEqual(['Salaire brut en dessous du salaire minimum PT 2025 (870€)'])
  })

  it('salaire minimum français, et net au moins égal au brut', async () => {
    const container = await ouvrirSalaire('fr')
    saisir('Salaire BRUT (€)', '1700')
    expect(alertes(container)).toEqual([
      'Salaire en dessous du SMIC brut 2025 (1 747€)', 'Coût horaire en dessous du SMIC horaire (11,52€)',
      'Salaire brut en dessous du SMIC 2025 (1 747€)', 'Taux horaire brut en dessous du SMIC horaire (11,88€)',
    ])
    clic('Manuel')
    saisir('Charges salariales (%)', '1')
    saisir('Salaire NET (€)', '1700')
    expect(alertes(container)[0]).toBe('Le net ne peut pas être supérieur ou égal au brut !')
  })

  it('décomposition et coût réel : taux du pays en Auto, taux de la fiche en Manuel', async () => {
    const container = await ouvrirSalaire()
    const encadres = () => [...container.querySelectorAll('.eq-finances .encadre-doux')].map(texte).filter(t => /^Décomposition|^Coût réel pour/.test(t ?? ''))
    expect(encadres()).toEqual(['Coût réel pour l\'entrepriseRenseignez un salaire pour voir les coûts'])
    saisir('Coût horaire (€)', '10')
    saisir('Panier repas/jour (€)', '9')
    saisir('Prime mensuelle (€)', '50')
    const auto = encadres()
    expect(auto).toMatchInlineSnapshot(`
      [
        "Décomposition salarialeLDA (Sociedade por Quotas)Net (ce qu'il reçoit)1542€+ Charges salariales (11%)+191€= Brut1733€+ Charges patronales (24%)+412€+ Assurance accidents travail (2.00%)+35€+ Prime mensuelle+50€= Coût total employeur2230€/mois",
        "Coût réel pour l'entrepriseCoût/heure (total) :12.87€Coût/jour :111.96€ dont indemnités :9€/jour dont BTP spécifique :35€/moisCoût mensuel :2426€Coût annuel :29 112€",
      ]
    `)
    clic('Manuel')
    saisir('Charges patronales (%)', '50')
    expect(encadres()).toMatchInlineSnapshot(`
      [
        "Décomposition salarialeLDA (Sociedade por Quotas)Net (ce qu'il reçoit)1542€+ Charges salariales (11%)+191€= Brut1733€+ Charges patronales (50%)+867€+ Assurance accidents travail (2.00%)+35€+ Prime mensuelle+50€= Coût total employeur2685€/mois",
        "Coût réel pour l'entrepriseCoût/heure (total) :15.49€Coût/jour :132.92€ dont indemnités :9€/jour dont BTP spécifique :35€/moisCoût mensuel :2880€Coût annuel :34 560€",
      ]
    `)
    // Sans net ni brut, le coût horaire seul donne encore un coût réel, sans décomposition.
    saisir('Salaire NET (€)', '')
    saisir('Salaire BRUT (€)', '')
    expect(encadres()).toMatchInlineSnapshot(`
      [
        "Coût réel pour l'entrepriseCoût/heure (total) :15.49€Coût/jour :132.92€ dont indemnités :9€/jour dont BTP spécifique :35€/moisCoût mensuel :2880€Coût annuel :34 560€",
      ]
    `)
  })
})

describe('listes', () => {
  beforeEach(() => { tables = { membres: [SALARIE, SANS_SALAIRE, INACTIF], equipes: [EQUIPE] } })

  it('coûts, contrat et équipe de chaque membre ; une fiche sans salaire compte 0 dans la moyenne', async () => {
    const container = await ouvrir()
    expect(lignes()).toMatchInlineSnapshot(`
      [
        [
          "Ana CostaPedreira Equipa Norte",
          "Chef de chantier",
          "CDI40h/sem",
          "12€",
          "9.01€",
          "84.58€",
          "9€ repas3.5€ trajet",
        ],
        [
          "Rui Lopes Equipa Norte",
          "Ouvrier",
          "CDI35h/sem",
          "25€",
          "0€",
          "0€",
          "—",
        ],
      ]
    `)
    expect([...container.querySelectorAll('.v5-kpi')].map(texte)).toMatchInlineSnapshot(`
      [
        "Actifs2",
        "Équipes1",
        "Coût moyen réel4.51€/h",
      ]
    `)
    expect(texte(container.querySelector('.eq-inactif'))).toBe('Zoé Pinto')
  })

  it('la même liste en portugais', async () => {
    etat.langue = 'pt'
    const container = await ouvrir()
    expect(lignes()).toMatchInlineSnapshot(`
      [
        [
          "Ana CostaPedreira Equipa Norte",
          "Encarregado",
          "CTI (sem termo)40 h/sem.",
          "12 €",
          "9.01 €",
          "84.58 €",
          "9 € refeição3.5 € deslocação",
        ],
        [
          "Rui Lopes Equipa Norte",
          "Operário",
          "CTI (sem termo)35 h/sem.",
          "25 €",
          "0 €",
          "0 €",
          "—",
        ],
      ]
    `)
    expect([...container.querySelectorAll('.v5-kpi')].map(texte)).toMatchInlineSnapshot(`
      [
        "Ativos2",
        "Equipas1",
        "Custo médio real4.51 €/h",
      ]
    `)
  })

  it('carte d’une équipe : membres cités par elle, inactifs compris, chef de chantier, coût chargé', async () => {
    tables.equipes = [EQUIPE, { id: 'e-2', nom: 'Equipa Sul', metier: 'VRD' }]
    const container = await ouvrir()
    clic('Équipes')
    // Ana Costa a « Equipa Sul » dans sa fiche : l'écran ne lit que la liste des membres de l'équipe.
    expect([...container.querySelectorAll('.v5-sg2 > .v5-card')].map(texte)).toMatchInlineSnapshot(`
      [
        "ENEquipa NorteAna Costa, chef — 3 personnesPeintureCoût/h : 94.63€Déployée",
        "ESEquipa SulVRDEn repos",
      ]
    `)
  })

  it('lecture ratée : écrans vides et message, comme une société sans personne', async () => {
    lecture = table => (table === 'settings' ? reponse({ settings: {} }) : reponse({}, 500))
    await ouvrir()
    expect(screen.getByText('Aucun collaborateur')).toBeInTheDocument()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('n\'ont pas pu être chargées'), { id: 'btp-chargement' })
    clic('Équipes')
    expect(screen.getByText('Aucune équipe')).toBeInTheDocument()
  })
})

describe('équipes : ce qui part au serveur', () => {
  beforeEach(() => { tables = { membres: [SALARIE, SANS_SALAIRE, INACTIF], equipes: [EQUIPE] } })
  const ouvrirEquipes = async () => { const container = await ouvrir(); clic('Équipes'); return container }
  const cocher = (nom: string) => fireEvent.click(within(screen.getByRole('dialog')).getByLabelText(new RegExp(nom)))

  it('création : nom, métier de la langue de l’écran, membres cochés ; coût de la sélection', async () => {
    await ouvrirEquipes()
    clic('+ Équipe')
    expect(screen.getByRole('button', { name: 'Créer' })).toBeDisabled()
    saisir('Nom de l\'équipe *', 'Equipa Oeste')
    saisir('Corps de métier', 'VRD')
    cocher('Ana Costa')
    cocher('Rui Lopes')
    expect(screen.getByText(/Total coût réel\/h/).textContent).toBe('Total coût réel/h : 51.13€')
    cocher('Ana Costa')
    // Un membre inactif n'est pas proposé.
    expect(within(screen.getByRole('dialog')).getAllByRole('checkbox')).toHaveLength(2)
    clic('Créer')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(envois).toEqual([{
      url: '/api/btp', methode: 'POST',
      corps: { table: 'equipes_btp', action: 'insert', data: { nom: 'Equipa Oeste', metier: 'VRD', chantier_id: null, membreIds: ['m-2'] } },
    }])
    clic('+ Équipe')
    expect(champ('Nom de l\'équipe *').value).toBe('')
  })

  it('modification : le chantier déjà rattaché et le membre inactif repartent avec elle', async () => {
    const container = await ouvrirEquipes()
    fireEvent.click(container.querySelector('.v5-sg2 > .v5-card')!)
    cocher('Rui Lopes')
    clic('Sauvegarder')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(corps()).toEqual([{
      table: 'equipes_btp', action: 'update', id: 'e-1',
      data: { nom: 'Equipa Norte', metier: 'Peinture', chantier_id: 'c-1', membreIds: ['m-1', 'm-3'] },
    }])
  })

  it('refus : fenêtre et saisie restent ; suppression confirmée : une requête', async () => {
    ecriture = refuse
    const container = await ouvrirEquipes()
    fireEvent.click(container.querySelector('.v5-sg2 > .v5-card')!)
    saisir('Nom de l\'équipe *', 'Equipa Leste')
    clic('Sauvegarder')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Refus du serveur.', { id: 'btp-ecriture-equipes_btp' }))
    expect(champ('Nom de l\'équipe *').value).toBe('Equipa Leste')
    clic('Annuler')
    ecriture = accepte
    clic('Supprimer')
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getAllByRole('button', { name: 'Supprimer' }).slice(-1)[0])
    await waitFor(() => expect(envois).toHaveLength(2))
    expect(corps()[1]).toEqual({ table: 'equipes_btp', action: 'delete', id: 'e-1' })
  })
})

describe('navigateur', () => {
  it('l’écran n’y range rien : ni fiche, ni salaire', async () => {
    tables = { membres: [SALARIE], equipes: [EQUIPE] }
    await ouvrir()
    clic('Modifier')
    clic('Sauvegarder')
    await waitFor(() => expect(envois).toHaveLength(1))
    expect(Object.keys(localStorage)).toEqual([])
  })
})
