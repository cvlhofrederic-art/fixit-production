/**
 * Écran Outils et véhicules du design final d'une société BTP (components/dashboard/final/outillage), monté avec sa vraie logique :
 * seuls le serveur et les tables du navigateur sont simulés. Les calculs ont leurs essais (outillage-final-lignes), les envois
 * comparés à l'écran actuel aussi (outillage-finaux-envois) ; ici, ce que l'écran montre, garde et refuse.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ locale: 'fr', tables: {} as unknown }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c, locale: etat.locale }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: (demande: { table: 'chantiers' }) => lectureDesTables(etat.tables as Tables)(demande) }))

import { toast } from 'sonner'
import type { ContexteOutillage, OutilEcran } from '@/lib/btp/outillage-regles'
import { bulles, ferme, indicateurs, lignesDuTableau, paroles, poserLesMiniGraphiques, propre } from '../helpers/ecran-final'
import {
  AU_DEPOT, AU_POINT, DANS_VIATURA, EN_PANNE, LOT, MEMBRE, OBRA_A, OBRA_B, POINT, VIATURA, contexteDeLaGestion, element, ligneVerifiee, simulerServeurOutillage, verification,
  type ServeurOutillage,
} from '../helpers/outillage'
import {
  bouton, carteDe, clic, ecrire, fenetre, fenetreFermee, lectureDesTables, ligneDe, monterEcran, ouvrirEcran, remplir, tablesDeLaSociete, valider, type Tables,
} from '../helpers/outillage-final'

let serveur: ServeurOutillage
let tables: Tables
beforeEach(() => {
  etat.locale = 'fr'
  tables = tablesDeLaSociete()
  etat.tables = tables
  serveur = simulerServeurOutillage()
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.clearAllMocks(); vi.restoreAllMocks() })

const servir = (valeurs: Partial<ContexteOutillage>) => { serveur.lecture = contexteDeLaGestion(valeurs) }
/** Le même inventaire, un élément changé. */
const avec = (id: string, valeurs: Partial<OutilEcran>) => contexteDeLaGestion().outils.map((o) => (o.id === id ? { ...o, ...valeurs } : o))
const textes = (racine: Element, selecteur: string) => [...racine.querySelectorAll(selecteur)].map((e) => propre(e.textContent))
const verifier = (titre: string) => fireEvent.click(within(carteDe(titre)).getByRole('button'))
const succes = (texte: string) => waitFor(() => expect(vi.mocked(toast.success).mock.calls.map(([t]) => propre(String(t)))).toContain(texte))
const erreurDeLaFenetre = () => within(fenetre()).findByRole('alert')

