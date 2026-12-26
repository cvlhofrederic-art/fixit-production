// Écran actuel « Outillage et véhicules » : ce que les deux autres fichiers d'essai ne tenaient pas encore. Écrits et
// passés avant de sortir la logique de l'écran (26/12/2026) : ils prouvent que rien n'a bougé.

import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import {
  AU_DEPOT, AU_POINT, DANS_VIATURA, EN_PANNE, LOT, MEMBRE, OBRA_A, OBRA_B, POINT, VIATURA,
  contexteDeLaGestion, element, ligneVerifiee, simulerServeurOutillage, verification, type ServeurOutillage,
} from '@/tests/helpers/outillage'

const etat = vi.hoisted(() => ({ locale: 'fr' }))
vi.mock('@/lib/i18n/context', () => ({ useLocale: () => etat.locale, useTranslation: () => ({ t: (c: string) => c }) }))
vi.mock('@/lib/auth/jeton-acces', () => ({ jetonAcces: async () => 'tok' }))
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), warning: vi.fn() } }))

import { toast } from 'sonner'
import { OutillageSection } from '@/components/dashboard/btp/OutillageSection'

let serveur: ServeurOutillage
beforeEach(() => { etat.locale = 'fr'; serveur = simulerServeurOutillage() })
afterEach(() => { vi.unstubAllGlobals(); vi.clearAllMocks() })

const bouton = (name: string | RegExp) => screen.getByRole('button', { name })
const clic = (name: string | RegExp) => fireEvent.click(bouton(name))
const ouvrir = async (onglet?: string) => {
  render(<OutillageSection />)
  await screen.findByRole('button', { name: 'Historique' })
  if (onglet) clic(onglet)
}
const ecrire = (role: string, name: string | RegExp, value: string) => fireEvent.change(screen.getByRole(role, { name }), { target: { value } })
const ligneDe = (texte: string) => screen.getAllByRole('row').find(r => r.textContent?.includes(texte)) as HTMLElement
const carteDe = (texte: string) => screen.getByText(texte).closest('.v5-card') as HTMLElement

describe('lecture et envoi', () => {
  it('lit la route avec le fuseau du téléphone, le jeton, et jamais depuis le cache', async () => {
    await ouvrir()
    const [{ url, init }] = serveur.requetes
    expect(url).toBe(`/api/btp/outillage?fuseau=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`)
    expect(init).toMatchObject({ cache: 'no-store', headers: { Authorization: 'Bearer tok' } })
  })

  it.each([['coupure' as const], [{ refus: 'erreur', statut: 500 }]])('lecture en échec (%s) : le dit, « Réessayer » relit et affiche', async (echec) => {
    serveur.lecture = echec
    render(<OutillageSection />)
    expect(await screen.findByText('L’outillage n’a pas pu être chargé.')).toBeTruthy()
    serveur.lecture = contexteDeLaGestion()
    clic('Réessayer')
    expect(await screen.findByText('Obra Alfa')).toBeTruthy()
    expect(serveur.lectures()).toBe(2)
  })

  it('relecture en échec après un enregistrement : ce qui était lu reste à l’écran', async () => {
    await ouvrir('Outils')
    serveur.lecture = 'coupure'
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Modifier' }))
    clic('Enregistrer')
    await waitFor(() => expect(serveur.lectures()).toBe(2))
    expect(ligneDe('Escoras')).toBeTruthy()
  })
})

