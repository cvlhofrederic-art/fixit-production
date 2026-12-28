/**
 * Écran Comptes utilisateurs du design final d'une société BTP (components/dashboard/final/comptes) : ce qu'il montre,
 * les gestes que chaque compte peut faire, et ce qu'il envoie, dans les deux langues.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn(), info: vi.fn() } }))
vi.mock('@/lib/supabase', async () => {
  const { lireLaSession } = await import('../helpers/comptes-btp')
  return { supabase: { auth: { getSession: lireLaSession, onAuthStateChange: vi.fn() } } }
})

import { toast } from 'sonner'
import ComptesFinal from '@/components/dashboard/final/comptes/ComptesFinal'
import { LanguageProvider } from '@/lib/i18n/context'
import { attendre, cliquer, compteDe, demarrerLeServeur, ficheDe, memoire, serveur, session } from '../helpers/comptes-btp'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre, toutOuvrir } from '../helpers/ecran-final'

const VERA = compteDe('titular', 'Vera Gil', 'GERANT', { last_login_at: '2026-12-23T08:00:00' })
const ZITA = compteDe('zita', 'Zita Pais', 'GERANT', { last_login_at: '2026-12-23T10:05:00' })
const ANA = compteDe('ana', 'Ana Costa', 'CHEF_CHANTIER', { job_title: 'Encarregada geral', phone: '+351 910 000 001', last_login_at: '2026-12-22T09:00:00' })
const RUI = compteDe('rui', 'Rui Lopes', 'OUVRIER', { last_login_at: '2026-11-03T09:00:00', permission_overrides: [{ module_id: 'devis', access_level: 'READ' }] })
const IVO = compteDe('ivo', 'Ivo Reis', 'SECRETAIRE', { accepted_at: null })
const LEO = compteDe('leo', 'Léo Dias', 'COMPTABLE', { is_active: false })
const TOUS = [VERA, ZITA, ANA, RUI, IVO, LEO]

const MODULES = [{ id: 'devis', label: 'Devis' }, { id: 'revenus', label: 'Revenus' }, { id: 'settings', label: 'Mon profil' }]
type Entree = Partial<Parameters<typeof ComptesFinal>[0]> & { langue?: 'fr' | 'pt' }

/** Une société neuve à chaque ouverture : les fiches de l'équipe restent en mémoire par société (useBTPData). */
let societes = 0

async function ouvrir({ langue = 'fr', ...entree }: Entree = {}) {
  societes += 1
  const rendu = render(
    <LanguageProvider initialLocale={langue}>
      <ComptesFinal
        artisan={{ id: `f-${societes}`, user_id: `u-${societes}`, country: 'PT' } as never} droits={toutOuvrir} rubrique="Gestion" aller={vi.fn()} gerant titulaire
        modules={langue === 'pt' ? [] : MODULES} {...entree}
      />
    </LanguageProvider>,
  )
  await attendre()
  return rendu
}
/** Compte connecté : le gérant titulaire, ou un autre gérant. */
const enCoGerant = () => { session.email = 'zita@exemplo.example' }

