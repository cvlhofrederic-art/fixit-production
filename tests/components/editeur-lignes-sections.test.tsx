// Sept dernières sections de l'éditeur final : phases, paiement, garanties, notes, pièces jointes et déchets. Mots selon la
// langue de l'écran, loi selon le pays de la société, textes enregistrés dans la langue de la société.
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const langue = vi.hoisted(() => ({ locale: 'fr' as 'fr' | 'pt' }))
vi.mock('@/lib/i18n/context', async (original) => ({
  traducteurPour: (await original<typeof import('@/lib/i18n/context')>()).traducteurPour,
  useTranslation: () => ({ t: (cle: string) => cle, locale: langue.locale }),
  useLocale: () => langue.locale,
}))
vi.mock('@/lib/supabase', async () => (await import('../helpers/mocks-formulaires-devis')).supabaseNavigateur())
vi.mock('sonner', async () => (await import('../helpers/mocks-formulaires-devis')).notifications())
vi.mock('@/lib/document-sync', async () => (await import('../helpers/mocks-formulaires-devis')).synchroMuette())
vi.mock('@/lib/fetch-authentifie', async () => (await import('../helpers/mocks-formulaires-devis')).fetchAuthentifieVide())

import { supabase } from '@/lib/supabase'
import type { Artisan } from '@/lib/types'
import { propre } from '../helpers/ecran-final'
import { banc, chiffrer, choixDe, cliquer, ecrire, ligne, ouvrir, section, sections, SOCIETE_FR, SOCIETE_PT } from '../helpers/editeur-lignes'
import { formulaireIsoleParTest } from '../helpers/mocks-formulaires-devis'

formulaireIsoleParTest()
beforeEach(() => { langue.locale = 'fr' })
afterEach(() => { vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: null } } as never) })

/** Compte connecté dont le serveur répond ainsi, selon l'adresse. */
function reponses(selon: Record<string, unknown>) {
  vi.mocked(supabase.auth.getSession).mockResolvedValue({ data: { session: { access_token: 'x' } } } as never)
  vi.stubGlobal('fetch', vi.fn(async (url: unknown) => Response.json(Object.entries(selon).find(([debut]) => String(url).startsWith(debut))?.[1] ?? {})))
}

const avecPhases = {
  docType: 'devis', status: 'brouillon', materialLines: [], fraisLines: [], lines: [ligne(1, 'Ravalement', { priceHT: 1000 })], acomptesEnabled: true,
  acomptes: [
    { id: 'a1', ordre: 1, label: 'Acompte 1', pourcentage: 33.33, declencheur: 'À la signature' },
    { id: 'a2', ordre: 2, label: 'Acompte 2', pourcentage: 66.67, declencheur: 'À la livraison' },
  ],
}
const PHASES = 'ACOMPTES & PAIEMENT ÉCHELONNÉ'
const textes = (selecteur: string) => [...document.querySelectorAll(selecteur)].map((e) => propre(e.textContent))

