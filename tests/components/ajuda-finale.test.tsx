/**
 * Écran Aide du design final d'une société BTP (components/dashboard/final/ajuda). L'état des étapes a ses propres essais
 * (guide-demarrage) ; ici, ce que l'écran montre selon le compte, le pays et la langue, et ce que font ses liens.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, renderHook, screen, within } from '@testing-library/react'

const h = vi.hoisted(() => ({ locale: 'fr', etats: {} as Record<string, string>, annonce: vi.fn(), recu: vi.fn() }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => h.locale }))
vi.mock('sonner', () => ({ toast: h.annonce }))
vi.mock('@/hooks/dashboard/useGuideDemarrage', () => ({ useGuideDemarrage: (entree: unknown) => { h.recu(entree); return h.etats } }))

import AjudaFinal from '@/components/dashboard/final/ajuda/AjudaFinal'
import { etapesDuGuide } from '@/components/dashboard/final/ajuda/etapes'
import { questionsFrequentes } from '@/components/dashboard/final/ajuda/questions'
import { nomDeModuleFinal } from '@/components/dashboard/final/noms-menu'
import { useModulesConfig } from '@/hooks/useModulesConfig'
import * as pointage from '@/lib/btp/pointage-geo'
import { CONTACT_EMAIL } from '@/lib/constants'
import { ferme, paroles, propre, toutOuvrir } from '../helpers/ecran-final'

type Props = Parameters<typeof AjudaFinal>[0]
const fiche = (language: 'pt' | 'fr') => ({ id: 'fiche-1', user_id: 'compte-1', language }) as unknown as Props['artisan']
const etats = (etat: string) => ({ profil: etat, equipe: etat, catalogue: etat, devis: etat, chantier: etat })

function ouvrir(plus: Partial<Props> = {}) {
  const aller = vi.fn()
  const vue = render(<AjudaFinal
    artisan={fiche(h.locale as 'pt' | 'fr')} droits={toutOuvrir} rubrique="Rubrique" aller={aller} documents={[]} lectureDocuments="faite" relireDocuments={vi.fn()} {...plus}
  />)
  return { ...vue, aller }
}
const etapes = () => [...document.querySelectorAll<HTMLElement>('.aj-passos > li')]
const etiquettes = () => etapes().map((etape) => [...etape.querySelectorAll('.st')].map((e) => [e.className, e.textContent]))
const liens = () => etapes().map((etape) => propre(etape.querySelector('.aj-go')?.textContent))
const questions = () => [...document.querySelectorAll('.aj-faq summary')].map((q) => propre(q.textContent))
const texte = () => propre(document.body.textContent) ?? ''
const demandes = () => screen.getAllByRole('link', { name: h.locale === 'pt' ? 'Abrir pedido de suporte' : 'Ouvrir une demande de support' })

beforeEach(() => {
  vi.clearAllMocks()
  h.locale = 'fr'
  h.etats = etats('inconnu')
})

describe('Aide finale : guide de démarrage', () => {
  it('chaque étape dit son état ; sans état connu, elle n\'annonce rien', () => {
    h.etats = { profil: 'fait', equipe: 'à compléter', catalogue: 'inconnu', devis: 'fait', chantier: 'à compléter' }
    const { unmount } = ouvrir()
    const [fait, aCompleter] = [[['st ok aj-st', 'Fait']], [['st warn aj-st', 'À compléter']]]
    expect(etiquettes()).toEqual([fait, aCompleter, [], fait, aCompleter])
    unmount()
    h.locale = 'pt'
    ouvrir()
    expect(etiquettes()[0]).toEqual([['st ok aj-st', 'Feito']])
    expect(etiquettes()[1]).toEqual([['st warn aj-st', 'Por completar']])
  })

  it('l\'état vient des droits et des documents de la page', () => {
    const documents = [{ id: 'd1' }] as unknown as Props['documents']
    ouvrir({ documents, lectureDocuments: 'en échec' })
    expect(h.recu).toHaveBeenCalledWith(expect.objectContaining({ documents, lectureDocuments: 'en échec', droits: toutOuvrir }))
  })

  it('un lien ouvre son écran sans recharger la page', () => {
    const { aller } = ouvrir()
    etapes().forEach((etape) => fireEvent.click(within(etape).getByRole('link')))
    expect(aller.mock.calls).toEqual([['settings'], ['gestion_comptes'], ['clients'], ['devis'], ['chantiers']])
  })

  it('un écran fermé à ce compte n\'a pas de lien ; les phrases restent', () => {
    ouvrir({ droits: ferme({ ecrans: ['gestion_comptes', 'clients', 'chantiers'] }) })
    expect(liens()).toEqual(['Ouvrir Mon profil', undefined, undefined, 'Ouvrir Devis', undefined])
    expect(etapes()).toHaveLength(5)
  })

  it.each(['pt', 'fr'] as const)('en %s : le lien porte le nom que l\'écran a dans le menu', (langue) => {
    const isPt = langue === 'pt'
    const { result } = renderHook(() => useModulesConfig('fiche-1', (cle) => cle, isPt, 'FR'))
    const noms = new Map(result.current.ALL_MODULES.map(({ id, label }) => [id, nomDeModuleFinal(id, label, isPt)]))
    for (const { ecran, lien } of etapesDuGuide(isPt, 'FR')) expect(lien).toBe(`${isPt ? 'Abrir' : 'Ouvrir'} ${noms.get(ecran)}`)
    // Les écrans que citent les phrases existent sous ce nom.
    const phrases = [...etapesDuGuide(isPt, 'FR').map((e) => e.texte), ...questionsFrequentes({ isPt, pays: 'FR', fixy: true }).map((q) => q.reponse)].join(' ')
    for (const id of ['settings', 'gestion_comptes', 'equipes', 'clients', 'motifs', 'devis', 'chantiers', 'wallet', 'rentabilite', 'situations', 'garanties', 'pointage', 'sous_traitance', 'contrats', 'sous_traitance_offres']) {
      expect(phrases, id).toContain(noms.get(id))
    }
  })

  it('rien de l\'ancien guide ne manque : numéro du pays, conformité, prix, équipe du chantier, situations et factures', () => {
    ouvrir()
    for (const mot of ['SIRET', 'Conformité', 'avec leurs prix', "affectez-y l'équipe", 'situations de travaux', 'factures']) {
      expect(document.querySelector('.aj-passos')).toHaveTextContent(mot)
    }
  })
})

describe('Aide finale : questions', () => {
  it('la première est ouverte ; chacune s\'ouvre et se ferme seule', () => {
    ouvrir()
    const details = [...document.querySelectorAll('details')]
    expect(details.map((d) => d.open)).toEqual([true, false, false, false, false, false])
    fireEvent.click(details[1].querySelector('summary')!)
    expect(details.map((d) => d.open).slice(0, 2)).toEqual([true, true])
  })

  it('société française : DC4 et SIRET, dans les deux langues', () => {
    const { unmount } = ouvrir({ artisan: fiche('fr') })
    expect(questions()[3]).toBe('Comment remplir un formulaire DC4 ?')
    unmount()
    h.locale = 'pt'
    ouvrir({ artisan: fiche('fr') })
    expect(questions()[3]).toBe('Como preencher um formulário DC4?')
    expect(texte()).toContain('o SIRET indicado no registo')
  })

  it('société portugaise : ni DC4 ni SIRET, dans les deux langues', () => {
    const { unmount } = ouvrir({ artisan: fiche('pt') })
    expect(questions()[3]).toBe('Comment enregistrer un sous-traitant ?')
    expect(texte()).toContain("le NIF/NIPC donné à l'inscription")
    expect(texte()).not.toMatch(/DC4|SIRET/)
    unmount()
    h.locale = 'pt'
    ouvrir({ artisan: fiche('pt') })
    expect(questions()[3]).toBe('Como registar um subempreiteiro?')
    expect(texte()).not.toMatch(/DC4|SIRET/)
  })

  it.each([true, false])('les durées et les rayons sont ceux du pointage (portugais : %s)', (isPt) => {
    const { reponse } = questionsFrequentes({ isPt, pays: 'FR', fixy: true })[1]
    expect(reponse.match(/\d+/g)?.map(Number)).toEqual([
      pointage.RAYON_MIN_M, pointage.RAYON_MAX_M, pointage.CONFIRMATION_ARRIVEE_MS / 1000, pointage.CONFIRMATION_DEPART_MS / 1000,
    ])
  })

  it('aucune promesse fausse de l\'ancienne aide ni de la maquette', () => {
    ouvrir()
    expect(texte()).not.toMatch(/PDF(?! des devis)|5\s?%|Émettre situation|ticket|24\s?h\b|réponse sous/i)
  })

  it.each([true, false])('une situation de travaux se crée ici, rien ne l\'envoie au client (portugais : %s)', (isPt) => {
    const { texte: phrase } = etapesDuGuide(isPt, 'FR')[4]
    expect(phrase).toContain(isPt ? 'crie os autos de medição' : 'créez les situations de travaux')
    expect(phrase).not.toMatch(/envoyez|envie/)
  })
})

describe('Aide finale : support et Fixy', () => {
  it.each([
    ['fr', 'Demande d’assistance — Société BTP', `Ouverture de votre e-mail pour ${CONTACT_EMAIL}`],
    ['pt', 'Pedido de assistência: empresa de construção', `A abrir o seu e-mail para ${CONTACT_EMAIL}`],
  ])('en %s : les deux boutons préparent un e-mail avec son objet, et le disent', (langue, objet, message) => {
    h.locale = langue
    ouvrir()
    const boutons = demandes()
    expect(boutons).toHaveLength(2)
    for (const bouton of [...boutons, screen.getByRole('link', { name: CONTACT_EMAIL })]) {
      const adresse = new URL(bouton.getAttribute('href')!)
      expect([adresse.protocol, adresse.pathname, adresse.searchParams.get('subject')]).toEqual(['mailto:', CONTACT_EMAIL, objet])
    }
    fireEvent.click(boutons[0])
    fireEvent.click(boutons[1])
    expect(h.annonce.mock.calls).toEqual([[message], [message]])
  })

  it('avec Fixy : le lien ouvre l\'agent, le bouton rond est rappelé et la dernière réponse le cite', () => {
    const { aller } = ouvrir()
    fireEvent.click(screen.getByRole('link', { name: 'Chat Fixy 24/7' }))
    expect(aller).toHaveBeenCalledWith('agent_fixy')
    expect(texte()).toContain('Aussi dans le bouton rond, en bas à droite')
    expect(texte()).toContain('parler à Fixy')
  })

  it.each([['fr', 'non disponible pour votre profil'], ['pt', 'não disponível para o seu perfil']])('sans Fixy, en %s : l\'écran le dit, sans lien ni promesse', (langue, phrase) => {
    h.locale = langue
    ouvrir({ droits: ferme({ ecrans: ['agent_fixy'] }) })
    expect(texte()).toContain(`Chat Fixy 24/7 · ${phrase}`)
    expect(screen.queryByRole('link', { name: 'Chat Fixy 24/7' })).toBeNull()
    expect(texte()).not.toMatch(/bouton rond|botão redondo|parler à Fixy|falar com o Fixy/)
  })
})

describe('Aide finale : une seule langue à la fois', () => {
  it('portugais du Portugal : ni espace avant la ponctuation, ni tiret long, ni sigle français', () => {
    const textes = [
      ...etapesDuGuide(true, 'PT').flatMap(({ titre, texte: phrase, lien }) => [titre, phrase, lien]),
      ...questionsFrequentes({ isPt: true, pays: 'PT', fixy: true }).flatMap(({ question, reponse }) => [question, reponse]),
    ]
    expect(textes.filter((mots) => /\s[:;!?]|[—–]|\b(BTP|DC4|SIRET|TVA|equipe|registro|contato|usuário|tela|você)\b/.test(mots))).toEqual([])
  })

  it('aucun texte du français ne reste en portugais', () => {
    h.etats = etats('fait')
    const { container, unmount } = ouvrir({ artisan: fiche('fr') })
    const enFrancais = new Set(paroles(container))
    unmount()
    h.locale = 'pt'
    const enPortugais = paroles(ouvrir({ artisan: fiche('fr') }).container)
    expect(enPortugais.filter((mot) => enFrancais.has(mot))).toEqual(['Rubrique', CONTACT_EMAIL, 'Chat Fixy 24/7'])
  })
})