const ligneDe = (nom: string) => screen.getAllByRole('row').find((ligne) => ligne.textContent?.includes(nom))!
const boutonsDe = (nom: string) => within(ligneDe(nom)).queryAllByRole('button').map((bouton) => bouton.title)
const geste = (nom: string, titre: string) => cliquer(within(ligneDe(nom)).getByTitle(titre))
const fenetre = () => screen.queryByRole('dialog') ?? screen.queryByRole('alertdialog')
const champ = (libelle: string | RegExp) => within(fenetre()!).getByLabelText(libelle)
const remplir = (libelle: string | RegExp, valeur: string) => fireEvent.change(champ(libelle), { target: { value: valeur } })
const erreur = () => screen.queryByRole('alert')?.textContent
const niveau = (module: string, nom: string) => within(within(fenetre()!).getByRole('radiogroup', { name: module })).getByRole('radio', { name: nom })
const fermer = () => cliquer(/^(Fermer|Fechar)$/)
const inviter = () => cliquer('Créer un compte')
const ENVOYER = "Envoyer l'invitation"
const ENREGISTRER = 'Enregistrer les autorisations'

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  demarrerLeServeur()
  Object.assign(serveur, { comptes: TOUS, fiches: [ficheDe('ana', 'cdi', { type_compte: 'chef_chantier' }), ficheDe('rui', 'cdd')] })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('ce que montre l’écran', () => {
  it('en français : qui a accès, avec quel rôle, quel contrat et depuis quand', async () => {
    const { container } = await ouvrir()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Comptes utilisateurs')
    expect(propre(container.querySelector('.sub')?.textContent)).toBe("Accès de l'équipe : 4 comptes actifs / 20 au maximum")
    expect(lignesDuTableau()).toEqual([
      ['VGVera Giltitular@exemplo.example', 'titular@exemplo.example', 'GérantAssocié-gérant', 'Associé-gérant', 'Actif', 'Maintenant', ''],
      ['ZPZita Paiszita@exemplo.example', 'zita@exemplo.example', 'GérantAssocié-gérant', 'Associé-gérant', 'Actif', "Aujourd'hui 10:05", 'Désactiver'],
      ['ACAna Costaana@exemplo.example', 'ana@exemplo.example', "Encarregada geralAutorisations : Chef d'équipeCDI", 'CDI', 'Actif', 'Hier', 'Désactiver'],
      ['RLRui Lopesrui@exemplo.example', 'rui@exemplo.example', 'OuvrierCDD', 'CDD', 'Actif', '03/11/2026', 'Désactiver'],
      ['IRIvo Reisivo@exemplo.example', 'ivo@exemplo.example', 'Assistant(e) administratif(ve)', '—', 'En attente', '—', 'Désactiver'],
      ['LDLéo Diasleo@exemplo.example', 'leo@exemplo.example', 'Comptable', '—', 'Inactif', '—', 'Activer'],
    ])
    expect(indicateurs(container)).toEqual([
      'Comptes actifs 4/20 1 invitation en attente', "Connexions aujourd'hui 2 3 sur les 7 derniers jours", 'Rôles 3 1 ouvrier', 'Contrats en CDI 1 3 autres contrats',
    ])
  })

  it('en portugais : les mêmes données, les mots portugais', async () => {
    const { container } = await ouvrir({ langue: 'pt' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Contas de utilizadores')
    expect(propre(container.querySelector('.sub')?.textContent)).toBe('Acessos da equipa: 4 contas ativas / 20 no máximo')
    expect(lignesDuTableau().map((cellules) => cellules.slice(2))).toEqual([
      ['GerenteSócio-gerente', 'Sócio-gerente', 'Ativo', 'Agora', ''], ['GerenteSócio-gerente', 'Sócio-gerente', 'Ativo', 'Hoje 10:05', 'Desativar'],
      ['Encarregada geralPermissões: EncarregadoSem termo', 'Sem termo', 'Ativo', 'Ontem', 'Desativar'], ['OperárioA termo', 'A termo', 'Ativo', '03/11/2026', 'Desativar'],
      ['Administrativo(a)', '—', 'Pendente', '—', 'Desativar'], ['Contabilista', '—', 'Inativo', '—', 'Ativar'],
    ])
    expect(indicateurs(container)).toEqual([
      'Contas ativas 4/20 1 convite pendente', 'Ligações hoje 2 3 nos últimos 7 dias', 'Papéis 3 1 operário', 'Contratos sem termo 1 3 outros contratos',
    ])
    expect(paroles(container).filter((texte) => /compte|rôle|équipe|autorisation|accès/i.test(texte))).toEqual([])
  })

  it.each([['fr', [LEO], 'Comptes actifs 1/20 1 compte inactif'], ['pt', [LEO, { ...IVO, is_active: false }], 'Contas ativas 1/20 2 contas inativas'], ['fr', [], 'Comptes actifs 1/20']] as const)(
    'sans invitation en attente (%s), la légende dit les comptes inactifs, ou rien', async (langue, autres, attendu) => {
      serveur.comptes = [VERA, ...autres]
      expect(indicateurs((await ouvrir({ langue })).container)[0]).toBe(attendu)
    },
  )

  it('sept jours comptent, huit non : le chiffre et la pastille disent la même chose', async () => {
    poserLesMiniGraphiques()
    serveur.comptes = [VERA, { ...ANA, last_login_at: '2026-12-16T00:05:00' }, { ...RUI, last_login_at: '2026-12-15T23:55:00' }]
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe("Connexions aujourd'hui 1 2 sur les 7 derniers jours")
    expect(bulles(container.querySelectorAll('.kpi')[1])).toEqual([
      ['c-g', "Vera Gil · aujourd'hui"], ['c-y', 'Ana Costa · il y a 7 jours'], ['c-n', 'Rui Lopes · il y a 8 jours'],
    ])
  })

  it('les mini graphiques : du compte vu le plus récemment au plus ancien, puis les rôles et les contrats', async () => {
    poserLesMiniGraphiques()
    const { container } = await ouvrir()
    const [, connexions, roles, contrats] = container.querySelectorAll('.kpi')
    expect(bulles(connexions)).toEqual([
      ['c-g', "Vera Gil · aujourd'hui"], ['c-g', "Zita Pais · aujourd'hui"], ['c-y', 'Ana Costa · hier'], ['c-n', 'Rui Lopes · il y a 50 jours'],
    ])
    expect(bulles(roles)).toEqual([['c-yx', 'Gérant · 2 comptes'], ['c-ax', "Chef d'équipe · 1 compte"], ['c-yl', 'Ouvrier · 1 compte']])
    expect(bulles(contrats)).toEqual([['c-yx', 'Associé-gérant · 2'], ['c-gx', 'CDI · 1'], ['c-ax', 'CDD · 1']])
  })

  it('aucune connexion enregistrée : un tiret et « non enregistré », jamais la date d’acceptation ni un zéro', async () => {
    serveur.comptes = TOUS.map((compte) => ({ ...compte, last_login_at: null }))
    const { container } = await ouvrir()
    expect(indicateurs(container)[1]).toBe("Connexions aujourd'hui — non enregistré")
    expect(lignesDuTableau().map((cellules) => cellules[5])).toEqual(['Maintenant', '—', '—', '—', '—', '—'])
  })

  it('un compte sans fiche dans Équipes n’est compté ni en CDI ni parmi les autres contrats', async () => {
    serveur.fiches = [ficheDe('ana', 'cdi', { type_compte: 'chef_chantier' }), ficheDe('rui', 'cdd', { actif: false }), ficheDe('rui', 'interim')]
    const { container, unmount } = await ouvrir()
    // Deux fiches à la même adresse : celle de la personne encore active.
    expect(lignesDuTableau()[3][3]).toBe('Intérim')
    unmount()
    serveur.fiches = [ficheDe('ana', 'cdi', { type_compte: 'chef_chantier', email: ' Ana@Exemplo.example ' })]
    expect(indicateurs((await ouvrir()).container)[3]).toBe('Contrats en CDI 1 2 autres contrats, 1 sans fiche')
    cleanup()
    serveur.fiches = []
    expect(indicateurs((await ouvrir()).container)[3]).toBe('Contrats en CDI — 2 sans fiche')
    expect(container).toBeEmptyDOMElement()
  })

  it('fiches illisibles, ou écran Équipes fermé à ce compte : le contrat manque, et l’indicateur dit pourquoi', async () => {
    serveur.fichesEnPanne = true
    const { container, unmount } = await ouvrir()
    expect(indicateurs(container)[3]).toBe('Contrats en CDI — Non chargé')
    expect(lignesDuTableau()[2][3]).toBe('—')
    unmount()
    serveur.fichesEnPanne = false
    expect(indicateurs((await ouvrir({ droits: ferme({ modules: ['equipes'] }) })).container)[3]).toBe("Contrats en CDI — Pas d'accès")
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('liste non lue : « Non chargé », ni liste vide, ni faux zéro, ni nombre de comptes', async () => {
    serveur.panne = { status: 503, corps: { code: 'perimetre_illisible' } }
    const { container } = await ouvrir({ langue: 'pt' })
    expect(screen.queryByRole('table')).toBeNull()
    expect(container.querySelector('.card.list')).toHaveTextContent('Não carregado')
    expect(indicateurs(container).map((texte) => texte.split('— ')[1])).toEqual(Array(4).fill('Não carregado'))
    expect(container.querySelector('.sub')).toBeNull()
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('verificar o seu acesso'))
  })

  it('aucun compte : l’état vide propose d’en créer un', async () => {
    serveur.comptes = []
    await ouvrir()
    expect(screen.getByText('Aucun compte')).toBeVisible()
    await cliquer(screen.getAllByRole('button', { name: 'Créer un compte' })[1])
    expect(fenetre()).toHaveTextContent('Inviter un membre')
  })

  it('des lignes abîmées ne cassent rien et n’inventent rien', async () => {
    serveur.comptes = [
      VERA, null, compteDe('x', '', 'OUVRIER', { full_name: null, phone: null, job_title: 12, last_login_at: 'hier', permission_overrides: null }),
      compteDe('y', 'Inès Sá', 'STAGIAIRE_INCONNU', { email: null }),
    ]
    serveur.fiches = [null, ficheDe('x', 'cdi', { email: null })]
    const { container } = await ouvrir()
    expect(lignesDuTableau().map((cellules) => [cellules[0], cellules[2], cellules[5]])).toEqual([
      ['VGVera Giltitular@exemplo.example', 'GérantAssocié-gérant', 'Maintenant'], ['Xx@exemplo.examplex@exemplo.example', '12Autorisations : Ouvrier', '—'], ['ISInès Sá', 'STAGIAIRE_INCONNU', '—'],
    ])
    // Rôle inconnu : ni compté parmi les ouvriers, ni réglable.
    expect(indicateurs(container)[2]).toBe('Rôles 2 1 ouvrier')
    expect(boutonsDe('Inès Sá')).toEqual(['Désactiver', 'Supprimer'])
  })

  it.each([
    ['nom sans accent', 'leo dias', ['Léo Dias']], ['e-mail', 'rui@exemplo', ['Rui Lopes']], ['téléphone', '910000001', ['Ana Costa']], ['catégorie', 'encarregada', ['Ana Costa']],
    ['rôle', 'gérant', ['Vera Gil', 'Zita Pais']], ['contrat', 'cdd', ['Rui Lopes']], ['statut', 'attente', ['Ivo Reis']], ['rien', 'zzz', []],
  ])('la recherche trouve par %s', async (_, saisie, noms) => {
    await ouvrir()
    fireEvent.change(screen.getByRole('searchbox', { name: 'Rechercher un utilisateur' }), { target: { value: saisie } })
    expect([...document.querySelectorAll('tbody .who')].map((e) => [...e.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)?.textContent)).toEqual(noms)
    expect(screen.queryAllByText('Aucun résultat.')).toHaveLength(noms.length === 0 ? 1 : 0)
  })

  it('la carte des rôles suit lib/permissions, avec les noms du menu', async () => {
    const { container } = await ouvrir()
    const rangees = [...container.querySelectorAll('.role-i')].map((rangee) => [...rangee.querySelectorAll('.papel, .pr-t, .pr-l, .mchip')].map((e) => e.textContent))
    expect(rangees.map(([premier]) => premier)).toEqual(['Gérant', 'Assistant(e) administratif(ve)', 'Comptable', 'Conducteur de travaux', 'Ouvrier'])
    expect(rangees[0][1]).toBe('Accès complet à tous les modules.')
    expect(rangees[1][1]).toBe('Accès complet à tous les modules, sauf Gestion des comptes.')
    expect(rangees[2].slice(0, 4)).toEqual(['Comptable', 'Complet', 'Statistiques', 'Recettes'])
    expect(rangees[4]).toEqual([
      'Ouvrier', 'Lecture', 'Chantiers', 'Pointage des heures', 'Dictionnaire des matériaux', 'Météo', 'Notes de frais', 'Paramètres', 'Seulement ses chantiers (consultation), son pointage et ses notes de frais.',
    ])
    expect(container).toHaveTextContent('Seul le gérant titulaire crée ou retire un gérant.')
  })
})

describe('qui peut faire quoi, comme le serveur', () => {
  const TITRES = ['Modifier', 'Désactiver', 'Supprimer']

  it('gérant titulaire : tout, sauf se retirer lui-même ni supprimer un gérant déjà arrivé', async () => {
    serveur.comptes = [...TOUS, compteDe('noa', 'Noa Luz', 'GERANT', { accepted_at: null })]
    await ouvrir()
    expect(boutonsDe('Vera Gil')).toEqual(['Modifier'])
    expect(boutonsDe('Zita Pais')).toEqual(['Modifier', 'Désactiver'])
    expect(boutonsDe('Noa Luz')).toEqual(TITRES)
    expect(boutonsDe('Rui Lopes')).toEqual(TITRES)
    expect(boutonsDe('Léo Dias')).toEqual(['Modifier', 'Activer', 'Supprimer'])
  })

  it('autre gérant : rien sur sa ligne ni sur celle d’un gérant, et pas de « Gérant » à inviter', async () => {
    enCoGerant()
    await ouvrir({ titulaire: false })
    expect(lignesDuTableau().slice(0, 2).map((cellules) => cellules[6])).toEqual(['—', '—'])
    expect(boutonsDe('Rui Lopes')).toEqual(TITRES)
    await inviter()
    expect(within(champ(/^Rôle/)).getAllByRole('option').map((option) => option.textContent)).not.toContain('Gérant')
    expect(champ(/^Rôle/)).toHaveValue('OUVRIER')
  })

  it('gérant invité qui a aussi une fiche de société à lui : la page le croit titulaire, la session dit que non', async () => {
    enCoGerant()
    session.societe = 'compte-titulaire'
    await ouvrir({ titulaire: true })
    expect(lignesDuTableau().slice(0, 2).map((cellules) => cellules[6])).toEqual(['—', '—'])
    await inviter()
    expect(within(champ(/^Rôle/)).getAllByRole('option').map((option) => option.textContent)).not.toContain('Gérant')
  })

  it.each(['compte-connecte', ''])('titulaire dont la session porte sa propre société, ou une société vide « %s » : il reste titulaire', async (societe) => {
    session.societe = societe
    await ouvrir()
    expect(boutonsDe('Zita Pais')).toEqual(['Modifier', 'Désactiver'])
  })

  it('compte sans être gérant : lecture seule, aucun bouton', async () => {
    session.email = 'ivo@exemplo.example'
    await ouvrir({ gerant: false, titulaire: false })
    expect(screen.getByText('Lecture seule')).toBeVisible()
    expect(screen.queryAllByRole('button')).toHaveLength(0)
    expect(lignesDuTableau()).toHaveLength(6)
  })

  it('adresse du compte inconnue : aucun geste sur aucune ligne, sa propre ligne ne se reconnaît pas', async () => {
    Object.assign(session, { email: undefined })
    await ouvrir()
    expect(lignesDuTableau().map((cellules) => cellules[6])).toEqual(Array(6).fill('—'))
  })
})

describe('activer et désactiver', () => {
  it('l’envoi, le message, puis la ligne à jour ; le bouton ne part pas deux fois', async () => {
    let liberer = () => {}
    serveur.attente = new Promise((resoudre) => { liberer = resoudre })
    await ouvrir()
    await geste('Rui Lopes', 'Désactiver')
    expect(within(ligneDe('Rui Lopes')).getByTitle('Désactiver')).toHaveAttribute('aria-disabled', 'true')
    await geste('Rui Lopes', 'Désactiver')
    liberer()
    await attendre()
    expect(serveur.envois).toEqual([{ methode: 'PATCH', corps: { member_id: 'rui', is_active: false } }])
    expect(toast.success).toHaveBeenCalledWith('Compte de Rui Lopes désactivé')
    expect(lignesDuTableau()[3][4]).toBe('Inactif')
    await geste('Rui Lopes', 'Activer')
    expect(toast.success).toHaveBeenLastCalledWith('Compte de Rui Lopes activé')
    expect(lignesDuTableau()[3][4]).toBe('Actif')
  })

  it.each([
    [403, { code: 'gerant_reserve', error: 'x' }, 'Só o gerente titular'], [429, { error: 'Too many requests' }, 'Demasiados pedidos'], [500, {}, 'erro no servidor'], [404, {}, 'já não existe'],
  ])('refus %s : dit en portugais, et rien ne change', async (status, corps, raison) => {
    serveur.refus = { status, corps }
    await ouvrir({ langue: 'pt' })
    await geste('Rui Lopes', 'Desativar')
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining(raison))
    expect(lignesDuTableau()[3][4]).toBe('Ativo')
    // Compte disparu : la liste se relit.
    expect(serveur.lectures).toBe(status === 404 ? 2 : 1)
  })

  it('une relecture en retard ne remet pas la liste d’avant un changement plus récent', async () => {
    await ouvrir()
    let arriver = (_: Response) => {}
    vi.mocked(fetch).mockImplementationOnce(async () => new Response('{"success":true}')).mockImplementationOnce(() => new Promise((resoudre) => { arriver = resoudre }))
    await geste('Rui Lopes', 'Désactiver')
    serveur.comptes = TOUS.map((compte) => (compte === RUI ? { ...RUI, is_active: false } : compte))
    await geste('Ana Costa', 'Désactiver')
    arriver(new Response(JSON.stringify({ members: TOUS })))
    await attendre()
    expect(lignesDuTableau().slice(2, 4).map((cellules) => cellules[4])).toEqual(['Inactif', 'Inactif'])
  })

  it('écran quitté avant la relecture : la liste d’avant ne reste pas en mémoire', async () => {
    const { unmount } = await ouvrir()
    vi.mocked(fetch).mockImplementationOnce(async () => new Response('{"success":true}')).mockImplementationOnce(() => new Promise(() => {}))
    await geste('Rui Lopes', 'Désactiver')
    unmount()
    expect(memoire()).toBeUndefined()
  })
})

describe('inviter', () => {
  const remplirInvitation = () => { remplir(/^Nom complet/, ' Eva Sol '); remplir(/^E-mail/, 'Eva@Exemplo.example'); remplir('Mobile', '910 000 002'); remplir('Catégorie professionnelle', ' Peintre ') }

  it('le rôle proposé est « Ouvrier » ; l’invitation part nettoyée, et le compte arrive en attente', async () => {
    await ouvrir()
    await inviter()
    expect(champ(/^Nom complet/)).toHaveFocus()
    expect(champ(/^Rôle/)).toHaveValue('OUVRIER')
    expect(fenetre()).toHaveTextContent('Les autorisations par défaut sont appliquées selon le rôle.')
    remplirInvitation()
    fireEvent.change(champ(/^Rôle/), { target: { value: 'GERANT' } })
    await cliquer(ENVOYER)
    expect(serveur.envois).toEqual([{ methode: 'POST', corps: { full_name: 'Eva Sol', email: 'eva@exemplo.example', phone: '910 000 002', memberRole: 'GERANT', job_title: 'Peintre' } }])
    expect(fenetre()).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Invitation envoyée à eva@exemplo.example')
    expect(ligneDe('Eva Sol')).toHaveClass('novo')
    expect(ligneDe('Eva Sol')).toHaveTextContent('En attente')
    await inviter()
    expect(champ(/^Nom complet/)).toHaveValue('')
  })

  it('compte créé mais e-mail perdu : un avertissement qui dit comment le renvoyer, pas une réussite', async () => {
    serveur.emailPerdu = true
    await ouvrir()
    await inviter()
    remplirInvitation()
    await cliquer(ENVOYER)
    expect(toast.warning).toHaveBeenCalledWith("Compte créé pour eva@exemplo.example, mais l'e-mail d'invitation n'a pas été envoyé. Pour le renvoyer, supprimez ce compte puis invitez de nouveau.")
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('nom ou e-mail à corriger : rien ne part, le curseur va au champ', async () => {
    await ouvrir()
    await inviter()
    await cliquer(ENVOYER)
    expect(erreur()).toBe('Indiquez le nom complet.')
    expect(champ(/^Nom complet/)).toHaveFocus()
    remplirInvitation()
    remplir(/^E-mail/, 'eva@')
    expect(erreur()).toBeUndefined()
    await cliquer(ENVOYER)
    expect(erreur()).toBe('Indiquez une adresse e-mail valide.')
    expect(champ(/^E-mail/)).toHaveFocus()
    remplir(/^E-mail/, 'eva@exemplo.example')
    remplir('Catégorie professionnelle', 'Peintre\u200b')
    await cliquer(ENVOYER)
    expect(champ('Catégorie professionnelle')).toHaveFocus()
    expect(serveur.envois).toEqual([])
  })

  it('fermée puis rouverte : la saisie est toujours là', async () => {
    await ouvrir()
    await inviter()
    remplirInvitation()
    await fermer()
    await inviter()
    expect(champ(/^E-mail/)).toHaveValue('Eva@Exemplo.example')
  })

  it.each([
    [409, { code: 'deja_membre' }, 'Cet email est déjà membre de votre équipe'], [429, { error: 'Limite de 40 invitations par 24 heures atteinte. Réessayez demain.' }, 'en 24 heures est atteint'],
    [429, { error: 'Too many requests' }, 'Attendez une minute'], [400, { error: 'Email invalide' }, 'Vérifiez les champs'],
  ])('refus %s %o : la fenêtre reste ouverte avec la saisie', async (status, corps, raison) => {
    serveur.refus = { status, corps }
    await ouvrir()
    await inviter()
    remplirInvitation()
    await cliquer(ENVOYER)
    expect(erreur()).toContain(raison)
    expect(champ(/^Nom complet/)).toHaveValue(' Eva Sol ')
    expect(champ(/^E-mail/).getAttribute('aria-invalid')).toBe(status === 409 ? 'true' : null)
  })

  it('sans réponse : on ne dit ni oui ni non, et la liste se relit', async () => {
    await ouvrir({ langue: 'pt' })
    await cliquer('Criar uma conta')
    remplir(/^Nome completo/, 'Eva')
    remplir(/^E-mail/, 'eva@exemplo.example')
    serveur.coupe = true
    await cliquer('Enviar convite')
    expect(erreur()).toContain('O servidor não respondeu')
    expect(toast.success).not.toHaveBeenCalled()
    expect(screen.queryByRole('table')).toBeNull()
  })
})

describe('autorisations', () => {
  it('chaque module réglable est là, rangé comme le menu ; un point signale l’écart avec le rôle', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    expect(fenetre()?.querySelector('.dlg-k')).toHaveTextContent('Rôle : Ouvrier')
    expect(within(fenetre()!).getAllByRole('heading', { level: 3 }).map((titre) => titre.textContent)).toEqual([
      'Gestion', 'Chantiers', 'Commercial', 'Facturation', 'Sous-traitance & Achats', 'Finances', 'Communication', 'Administration', 'Vitrine', 'Compte',
    ])
    expect(within(fenetre()!).getAllByRole('radiogroup')).toHaveLength((await import('@/lib/permissions')).ALL_PRO_MODULES.length)
    expect(niveau('Devis', 'Lecture')).toBeChecked()
    expect([...document.querySelectorAll('.perm-r.dif')].map((e) => e.querySelector('.perm-n > span:not(.svc-ic)')?.textContent)).toEqual(['Devis'])
    // Le même mot que dans le menu, sauf pour les réglages de la société, qui ne sont pas « Mon profil ».
    expect(within(fenetre()!).queryByRole('radiogroup', { name: 'Mon profil' })).toBeNull()
    // Les trois valeurs que la feuille du design colore.
    const valeurs = [...fenetre()!.querySelectorAll('.perm-r')[0].querySelectorAll('input')].map(({ value }) => value)
    expect(valeurs).toEqual(['completo', 'leitura', 'nenhum'])
    expect(niveau('Paramètres', 'Lecture')).toBeChecked()
  })

  it('seuls les écarts avec le rôle partent, la catégorie si elle a changé', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await cliquer(niveau('Recettes', 'Complet'))
    remplir('Catégorie professionnelle', 'Peintre')
    await cliquer(ENREGISTRER)
    expect(serveur.envois).toEqual([{
      methode: 'PATCH', corps: { member_id: 'rui', permissions: [{ module_id: 'devis', access_level: 'READ' }, { module_id: 'revenus', access_level: 'FULL' }], job_title: 'Peintre' },
    }])
    expect(fenetre()).toBeNull()
    expect(toast.success).toHaveBeenCalledWith('Autorisations de Rui Lopes enregistrées')
    expect(lignesDuTableau()[3][2]).toBe('PeintreAutorisations : OuvrierCDD')
  })

  it('rien de changé : la fenêtre se ferme sans envoi ni message', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await cliquer(ENREGISTRER)
    expect(fenetre()).toBeNull()
    expect(serveur.envois).toEqual([])
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('« Rétablir les valeurs par défaut » ne part qu’à l’enregistrement', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await cliquer('Rétablir les valeurs par défaut')
    expect(niveau('Devis', 'Aucun')).toBeChecked()
    expect(serveur.envois).toEqual([])
    await cliquer(ENREGISTRER)
    expect(serveur.envois[0].corps).toEqual({ member_id: 'rui', permissions: [] })
  })

  it('reprise puis enregistrée : la fiche se rouvre avec ce que dit la base, sans annonce', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await cliquer(niveau('Recettes', 'Lecture'))
    await fermer()
    await geste('Rui Lopes', 'Modifier')
    await cliquer(ENREGISTRER)
    expect(serveur.envois).toHaveLength(1)
    await geste('Rui Lopes', 'Modifier')
    expect(fenetre()).not.toHaveTextContent('pas encore enregistrés')
  })

  it('fermée sans enregistrer : les changements sont repris et annoncés, sur ce que dit alors la base', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await cliquer(niveau('Recettes', 'Lecture'))
    await fermer()
    // Une autre fiche part de ses propres droits.
    await geste('Ana Costa', 'Modifier')
    expect(fenetre()).not.toHaveTextContent('pas encore enregistrés')
    expect(niveau('Recettes', 'Aucun')).toBeChecked()
    await fermer()
    serveur.comptes = [VERA, { ...RUI, permission_overrides: [] }]
    await cliquer(within(ligneDe('Ana Costa')).getByTitle('Désactiver'))
    await geste('Rui Lopes', 'Modifier')
    expect(fenetre()).toHaveTextContent('Changements pas encore enregistrés')
    expect(niveau('Recettes', 'Lecture')).toBeChecked()
    expect(niveau('Devis', 'Aucun')).toBeChecked()
    // Remis comme avant : il n'y a plus rien à reprendre.
    await cliquer(niveau('Recettes', 'Aucun'))
    await fermer()
    await geste('Rui Lopes', 'Modifier')
    expect(fenetre()).not.toHaveTextContent('pas encore enregistrés')
  })

  it('un gérant : sa catégorie seulement, sans aucun module à régler', async () => {
    await ouvrir()
    await geste('Zita Pais', 'Modifier')
    expect(within(fenetre()!).queryAllByRole('radio')).toHaveLength(0)
    expect(fenetre()).toHaveTextContent('Un gérant a tous les droits')
    expect(screen.queryByRole('button', { name: 'Rétablir les valeurs par défaut' })).toBeNull()
    remplir('Catégorie professionnelle', 'Architecte')
    await cliquer(ENREGISTRER)
    expect(serveur.envois[0].corps).toEqual({ member_id: 'zita', job_title: 'Architecte' })
  })

  it('refus : la fenêtre garde les réglages ; compte disparu, la liste se relit', async () => {
    serveur.refus = { status: 404, corps: { error: 'Membre introuvable' } }
    await ouvrir({ langue: 'pt' })
    await geste('Rui Lopes', 'Editar')
    await cliquer(within(fenetre()!).getAllByRole('radio', { name: 'Completo' })[0])
    await cliquer('Guardar permissões')
    expect(erreur()).toBe('Esta conta já não existe.')
    expect(within(fenetre()!).getAllByRole('radio', { name: 'Completo' })[0]).toBeChecked()
    // À l'ouverture de l'écran, avant l'envoi, puis après le refus.
    expect(serveur.lectures).toBe(3)
  })

  it('un autre gérant a changé ce compte entre-temps : rien ne part, la fenêtre montre ses droits et mes changements', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await cliquer(niveau('Recettes', 'Complet'))
    const modifie = { ...RUI, permission_overrides: [{ module_id: 'devis', access_level: 'READ' }, { module_id: 'pointage', access_level: 'NONE' }] }
    serveur.comptes = [VERA, modifie]
    await cliquer(ENREGISTRER)
    expect(serveur.envois).toEqual([])
    expect(erreur()).toBe('Ce compte a été modifié entre-temps : vérifiez ses autorisations, puis enregistrez de nouveau.')
    expect(niveau('Pointage des heures', 'Aucun')).toBeChecked()
    expect(niveau('Recettes', 'Complet')).toBeChecked()
    await cliquer(ENREGISTRER)
    expect(serveur.envois[0].corps).toEqual({ member_id: 'rui', permissions: expect.arrayContaining([...modifie.permission_overrides, { module_id: 'revenus', access_level: 'FULL' }]) })
    expect((serveur.envois[0].corps?.permissions as unknown[])).toHaveLength(3)
    expect(fenetre()).toBeNull()
  })

  it.each([
    ['compte supprimé entre-temps', () => { serveur.comptes = [VERA] }, "Ce compte n'existe plus."],
    ['droits actuels illisibles', () => { serveur.panne = { status: 503, corps: {} } }, "Les autorisations actuelles de ce compte n'ont pas pu être vérifiées"],
  ])('%s : rien ne part, et la fenêtre le dit', async (_, changer, raison) => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    await cliquer(niveau('Recettes', 'Complet'))
    changer()
    await cliquer(ENREGISTRER)
    expect(serveur.envois).toEqual([])
    expect(erreur()).toContain(raison)
    expect(niveau('Recettes', 'Complet')).toBeChecked()
    expect(toast.error).not.toHaveBeenCalled()
  })

  it('catégorie avec un caractère invisible : rien ne part, le curseur va au champ', async () => {
    await ouvrir()
    await geste('Rui Lopes', 'Modifier')
    remplir('Catégorie professionnelle', 'Peintre\u202e')
    await cliquer(ENREGISTRER)
    expect(erreur()).toContain('caractère invisible')
    expect(champ('Catégorie professionnelle')).toHaveFocus()
    expect(serveur.envois).toEqual([])
  })

  it('en portugais, la fenêtre ne garde aucun mot français', async () => {
    await ouvrir({ langue: 'pt' })
    await geste('Rui Lopes', 'Editar')
    expect(fenetre()).toHaveTextContent('Permissões: Rui Lopes')
    expect(within(fenetre()!).getAllByRole('radio', { name: 'Leitura' })).toHaveLength(within(fenetre()!).getAllByRole('radiogroup').length)
    expect(paroles(fenetre()!).filter((texte) => /compte|rôle|complet$|aucun|lecture|chantier|équipe/i.test(texte))).toEqual([])
  })
})