describe('indicateurs', () => {
  const faite = verification({ vendredi: '2026-11-27', le: '2026-11-27T10:00:00Z', manquants: 2, lignes: [ligneVerifiee(LOT, 'Escoras', { enPanne: true })] })
  const semaine = () => {
    const { chantiers } = contexteDeLaGestion()
    return { chantiers: [{ ...chantiers[0], etat: 'faite' as const, derniere: faite }, chantiers[1]], verifications: [faite], outils: avec(VIATURA, { responsableId: MEMBRE }) }
  }

  it.each([
    ['fr', ['Chantiers vérifiés 1/2 semaine du vendredi 27/11 · 2 manquants', 'Outils 5 8 unités', 'Véhicules 1 tous opérationnels', 'À réparer 2 Betoneira']],
    ['pt', ['Obras verificadas 1/2 semana de sexta-feira 27/11 · 2 em falta', 'Ferramentas 5 8 unidades', 'Viaturas 1 todas operacionais', 'A reparar 2 Betoneira']],
  ])('en %s : tous les chantiers comptent, même sans outil', async (locale, attendus) => {
    etat.locale = locale
    servir(semaine())
    const { container } = await ouvrirEcran()
    expect(indicateurs(container)).toEqual(attendus)
  })

  it('les infobulles : chaque chantier par son numéro, les unités par lieu, le responsable, et depuis quand c’est en panne', async () => {
    poserLesMiniGraphiques()
    servir(semaine())
    const { container } = await ouvrirEcran()
    expect([...container.querySelectorAll('.kpi')].map(bulles)).toEqual([
      [['c-g', 'CH-001 · Vérifiée'], ['c-n', 'CH-002 · Aucun outil enregistré']],
      [['c-yx', 'Sur les chantiers · 5 unités'], ['c-mx', "À l'entrepôt · 1 unité"], ['c-bx', 'Dans les véhicules · 1 unité'], ['c-vx', 'Aux points de chantier · 1 unité']],
      [['c-g', 'Carrinha Um · Rui Exemplo']],
      [['c-r', 'Betoneira · Cliente Um · Obra Alfa'], ['c-r', 'Escoras · Cliente Um · Obra Alfa · signalé ven. 27/11']],
    ])
  })

  it('un chantier s’ouvre dans sa bulle, depuis sa pastille ou l’indicateur entier, et de là dans l’écran Chantiers', async () => {
    servir(semaine())
    const ouvrirChantier = vi.fn()
    await ouvrirEcran(undefined, { ouvrirChantier })
    clic('CH-001 · Vérifiée')
    const seule = screen.getByRole('dialog')
    expect(propre(seule.textContent)).toMatch(/^Obra Alfa.*CH-001En cours.*Chef d'équipeRui Exemplo/)
    fireEvent.click(within(seule).getByRole('button', { name: 'Voir le chantier' }))
    expect(ouvrirChantier).toHaveBeenCalledExactlyOnceWith(OBRA_A)
    // La pastille ronde montre tous les chantiers de la semaine, l'un après l'autre.
    clic('Chantiers vérifiés')
    expect(propre(screen.getByRole('dialog', { name: 'Obra Alfa' }).textContent)).toMatch(/^Chantiers vérifiés1\/2/)
  })

  it('un chantier que ce compte ne lit pas garde sa pastille, sans rien à ouvrir', async () => {
    tables.chantiers = tables.chantiers.slice(0, 1)
    servir(semaine())
    const { container } = await ouvrirEcran()
    const pastilles = [...container.querySelector('.kpi .kx')!.children]
    expect(pastilles.filter((pastille) => pastille.getAttribute('role') === 'button')).toHaveLength(1)
    // Sans aucun chantier lu, l'indicateur non plus ne s'ouvre pas.
    tables.chantiers = []
    const autre = await ouvrirEcran()
    expect(autre.container.querySelector('.kpi')!.querySelectorAll('[role="button"]')).toHaveLength(0)
  })

  it('rien en panne, aucun véhicule ; un véhicule en panne se compte', async () => {
    servir({ outils: [element(AU_DEPOT, 'Martelo')] })
    const premier = await ouvrirEcran()
    expect(indicateurs(premier.container).slice(2)).toEqual(['Véhicules 0 aucun véhicule', 'À réparer 0 aucune panne'])
    premier.unmount()
    servir({ outils: avec(VIATURA, { etat: 'en_panne' }) })
    const deuxieme = await ouvrirEcran()
    expect(indicateurs(deuxieme.container).slice(2)).toEqual(['Véhicules 1 1 en panne', 'À réparer 2 Carrinha Um'])
    deuxieme.unmount()
    // En panne à la dernière vérification : les deux indicateurs disent la même chose.
    servir({ outils: [element(VIATURA, 'Carrinha Um', { type: 'vehicule', categorie: null })], verifications: [verification({ lignes: [ligneVerifiee(VIATURA, 'Carrinha Um', { enPanne: true })] })] })
    poserLesMiniGraphiques()
    const troisieme = await ouvrirEcran()
    expect(bulles(troisieme.container.querySelectorAll('.kpi')[2])).toEqual([['c-r', 'Carrinha Um · En panne']])
    expect(indicateurs(troisieme.container).slice(2)).toEqual(['Véhicules 1 1 en panne', 'À réparer 1 Carrinha Um'])
  })
})

describe('vérification du vendredi', () => {
  it('la carte : numéro, état, adresse du chantier, éléments, chef, et le dernier résultat même d’une semaine passée', async () => {
    const lignes = [ligneVerifiee(LOT, 'Escoras', { presents: 3, attendus: 4 })]
    servir({ verifications: [verification({ manquants: 1, observations: 'Une prêtée', lignes })] })
    await ouvrirEcran()
    const carte = carteDe('Obra Alfa')
    expect(textes(carte, '.ref, .st, .cap > span, .fv-res')).toEqual(
      ['CH-001', "À vérifier aujourd'hui", '4 éléments sur le chantier', 'Rui Exemplo', 'Vérifié par Rui Exemplo : 1 manquantVen 20/11 · Une prêtée'])
    expect(carte.querySelector('.fv-res')).toHaveClass('mau')
    expect(textes(carteDe('Obra Beta'), '.ref, .st, .cap > span, .fv-res')).toEqual(['CH-002', 'Aucun outil enregistré', '0 outil sur le chantier', 'Pas encore vérifié'])
  })

  it('chantier déjà vérifié cette semaine : « Vérifier de nouveau », et le bouton n’est plus jaune', async () => {
    servir({ chantiers: contexteDeLaGestion().chantiers.map((c, i) => (i === 0 ? { ...c, etat: 'faite' as const, derniere: verification({ vendredi: '2026-11-27' }) } : c)) })
    await ouvrirEcran()
    const [faite, aFaire] = ['Obra Alfa', 'Obra Beta'].map((titre) => within(carteDe(titre)).getByRole('button'))
    expect([faite, aFaire].map((e) => e.textContent)).toEqual(['Vérifier de nouveau', 'Vérifier maintenant'])
    expect(faite).not.toHaveClass('btn-y')
    expect(aFaire).toHaveClass('btn-y')
  })

  it('sans lire les chantiers ni les fiches : ni numéro ni chef, le reste s’affiche', async () => {
    await ouvrirEcran(undefined, { droits: ferme({ ecrans: ['equipes'], modules: ['chantiers'] }) })
    expect(textes(carteDe('Obra Alfa'), '.ref, .papel')).toEqual([])
    verifier('Obra Alfa')
    expect(within(fenetre()).getByRole('heading', { level: 2 })).toHaveTextContent('Vérification · Obra Alfa')
  })

  it('rien n’est coché d’avance ; valider attend que tout soit marqué', async () => {
    await ouvrirEcran()
    verifier('Obra Alfa')
    expect(within(fenetre()).getByRole('button', { name: 'Valider la vérification' })).toBeDisabled()
    expect(within(fenetre()).getByRole('status')).toHaveTextContent('Encore 4 éléments à marquer.')
    expect(within(fenetre()).getAllByRole('button', { pressed: false })).toHaveLength(6)
    expect(textes(fenetre(), 'h4')).toEqual(['Outils électriques', 'Coffrage et étaiement', 'Machines et équipements', 'Véhicules'])
    expect(within(fenetre()).getByText('Dans le véhicule Carrinha Um')).toBeTruthy()
  })

  it('l’observation s’ouvre pour ce qui manque ou est en panne, et se referme', async () => {
    await ouvrirEcran()
    verifier('Obra Alfa')
    clic('Tout marquer présent')
    expect(screen.queryByRole('textbox', { name: /^Observation sur/ })).toBeNull()
    const panne = screen.getByRole('checkbox', { name: 'En panne Betoneira' })
    fireEvent.click(panne)
    expect(screen.getByRole('textbox', { name: 'Observation sur Betoneira' })).toBeTruthy()
    fireEvent.click(panne)
    fireEvent.click(within(screen.getByRole('group', { name: 'Berbequim' })).getByRole('button', { name: 'Manquant' }))
    expect(screen.getAllByRole('textbox', { name: /^Observation sur/ }).map((e) => e.getAttribute('aria-label'))).toEqual(['Observation sur Berbequim'])
  })

  it('validée : dit le résultat, relit la liste, ferme, et la fenêtre suivante repart de zéro', async () => {
    await ouvrirEcran()
    verifier('Obra Alfa')
    clic('Tout marquer présent')
    remplir('spinbutton', 'Quantité présente de Escoras', '1')
    fireEvent.click(screen.getByRole('checkbox', { name: 'En panne Betoneira' }))
    valider('Valider la vérification')
    await succes('CH-001 : 1 manquant · 1 en panne')
    await fenetreFermee()
    expect(serveur.lectures()).toBe(2)
    verifier('Obra Alfa')
    expect(within(fenetre()).getByRole('status')).toHaveTextContent('Encore 4 éléments à marquer.')
  })

  it('un chantier sans outil se vérifie aussi, avec une remarque', async () => {
    etat.locale = 'pt'
    await ouvrirEcran()
    verifier('Obra Beta')
    expect(within(fenetre()).getByRole('status')).toHaveTextContent('Escreva uma observação para enviar.')
    expect(within(fenetre()).queryByRole('button', { name: 'Marcar tudo presente' })).toBeNull()
    remplir('textbox', 'Observações', 'Falta uma escada')
    valider('Validar a verificação')
    await succes('CH-002: sem ferramentas registadas')
    expect(serveur.envois[0]).toMatchObject({ chantierId: OBRA_B, lignes: [], observations: 'Falta uma escada' })
  })

  it('fermer puis rouvrir rend ce qui était coché, chantier par chantier ; la liste est relue', async () => {
    await ouvrirEcran()
    verifier('Obra Beta')
    remplir('textbox', 'Observations', 'Il manque une échelle')
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await fenetreFermee()
    await waitFor(() => expect(serveur.lectures()).toBe(2))
    verifier('Obra Alfa')
    expect(within(fenetre()).getByRole('textbox', { name: 'Observations' })).toHaveValue('')
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await fenetreFermee()
    verifier('Obra Beta')
    expect(within(fenetre()).getByRole('textbox', { name: 'Observations' })).toHaveValue('Il manque une échelle')
  })

  it('refus : le message reste dans la fenêtre avec la saisie', async () => {
    serveur.envoi = 'coupure'
    await ouvrirEcran()
    verifier('Obra Beta')
    remplir('textbox', 'Observations', 'Il manque une échelle')
    valider('Valider la vérification')
    expect(await erreurDeLaFenetre()).toHaveTextContent("Pas de réseau : rien n'a été enregistré. Réessayez.")
    expect(within(fenetre()).getByRole('textbox', { name: 'Observations' })).toHaveValue('Il manque une échelle')
  })

  it('chantier retiré au responsable entre-temps : la fenêtre se ferme, le message reste', async () => {
    serveur.envoi = { statut: 403, corps: { error: 'chantier_non_affecte' } }
    await ouvrirEcran()
    verifier('Obra Beta')
    remplir('textbox', 'Observations', 'x')
    valider('Valider la vérification')
    await fenetreFermee()
    expect(toast.error).toHaveBeenCalledTimes(1)
    expect(serveur.lectures()).toBe(2)
  })

  it('plus de huit éléments : une recherche masque sans rien enlever, et marque ce qu’elle montre', async () => {
    servir({ outils: Array.from({ length: 9 }, (_, i) => element(`o${i}`, i < 2 ? `Escora ${i}` : `Balde ${i}`, { chantierId: OBRA_A })) })
    await ouvrirEcran()
    verifier('Obra Alfa')
    remplir('searchbox', 'Rechercher sur ce chantier', 'escora')
    clic('Marquer les 2 affichés présents')
    expect(within(fenetre()).getByRole('status')).toHaveTextContent('Encore 7 éléments à marquer.')
    remplir('searchbox', 'Rechercher sur ce chantier', 'introuvable')
    expect(within(fenetre()).getByText('Aucun élément ne correspond à la recherche.')).toBeTruthy()
  })

  it('un chantier vérifié sans outil : la carte et l’historique ne disent pas que tout est présent', async () => {
    servir({ verifications: [verification({ chantierId: OBRA_B, chantierTitre: 'Obra Beta', lignes: [], observations: 'Il manque une échelle' })] })
    await ouvrirEcran()
    expect(textes(carteDe('Obra Beta'), '.fv-res')).toEqual(['Vérifié par Rui Exemplo : Aucun outil enregistréVen 20/11 · Il manque une échelle'])
    fireEvent.click(screen.getByRole('tab', { name: 'Historique' }))
    expect(lignesDuTableau()[0][3]).toBe('Aucun outil enregistré')
  })

  it('une quantité baissée entre-temps : la réponse gardée ne compte plus, l’élément se marque de nouveau', async () => {
    await ouvrirEcran()
    verifier('Obra Alfa')
    clic('Tout marquer présent')
    servir({ outils: avec(LOT, { quantite: 2 }) })
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await waitFor(() => expect(serveur.lectures()).toBe(2))
    verifier('Obra Alfa')
    await waitFor(() => expect(within(fenetre()).getByRole('spinbutton')).toHaveValue(null))
    expect(within(fenetre()).getByRole('status')).toHaveTextContent('Encore 1 élément à marquer.')
  })
})

describe('outils', () => {
  it('filtrer sur un point puis le supprimer : la liste revient à tous les outils, et un nouvel outil part de l’entrepôt', async () => {
    await ouvrirEcran('Outils')
    ecrire('combobox', 'Localisation', `point:${POINT}`)
    expect(lignesDuTableau()).toHaveLength(1)
    fireEvent.click(screen.getByRole('tab', { name: 'Adresses' }))
    servir({ points: [], outils: avec(AU_POINT, { pointId: null }) })
    clic('Supprimer Estaleiro Norte')
    valider('Supprimer')
    await fenetreFermee()
    fireEvent.click(screen.getByRole('tab', { name: 'Outils' }))
    expect(screen.getByRole('combobox', { name: 'Localisation' })).toHaveValue('')
    expect(lignesDuTableau()).toHaveLength(5)
    clic('Ajouter')
    expect(within(fenetre()).getByRole('combobox', { name: 'Localisation' })).toHaveValue('depot')
  })

  it('filtrer sur une catégorie puis en supprimer le dernier outil : elle ne filtre plus', async () => {
    await ouvrirEcran('Outils')
    ecrire('combobox', 'Catégorie', 'mesure')
    servir({ outils: contexteDeLaGestion().outils.filter(({ id }) => id !== AU_POINT) })
    clic('Supprimer Nível laser')
    valider('Supprimer')
    await fenetreFermee()
    await waitFor(() => expect(lignesDuTableau()).toHaveLength(4))
    expect(screen.getByRole('combobox', { name: 'Catégorie' })).toHaveValue('')
  })

  it('un outil dont le chantier n’existe plus : sa fiche le dit, au lieu de montrer l’entrepôt', async () => {
    servir({ outils: avec(AU_DEPOT, { chantierId: 'efface' }) })
    await ouvrirEcran('Outils')
    clic('Modifier Martelo')
    const lieu = within(fenetre()).getByRole('combobox', { name: 'Localisation' })
    expect(lieu).toHaveValue('chantier:efface')
    expect(within(lieu).getByRole('option', { selected: true })).toHaveTextContent('Chantier supprimé')
  })

  it('la recherche trouve aussi le lieu écrit dans le tableau, celui du véhicule compris', async () => {
    await ouvrirEcran('Outils')
    ecrire('searchbox', 'Rechercher', 'carrinha um')
    expect(lignesDuTableau().map(([, nom]) => nom)).toEqual(['BerbequimOutils électriques'])
    ecrire('searchbox', 'Rechercher', 'cliente um')
    expect(lignesDuTableau()).toHaveLength(3)
  })

  it('tout était déjà sur place : le dit', async () => {
    await ouvrirEcran('Outils')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tout sélectionner' }))
    clic('Déplacer la sélection')
    serveur.envoi = { statut: 200, corps: { deplaces: 0 } }
    valider('Déplacer')
    await succes('Rien à déplacer : tout est déjà à cet endroit (Entrepôt)')
    expect(serveur.envois).toHaveLength(1)
  })

  it('un nouvel outil rangé en « Véhicules » : l’écran passe aux véhicules, où il se trouve', async () => {
    await ouvrirEcran('Outils')
    clic('Ajouter')
    remplir('textbox', /^Nom/, 'Carrinha Dois')
    remplir('combobox', 'Catégorie', 'vehicule')
    valider('Ajouter')
    await succes('Carrinha Dois ajouté')
    await waitFor(() => expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Véhicules'))
  })

  it('le tableau : catégorie, référence, quantité, lieu, dernière vérification', async () => {
    const lignes = [ligneVerifiee(LOT, 'Escoras', { presents: 1, attendus: 4 }), ligneVerifiee(EN_PANNE, 'Betoneira', { enPanne: true }), ligneVerifiee(AU_DEPOT, 'Martelo')]
    servir({ outils: avec(AU_DEPOT, { reference: 'M-1', notes: 'Manche neuf' }), verifications: [verification({ lignes })] })
    await ouvrirEcran('Outils')
    expect(lignesDuTableau().map((cellules) => cellules.slice(1, 5))).toEqual([
      ['BerbequimOutils électriques', '1', 'Carrinha UmCliente Um · Obra Alfa', '—'],
      ['Betoneira En panneMachines et équipements', '1', 'Cliente Um · Obra Alfa', '20/11/2026 En panne'],
      ['EscorasCoffrage et étaiement', '4', 'Cliente Um · Obra Alfa', '20/11/2026 Manquant 1/4'],
      ['MarteloOutils à main · M-1Manche neuf', '1', 'Entrepôt', '20/11/2026'],
      ['Nível laserMesure et nivellement', '1', 'Estaleiro Norte', '—'],
    ])
    expect(screen.getByText('5 outils · 8 unités')).toBeTruthy()
  })

  it('recherche par le nom de catégorie affiché, filtres, et un nouvel outil qui les reprend', async () => {
    await ouvrirEcran('Outils')
    ecrire('searchbox', 'Rechercher', 'outils electriques')
    expect(lignesDuTableau().map(([, nom]) => nom)).toEqual(['BerbequimOutils électriques'])
    ecrire('searchbox', 'Rechercher', '')
    ecrire('combobox', 'Localisation', `point:${POINT}`)
    ecrire('combobox', 'Catégorie', 'mesure')
    expect(screen.getByText('1 outil · 1 unité')).toBeTruthy()
    clic('Ajouter')
    expect(within(fenetre()).getByRole('combobox', { name: 'Catégorie' })).toHaveValue('mesure')
    expect(within(fenetre()).getByRole('combobox', { name: 'Localisation' })).toHaveValue(`point:${POINT}`)
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await fenetreFermee()
    ecrire('searchbox', 'Rechercher', 'introuvable')
    expect(screen.getByText('Aucun outil avec ces filtres.')).toBeTruthy()
  })

  it('sans sélection, « Déplacer » le dit ; avec, il compte, envoie et vide la sélection', async () => {
    await ouvrirEcran('Outils')
    clic('Déplacer la sélection')
    expect(toast.error).toHaveBeenCalledWith('Sélectionnez au moins un outil')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Tout sélectionner' }))
    clic('Déplacer la sélection')
    expect(within(fenetre()).getByText('5 outils sélectionnés')).toBeTruthy()
    serveur.envoi = { statut: 200, corps: { deplaces: 4 } }
    valider('Déplacer')
    await succes('4 outils déplacés vers Entrepôt')
    await fenetreFermee()
    expect(screen.queryAllByRole('checkbox', { checked: true })).toEqual([])
  })

  it.each([['Nom', 'textbox', ' ', 'Indiquez un nom.'], ['Quantité', 'spinbutton', '1000', 'La quantité va de 1 à 999.']])('%s à corriger : rien ne part, le champ est signalé', async (champ, role, valeur, message) => {
    await ouvrirEcran('Outils')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Modifier Martelo' }))
    remplir(role, new RegExp(`^${champ}`), valeur)
    valider('Enregistrer')
    expect(await erreurDeLaFenetre()).toHaveTextContent(message)
    expect(within(fenetre()).getByRole(role, { name: new RegExp(`^${champ}`) })).toHaveAttribute('aria-invalid', 'true')
    expect(serveur.envois).toEqual([])
  })

  it('un nouvel outil sans catégorie est refusé ; fermé, il garde sa saisie jusqu’à son enregistrement', async () => {
    await ouvrirEcran('Outils')
    clic('Ajouter')
    remplir('textbox', /^Nom/, 'Scie')
    valider('Ajouter')
    expect(await erreurDeLaFenetre()).toHaveTextContent("Choisissez la catégorie de l'outil.")
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await fenetreFermee()
    clic('Ajouter')
    expect(within(fenetre()).getByRole('textbox', { name: /^Nom/ })).toHaveValue('Scie')
    remplir('combobox', 'Catégorie', 'electroportatif')
    valider('Ajouter')
    await succes('Scie ajouté')
    await fenetreFermee()
    clic('Ajouter')
    expect(within(fenetre()).getByRole('textbox', { name: /^Nom/ })).toHaveValue('')
  })

  it('un outil d’avant les catégories : signalé, et modifiable sans en choisir une', async () => {
    servir({ outils: avec(AU_DEPOT, { categorie: null }) })
    await ouvrirEcran('Outils')
    expect(screen.getByText('1 outil encore sans catégorie : choisissez-la dans « Modifier ».')).toBeTruthy()
    clic('Modifier Martelo')
    valider('Enregistrer')
    await succes('Modifications enregistrées')
    expect(serveur.envois[0]).toMatchObject({ outil: { categorie: null } })
  })

  it('suppression refusée : la fenêtre reste et le dit', async () => {
    serveur.envoi = { statut: 404, corps: { error: 'outil_introuvable' } }
    await ouvrirEcran('Outils')
    clic('Supprimer Martelo')
    expect(propre(fenetre().querySelector('.dlg-p')?.textContent)).toBe("Martelo va être supprimé de l'inventaire.")
    valider('Supprimer')
    expect(await erreurDeLaFenetre()).toHaveTextContent(/^Cet élément a déjà été retiré/)
  })

  it('un double clic n’envoie qu’une fois', async () => {
    await ouvrirEcran('Outils')
    clic('Supprimer Martelo')
    valider('Supprimer')
    fireEvent.submit(fenetre())
    await succes('Martelo supprimé')
    expect(serveur.envois).toHaveLength(1)
  })
})

describe('véhicules', () => {
  it('la carte dit tout ; ce qui manque le dit aussi', async () => {
    const nu = element('v2', 'Carrinha Dois', { type: 'vehicule', categorie: null })
    servir({
      outils: [...avec(VIATURA, { etat: 'en_panne', notes: 'Révision en janvier', responsableId: MEMBRE }), nu],
      verifications: [verification({ lignes: [ligneVerifiee(VIATURA, 'Carrinha Um')] })],
    })
    await ouvrirEcran('Véhicules')
    expect(textes(carteDe('Carrinha Um'), '.fv-mat, .st, .cap, li')).toEqual(
      ['AA-00-BB', 'En panne', 'Cliente Um · Obra Alfa', 'Responsable : Rui Exemplo', 'Révision en janvier', 'Dernière vérification : 20/11/2026', 'Berbequim1'])
    expect(textes(carteDe('Carrinha Dois'), '.fv-mat, .st, .cap, .vazio')).toEqual(['Sans immatriculation', 'Opérationnel', 'Entrepôt', 'Responsable : à indiquer', 'Aucun outil chargé.'])
  })

  it('le responsable prend la couleur de son métier ; un outil chargé en panne le dit', async () => {
    const outils = avec(VIATURA, { responsableId: MEMBRE }).map((o) => (o.id === DANS_VIATURA ? { ...o, etat: 'en_panne' as const } : o))
    servir({ outils })
    await ouvrirEcran('Véhicules')
    expect(textes(carteDe('Carrinha Um'), '.papel, li .st')).toEqual(['Rui Exemplo', 'En panne'])
  })

  it('un responsable qui n’est plus actif reste choisi dans la fiche', async () => {
    servir({ membres: [], outils: avec(VIATURA, { responsableId: MEMBRE }) })
    await ouvrirEcran('Véhicules')
    expect(within(carteDe('Carrinha Um')).getByText("employé qui n'est plus actif")).toBeTruthy()
    clic('Modifier Carrinha Um')
    valider('Enregistrer')
    await succes('Modifications enregistrées')
    expect(serveur.envois[0]).toMatchObject({ outil: { responsableId: MEMBRE } })
  })

  it('supprimer un véhicule chargé dit où restent ses outils', async () => {
    await ouvrirEcran('Véhicules')
    clic('Modifier Carrinha Um')
    clic('Supprimer le véhicule')
    expect(propre(fenetre().querySelector('.dlg-p')?.textContent)).toBe("Carrinha Um va être supprimé de l'inventaire. L'outil qu'il contient reste à « Cliente Um · Obra Alfa ».")
  })

  it('charger : ni ce qui est déjà dedans, ni un véhicule ; décharger : pas vers le même véhicule', async () => {
    await ouvrirEcran('Véhicules')
    clic('Charger un outil dans Carrinha Um')
    expect(textes(fenetre(), 'option')).toEqual(
      ['Martelo (1) · Entrepôt', 'Escoras (4) · Cliente Um · Obra Alfa', 'Betoneira (1) · Cliente Um · Obra Alfa', 'Nível laser (1) · Estaleiro Norte'])
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await fenetreFermee()
    clic('Modifier Carrinha Um')
    clic('Décharger des outils…')
    expect(textes(fenetre(), 'option')).toEqual(['Entrepôt', 'Cliente Um · Obra Alfa', 'Obra Beta', 'Estaleiro Norte'])
  })

  it('base sans les emplacements : le dit, sans proposer de charger', async () => {
    servir({ pointsDisponibles: false, points: [] })
    await ouvrirEcran('Véhicules')
    expect(within(carteDe('Carrinha Um')).getByRole('note')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Charger/ })).toBeNull()
  })
})

