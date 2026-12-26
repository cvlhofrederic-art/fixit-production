/**
 * Écran Outils et véhicules du design final : chaque bouton qui écrit envoie exactement ce qu'envoie l'écran actuel. Chaque cas
 * fait le même geste sur les deux écrans, puis compare les requêtes : méthode, adresse, en-têtes et contenu.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'

const etat = vi.hoisted(() => ({ tables: { chantiers: [], membres: [], enLecture: false } as unknown }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => 'fr', useTranslation: () => ({ t: (c: string) => c, locale: 'fr' }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))
vi.mock('@/lib/hooks/use-btp-data', () => ({ useBTPData: (demande: { table: 'chantiers' }) => lectureDesTables(etat.tables as Tables)(demande) }))

import { OutillageSection } from '@/components/dashboard/btp/OutillageSection'
import { AU_DEPOT, MEMBRE, OBRA_B, POINT, VIATURA, contexteDeLaGestion, simulerServeurOutillage } from '../helpers/outillage'
import {
  carteDe, clic, ecrire, fenetre, lectureDesTables, ligneDe, ouvrirEcran, remplir, tablesDeLaSociete, valider, type Tables,
} from '../helpers/outillage-final'

beforeEach(() => { etat.tables = tablesDeLaSociete() })
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

const dansLaLigne = (texte: string, nom: string | RegExp) => fireEvent.click(within(ligneDe(texte)).getByRole('button', { name: nom }))
const ancienneCarte = (texte: string) => screen.getByText(texte).closest('.v5-card') as HTMLElement
const choisir = (racine: HTMLElement, value: string) => fireEvent.change(within(racine).getByRole('combobox'), { target: { value } })

interface Geste {
  onglet: [ancien: string, final: string]
  ancien: () => void | Promise<void>
  final: () => void | Promise<void>
}

/** Remplit le formulaire d'un outil ou d'un véhicule ; seuls quelques noms de champs changent d'un écran à l'autre. */
const fiche = (noms: { ecrit: typeof ecrire; reference: string; lieu: string; etat: string }, reference: string) => {
  const { ecrit } = noms
  ecrit('textbox', /^Nom/, ' Nouveau ')
  ecrit('textbox', noms.reference, reference)
  ecrit('combobox', noms.lieu, `chantier:${OBRA_B}`)
  ecrit('combobox', noms.etat, 'en_panne')
  ecrit('textbox', 'Notes', 'À graisser')
}
const ANCIENS = { ecrit: ecrire, lieu: 'Emplacement', etat: 'État' }
const FINAUX = { ecrit: remplir, lieu: 'Localisation', etat: 'Statut' }
const SERIE = 'Référence / n° de série'
const observations = 'Rien à dire'

const GESTES: Record<string, Geste> = {
  'créer un outil': {
    onglet: ['Outils', 'Outils'],
    ancien: () => { clic('+ Ajouter un outil'); ecrire('combobox', /^Catégorie/, 'mesure'); ecrire('spinbutton', 'Quantité', '7'); fiche({ reference: SERIE, ...ANCIENS }, 'S-1'); clic('Enregistrer') },
    final: () => { clic('Ajouter'); remplir('combobox', 'Catégorie', 'mesure'); remplir('spinbutton', 'Quantité', '7'); fiche({ reference: SERIE, ...FINAUX }, 'S-1'); valider('Ajouter') },
  },
  'modifier un outil': {
    onglet: ['Outils', 'Outils'],
    ancien: () => { dansLaLigne('Martelo', 'Modifier'); fiche({ reference: SERIE, ...ANCIENS }, ''); clic('Enregistrer') },
    final: () => { dansLaLigne('Martelo', /^Modifier/); fiche({ reference: SERIE, ...FINAUX }, ''); valider('Enregistrer') },
  },
  'supprimer un outil': {
    onglet: ['Outils', 'Outils'],
    ancien: () => { dansLaLigne('Martelo', 'Retirer'); dansLaLigne('Martelo', 'Oui') },
    final: () => { dansLaLigne('Martelo', 'Supprimer Martelo'); valider('Supprimer') },
  },
  'déplacer la sélection': {
    onglet: ['Outils', 'Outils'],
    ancien: () => {
      fireEvent.click(within(ligneDe('Nível laser')).getByRole('checkbox')); fireEvent.click(within(ligneDe('Martelo')).getByRole('checkbox'))
      choisir(screen.getByRole('region'), `viatura:${VIATURA}`); clic('Déplacer')
    },
    final: () => {
      fireEvent.click(within(ligneDe('Nível laser')).getByRole('checkbox')); fireEvent.click(within(ligneDe('Martelo')).getByRole('checkbox'))
      clic('Déplacer la sélection'); choisir(fenetre(), `viatura:${VIATURA}`); valider('Déplacer')
    },
  },
  'créer un véhicule': {
    onglet: ['Véhicules', 'Véhicules'],
    ancien: () => { clic('+ Ajouter un véhicule'); fiche({ reference: 'Immatriculation', ...ANCIENS }, 'AA-11-BB'); ecrire('combobox', /Responsable/, MEMBRE); clic('Enregistrer') },
    final: () => { clic('Ajouter'); fiche({ reference: 'Immatriculation', ...FINAUX }, 'AA-11-BB'); remplir('combobox', 'Responsable', MEMBRE); valider('Ajouter') },
  },
  'modifier un véhicule': {
    onglet: ['Véhicules', 'Véhicules'],
    ancien: () => { clic('Modifier'); ecrire('textbox', 'Notes', 'Pneus'); clic('Enregistrer') },
    final: () => { clic('Modifier Carrinha Um'); remplir('textbox', 'Notes', 'Pneus'); valider('Enregistrer') },
  },
  'supprimer un véhicule': {
    onglet: ['Véhicules', 'Véhicules'],
    ancien: () => { clic('Retirer'); clic('Oui') },
    final: () => { clic('Modifier Carrinha Um'); clic('Supprimer le véhicule'); valider('Supprimer') },
  },
  'charger un outil': {
    onglet: ['Véhicules', 'Véhicules'],
    ancien: () => { ecrire('combobox', /Outil à charger/, AU_DEPOT); clic('Charger') },
    final: () => { clic('Charger un outil dans Carrinha Um'); choisir(fenetre(), AU_DEPOT); valider('Charger') },
  },
  'créer un point': {
    onglet: ['Lieux', 'Adresses'],
    ancien: () => { clic('+ Nouveau point de chantier'); ecrire('textbox', /^Nom/, ' Base '); ecrire('textbox', 'Adresse', 'Rue 2'); clic('Enregistrer') },
    final: () => { clic('Ajouter'); remplir('textbox', /^Nom/, ' Base '); remplir('textbox', 'Adresse', 'Rue 2'); valider('Ajouter') },
  },
  'modifier un point': {
    onglet: ['Lieux', 'Adresses'],
    ancien: () => { clic('Modifier'); ecrire('textbox', 'Adresse', ''); clic('Enregistrer') },
    final: () => { clic('Modifier Estaleiro Norte'); remplir('textbox', 'Adresse', ''); valider('Enregistrer') },
  },
  'supprimer un point': {
    onglet: ['Lieux', 'Adresses'],
    ancien: () => { clic('Supprimer'); clic('Oui, supprimer') },
    final: () => { clic('Supprimer Estaleiro Norte'); valider('Supprimer') },
  },
  'valider une vérification': {
    onglet: ['Vérification du vendredi', 'Vérification du vendredi'],
    ancien: () => {
      fireEvent.click(within(ancienneCarte('Obra Alfa')).getByRole('button', { name: 'Vérifier maintenant' })); clic('Tout marquer présent')
      ecrire('spinbutton', /./, '3'); ecrire('textbox', 'Remarque sur Escoras', ' Une prêtée '); ecrire('textbox', /^Remarques/, observations); clic('Valider la vérification')
    },
    final: () => {
      fireEvent.click(within(carteDe('Obra Alfa')).getByRole('button')); clic('Tout marquer présent')
      remplir('spinbutton', /./, '3'); remplir('textbox', 'Observation sur Escoras', ' Une prêtée '); remplir('textbox', 'Observations', observations); valider('Valider la vérification')
    },
  },
}