describe('Vérification du vendredi', () => {
  const derniere = verification({ manquants: 2, enPanne: 1, vendredi: '2026-11-27', le: '2026-11-27T10:00:00Z' })

  it('compte les chantiers vérifiés et ce qui manque ; dit le résultat et qui a vérifié', async () => {
    const lu = contexteDeLaGestion()
    serveur.lecture = { ...lu, chantiers: [{ ...lu.chantiers[0], etat: 'faite', derniere }, lu.chantiers[1]] }
    await ouvrir()
    expect(screen.getByText('1/2 chantiers vérifiés cette semaine · 2 éléments manquants')).toBeTruthy()
    const carte = within(carteDe('Obra Alfa'))
    expect(carte.getByText('Vérifiée')).toBeTruthy()
    expect(carte.getByText('2 manquants · 1 en panne')).toBeTruthy()
    expect(carte.getByText(/^Vérifiée par Rui Exemplo, le 27\/11 à \d\d:\d\d :/)).toBeTruthy()
    // La viatura du chantier et l'outil rangé dedans comptent.
    expect(carte.getByText('4 éléments enregistrés')).toBeTruthy()
    expect(carte.getByRole('button', { name: 'Vérifier de nouveau' })).toBeTruthy()
    expect(within(carteDe('Obra Beta')).getByText('Aucun outil enregistré')).toBeTruthy()
  })

  it.each([
    ['en_retard' as const, 'En retard (vendredi 20/11)'],
    ['prochaine' as const, 'Prochaine : vendredi 27/11'],
  ])('état %s : « %s »', async (etatDuChantier, texte) => {
    const lu = contexteDeLaGestion({ aujourdhui: '2026-11-25', vendredi: '2026-11-20' })
    serveur.lecture = { ...lu, chantiers: [{ ...lu.chantiers[0], etat: etatDuChantier }] }
    await ouvrir()
    expect(screen.getByText(texte)).toBeTruthy()
  })

  it('un élément présent mais en panne : la remarque s’ouvre et part, avec la liste dans l’ordre des catégories', async () => {
    await ouvrir()
    fireEvent.click(within(carteDe('Obra Alfa')).getByRole('button', { name: 'Vérifier maintenant' }))
    expect(screen.getByText('Encore 4 éléments à marquer.')).toBeTruthy()
    clic('Tout marquer présent')
    const betoneira = screen.getByText('Betoneira').closest('li') as HTMLElement
    fireEvent.click(within(betoneira).getByRole('checkbox', { name: 'En panne' }))
    ecrire('textbox', 'Remarque sur Betoneira', '  Moteur bloqué ')
    clic('Valider la vérification')
    await waitFor(() => expect(serveur.envois).toHaveLength(1))
    expect(serveur.envois[0]).toMatchObject({
      action: 'valider', chantierId: OBRA_A, observations: null,
      lignes: [
        { outilId: DANS_VIATURA, presents: 1, enPanne: false, remarque: null },
        { outilId: LOT, presents: 4, enPanne: false, remarque: null },
        { outilId: EN_PANNE, presents: 1, enPanne: true, remarque: 'Moteur bloqué' },
        { outilId: VIATURA, presents: 1, enPanne: false, remarque: null },
      ],
    })
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('Vérification de « Obra Alfa » enregistrée.'))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Valider la vérification' })).toBeNull())
    expect(serveur.lectures()).toBe(2)
  })

  it('le nombre présent reste entre 0 et la quantité ; vidé, l’élément n’est plus marqué', async () => {
    await ouvrir()
    fireEvent.click(within(carteDe('Obra Alfa')).getByRole('button', { name: 'Vérifier maintenant' }))
    const nombre = screen.getByRole('spinbutton') as HTMLInputElement
    const lus = ['9', '-3', '2.7', ''].map(value => { fireEvent.change(nombre, { target: { value } }); return nombre.value })
    expect(lus).toEqual(['4', '0', '2', ''])
    expect(screen.getByText('Encore 4 éléments à marquer.')).toBeTruthy()
  })

  it('envoi refusé pour une autre raison : le formulaire et la saisie restent, sans relire', async () => {
    serveur.envoi = 'coupure'
    await ouvrir()
    fireEvent.click(within(carteDe('Obra Beta')).getByRole('button', { name: 'Vérifier maintenant' }))
    ecrire('textbox', /^Remarques/, 'Il manque une échelle')
    clic('Valider la vérification')
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Pas de réseau : rien n’a été enregistré. Réessayez.'))
    expect(screen.getByRole('textbox', { name: /^Remarques/ })).toHaveValue('Il manque une échelle')
    expect(serveur.lectures()).toBe(1)
  })

  it('« Annuler » ferme le formulaire sans rien envoyer, et relit la liste', async () => {
    await ouvrir()
    fireEvent.click(within(carteDe('Obra Alfa')).getByRole('button', { name: 'Vérifier maintenant' }))
    clic('Annuler')
    expect(screen.queryByRole('button', { name: 'Valider la vérification' })).toBeNull()
    await waitFor(() => expect(serveur.lectures()).toBe(2))
    expect(serveur.envois).toEqual([])
  })

  it.each([
    [true, 'Aucun chantier en cours.'],
    [false, 'Aucun chantier en cours ne vous est affecté. Si vous pensez que c’est une erreur, prévenez votre responsable.'],
  ])('sans chantier, gestion %s : « %s »', async (gestion, texte) => {
    serveur.lecture = contexteDeLaGestion({ gestion, rattachement: 'relie', chantiers: [] })
    await ouvrir()
    expect(screen.getByText(texte)).toBeTruthy()
  })

  it('deux fiches portent l’adresse du compte : le dit', async () => {
    serveur.lecture = contexteDeLaGestion({ gestion: false, rattachement: 'ambigu' })
    await ouvrir()
    expect(screen.getByText('Plusieurs fiches employé portent votre adresse e-mail : prévenez votre gérant.')).toBeTruthy()
  })
})