describe('adresses', () => {
  it('les points, puis l’entrepôt et les chantiers occupés ; outils en unités, véhicules à part', async () => {
    servir({ outils: [...contexteDeLaGestion().outils, element('o9', 'Tábuas', { quantite: 6, pointId: POINT })] })
    await ouvrirEcran('Adresses')
    const [points, autres] = screen.getAllByRole('table').map((table) => within(table).getAllByRole('row').slice(1).map((ligne) => textes(ligne, 'td').slice(0, 3)))
    expect(points).toEqual([['Estaleiro Norte', 'Rua Exemplo 1', '7']])
    expect(autres).toEqual([['Entrepôt', '1'], ['Cliente Um · Obra Alfa', '61 véhicule']])
  })

  it('cent points au plus ; un point occupé rend ses outils à l’entrepôt', async () => {
    const points = Array.from({ length: 100 }, (_, i) => ({ id: i ? `p${i}` : POINT, nom: `Point ${i}`, adresse: null }))
    servir({ points })
    await ouvrirEcran('Adresses')
    expect(bouton('Ajouter')).toBeDisabled()
    clic('Supprimer Point 0')
    expect(propre(fenetre().querySelector('.dlg-p')?.textContent)).toBe("Point 0 va être supprimé. Les outils qui s'y trouvent passent à l'Entrepôt.")
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await fenetreFermee()
    clic('Supprimer Point 1')
    expect(propre(fenetre().querySelector('.dlg-p')?.textContent)).toBe('Point 1 va être supprimé.')
  })

  it('sans nom : rien ne part ; la saisie d’un nouveau point survit à la fermeture', async () => {
    await ouvrirEcran('Adresses')
    clic('Ajouter')
    remplir('textbox', 'Adresse', 'Rue 9')
    valider('Ajouter')
    expect(await erreurDeLaFenetre()).toHaveTextContent('Indiquez le nom du point de chantier.')
    fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fermer' }))
    await fenetreFermee()
    clic('Ajouter')
    expect(within(fenetre()).getByRole('textbox', { name: 'Adresse' })).toHaveValue('Rue 9')
    expect(serveur.envois).toEqual([])
  })
})