describe('supprimer', () => {
  it('demande confirmation, dit que la personne peut revenir, puis retire la ligne', async () => {
    await ouvrir()
    await geste('Ana Costa', 'Supprimer')
    expect(fenetre()).toHaveTextContent("Le compte d'Ana Costa (ana@exemplo.example) va être supprimé. Cette personne perd l'accès à la société ; vous pourrez l'inviter de nouveau.")
    expect(serveur.envois).toEqual([])
    await cliquer(within(fenetre()!).getByRole('button', { name: 'Supprimer' }))
    expect(serveur.envois).toEqual([{ methode: 'DELETE', membre: 'ana' }])
    expect(toast.success).toHaveBeenCalledWith("Compte d'Ana Costa supprimé")
    expect(screen.queryByText('Ana Costa')).toBeNull()
    expect(memoire()?.data).toHaveLength(5)
  })

  it('refus : la fenêtre reste ouverte et dit pourquoi, sans inviter à réessayer', async () => {
    serveur.refus = { status: 403, corps: { code: 'gerant_lie' } }
    await ouvrir({ langue: 'pt' })
    await geste('Rui Lopes', 'Eliminar')
    await cliquer(within(fenetre()!).getByRole('button', { name: 'Eliminar' }))
    expect(erreur()).toContain('Um gerente não se elimina: desative-o')
    expect(ligneDe('Rui Lopes')).toBeDefined()
  })
})