describe('Outils', () => {
  it('modifie un outil : tout ce qui est saisi part, puis la liste est relue', async () => {
    await ouvrir('Outils')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Modifier' }))
    ecrire('textbox', /^Nom/, ' Marteau ')
    ecrire('textbox', 'Référence / n° de série', '')
    ecrire('spinbutton', 'Quantité', '3')
    ecrire('combobox', 'Emplacement', `point:${POINT}`)
    ecrire('combobox', 'État', 'en_panne')
    ecrire('textbox', 'Notes', 'Manche fendu')
    clic('Enregistrer')
    await waitFor(() => expect(serveur.envois).toEqual([{
      action: 'modifier', id: AU_DEPOT,
      outil: { type: 'outil', categorie: 'main', nom: 'Marteau', reference: null, quantite: 3, chantierId: null, pointId: POINT, viaturaId: null, etat: 'en_panne', notes: 'Manche fendu' },
    }]))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('« Marteau » enregistré.'))
    await waitFor(() => expect(serveur.lectures()).toBe(2))
  })

  it.each(['0', '1000', '1.5'])('quantité %s refusée avant l’envoi, le formulaire reste', async (value) => {
    await ouvrir('Outils')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Modifier' }))
    ecrire('spinbutton', 'Quantité', value)
    clic('Enregistrer')
    expect(toast.error).toHaveBeenCalledWith('Indiquez un nom et une quantité entre 1 et 999.')
    expect(serveur.envois).toEqual([])
    expect(bouton('Enregistrer')).toBeTruthy()
  })

  it('retire un outil après confirmation ; un refus le dit et ne relit pas', async () => {
    await ouvrir('Outils')
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Retirer' }))
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Non' }))
    expect(serveur.envois).toEqual([])
    serveur.envoi = { statut: 404, corps: { error: 'outil_introuvable' } }
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Retirer' }))
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Oui' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Cet élément a déjà été retiré ou n’existe plus. Rechargez la page.'))
    expect(serveur.envois).toEqual([{ action: 'retirer', id: AU_DEPOT }])
    expect(serveur.lectures()).toBe(1)
    serveur.envoi = { statut: 200, corps: {} }
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Retirer' }))
    fireEvent.click(within(ligneDe('Martelo')).getByRole('button', { name: 'Oui' }))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('« Martelo » retiré du répertoire.'))
    await waitFor(() => expect(serveur.lectures()).toBe(2))
  })

  it('la sélection ne garde que ce qui est affiché ; un seul déplacé se dit au singulier', async () => {
    await ouvrir('Outils')
    clic('Tout (5)')
    fireEvent.click(screen.getByRole('checkbox', { name: 'Sélectionner tous les outils affichés' }))
    expect(screen.getByText('5 sélectionnés')).toBeTruthy()
    ecrire('combobox', 'Filtrer par emplacement', `point:${POINT}`)
    expect(screen.getByText('1 sélectionné')).toBeTruthy()
    fireEvent.change(within(screen.getByRole('region')).getByRole('combobox'), { target: { value: `chantier:${OBRA_B}` } })
    clic('Déplacer')
    await waitFor(() => expect(serveur.envois).toEqual([{ action: 'deplacer', ids: [AU_POINT], chantierId: OBRA_B, pointId: null, viaturaId: null }]))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('1 élément déplacé vers « Obra Beta ».'))
  })

  it.each([
    [{ presents: 1, attendus: 4 }, 'Manquant 1/4 · vendredi 20/11'],
    [{ enPanne: true }, 'En panne · vendredi 20/11'],
    [{ presents: 4, attendus: 4 }, 'Présent · vendredi 20/11'],
  ])('dernière vérification %o : « %s »', async (valeurs, texte) => {
    const recente = verification({ lignes: [ligneVerifiee(LOT, 'Escoras', valeurs)] })
    const ancienne = verification({ id: 'v0', vendredi: '2026-11-13', lignes: [ligneVerifiee(LOT, 'Escoras', { presents: 0 })] })
    serveur.lecture = contexteDeLaGestion({ verifications: [recente, ancienne] })
    await ouvrir('Outils')
    expect(within(ligneDe('Escoras')).getByText(texte)).toBeTruthy()
  })
})