describe('historique', () => {
  const lignes = [
    ligneVerifiee(AU_DEPOT, 'Martelo'), ligneVerifiee(LOT, 'Escoras', { attendus: 4, presents: 2, remarque: 'Prêtées' }),
    ligneVerifiee(EN_PANNE, 'Betoneira', { enPanne: true, reference: 'B-2' }),
  ]

  it('une ligne par vérification ; Entrée sur le nom la déplie, ce qui manque d’abord', async () => {
    servir({ verifications: [verification({ lignes, manquants: 1, enPanne: 1, observations: 'Rien à ajouter' }), verification({ id: 'v0', vendredi: '2026-11-13' })] })
    await ouvrirEcran('Historique')
    expect(lignesDuTableau()).toEqual([
      ['20/11/2026', 'Obra AlfaCH-001', 'RERui Exemplo', '1 manquant · 1 en panne', 'Rien à ajouter'], ['13/11/2026', 'Obra AlfaCH-001', 'RERui Exemplo', 'Tout est présent', ''],
    ])
    const [premier] = screen.getAllByRole('button', { name: 'Obra Alfa' })
    fireEvent.keyDown(premier, { key: 'Enter' })
    expect(textes(document.querySelector('.cl-ficha')!, 'li')).toEqual(['Escoras · « Prêtées »2 manquants sur 4', 'Betoneira (B-2)en panne', 'Marteloprésent'])
    expect(textes(document.querySelector('.cl-ficha')!, '.cap')[0]).toMatch(/^Validée par Rui Exemplo, le 20\/11 à \d\d:\d\d$/)
    fireEvent.click(ligneDe('20/11/2026'))
    expect(document.querySelector('.cl-ficha')).toBeNull()
  })

  it('liste coupée par le serveur : ne donne pas ce nombre comme un total', async () => {
    servir({ verifications: Array.from({ length: 300 }, (_, i) => verification({ id: `v${i}` })) })
    await ouvrirEcran('Historique')
    expect(screen.getByText('Les 300 plus récentes')).toBeTruthy()
    expect(screen.queryByText('300 vérifications')).toBeNull()
  })

  it('une vérification abîmée n’empêche pas de lire les autres', async () => {
    servir({ verifications: [verification({ id: 'v7', chantierTitre: '', vendredi: '', le: '', par: '' }), verification()] })
    await ouvrirEcran('Historique')
    expect(lignesDuTableau().map((cellules) => cellules.slice(0, 3))).toEqual([['—', '—CH-001', '—'], ['20/11/2026', 'Obra AlfaCH-001', 'RERui Exemplo']])
  })
})

