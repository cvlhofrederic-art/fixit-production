/**
 * Écran Équipes du design final d'une société BTP (components/dashboard/final/equipes) : ce qu'il montre et ce qu'il
 * envoie, dans les deux langues. Les calculs et les hooks ont leurs essais (btp-equipes, useEquipesMembresBtp) ; les
 * fenêtres de documents, equipes-finales-documents.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, within } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase', () => ({ supabase: { auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: vi.fn() } } }))

import { toast } from 'sonner'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import { attendre, bouton, champ, cliquer, demarrerLeServeur, equipe, fenetre, ongletEquipes, ouvrir, personne, remplir, serveur } from '../helpers/equipes-btp'

const ANA = personne('m-ana', 'Ana', 'Costa', { type_compte: 'chef_chantier', role_perso: 'Telhados', equipe_id: 'e-norte', panier_repas_jour: 6, indemnite_trajet_jour: 5, prime_mensuelle: 100, telephone: '910000001' })
const RUI = personne('m-rui', 'Rui', 'Lopes', { role_perso: 'Pedreiro', salaire_net_mensuel: 2000, cout_horaire: 20 })
const EVA = personne('m-eva', 'Eva', 'Dias', { type_compte: 'conducteur_travaux', type_contrat: 'cdd', salaire_net_mensuel: null, cout_horaire: null, heures_hebdo: 35 })
const LEO = personne('m-leo', 'Léo', 'Reis', { role_perso: 'Pintor', actif: false, equipe_id: 'e-norte' })
const NORTE = equipe('e-norte', 'Equipa Norte · Telhados', ['m-rui'], { metier: 'Maçonnerie', chantier_id: 'c-1' })
const SUL = equipe('e-sul', 'Equipa Sul')

const cartes = () => [...document.querySelectorAll('.eq-c')].map((carte) => ({
  nom: carte.querySelector('h3')?.textContent, metier: carte.querySelector('.eq-top .cap')?.textContent, etat: carte.querySelector('.st')?.textContent,
  faits: [...carte.querySelectorAll('dl > div')].map((fait) => propre(`${fait.querySelector('dt')?.textContent} ${fait.querySelector('dd')?.textContent}`)),
  membres: propre(carte.querySelector('.members')?.textContent),
}))
const erreur = () => screen.queryByRole('alert')?.textContent
const ligneDe = (nom: string) => screen.getAllByRole('row').find((ligne) => ligne.textContent?.includes(nom))!

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  demarrerLeServeur()
  Object.assign(serveur, { membres: [ANA, RUI, EVA, LEO], equipes: [NORTE, SUL] })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('ce que montre l’écran', () => {
  it('en portugais : les personnes actives, leurs coûts, puis les inactives', async () => {
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Equipas e colaboradores')
    expect(lignesDuTableau()).toEqual([
      ['ACAna CostaTelhados · Equipa Norte · Telhados', 'Encarregado', 'CTI (sem termo)40 h/sem.', '10,00 €', '8,75 €', '81,00 €', '6 €/dia5 €/dia100 €/mês', 'Documentossem documentos'],
      ['RLRui LopesPedreiro · Equipa Norte · Telhados', 'Operário', 'CTI (sem termo)40 h/sem.', '20,00 €', '16,33 €', '130,64 €', '—', 'Documentossem documentos'],
      ['EDEva Dias', 'Diretor de obra', 'CTC (a termo)35 h/sem.', '25,00 €', '—', '—', '—', 'Documentossem documentos'],
    ])
    expect([...container.querySelectorAll('.cb-ina li')].map((li) => propre(li.textContent))).toEqual(['LRLéo ReisOperário · PintorReativar'])
    expect(indicateurs(container)).toEqual([
      'Colaboradores ativos 3 1 encarregado, 1 operário', 'Equipas 2 1 pessoa sem equipa',
      'Custo médio real 12,54 €/h com encargos, em 2 de 3 pessoas', 'Documentos por consultar 0 para 0 colaboradores',
    ])
  })

  it('en français : les mêmes chiffres, les mots français', async () => {
    const { container } = await ouvrir('fr')
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Équipes et collaborateurs')
    expect(lignesDuTableau()[0]).toEqual([
      'ACAna CostaTelhados · Equipa Norte · Telhados', "Chef d'équipe", 'CDI40 h/sem.', '10,00 €', '8,75 €', '81,00 €', '6 €/j5 €/j100 €/mois', 'Documentsaucun document',
    ])
    expect(indicateurs(container)).toEqual([
      "Collaborateurs actifs 3 1 chef d'équipe, 1 ouvrier", 'Équipes 2 1 personne sans équipe',
      'Coût moyen réel 12,54 €/h charges comprises, sur 2 personnes sur 3', 'Documents à consulter 0 0 collaborateur concerné',
    ])
  })

  it('les mini graphiques : une pastille par personne dans la couleur de son rôle, une barre par équipe et par coût connu', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrir()
    const [actifs, equipes, cout] = container.querySelectorAll('.kpi')
    expect(bulles(actifs)).toEqual([['c-a', 'Ana Costa · Encarregado'], ['c-y', 'Rui Lopes · Operário'], ['c-b', 'Eva Dias · Diretor de obra']])
    expect(bulles(equipes).map(([, texte]) => texte)).toEqual(['Equipa Norte · Telhados · 2 membros', 'Equipa Sul · 0 membros'])
    expect(bulles(cout).map(([, texte]) => texte)).toEqual(['Rui Lopes · 16,33 €/h', 'Ana Costa · 8,75 €/h'])
  })

  it('onglet Équipes : les actifs rattachés par leur fiche ou par l’équipe, leur chef, leur coût', async () => {
    await ouvrir()
    await ongletEquipes()
    expect(cartes()).toEqual([
      { nom: 'Equipa Norte · Telhados', metier: 'Alvenaria', etat: 'Operacional', faits: ['Encarregado Ana Costa', 'Membros 2', 'Custo/h 37,20 €'], membres: 'ACAna CostaRLRui Lopes' },
      { nom: 'Equipa Sul', metier: 'Sem especialidade', etat: 'Em repouso', faits: ['Encarregado —', 'Membros 0', 'Custo/h 0,00 €'], membres: 'Sem membros' },
    ])
  })

  it('une équipe sans chef d’équipe n’en invente pas un', async () => {
    serveur.equipes = [equipe('e-1', 'Equipa Um', ['m-rui', 'm-eva'])]
    await ouvrir('fr')
    await ongletEquipes()
    expect(cartes()[0].faits).toEqual(["Chef d'équipe —", 'Membres 2', 'Coût/h 55,80 €'])
  })

  it('compte vide : ce qui viendra, et de quoi commencer', async () => {
    Object.assign(serveur, { membres: [], equipes: [] })
    const { container } = await ouvrir('fr')
    expect(container.querySelector('.empty')).toHaveTextContent('Aucun collaborateurAjoutez les membres de votre entreprise avec leurs coûtsAjouter')
    expect(indicateurs(container).slice(0, 3)).toEqual(["Collaborateurs actifs 0 0 chef d'équipe, 0 ouvrier", 'Équipes 0', 'Coût moyen réel — aucun salaire renseigné'])
    await cliquer('Ajouter')
    expect(fenetre()).toHaveTextContent('Nouveau membre')
    await cliquer('Fermer')
    await ongletEquipes()
    expect(container.querySelector('.am-vazio')).toHaveTextContent('Aucune équipeCréez des équipes et affectez-les à vos chantiersCréer une équipe')
    await cliquer('Créer une équipe')
    expect(fenetre()).toHaveTextContent("Ajoutez des collaborateurs d'abord.")
  })

  it('tout le monde désactivé : la liste vide le dit, sans parler d’un premier membre', async () => {
    Object.assign(serveur, { membres: [LEO], equipes: [] })
    const { container } = await ouvrir()
    expect(container.querySelector('.card.list')).toHaveTextContent('Sem colaboradores ativos.')
    expect(screen.queryByRole('button', { name: 'Adicionar' })).toBeNull()
  })

  it('aucun mot d’une langue dans l’autre', async () => {
    const { container, unmount } = await ouvrir('pt')
    const enPortugais = new Set(paroles(container))
    unmount()
    const commun = paroles((await ouvrir('fr')).container).filter((texte) => enPortugais.has(texte))
    expect([...new Set(commun)].sort((a, b) => a.localeCompare(b))).toEqual([
      'AC', 'Ana Costa', 'ED', 'Eva Dias', 'h/sem.', 'Léo Reis', 'LR', 'Pedreiro · Equipa Norte · Telhados', 'RL', 'Rubrica', 'Rui Lopes', 'Telhados · Equipa Norte · Telhados',
    ])
  })
})

describe('listes incomplètes, fermées ou abîmées', () => {
  it('compte en lecture : rien de personnel, aucun bouton, aucun document demandé', async () => {
    const { container } = await ouvrir('fr', { droits: ferme({ modules: ['equipes'] }) })
    expect(container.querySelector('.page-head')).toHaveTextContent('Lecture seule')
    expect(indicateurs(container)).toEqual(['Collaborateurs actifs', 'Équipes', 'Coût moyen réel', 'Documents à consulter'].map((nom) => `${nom} — Pas d'accès`))
    expect(container).not.toHaveTextContent(/Costa|Lopes|€/)
    expect(within(container).queryAllByRole('button')).toEqual([])
    await ongletEquipes()
    expect(cartes()).toEqual([])
    expect(within(container).queryAllByRole('button')).toEqual([])
    expect(serveur.demandes).toEqual([])
  })

  it('personnes non lues : ni zéro ni liste vide, et les équipes ne disent ni membres ni coût', async () => {
    serveur.enPanne.add('membres')
    const { container } = await ouvrir()
    expect(indicateurs(container)).toEqual(['Colaboradores ativos — Não carregado', 'Equipas 2', 'Custo médio real — Não carregado', 'Documentos por consultar — Não carregado'])
    expect([...container.querySelectorAll('.vazio')].map((p) => p.textContent)).toEqual(['Não carregado', 'Não carregado'])
    await ongletEquipes()
    expect(cartes()[0]).toEqual({ nom: 'Equipa Norte · Telhados', metier: 'Alvenaria', etat: undefined, faits: ['Encarregado —', 'Membros —', 'Custo/h —'], membres: 'Não carregado' })
  })

  it('équipes non lues : le reste de l’écran reste juste', async () => {
    serveur.enPanne.add('equipes')
    const { container } = await ouvrir('fr')
    expect(indicateurs(container)[1]).toBe('Équipes — Non chargé')
    expect(indicateurs(container)[0]).toContain('actifs 3')
    await ongletEquipes()
    expect(container.querySelector('.eq-g')).toHaveTextContent('Non chargé')
    expect(container.querySelector('.am-vazio')).toBeNull()
  })

  it('liste coupée par le serveur : les personnes lues se montrent, aucun total', async () => {
    serveur.plafonds = { membres: 3 }
    const { container } = await ouvrir('fr')
    expect(lignesDuTableau()).toHaveLength(3)
    expect(container.querySelector('.card.list')).toHaveTextContent('Liste incomplète')
    expect(indicateurs(container)[0]).toBe('Collaborateurs actifs — Liste incomplète')
    expect(indicateurs(container)[2]).toBe('Coût moyen réel — Liste incomplète')
  })

  it('liste des équipes coupée par le serveur : aucun nombre d’équipes', async () => {
    serveur.plafonds = { equipes: 2 }
    const { container } = await ouvrir('fr')
    expect(indicateurs(container)[1]).toBe('Équipes — Liste incomplète')
  })

  it('fiches abîmées : l’écran s’affiche quand même', async () => {
    serveur.membres = [
      personne('m-x', 'Zé', 'Vaz', { prenom: null, nom: 42, type_compte: 'autre', role_perso: 7, heures_hebdo: null, cout_horaire: 'abc', email: null }),
      personne('m-y', '', '', { salaire_net_mensuel: null }),
    ]
    serveur.equipes = [equipe('e-x', 'Sul', [], { nom: null, metier: 12, membreIds: 'm-x' }), equipe('e-y', 'Oeste', ['m-x']), equipe('e-z', 'Este', [], { nom: 7 })]
    await ouvrir()
    expect(lignesDuTableau().map((ligne) => ligne.slice(0, 4))).toEqual([
      ['442 7 · Oeste'.replace(' ', ''), 'Operário', 'CTI (sem termo)35 h/sem.', '25,00 €'], ['SNSem nome', 'Operário', 'CTI (sem termo)40 h/sem.', '10,00 €'],
    ])
    await ongletEquipes()
    expect(cartes().map(({ nom }) => nom)).toEqual(['Equipa sem nome', 'Oeste', '7'])
    await cliquer(document.querySelector<HTMLElement>('.eq-c')!)
    expect(champ(/^Nome da equipa/)).toHaveValue('')
  })
})

describe('fiche d’une personne', () => {
  it('nouvelle : les propositions du pays, puis ce qui part au serveur', async () => {
    await ouvrir()
    await cliquer('Novo membro')
    expect(champ('Horas/semana')).toHaveValue(40)
    expect(champ('Encargos patronais (%)')).toHaveValue(24)
    expect(fenetre()).toHaveTextContent('Preencha o salário para ver os custos.')
    remplir(/^Primeiro nome/, 'Íris')
    remplir(/^Apelido/, 'Melo')
    remplir('Equipa', 'e-sul')
    remplir('E-mail', 'iris@exemplo.example')
    remplir('Subsídio de refeição/dia', '7.5')
    await cliquer('Guardar')
    expect(serveur.envois).toEqual([{ table: 'membres_btp', action: 'insert', data: expect.objectContaining({ prenom: 'Íris', nom: 'Melo', equipe_id: 'e-sul', email: 'iris@exemplo.example', panier_repas_jour: 7.5, type_compte: 'ouvrier', actif: true }) }])
    expect(fenetre()).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Membro Íris Melo criado')
    expect(lignesDuTableau()).toHaveLength(4)
  })

  it('une société en France propose 35 heures et ses contrats', async () => {
    await ouvrir('fr', {}, { language: 'fr', legal_form: 'sarl' })
    await cliquer('Nouveau membre')
    expect(champ('Heures/semaine')).toHaveValue(35)
    expect(within(champ('Contrat')).getAllByRole('option').map((option) => option.textContent)).toEqual(['CDI', 'CDD', 'Travail intérimaire', 'Apprenti'])
  })

  it('mode Auto : le salaire net donne le brut, le dit, et chiffre le coût ; Manuel ne touche qu’au champ saisi', async () => {
    await ouvrir('fr')
    await cliquer('Nouveau membre')
    remplir('Salaire net (€)', '890')
    expect(champ('Salaire net (€) · source')).toHaveValue(890)
    expect(champ('Salaire brut (€)')).toHaveValue(1000)
    const lignes = [...document.querySelectorAll('.cb-dec-l > div')].map((ligne) => propre(`${ligne.querySelector('span')?.textContent} ${ligne.querySelector('b')?.textContent}`))
    expect(lignes[0]).toMatch(/^Forme de la société ./)
    expect(lignes.slice(1, 4)).toEqual(["Net (ce qu'il reçoit) 890 €", 'Charges salariales (11 %) 110 €', 'Salaire brut 1 000 €'])
    expect(lignes[lignes.length - 1]).toMatch(/^Coût mensuel pour la société 1 2\d\d(,\d+)? €$/)
    expect([...document.querySelectorAll('.cb-real .l')].map((nom) => nom.textContent)).toEqual(['par heure', 'par jour', 'par mois', 'par an'])
    await cliquer('Manuel')
    remplir('Salaire net (€)', '500')
    expect(champ('Salaire brut (€)')).toHaveValue(1000)
    expect(fenetre()).toHaveTextContent('Manuel : les trois montants sont indépendants.')
  })

  it('décomposition : taux exact, prime du mois, indemnités du jour comptées à part, et salaire minimum', async () => {
    await ouvrir()
    await cliquer('Novo membro')
    remplir('Salário líquido (€)', '500')
    expect(fenetre()).toHaveTextContent(/Encargos patronais \(23,75\s%\)/)
    const lignes = () => propre(document.querySelector('.cb-dec-l')?.textContent)
    expect(lignes()).not.toContain('Prémio mensal')
    const dont = () => propre(document.querySelector('.cb-real + .cap')?.textContent)
    expect(dont()).not.toContain('subsídios')
    remplir('Prémio mensal', '80')
    remplir('Deslocação/dia', '5')
    expect(lignes()).toContain('Prémio mensal80 €')
    expect(dont()).toMatch(/^Dos quais subsídios: 5 €\/dia · encargos específicos da construção: /)
    expect(document.querySelectorAll('.cb-dec-l + .jn-nt')).toHaveLength(1)
  })

  it('en français, saisie manuelle où le net dépasse le brut : la fiche le dit', async () => {
    await ouvrir('fr')
    await cliquer('Nouveau membre')
    await cliquer('Manuel')
    remplir('Salaire net (€)', '3000')
    remplir('Salaire brut (€)', '2500')
    expect(fenetre()).toHaveTextContent('Le net ne peut pas être supérieur ou égal au brut !')
  })

  it('coût horaire saisi : le brut suit et il devient la source ; heures changées : le brut reste, le coût horaire suit', async () => {
    await ouvrir()
    await cliquer('Novo membro')
    remplir(/^Custo horário/, '10')
    expect(champ(/^Custo horário \(€\) · fonte/)).toHaveValue(10)
    const brut = () => Number((champ(/^Salário bruto/) as HTMLInputElement).value)
    const a40h = brut()
    expect(Math.abs(a40h - 10 * 40 * 52 / 12)).toBeLessThan(2)
    remplir('Horas/semana', '20')
    expect(champ('Horas/semana')).toHaveValue(20)
    expect(brut()).toBe(a40h)
    expect(champ(/^Custo horário/)).toHaveValue(20)
  })

  it('un nouveau membre créé depuis un brouillon laisse une fiche vierge au suivant', async () => {
    await ouvrir()
    await cliquer('Novo membro')
    remplir(/^Primeiro nome/, 'Íris')
    remplir(/^Apelido/, 'Melo')
    await cliquer('Fechar')
    await cliquer('Novo membro')
    expect(champ(/^Primeiro nome/)).toHaveValue('Íris')
    await cliquer('Guardar')
    await cliquer('Novo membro')
    expect(champ(/^Primeiro nome/)).toHaveValue('')
  })

  it('gérant : contrat verrouillé, statut déduit de la part du capital en France', async () => {
    await ouvrir('fr', {}, { language: 'fr', legal_form: 'sarl' })
    await cliquer('Nouveau membre')
    remplir('Type de compte', 'gerant')
    expect(champ('Contrat')).toBeDisabled()
    expect(champ('Contrat')).toHaveDisplayValue('Indépendant / TNS')
    const statut = () => propre(document.querySelector('.cb-est .jn-cx')?.textContent)
    const majoritaire = statut()
    remplir('% du capital détenu', '30')
    expect(statut()).not.toBe(majoritaire)
    remplir('% du capital détenu', '250')
    expect(champ('% du capital détenu')).toHaveValue(100)
    expect(statut()).toBe(majoritaire)
  })

  it('champ vide : rien ne part, le champ à remplir est marqué', async () => {
    await ouvrir()
    await cliquer('Novo membro')
    await cliquer('Guardar')
    expect(erreur()).toBe('Indique o primeiro nome.')
    expect(champ(/^Primeiro nome/)).toHaveAttribute('aria-invalid', 'true')
    remplir(/^Primeiro nome/, 'Íris')
    expect(erreur()).toBeUndefined()
    await cliquer('Guardar')
    expect(erreur()).toBe('Indique o apelido.')
    expect(serveur.envois).toEqual([])
  })

  it('modification refusée : la fenêtre et la saisie restent ; un second essai suffit', async () => {
    await ouvrir('fr')
    fireEvent.click(ligneDe('Ana'))
    remplir('Téléphone', '920000000')
    serveur.refus = { status: 500, error: 'Indisponible.' }
    await cliquer('Enregistrer')
    expect(erreur()).toBe("Rien n'a été enregistré. Votre saisie est toujours là : réessayez.")
    expect(champ('Téléphone')).toHaveValue('920000000')
    serveur.refus = undefined
    await cliquer('Enregistrer')
    expect(fenetre()).toBeNull()
    expect(serveur.envois[1]).toMatchObject({ action: 'update', id: 'm-ana', data: { telephone: '920000000', equipe_id: 'e-norte' } })
    expect(toast.success).toHaveBeenCalledWith('Fiche de Ana Costa enregistrée')
  })

  it('pendant l’envoi : une seule demande, et la fenêtre ne se ferme pas', async () => {
    let finir = () => {}
    serveur.attente = new Promise((ok) => { finir = ok })
    await ouvrir()
    fireEvent.click(ligneDe('Ana'))
    await cliquer('Guardar')
    expect(bouton('Guardar')).toBeDisabled()
    expect(bouton('Desativar')).toBeDisabled()
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.submit(fenetre()!)
    await attendre()
    expect(fenetre()).not.toBeNull()
    expect(serveur.envois).toHaveLength(1)
    await act(async () => { finir() })
    await attendre()
    expect(fenetre()).toBeNull()
  })

  it('fermée sans enregistrer, une fiche rend sa saisie ; celle d’une autre personne n’en sait rien', async () => {
    await ouvrir()
    fireEvent.click(ligneDe('Ana'))
    remplir('Telefone', '930000000')
    fireEvent.keyDown(window, { key: 'Escape' })
    fireEvent.click(ligneDe('Rui'))
    expect(champ('Telefone')).toHaveValue('')
    await cliquer('Fechar')
    fireEvent.click(ligneDe('Ana'))
    expect(champ('Telefone')).toHaveValue('930000000')
    expect(serveur.envois).toEqual([])
  })

  it('refermée sans y toucher, une fiche ne cache pas ce qu’un collègue a changé ensuite', async () => {
    await ouvrir()
    fireEvent.click(ligneDe('Ana'))
    await cliquer('Fechar')
    serveur.membres = [{ ...ANA, telephone: '950000000' }, RUI, EVA, LEO]
    await cliquer('Reativar Léo Reis')
    fireEvent.click(ligneDe('Ana'))
    expect(champ('Telefone')).toHaveValue('950000000')
  })

  it('une équipe qui cite la personne sans sa fiche se lit sous le champ Équipe', async () => {
    await ouvrir('fr')
    fireEvent.click(ligneDe('Rui'))
    expect(champ('Équipe')).toHaveValue('')
    expect(champ('Équipe')).toHaveAccessibleDescription("Aussi dans la fiche de l'équipe : Equipa Norte · Telhados")
    await cliquer('Fermer')
    fireEvent.click(ligneDe('Ana'))
    expect(champ('Équipe')).not.toHaveAccessibleDescription()
    // Sa fiche seule la rattache : en choisir une autre n'invente pas une équipe qui la cite.
    remplir('Équipe', 'e-sul')
    expect(champ('Équipe')).not.toHaveAccessibleDescription()
  })

  it.each([
    ['supprimée depuis', 'e-disparue', undefined, 'Équipe supprimée'],
    ['dont la liste n’a pas été lue', 'e-norte', 'equipes', 'Équipe non chargée'],
    ['dont la liste est coupée', 'e-disparue', 'plafond', 'Équipe non chargée'],
  ])('équipe %s : le champ ne dit pas « Sans équipe » à sa place', async (_cas, equipeId, manque, nom) => {
    serveur.membres = [{ ...ANA, equipe_id: equipeId }]
    if (manque === 'equipes') serveur.enPanne.add('equipes')
    if (manque === 'plafond') serveur.plafonds = { equipes: 2 }
    await ouvrir('fr')
    fireEvent.click(ligneDe('Ana'))
    expect(champ('Équipe')).toHaveValue(equipeId)
    expect(champ('Équipe')).toHaveDisplayValue(nom)
  })

  it('désactiver, puis réactiver', async () => {
    await ouvrir()
    fireEvent.click(ligneDe('Rui'))
    await cliquer('Desativar')
    expect(fenetre()).toBeNull()
    expect(document.querySelector('.cb-ina')).toHaveTextContent('Rui Lopes')
    await cliquer('Reativar Rui Lopes')
    expect(document.querySelector('.cb-ina')).not.toHaveTextContent('Rui Lopes')
    expect(serveur.envois.map(({ id, data }) => [id, data])).toEqual([['m-rui', { actif: false }], ['m-rui', { actif: true }]])
    expect(vi.mocked(toast.success).mock.calls.map(([message]) => message)).toEqual(['Rui Lopes desativado', 'Rui Lopes reativado'])
  })

  it('pendant la désactivation : ni enregistrement, ni suppression', async () => {
    let finir = () => {}
    serveur.attente = new Promise((ok) => { finir = ok })
    await ouvrir('fr')
    fireEvent.click(ligneDe('Rui'))
    await cliquer('Désactiver')
    for (const nom of ['Enregistrer', 'Désactiver', 'Supprimer']) expect(bouton(nom)).toBeDisabled()
    await act(async () => { finir() })
    await attendre()
    expect(fenetre()).toBeNull()
    expect(serveur.envois).toHaveLength(1)
  })

  it('autre fiche ouverte pendant la désactivation : elle reste, et l’enregistrer modifie sa personne au lieu d’en créer une seconde', async () => {
    let finir = () => {}
    await ouvrir()
    fireEvent.click(ligneDe('Rui'))
    serveur.attente = new Promise((ok) => { finir = ok })
    await cliquer('Desativar')
    await cliquer('Fechar')
    fireEvent.click(ligneDe('Ana'))
    remplir('Telefone', '960000000')
    await act(async () => { finir() })
    await attendre()
    expect(fenetre()).toHaveTextContent('Ficha de Ana Costa')
    await cliquer('Guardar')
    expect(serveur.envois[1]).toMatchObject({ action: 'update', id: 'm-ana', data: { telephone: '960000000' } })
  })

  it('désactivée avec une saisie pas enregistrée : la saisie revient après la réactivation', async () => {
    await ouvrir()
    fireEvent.click(ligneDe('Rui'))
    remplir('Telefone', '970000000')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Membro ativo' }))
    await cliquer('Desativar')
    expect(serveur.envois).toEqual([{ table: 'membres_btp', action: 'update', id: 'm-rui', data: { actif: false } }])
    await cliquer('Reativar Rui Lopes')
    fireEvent.click(ligneDe('Rui'))
    expect(champ('Telefone')).toHaveValue('970000000')
    expect(screen.getByRole('checkbox', { name: 'Membro ativo' })).toBeChecked()
  })

  it('désactivation refusée : la fiche reste ouverte et la personne active', async () => {
    await ouvrir()
    fireEvent.click(ligneDe('Rui'))
    serveur.refus = { status: 500, error: 'Indisponível.' }
    await cliquer('Desativar')
    expect(fenetre()).toHaveTextContent('Ficha de Rui Lopes')
    expect(bouton('Desativar')).toBeEnabled()
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('suppression : à confirmer, et un refus se lit dans la fenêtre', async () => {
    await ouvrir('fr')
    fireEvent.click(ligneDe('Rui'))
    await cliquer('Supprimer')
    expect(propre(fenetre()?.querySelector('.dlg-p')?.textContent)).toBe('La fiche de Rui Lopes va être supprimée. Les heures déjà pointées passent au coût par défaut. Cette action est irréversible.')
    expect(serveur.envois).toEqual([])
    serveur.refus = { status: 409, error: 'Refusé.' }
    await cliquer('Supprimer')
    expect(erreur()).toBe("Rien n'a été supprimé.")
    serveur.refus = undefined
    await cliquer('Supprimer')
    expect(fenetre()).toBeNull()
    expect(serveur.envois[1]).toEqual({ table: 'membres_btp', action: 'delete', id: 'm-rui' })
    expect(lignesDuTableau()).toHaveLength(2)
  })
})

describe('fiche d’une équipe', () => {
  const ouvrirLaCarte = async (rang = 0) => {
    await ongletEquipes()
    await cliquer(document.querySelectorAll<HTMLElement>('.eq-c')[rang])
  }
  const cases = () => within(screen.getByRole('group')).getAllByRole<HTMLInputElement>('checkbox').map((c) => [propre(c.closest('label')?.textContent), c.checked, c.disabled])

  it('montre les personnes actives ; celle rattachée par sa fiche ne se retire pas ici', async () => {
    await ouvrir()
    await ouvrirLaCarte()
    expect(cases()).toEqual([['ACAna CostaEncarregado12,40 €/h', true, true], ['RLRui LopesPedreiro24,80 €/h', true, false], ['EDEva DiasDiretor de obra31,00 €/h', false, false]])
    expect(fenetre()).toHaveTextContent('Caixa cinzenta: a equipa desta pessoa muda-se na sua ficha.')
    expect(propre(document.querySelector('.eq-cr')?.textContent)).toBe('Custo da equipa por hora37,20 €Membros2')
    fireEvent.click(screen.getByRole('checkbox', { name: /Eva/ }))
    expect(propre(document.querySelector('.eq-cr')?.textContent)).toBe('Custo da equipa por hora68,20 €Membros3')
  })

  it('modification : le nom, le métier et les personnes partent, le chantier ne change pas', async () => {
    await ouvrir('fr')
    await ouvrirLaCarte()
    expect(champ('Spécialité')).toHaveValue('Maçonnerie')
    remplir(/^Nom de l'équipe/, 'Équipe Est')
    fireEvent.click(screen.getByRole('checkbox', { name: /Rui/ }))
    await cliquer('Enregistrer')
    expect(serveur.envois).toEqual([{ table: 'equipes_btp', action: 'update', id: 'e-norte', data: expect.objectContaining({ nom: 'Équipe Est', chantier_id: 'c-1', membreIds: [] }) }])
    expect(toast.success).toHaveBeenCalledWith('Équipe « Équipe Est » enregistrée')
    expect(cartes()[0].membres).toBe('ACAna Costa')
  })

  it('création : un nom suffit, sans chef d’équipe', async () => {
    await ouvrir()
    await ongletEquipes()
    await cliquer('Nova equipa')
    await cliquer('Criar equipa')
    expect(erreur()).toBe('Indique o nome da equipa.')
    remplir(/^Nome da equipa/, 'Equipa Este')
    fireEvent.click(screen.getByRole('checkbox', { name: /Rui/ }))
    await cliquer('Criar equipa')
    expect(serveur.envois).toEqual([{ table: 'equipes_btp', action: 'insert', data: expect.objectContaining({ nom: 'Equipa Este', membreIds: ['m-rui'] }) }])
    expect(cartes()).toHaveLength(3)
  })

  it('une personne supprimée entre-temps ne repart pas avec l’équipe', async () => {
    serveur.equipes = [equipe('e-norte', 'Equipa Norte', ['m-rui', 'm-partie', 'm-leo'])]
    await ouvrir()
    await ouvrirLaCarte()
    await cliquer('Guardar')
    expect(serveur.envois[0].data?.membreIds).toEqual(['m-rui', 'm-leo'])
  })

  it.each([
    ['fr', 'Alvenaria', 'Maçonnerie', 17], ['pt', 'Maçonnerie', 'Alvenaria', 17],
    ['fr', 'Poços e furos', 'Poços e furos', 18], ['pt', 'Metalurgia / Ferraria', 'Estruturas metálicas / Ferro forjado', 17],
  ] as const)('en %s, le métier « %s » se lit « %s », une seule fois dans la liste, et repart tel quel', async (langue, metier, lu, choix) => {
    serveur.equipes = [equipe('e-1', 'Equipa Um', [], { metier })]
    await ouvrir(langue)
    await ouvrirLaCarte()
    expect(cartes()[0].metier).toBe(lu)
    const liste = champ(langue === 'fr' ? 'Spécialité' : 'Especialidade')
    expect(liste).toHaveValue(metier)
    expect(liste).toHaveDisplayValue(lu)
    expect(new Set(within(liste).getAllByRole('option').map((option) => option.textContent)).size).toBe(choix)
    expect(within(liste).getAllByRole('option')).toHaveLength(choix)
    await cliquer(langue === 'fr' ? 'Enregistrer' : 'Guardar')
    expect(serveur.envois[0].data?.metier).toBe(metier)
  })

  it('refermée sans y toucher, elle ne cache pas ce qu’un collègue a changé ensuite ; modifiée, elle rend la saisie', async () => {
    await ouvrir()
    await ouvrirLaCarte(1)
    await cliquer('Fechar')
    serveur.equipes = [NORTE, equipe('e-sul', 'Equipa Sul', ['m-eva'])]
    await ouvrirLaCarte(0)
    await cliquer('Guardar')
    await ouvrirLaCarte(1)
    expect(screen.getByRole('checkbox', { name: /Eva/ })).toBeChecked()
    fireEvent.click(screen.getByRole('checkbox', { name: /Rui/ }))
    await cliquer('Fechar')
    await ouvrirLaCarte(1)
    expect(screen.getByRole('checkbox', { name: /Rui/ })).toBeChecked()
  })

  it('liste des personnes coupée par le serveur : ni coût ni nombre de membres, et les absents restent dans l’équipe', async () => {
    serveur.plafonds = { membres: 4 }
    serveur.equipes = [equipe('e-1', 'Equipa Um', ['m-rui', 'm-au-dela'])]
    await ouvrir('fr')
    await ouvrirLaCarte()
    expect(document.querySelector('.eq-cr')).toBeNull()
    expect(fenetre()).toHaveTextContent('Liste incomplète')
    await cliquer('Enregistrer')
    expect(serveur.envois[0].data?.membreIds).toEqual(['m-rui', 'm-au-dela'])
  })

  it('au clavier : Entrée sur la carte ouvre sa fiche', async () => {
    await ouvrir()
    await ongletEquipes()
    const carte = document.querySelector<HTMLElement>('.eq-c')!
    carte.focus()
    expect(document.activeElement).toBe(carte)
    fireEvent.keyDown(carte, { key: 'Enter' })
    expect(fenetre()).toHaveTextContent('Editar equipa')
  })

  it('suppression : à confirmer', async () => {
    await ouvrir()
    await ouvrirLaCarte(1)
    await cliquer('Eliminar')
    expect(fenetre()).toHaveTextContent('Equipa Sul vai ser eliminada. Os seus membros mantêm a sua ficha.')
    await cliquer('Eliminar')
    expect(serveur.envois).toEqual([{ table: 'equipes_btp', action: 'delete', id: 'e-sul' }])
    expect(cartes()).toHaveLength(1)
  })
})

describe('« Nouvelle équipe » de la recherche rapide', () => {
  it('ouvre l’onglet Équipes et une fiche vierge, une seule fois', async () => {
    const creationServie = vi.fn()
    const { revoir } = await ouvrir('pt', { creationServie })
    revoir({ creationDemandee: true })
    await attendre()
    expect(screen.getByRole('tab', { name: 'Equipas' })).toHaveAttribute('aria-selected', 'true')
    expect(fenetre()).toHaveTextContent('Nova equipa')
    expect(creationServie).toHaveBeenCalledTimes(1)
    revoir({ creationDemandee: false })
    await attendre()
    expect(fenetre()).not.toBeNull()
    // Demandée de nouveau après une fermeture : la saisie commencée n'est pas perdue.
    remplir(/^Nome da equipa/, 'Equipa Oeste')
    await cliquer('Fechar')
    revoir({ creationDemandee: true })
    await attendre()
    expect(champ(/^Nome da equipa/)).toHaveValue('Equipa Oeste')
  })

  it('demandée avant la lecture des listes : la fiche attend les personnes à cocher', async () => {
    let finir = () => {}
    serveur.attenteLecture = new Promise((ok) => { finir = ok })
    await ouvrir('pt', { creationDemandee: true })
    expect(fenetre()).toBeNull()
    await act(async () => { finir() })
    await attendre()
    expect(within(fenetre()!).getAllByRole('checkbox')).toHaveLength(3)
  })

  it('une fenêtre déjà ouverte reste, avec sa saisie', async () => {
    const creationServie = vi.fn()
    const { revoir } = await ouvrir('pt', { creationServie })
    fireEvent.click(ligneDe('Ana'))
    remplir('Telefone', '940000000')
    revoir({ creationDemandee: true })
    await attendre()
    expect(champ('Telefone')).toHaveValue('940000000')
    expect(creationServie).toHaveBeenCalledTimes(1)
  })

  it('un compte en lecture n’ouvre rien, mais la demande est prise', async () => {
    const creationServie = vi.fn()
    await ouvrir('pt', { creationDemandee: true, creationServie, droits: ferme({ modules: ['equipes'] }) })
    expect(fenetre()).toBeNull()
    expect(creationServie).toHaveBeenCalledTimes(1)
  })
})