describe('Véhicules', () => {
  it('la carte dit tout : immatriculation, emplacement, responsable, notes, panne, contenu', async () => {
    const lu = contexteDeLaGestion()
    const outils = lu.outils.map(o => (o.id === VIATURA ? { ...o, etat: 'en_panne' as const, notes: 'Révision en janvier', responsableId: MEMBRE } : o))
    serveur.lecture = { ...lu, outils }
    await ouvrir('Véhicules')
    const carte = within(screen.getByText('Révision en janvier').closest('.v5-card') as HTMLElement)
    for (const texte of [' · AA-00-BB', 'En panne', 'Emplacement : Cliente Um · Obra Alfa', 'Responsable : Rui Exemplo', 'Outils dans ce véhicule (1)', ' · Outillage électroportatif']) {
      expect(carte.getByText((_, noeud) => noeud?.textContent === texte)).toBeTruthy()
    }
  })

  it('un responsable dont la fiche n’est plus active se dit sur la carte', async () => {
    const lu = contexteDeLaGestion({ membres: [] })
    serveur.lecture = { ...lu, outils: lu.outils.map(o => (o.id === VIATURA ? { ...o, responsableId: MEMBRE } : o)) }
    await ouvrir('Véhicules')
    expect(screen.getByText('Responsable : employé qui n’est plus actif')).toBeTruthy()
  })

  it('charge un outil, puis relit ; retire le véhicule', async () => {
    await ouvrir('Véhicules')
    ecrire('combobox', 'Outil à charger dans Carrinha Um', AU_DEPOT)
    clic('Charger')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('« Martelo » chargé dans « Carrinha Um ».'))
    clic('Retirer')
    expect(screen.getByText('Retirer ce véhicule ? L’outil qu’il contient reste à « Cliente Um · Obra Alfa ».')).toBeTruthy()
    clic('Oui')
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('« Carrinha Um » retiré du répertoire.'))
    expect(serveur.envois).toEqual([
      { action: 'deplacer', ids: [AU_DEPOT], chantierId: null, pointId: null, viaturaId: VIATURA },
      { action: 'retirer', id: VIATURA },
    ])
    await waitFor(() => expect(serveur.lectures()).toBe(3))
  })
})

describe('Lieux', () => {
  it('modifie un point ; sans nom, rien ne part', async () => {
    await ouvrir('Lieux')
    clic('Modifier')
    ecrire('textbox', /^Nom/, ' ')
    clic('Enregistrer')
    expect(toast.error).toHaveBeenCalledWith('Indiquez le nom du point de chantier.')
    ecrire('textbox', /^Nom/, 'Base nord')
    ecrire('textbox', 'Adresse', '')
    clic('Enregistrer')
    await waitFor(() => expect(serveur.envois).toEqual([{ action: 'modifier_point', id: POINT, point: { nom: 'Base nord', adresse: null } }]))
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('« Base nord » enregistré.'))
  })

  it('compte le dépôt et les chantiers, contenu des véhicules compris ; cent points au plus', async () => {
    const points = Array.from({ length: 100 }, (_, i) => ({ id: `p${i}`, nom: `Point ${i}`, adresse: null }))
    serveur.lecture = contexteDeLaGestion({ points })
    await ouvrir('Lieux')
    expect(within(carteDe('Dépôt')).getByText('1 élément')).toBeTruthy()
    expect(within(screen.getByText('Cliente Um · Obra Alfa').closest('li') as HTMLElement).getByText('4 éléments')).toBeTruthy()
    expect(bouton('+ Nouveau point de chantier')).toBeDisabled()
  })
})

describe('Historique', () => {
  it('une vérification ouverte dit qui, quand, les remarques, et ce qui manque d’abord', async () => {
    serveur.lecture = contexteDeLaGestion({
      verifications: [verification({
        manquants: 1, enPanne: 1, observations: 'Rien à ajouter',
        lignes: [
          ligneVerifiee(AU_DEPOT, 'Martelo'),
          ligneVerifiee(LOT, 'Escoras', { attendus: 4, presents: 2, remarque: 'Prêtées' }),
          ligneVerifiee(EN_PANNE, 'Betoneira', { enPanne: true, reference: 'B-2' }),
        ],
      })],
    })
    await ouvrir('Historique')
    const detail = screen.getByText('Obra Alfa').closest('details') as HTMLElement
    expect(within(detail).getByText('1 manquant · 1 en panne')).toBeTruthy()
    expect(detail.textContent).toContain('Validée par Rui Exemplo, le 20/11 à')
    expect(detail.textContent).toContain('Remarques : Rien à ajouter')
    expect(within(detail).getAllByRole('listitem', { hidden: true }).map(li => li.textContent)).toEqual([
      '🔧 Escoras: 2 manquants sur 4 · « Prêtées »', '🔧 Betoneira (B-2): en panne', '🔧 Martelo: présent',
    ])
  })

  it('sans vérification : le dit', async () => {
    await ouvrir('Historique')
    expect(screen.getByText('Aucune vérification sur les 12 dernières semaines.')).toBeTruthy()
  })
})

it('un élément sans catégorie connue reste dans la vérification', async () => {
  const lu = contexteDeLaGestion()
  serveur.lecture = { ...lu, outils: [element('6b7c8d9e-0f1a-4b2c-9d3e-4f5a6b7c8e01', 'Objet non classé', { categorie: null, chantierId: OBRA_A })] }
  await ouvrir()
  fireEvent.click(within(carteDe('Obra Alfa')).getByRole('button', { name: 'Vérifier maintenant' }))
  expect(screen.getByText('Objet non classé')).toBeTruthy()
})