describe('droits', () => {
  const responsable = (valeurs: Partial<ContexteOutillage> = {}): Partial<ContexteOutillage> => (
    { gestion: false, rattachement: 'relie', points: [], membres: [], ...valeurs })

  it('un responsable de chantier : la vérification et l’historique, sans l’inventaire', async () => {
    servir(responsable())
    const { container } = await ouvrirEcran()
    expect(screen.getAllByRole('tab').map((onglet) => onglet.textContent)).toEqual(['Vérification du vendredi', 'Historique'])
    expect(indicateurs(container)).toHaveLength(1)
    expect(within(carteDe('Obra Alfa')).getByRole('button')).toBeTruthy()
  })

  it('sa gestion retirée pendant qu’il regarde les outils : retour à la vérification', async () => {
    await ouvrirEcran('Outils')
    servir(responsable())
    clic('Supprimer Martelo')
    valider('Supprimer')
    await waitFor(() => expect(screen.getByRole('tab', { selected: true })).toHaveTextContent('Vérification du vendredi'))
  })

  it.each([['aucun' as const, /^Votre compte n'est relié à aucune fiche employé/], ['ambigu' as const, /^Plusieurs fiches employé/]])('compte sans fiche (%s) : le dit au lieu d’une liste vide', async (rattachement, message) => {
    servir(responsable({ rattachement, chantiers: [] }))
    const { container } = await ouvrirEcran()
    expect(screen.getByRole('status')).toHaveTextContent(message)
    expect(container.querySelector('.fv-g')).toBeNull()
  })

  it('compte sans fiche : pas de faux « 0/0 »', async () => {
    servir(responsable({ rattachement: 'aucun', chantiers: [] }))
    expect(indicateurs((await ouvrirEcran()).container)).toEqual(["Chantiers vérifiés — Pas d'accès"])
  })

  it('aucun chantier : le message dépend de qui regarde', async () => {
    servir({ chantiers: [] })
    const gestion = await ouvrirEcran()
    expect(screen.getByText('Aucun chantier en cours.')).toBeTruthy()
    gestion.unmount()
    servir(responsable({ chantiers: [] }))
    await ouvrirEcran()
    expect(screen.getByText(/^Aucun chantier en cours ne vous est affecté/)).toBeTruthy()
  })
})

describe('lecture', () => {
  it.each([['coupure' as const], [{ refus: 'erreur', statut: 500 }]])('en échec (%s) : le dit, « Réessayer » relit et affiche', async (echec) => {
    serveur.lecture = echec
    monterEcran()
    expect(await screen.findByRole('alert')).toHaveTextContent("L'outillage n'a pas pu être chargé.")
    serveur.lecture = contexteDeLaGestion()
    clic('Réessayer')
    expect(await screen.findByRole('heading', { name: 'Obra Alfa' })).toBeTruthy()
  })

  it.each(['acces_refuse', 'reserve_btp'])('refusée (%s) : pas de nouvel essai proposé', async (refus) => {
    serveur.lecture = { refus, statut: 403 }
    monterEcran()
    await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Chargement'))
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull()
  })

  it('base sans la table : le dit, sans indicateur', async () => {
    servir({ disponible: false })
    const { container } = monterEcran()
    await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Chargement'))
    expect(container.querySelector('.kpi')).toBeNull()
  })

  it('attend les chantiers et les fiches, mais pas indéfiniment', async () => {
    vi.useFakeTimers()
    tables.enLecture = true
    const { container } = monterEcran()
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    expect(screen.getByRole('status')).toHaveTextContent('Chargement…')
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000) })
    expect(container.querySelector('.kpi')).toBeTruthy()
  })

  it('relecture en échec après un enregistrement : ce qui était lu reste', async () => {
    await ouvrirEcran('Outils')
    serveur.lecture = 'coupure'
    clic('Modifier Martelo')
    valider('Enregistrer')
    await waitFor(() => expect(serveur.lectures()).toBe(2))
    expect(ligneDe('Escoras')).toBeTruthy()
  })
})