/** Requêtes d'écriture d'un écran : tout ce qui part, l'adresse et les en-têtes compris. */
async function envoisDe(monter: () => Promise<unknown>, geste: () => void | Promise<void>) {
  const serveur = simulerServeurOutillage()
  await monter()
  await geste()
  await waitFor(() => expect(serveur.envois).toHaveLength(1))
  const envoi = serveur.requetes.find(({ init }) => init?.method === 'POST')!
  cleanup()
  return { url: envoi.url, ...envoi.init, body: serveur.envois[0] }
}

describe('mêmes envois que l’écran actuel', () => {
  it.each(Object.entries(GESTES))('%s', async (_, { onglet: [ancienOnglet, onglet], ancien, final }) => {
    const attendu = await envoisDe(async () => {
      render(<OutillageSection />)
      fireEvent.click(await screen.findByRole('button', { name: ancienOnglet }))
    }, ancien)
    const lu = await envoisDe(() => ouvrirEcran(onglet), final)
    expect(lu).toEqual(attendu)
    expect(lu).toMatchObject({ url: '/api/btp/outillage', method: 'POST', body: { action: expect.any(String) } })
  })

  it('décharger un véhicule : seulement ce qui est coché, vers le lieu choisi', async () => {
    const lu = await envoisDe(() => ouvrirEcran('Véhicules'), () => {
      clic('Modifier Carrinha Um')
      clic('Décharger des outils…')
      expect(within(fenetre()).getByRole('button', { name: 'Décharger' })).toBeDisabled()
      fireEvent.click(within(fenetre()).getByRole('checkbox', { name: 'Berbequim (1)' }))
      choisir(fenetre(), `point:${POINT}`)
      valider('Décharger')
    })
    expect(lu.body).toEqual({ action: 'deplacer', ids: [contexteDeLaGestion().outils[1].id], chantierId: null, pointId: POINT, viaturaId: null })
  })

  it('la catégorie « Véhicules » fait d’un nouvel outil un véhicule, qui ne se range pas dans un autre', async () => {
    const lu = await envoisDe(() => ouvrirEcran('Outils'), () => {
      ecrire('combobox', 'Localisation', `viatura:${VIATURA}`)
      clic('Ajouter')
      remplir('textbox', /^Nom/, 'Carrinha Dois')
      remplir('spinbutton', 'Quantité', '4')
      expect(screen.queryByRole('combobox', { name: 'Responsable' })).toBeNull()
      remplir('combobox', 'Catégorie', 'vehicule')
      expect(screen.getByRole('spinbutton', { name: 'Quantité' })).toHaveAttribute('readonly')
      expect(fenetre().querySelector('option[value^="viatura:"]')).toBeNull()
      ecrire('combobox', 'Responsable', MEMBRE)
      valider('Ajouter')
    })
    expect(lu.body).toEqual({
      action: 'creer',
      outil: { type: 'vehicule', categorie: null, nom: 'Carrinha Dois', reference: null, quantite: 1, chantierId: null, pointId: null, viaturaId: null, etat: 'ok', notes: null, responsableId: MEMBRE },
    })
  })
})