describe('phases', () => {
  it('répartition toute faite : parts, moments, barre et montants du PDF', async () => {
    await ouvrir({ ouvert: { ...avecPhases, acomptesEnabled: false } })
    expect(document.querySelector('.oc-fas')).toBeNull()
    cliquer('50 / 30 / 20')
    expect(banc.ed.acomptesEnabled).toBe(true)
    expect(banc.ed.acomptes.map(({ pourcentage, declencheur }) => [pourcentage, declencheur])).toEqual([[50, 'À la signature'], [30, 'À mi-chantier'], [20, 'À la livraison']])
    expect(textes('.oc-fb b')).toEqual(['50 %', '30 %', '20 %'])
    expect(textes('.oc-fas td.n b')).toEqual(['600 €', '360 €', '240 €'])
    expect(section(PHASES).getByRole('status')).toHaveTextContent('Total : 100 %')
    cliquer(/à l'achèvement/)
    expect(banc.ed.acomptes).toHaveLength(1)
  })

  it('la dernière phase porte le centime d’arrondi, comme sur le PDF', async () => {
    await ouvrir({ ouvert: avecPhases })
    expect(textes('.oc-fas td.n b')).toEqual(['399,96 €', '800,04 €'])
    expect(textes('.oc-fb b')).toEqual(['33,33 %', '66,67 %'])
  })

  it('pourcentage, moment, ajout et retrait ; un total incomplet dit ce qui se règle à part', async () => {
    await ouvrir({ ouvert: avecPhases })
    chiffrer(screen.getByLabelText('Pourcentage, phase 1'), '20,5')
    ecrire(screen.getByLabelText('Phase 1'), 'À mi-chantier')
    expect(banc.ed.acomptes[0]).toMatchObject({ pourcentage: 20.5, declencheur: 'À mi-chantier' })
    const total = section(PHASES).getByRole('status')
    expect(total).toHaveClass('bad')
    expect(propre(total.textContent)).toMatch(/^Total : 87,17 % · les 12,83 % restants seront réglés séparément$/)
    cliquer('Ajouter une phase')
    expect(banc.ed.acomptes).toHaveLength(3)
    cliquer('Supprimer la phase 3')
    cliquer('Supprimer la phase 2')
    expect(banc.ed.acomptes).toHaveLength(1)
  })

  it('99,99 % ne se dit pas 100 %', async () => {
    const [premiere, seconde] = avecPhases.acomptes
    await ouvrir({ ouvert: { ...avecPhases, acomptes: [premiere, { ...seconde, pourcentage: 66.66 }] } })
    expect(propre(section(PHASES).getByRole('status').textContent)).toBe('Total : 99,99 % · les 0,01 % restants seront réglés séparément')
  })

  it('au-delà de 100 % : à corriger', async () => {
    await ouvrir({ ouvert: avecPhases })
    chiffrer(screen.getByLabelText('Pourcentage, phase 1'), '80')
    expect(section(PHASES).getByRole('status')).toHaveTextContent('doit faire 100 %')
  })

  it('supprimées au clavier : le clavier passe à la phase voisine, puis au bouton qui en ajoute', async () => {
    await ouvrir()
    cliquer('50 / 30 / 20')
    for (const [supprimee, suivante] of [[3, 'Supprimer la phase 2'], [1, 'Supprimer la phase 1'], [1, 'Ajouter une phase']] as const) {
      const bouton = screen.getByRole('button', { name: `Supprimer la phase ${supprimee}` })
      bouton.focus()
      fireEvent.click(bouton)
      await waitFor(() => expect(screen.getByRole('button', { name: suivante })).toHaveFocus())
    }
  })

  it('coupées puis reprises : les phases n’ont pas bougé ; enregistrées comme défaut pour les prochains devis', async () => {
    await ouvrir({ ouvert: avecPhases })
    cliquer('Sans échéancier')
    expect(banc.ed.acomptesEnabled).toBe(false)
    cliquer('Sans échéancier')
    expect(banc.ed.acomptes.map(({ pourcentage }) => pourcentage)).toEqual([33.33, 66.67])
    cliquer('Enregistrer comme défaut')
    expect(Object.values({ ...localStorage }).some((valeur) => valeur.includes('33.33'))).toBe(true)
  })

  it('un moment inconnu du logiciel reste celui du document', async () => {
    await ouvrir({ ouvert: { ...avecPhases, acomptes: [{ ...avecPhases.acomptes[0], pourcentage: 100, declencheur: 'Au clos couvert' }] } })
    expect(screen.getByLabelText('Phase 1')).toHaveValue('Au clos couvert')
  })

  it('en portugais, les moments sont traduits et leur valeur enregistrée ne change pas', async () => {
    langue.locale = 'pt'
    await ouvrir({ societe: SOCIETE_PT, ouvert: avecPhases })
    expect(screen.getByLabelText('Fase 1')).toHaveValue('À la signature')
    expect(choixDe(screen.getByLabelText('Fase 1'))).not.toContain('À la signature')
  })
})

describe('paiement', () => {
  it('une suggestion pose le délai du logiciel', async () => {
    await ouvrir()
    cliquer('30 jours')
    expect(banc.ed.paymentDelay).toBe('30 jours')
    cliquer('À réception')
    expect(screen.getByLabelText(/^Délai de paiement/)).toHaveValue(banc.ed.paymentDelay)
  })

  it('les cinq mentions s’écrivent dans le document', async () => {
    await ouvrir()
    const { ed } = banc
    ecrire(screen.getByLabelText(/^Mode de paiement/), 'Chèque')
    ecrire(screen.getByLabelText(/^Pénalités de retard/), '12 %')
    ecrire(screen.getByLabelText(/^Frais de recouvrement/), '45 €')
    expect(banc.ed).toMatchObject({ paymentMode: 'Chèque', penaltyRate: '12 %', recoveryFee: '45 €', escompte: ed.escompte })
    expect(choixDe(screen.getByLabelText(/^Escompte/)).length).toBeGreaterThan(1)
  })

  it.each([
    ['fr', SOCIETE_FR, /art\. L\. 441-10/, /art\. L\. 441-9 : obligatoire même si nul/],
    ['pt', SOCIETE_FR, /art\. L\. 441-10/, /art\. L\. 441-9: obrigatório mesmo se for nulo/],
    ['fr', SOCIETE_PT, /DL n\.º 62\/2013/, null],
    ['pt', SOCIETE_PT, /DL n\.º 62\/2013/, null],
  ] as const)('écran %s : la loi est celle du pays de la société', async (locale, societe, penalites, escompte) => {
    langue.locale = locale
    const { container } = await ouvrir({ societe })
    expect(container.textContent).toMatch(penalites)
    if (escompte) expect(container.textContent).toMatch(escompte)
    else expect(container.textContent).not.toContain('441-9')
  })

  it.each([
    ['montré', true, /FR00TEST · BIC TESTFR/], ['masqué par la case du profil', false, /son affichage est décoché dans Mon profil/],
  ] as const)('IBAN %s', async (_, affiche, attendu) => {
    reponses({ '/api/artisan-payment-info': { paiement_modes: [{ type: 'virement', actif: true, iban: 'FR00TEST', bic: 'TESTFR' }], paiement_mention_devis: affiche } })
    const { container } = await ouvrir()
    await waitFor(() => expect(propre(container.textContent)).toMatch(attendu))
    expect(container.textContent?.includes('FR00TEST')).toBe(affiche)
  })
})

describe('garanties', () => {
  it.each([
    ['fr', SOCIETE_FR, 'GARANTIES LÉGALES', /art\. 1792/, 'fr'],
    ['pt', SOCIETE_FR, 'GARANTIAS LEGAIS', /art\. 1792/, 'fr'],
    ['fr', SOCIETE_PT, 'GARANTIES LÉGALES', /art\. 1225\.º do Código Civil/, 'pt'],
    ['pt', SOCIETE_PT, 'GARANTIAS LEGAIS', /art\. 1225\.º do Código Civil/, 'pt'],
  ] as const)('écran %s : texte du pays de la société, en lecture seule', async (locale, societe, titre, loi, lang) => {
    langue.locale = locale
    await ouvrir({ societe })
    const zone = section(titre).getByRole('textbox')
    expect(zone).toHaveAttribute('readonly')
    expect(zone).toHaveAttribute('lang', lang)
    expect((zone as HTMLTextAreaElement).value).toMatch(loi)
  })

  it('la garantie de conformité ne vaut que pour un particulier', async () => {
    await ouvrir({ societe: { ...SOCIETE_FR, categories: ['maconnerie'] } as unknown as Artisan, ouvert: { ...avecPhases, clientType: 'professionnel', clientSiret: '12345678900012' } })
    const zone = section('GARANTIES LÉGALES').getByRole('textbox') as HTMLTextAreaElement
    expect(zone.value).not.toContain('L. 217-3')
    expect(section('GARANTIES LÉGALES').getByText(/pour un client professionnel/)).toBeInTheDocument()
  })

  it('mentions automatiques : rétractation et médiation pour un particulier français, jamais au Portugal', async () => {
    const { container, unmount } = await ouvrir()
    expect(container.textContent).toContain('DROIT DE RÉTRACTATION')
    expect(container.textContent).toContain('Médiation de la consommation')
    unmount()
    await ouvrir({ societe: SOCIETE_PT })
    expect(document.body.textContent).not.toContain('RÉTRACTATION')
    expect(document.body.textContent).toContain('Lei n.º 144/2015')
  })
})

describe('notes', () => {
  it('le remerciement s’ajoute à la suite, dans la langue de la société', async () => {
    langue.locale = 'fr'
    await ouvrir({ societe: SOCIETE_PT, ouvert: { ...avecPhases, notes: 'Accès pela rua' } })
    cliquer('Merci pour votre confiance')
    expect(banc.ed.notes).toBe('Accès pela rua\nObrigado pela sua confiança.')
    ecrire(section('NOTES COMPLÉMENTAIRES').getByRole('textbox'), '')
    cliquer('Merci pour votre confiance')
    expect(banc.ed.notes).toBe('Obrigado pela sua confiança.')
  })

  it('repliées : leur début, sur une ligne', async () => {
    await ouvrir({ ouvert: { ...avecPhases, notes: 'Prévoir un accès par la cour arrière, clé chez la gardienne le matin seulement' } })
    expect(document.querySelector('[data-sec=notes] .oc-dr')?.textContent).toBe('Prévoir un accès par la cour arrière, clé chez la gardienne l…')
  })
})

describe('rapport et photos', () => {
  const RAPPORT = {
    id: 'r1', rapportNumber: 'RAP-7', motif: 'Fissure en façade', interventionDate: '2030-06-05', startTime: '08:00', endTime: '10:00', siteAddress: '1 rue du Test',
    status: 'termine', travaux: ['a', 'b'],
  }

  it('rapport choisi puis retiré ; l’écran dit qu’il ne s’enregistre pas', async () => {
    localStorage.setItem('fixit_rapports_art-lignes', JSON.stringify([RAPPORT]))
    await ouvrir()
    const zone = section('RAPPORT ET PHOTOS À JOINDRE')
    await waitFor(() => expect(choixDe(zone.getByLabelText('Rapport'))).toEqual(['Aucun', 'RAP-7 · Fissure en façade · 05/06/2030']))
    ecrire(zone.getByLabelText('Rapport'), 'r1')
    expect(banc.ed.attachedRapportId).toBe('r1')
    expect(zone.getByText('Terminé')).toBeInTheDocument()
    expect(propre(zone.getByText(/de 08:00 à 10:00/).textContent)).toContain('2 travaux réalisés')
    expect(zone.getByText(/ils ne sont pas enregistrés avec le document/)).toBeInTheDocument()
    ecrire(zone.getByLabelText('Rapport'), '')
    expect(banc.ed.attachedRapportId).toBeNull()
  })

  it('photos cochées une à une, toutes, puis aucune', async () => {
    const photo = (id: string, label: string) => ({ id, url: `https://photos.test/${id}.jpg`, label, taken_at: '2030-06-05T10:00:00Z' })
    reponses({ '/api/artisan-photos': { data: [photo('a', 'Avant'), photo('b', '')] } })
    await ouvrir()
    const zone = section('RAPPORT ET PHOTOS À JOINDRE')
    fireEvent.click(await zone.findByRole('checkbox', { name: /Avant/ }))
    expect([...banc.ed.selectedPhotoIds]).toEqual(['a'])
    expect(document.querySelector('[data-sec=joints] .oc-dr')?.textContent).toMatch(/1.photo$/)
    cliquer('Tout sélectionner', zone)
    expect(propre(zone.getByRole('status').textContent)).toBe('2 photos sélectionnées, en annexe du PDF')
    expect(zone.getByRole('checkbox', { name: /Photo chantier/ })).toBeChecked()
    cliquer('Tout désélectionner', zone)
    expect(banc.ed.selectedPhotoIds.size).toBe(0)
  })

  it('rien à joindre : dit où prendre une photo et où créer un rapport', async () => {
    await ouvrir()
    const zone = section('RAPPORT ET PHOTOS À JOINDRE')
    await waitFor(() => expect(zone.getByText(/Aucune photo disponible/)).toBeInTheDocument())
    expect(zone.getByText(/Aucun rapport disponible/)).toBeInTheDocument()
    expect(zone.getByLabelText('Rapport')).toBeDisabled()
  })
})

describe('déchets', () => {
  it('les sept renseignements, et la nature enregistrée quand son nom à l’écran est plus long', async () => {
    await ouvrir()
    const champs: [RegExp, string][] = [
      [/^Déchets de chantier/, 'Inertes et non dangereux non inertes'], [/^Quantité estimée/, '2,5'], [/^Unité/, 'benne'],
      [/^Installation de collecte/, 'Centre de tri'], [/^Adresse de l'installation/, '2 rue du Test'], [/^Tri sur chantier/, 'Tri à la source'], [/^Coût de gestion/, 'Inclus'],
    ]
    const zone = section('GESTION DES DÉCHETS')
    for (const [nom, valeur] of champs) ecrire(zone.getByLabelText(nom), valeur)
    expect(banc.ed.dechetsChantier).toMatchObject({
      nature: 'Inertes et non dangereux non inertes', quantiteEstimee: '2,5', unite: 'benne', installationNom: 'Centre de tri',
      installationAdresse: '2 rue du Test', modalitesTri: 'Tri à la source', coutGestion: 'Inclus',
    })
    expect(propre(document.querySelector('[data-sec=dechets] .oc-dr')?.textContent)).toBe('Inertes et non dangereux non inertes (mixte) · 2,5 benne')
  })

  it.each([['fr', /Loi AGEC/, /Estimation des déchets du chantier/], ['pt', /Lei francesa AGEC/, /Estimativa dos resíduos da obra/]] as const)(
    'écran %s : loi AGEC pour une société française seulement', async (locale, agec, neutre) => {
      langue.locale = locale
      const { container, unmount } = await ouvrir()
      expect(container.textContent).toMatch(agec)
      unmount()
      await ouvrir({ societe: SOCIETE_PT })
      expect(document.body.textContent).toMatch(neutre)
      expect(document.body.textContent).not.toMatch(/AGEC, d/)
    })
})

describe('lecture', () => {
  it('ni section facultative vide, ni bouton, ni pièce jointe', async () => {
    const { container } = await ouvrir({ genre: 'facture', lecture: true, ouvert: { ...avecPhases, docType: 'facture', status: 'envoye', docNumber: 'FACT-1', dechetsChantier: undefined, notes: ' ' } })
    expect(sections(container)).not.toContain('NOTES COMPLÉMENTAIRES')
    expect(sections(container)).not.toContain('RAPPORT ET PHOTOS À JOINDRE')
    expect(container.querySelectorAll('button')).toHaveLength(0)
    expect(section('CONDITIONS DE PAIEMENT').getByLabelText(/^Mode de paiement/)).toBeDisabled()
  })

  it('phases en textes, puis absentes quand l’échéancier est coupé', async () => {
    const emis = { ...avecPhases, status: 'envoye', docNumber: 'DEV-1' }
    const { container, unmount } = await ouvrir({ lecture: true, ouvert: emis })
    expect(textes('.oc-fas .oc-vl')).toEqual(['À la signature', '33,33 %', 'À la livraison', '66,67 %'])
    expect(container.querySelector('.oc-pre')?.childElementCount).toBe(0)
    unmount()
    await ouvrir({ lecture: true, ouvert: { ...emis, acomptesEnabled: false } })
    expect(screen.queryByRole('heading', { name: PHASES })).toBeNull()
  })

  it('une section repliable se replie au clavier', async () => {
    await ouvrir()
    const repli = section('NOTES COMPLÉMENTAIRES').getByRole('button', { expanded: true })
    fireEvent.keyDown(repli, { key: 'Enter' })
    expect(repli).toHaveAttribute('aria-expanded', 'false')
    // Le titre est dans l'onglet, hors du bouton : il fait partie de son nom.
    expect(repli).toHaveAccessibleName(/^NOTES COMPLÉMENTAIRES /)
  })
})