it('en portugais, aucun mot français nulle part : onglets, fenêtres, messages', async () => {
  etat.locale = 'pt'
  servir({ verifications: [verification({ manquants: 1, lignes: [ligneVerifiee(LOT, 'Escoras', { presents: 1, attendus: 4 })] })] })
  await ouvrirEcran()
  const lus: string[] = []
  const lire = () => lus.push(...paroles(document.body))
  verifier('Obra Alfa')
  lire()
  fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fechar' }))
  await fenetreFermee()
  const ouvertures: Record<string, string[]> = {
    Ferramentas: ['Adicionar', 'Editar Martelo', 'Eliminar Martelo'], Viaturas: ['Adicionar', 'Editar Carrinha Um', 'Carregar uma ferramenta em Carrinha Um'],
    Locais: ['Adicionar', 'Editar Estaleiro Norte', 'Eliminar Estaleiro Norte'], Histórico: [],
  }
  for (const [onglet, fenetres] of Object.entries(ouvertures)) {
    fireEvent.click(screen.getByRole('tab', { name: onglet }))
    lire()
    for (const nom of fenetres) {
      clic(nom)
      lire()
      fireEvent.click(within(fenetre()).getByRole('button', { name: 'Fechar' }))
      await fenetreFermee()
    }
  }
  const francais = /[’èùœ]|\b(?:outils?|chantiers?|véhicules?|panne|présents?|manquants?|vérifi\w*|entrepôt|modifier|supprimer|ajouter|aucune?|vendredi|le|les|des|et|dans)\b/i
  expect(lus.filter((texte) => francais.test(texte))).toEqual([])
})
