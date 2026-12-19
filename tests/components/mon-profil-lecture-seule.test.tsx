// tests/components/mon-profil-lecture-seule.test.tsx
//
// « Mon profil » (components/dashboard/SettingsSection.tsx) en lecture seule (07/12/2026). Un compte invité d'une
// société BTP, sans fiche à lui et sans le module `settings` en FULL (par défaut le comptable et les salariés de
// terrain), y voit la fiche de SA société, que le serveur refuse de lui laisser modifier (peutModifierFicheSociete,
// lib/btp/fiche-societe.ts : /api/artisan-settings, /api/save-logo, /api/artisan-payment-info). Jusque-là, chaque champ
// se modifiait et chaque enregistrement finissait en refus. Champs texte en lecture seule (le texte se sélectionne,
// l'IBAN se copie), cases à cocher et listes désactivées ; son mot de passe, son design et le lien de réservation de la
// société restent. Un salarié de terrain ne reçoit que l'en-tête de la fiche (ficheEnTeteSeulement) : ce qu'il n'a pas
// reçu n'est pas affiché, et cette fiche suffit à mettre la page en lecture seule. Ce que la page passe à Mon profil,
// compte par compte : tests/pro-dashboard/coquille-btp.test.tsx ; la règle :
// tests/lib/peut-modifier-fiche-de-mon-profil.test.ts. Données fictives.
import React from 'react'
import fs from 'node:fs'
import path from 'node:path'
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

// Jeton de la session simulée : nul dans le cas « sans session ».
const session = vi.hoisted(() => ({ jeton: 'jeton-essai' as string | null }))
vi.mock('@/lib/supabase', () => {
  // Requête chaînable : profiles_artisan.select().eq().single() (zones et conditions d'intervention) ; fiche vide, les
  // zones viennent alors de la fiche de la société reçue avec le tableau de bord.
  const ficheVide = { data: { intervention_zones: null, conditions_intervention: null }, error: null }
  const requete: Record<string, unknown> = { single: async () => ficheVide }
  for (const methode of ['select', 'eq', 'update']) requete[methode] = () => requete
  const getSession = async () => ({ data: { session: session.jeton ? { access_token: session.jeton } : null } })
  return { supabase: { from: () => requete, auth: { getSession } } }
})
// next/image n'est pas simulé : sans photo ni logo (fiche et aperçus vides), « Mon profil » ne rend aucune <Image>.
vi.mock('sonner', () => ({ toast: { info: vi.fn(), success: vi.fn(), error: vi.fn() } }))

import { toast } from 'sonner'
import { LanguageProvider } from '@/lib/i18n/context'
import { estFicheEnTeteSeulement } from '@/lib/documents/identite-documents'
import type { Artisan } from '@/lib/types'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import SettingsSection from '@/components/dashboard/SettingsSection'

type Langue = 'fr' | 'pt'
type Proprietes = React.ComponentProps<typeof SettingsSection>
type Paiement = 'lu' | 'refuse'

/** Compte invité sans fiche à lui : le tableau de bord lui montre la fiche de sa société (`fiche_societe_id`). */
const INVITE = {
  id: 'compte-invite', user_id: 'compte-invite', fiche_societe_id: 'fiche-societe', company_name: 'Exemple Construções',
  slug: 'exemple-construcoes', categories: [],
  intervention_zones: { regions: ['Norte', "Provence-Alpes-Côte d'Azur"], departments: ['13 - Porto'], cities: ['Porto'] },
  conditions_intervention: null,
} as unknown as Artisan
/**
 * Salarié de terrain (ouvrier, chef de chantier…) : sans droit sur les documents, il ne reçoit que l'en-tête de la fiche
 * de sa société (ficheEnTeteSeulement, lib/btp/titulaire-documents.ts) ; le tableau de bord y pose son compte et la fiche.
 */
const INVITE_EN_TETE = {
  id: 'compte-invite', user_id: 'compte-societe', fiche_societe_id: 'fiche-societe', company_name: 'Exemple Construções',
  logo_url: null, language: 'pt', legal_form: 'Lda.',
} as unknown as Artisan
/** Artisan, ou gérant titulaire : sa propre fiche. */
const TITULAIRE = { id: 'fiche-1', user_id: 'compte-1', company_name: 'Exemple Rénovation', slug: 'exemple-renovation', categories: [] } as unknown as Artisan

const FORMULAIRE: Proprietes['settingsForm'] = {
  company_name: 'Exemple Construções', email: 'contacto@exemplo.test', phone: '+351 200 000 000', bio: 'Obras de exemplo.',
  auto_block_duration_minutes: 240, auto_reply_message: 'Resposta de exemplo.', zone_radius_km: 30, rcs_number: 'RC-0000',
  ape_code: '43390', share_capital: '5 000', tva_intra: 'PT000000000', insurance_name: 'Seguradora de exemplo',
  insurance_number: 'AP-0000', insurance_coverage: 'Portugal continental', insurance_type: 'rc_pro', insurance_expiry: '',
  mediator_name: 'Centro de exemplo', mediator_url: 'https://exemplo.test',
}

/** Modes de paiement de la société, tels que /api/artisan-payment-info les rend (IBAN fictif). */
const MODES = [
  { type: 'virement', iban: 'PT50000000000000000000000', bic: 'EXEMPTPL', titulaire: 'Titular de exemplo', actif: true },
  { type: 'stripe', lien: '', actif: false },
  { type: 'cheque', ordre: '', actif: false },
  { type: 'especes', actif: true },
  { type: 'autre', description: '', actif: false },
]
/** Les cinq modes actifs : chacun montre alors son champ (lien, ordre, description). */
const MODES_TOUS = [
  { type: 'virement', iban: 'PT50000000000000000000000', bic: 'EXEMPTPL', titulaire: 'Titular de exemplo', actif: true },
  { type: 'stripe', lien: 'https://pagamento.exemplo.test', actif: true },
  { type: 'cheque', ordre: 'Ordem de exemplo', actif: true },
  { type: 'especes', actif: true },
  { type: 'autre', description: 'Outro modo de exemplo', actif: true },
]

const TEXTES = {
  fr: {
    sousTitre: 'Informations de votre société en lecture seule : seuls le gérant et les comptes qu’il autorise peuvent les modifier.',
    sousTitreModifiable: 'Gérez vos informations personnelles et professionnelles.',
    noteEnTete: 'Les coordonnées, les mentions légales et les réglages de votre société ne sont pas transmis à votre compte.',
    profil: fr.proDash.settings.profilProfessionnel, motDePasse: fr.proDash.settings.securityTitle,
    lienReservation: fr.proDash.settings.lienReservation,
    agenda: fr.proDash.settings.parametresAgenda, validationAuto: fr.proDash.settings.validationAutoRdv,
    paiement: 'Informations de paiement', zones: 'Zones d', conditions: 'Visite et démarrage des travaux',
    paiementIllisible: 'Vos informations de paiement n’ont pas pu être lues. Rechargez la page pour les afficher et les modifier.',
    mentionsLegales: 'Informations légales (Kbis)',
    ongletDept: '📍 Département', ongletVille: '🏙️ Ville', aideClavier: '↑↓ naviguer',
  },
  pt: {
    sousTitre: 'Informações da sua empresa só de leitura: apenas o gerente e as contas que ele autorizar podem alterá-las.',
    sousTitreModifiable: 'Faça a gestão das suas informações pessoais e profissionais.',
    noteEnTete: 'Os contactos, os dados legais e as definições da sua empresa não são partilhados com a sua conta.',
    profil: pt.proDash.settings.profilProfessionnel, motDePasse: pt.proDash.settings.securityTitle,
    lienReservation: pt.proDash.settings.lienReservation,
    agenda: pt.proDash.settings.parametresAgenda, validationAuto: pt.proDash.settings.validationAutoRdv,
    paiement: 'Informações de pagamento', zones: 'Zonas de intervenção', conditions: 'Visita e início da obra',
    paiementIllisible: 'Não foi possível ler as suas informações de pagamento. Recarregue a página para as ver e alterar.',
    mentionsLegales: 'Informações legais (Certidão permanente)',
    ongletDept: '📍 Distrito', ongletVille: '🏙️ Localidade', aideClavier: '↑↓ navegar',
  },
} as const

const reponse = (corps: unknown, status: number) => new Response(JSON.stringify(corps), { status, headers: { 'Content-Type': 'application/json' } })

afterEach(() => {
  vi.unstubAllGlobals()
  session.jeton = 'jeton-essai'
})

/**
 * Monte Mon profil. `ficheEnTete` : ce que la page décide à la lecture de la fiche (app/(commun)/pro/dashboard/page.tsx),
 * par défaut d'après la fiche passée, comme elle.
 */
async function afficherMonProfil(langue: Langue, { ficheModifiable, paiement = 'lu', modes = MODES, orgRole = 'pro_societe', artisan = INVITE, ficheEnTete = estFicheEnTeteSeulement(artisan) }: {
  ficheModifiable?: boolean; paiement?: Paiement; modes?: typeof MODES; orgRole?: string; artisan?: Artisan; ficheEnTete?: boolean
} = {}) {
  vi.stubGlobal('fetch', vi.fn(async (adresse: RequestInfo | URL) => {
    if (String(adresse).includes('/api/artisan-payment-info')) {
      return paiement === 'lu'
        ? reponse({ paiement_modes: modes, paiement_mention_devis: true, paiement_mention_facture: false }, 200)
        : reponse({ error: 'refus', code: 'aucun_droit_paiement' }, 403)
    }
    return reponse({}, 200)
  }))
  const proprietes: Proprietes = {
    artisan, initials: 'EC', orgRole, settingsForm: FORMULAIRE, setSettingsForm: vi.fn(), savingSettings: false,
    saveSettings: vi.fn(), autoAccept: true, toggleAutoAccept: vi.fn(), profilePhotoPreview: '', setProfilePhotoPreview: vi.fn(),
    profilePhotoFile: null, setProfilePhotoFile: vi.fn(), profilePhotoUploading: false, uploadDocument: vi.fn(),
    setProfilePhotoUploading: vi.fn(), uploadMsg: null, setUploadMsg: vi.fn(), ficheEnTeteSeulement: ficheEnTete,
    // Absente, comme chez l'appelant qui ne la passe pas : fiche modifiable.
    ...(ficheModifiable === undefined ? {} : { ficheModifiable }),
  }
  let rendu: ReturnType<typeof render> | undefined
  await act(async () => {
    rendu = render(<LanguageProvider initialLocale={langue}><SettingsSection {...proprietes} /></LanguageProvider>)
  })
  // Lectures au montage : modes de paiement, zones et conditions d'intervention.
  await act(async () => { await new Promise((resoudre) => setTimeout(resoudre, 30)) })
  // Plus rien en chargement : sans cela, une carte absente ne prouverait rien.
  await waitFor(() => expect(screen.queryAllByText(/^(Chargement|A carregar)\.\.\.$/)).toHaveLength(0))
  return (rendu as ReturnType<typeof render>).container
}

/** Carte de Mon profil dont le titre contient ce texte. */
function carte(titre: string): HTMLElement {
  const element = screen.getAllByText(titre, { exact: false }).map((e) => e.closest('.v5-card')).find(Boolean)
  if (!element) throw new Error(`carte « ${titre} » introuvable`)
  return element as HTMLElement
}
type Champ = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
const champs = (racine: Element) => Array.from(racine.querySelectorAll<Champ>('input, select, textarea'))
/**
 * Verrouillé comme il se doit en lecture seule : un champ texte en readOnly, sans être désactivé (le texte se
 * sélectionne, l'IBAN se copie) ; une case à cocher ou une liste désactivée (readOnly n'empêche ni de cocher ni de choisir).
 */
function verrouille(champ: Champ): boolean {
  if (champ instanceof HTMLSelectElement || champ.type === 'checkbox' || champ.type === 'radio') return champ.disabled
  return champ.readOnly && !champ.disabled
}
const boutons = (racine: Element) => Array.from(racine.querySelectorAll('button'))
/** Boutons qui enregistrent ou effacent la fiche : « 💾 … », « 🗑️ Réinitialiser », « + Ajouter ». */
const boutonsDEcriture = (racine: Element) => boutons(racine).filter((b) => /^(💾|🗑️|\+ )/u.test((b.textContent ?? '').trim()))
/** Adresses que la page a lues (fetch simulé). */
const adressesLues = () => vi.mocked(fetch).mock.calls.map(([adresse]) => String(adresse))

const LANGUES = ['fr', 'pt'] as const
const SITE = process.env.NEXT_PUBLIC_APP_URL || 'https://vitfix.io'
// Le comptable (fiche entière) et le salarié de terrain (fiche réduite à l'en-tête, sans l'adresse publique). Le lien de
// réservation mène à la fiche publique de la société : par son adresse, ou par son identifiant (la page redirige vers
// l'adresse quand la fiche en a une), jamais par le compte du salarié, qui n'a pas de fiche. Fiche d'une Lda.
// portugaise : sa page portugaise (voir « fiche en portugais » plus bas) ; d'une société française : /artisan/<…>.
const CAS_LECTURE_SEULE = LANGUES.flatMap((langue) => [
  { langue, fiche: 'entière', artisan: INVITE, lien: `${SITE}/artisan/exemple-construcoes` },
  { langue, fiche: 'réduite à l’en-tête', artisan: INVITE_EN_TETE, lien: `${SITE}/pt/empresa/fiche-societe` },
  {
    langue, fiche: 'réduite à l’en-tête, société française',
    artisan: { ...INVITE_EN_TETE, language: 'fr', legal_form: 'SARL' } as unknown as Artisan,
    lien: `${SITE}/artisan/fiche-societe`,
  },
])

describe('Mon profil en lecture seule (compte invité sans droit sur la fiche de sa société)', () => {
  it.each(LANGUES)('%s : le sous-titre dit pourquoi, et aucun bouton n’enregistre ni n’efface quoi que ce soit', async (langue) => {
    const page = await afficherMonProfil(langue, { ficheModifiable: false })
    expect(screen.getByText(TEXTES[langue].sousTitre)).toBeInTheDocument()
    expect(screen.queryByText(TEXTES[langue].sousTitreModifiable)).toBeNull()
    expect(boutonsDEcriture(page).map((b) => b.textContent)).toEqual([])
    expect(page.querySelector('.set-layout')).toHaveClass('set-lecture-seule')
    // Fiche entière (le comptable) : tout est montré, sans la phrase du salarié de terrain.
    expect(screen.queryByText(TEXTES[langue].noteEnTete)).toBeNull()
  })

  it.each(LANGUES)('%s : profil, mentions légales et assurance en lecture seule ; ni photo ni logo à envoyer', async (langue) => {
    const page = await afficherMonProfil(langue, { ficheModifiable: false })
    const profil = carte(TEXTES[langue].profil)
    const lus = champs(profil)
    // Nom, e-mail, téléphone, présentation, quatre mentions légales, six champs d'assurance et de médiation.
    expect(lus).toHaveLength(14)
    for (const champ of lus) expect(verrouille(champ), champ.outerHTML).toBe(true)
    // Le texte reste sélectionnable : seule la liste du type d'assurance est désactivée.
    expect(lus.filter((champ) => champ.disabled).map((champ) => champ.tagName)).toEqual(['SELECT'])
    expect(screen.getByDisplayValue('contacto@exemplo.test')).toHaveAttribute('readonly')
    expect(page.querySelectorAll('input[type="file"]')).toHaveLength(0)
    expect(boutons(profil)).toHaveLength(0)
  })

  it.each(LANGUES)('%s : modes de paiement de la société affichés, rien à cocher ni à enregistrer, l’IBAN se copie', async (langue) => {
    await afficherMonProfil(langue, { ficheModifiable: false, paiement: 'lu' })
    const paiement = carte(TEXTES[langue].paiement)
    const iban = screen.getByDisplayValue('PT50000000000000000000000')
    expect(iban).toHaveAttribute('readonly')
    expect(iban).toBeEnabled()
    const lus = champs(paiement)
    // Cinq modes, IBAN, BIC et titulaire du virement, puis « sur les devis » et « sur les factures ».
    expect(lus).toHaveLength(10)
    for (const champ of lus) expect(verrouille(champ), champ.outerHTML).toBe(true)
    expect(lus.filter((champ) => champ.disabled)).toHaveLength(7)
    expect(boutons(paiement)).toHaveLength(0)
  })

  it.each(LANGUES)('%s : les cinq modes actifs, chacun avec son champ, aucun modifiable', async (langue) => {
    await afficherMonProfil(langue, { ficheModifiable: false, modes: MODES_TOUS })
    const lus = champs(carte(TEXTES[langue].paiement))
    // Cinq modes, IBAN, BIC, titulaire, lien, ordre, description, puis « sur les devis » et « sur les factures ».
    expect(lus).toHaveLength(13)
    for (const champ of lus) expect(verrouille(champ), champ.outerHTML).toBe(true)
    expect(lus.filter((champ) => champ.disabled)).toHaveLength(7)
    expect(screen.getByDisplayValue('https://pagamento.exemplo.test')).toHaveAttribute('readonly')
  })

  it.each(LANGUES)('%s : lecture des modes refusée → pas de carte, plutôt que des modes vides', async (langue) => {
    await afficherMonProfil(langue, { ficheModifiable: false, paiement: 'refuse' })
    expect(screen.queryByText(TEXTES[langue].paiement)).toBeNull()
  })

  it.each(LANGUES)('%s : sans session, rien n’a été lu → pas de carte, plutôt que les modes par défaut', async (langue) => {
    session.jeton = null
    await afficherMonProfil(langue, { ficheModifiable: false })
    expect(screen.queryByText(TEXTES[langue].paiement)).toBeNull()
    expect(adressesLues().filter((adresse) => adresse.includes('/api/artisan-payment-info'))).toEqual([])
  })

  it.each(LANGUES)('%s : agenda sans « Validation automatique », réponse automatique en lecture seule', async (langue) => {
    await afficherMonProfil(langue, { ficheModifiable: false })
    const agenda = carte(TEXTES[langue].agenda)
    expect(screen.queryByText(TEXTES[langue].validationAuto)).toBeNull()
    expect(screen.getByDisplayValue('Resposta de exemplo.')).toHaveAttribute('readonly')
    const lus = champs(agenda)
    expect(lus).toHaveLength(1)
    for (const champ of lus) expect(verrouille(champ), champ.outerHTML).toBe(true)
    expect(boutons(agenda)).toHaveLength(0)
  })

  it.each(LANGUES)('%s : conditions d’intervention grisées, sans bouton', async (langue) => {
    await afficherMonProfil(langue, { ficheModifiable: false })
    const conditions = carte(TEXTES[langue].conditions)
    const lus = champs(conditions)
    expect(lus.length).toBeGreaterThan(0)
    // Nombres, dates et listes de la carte : désactivés, comme pendant sa lecture ou un enregistrement.
    for (const champ of lus) expect(champ, champ.outerHTML).toBeDisabled()
    expect(boutons(conditions)).toHaveLength(0)
  })

  it.each(LANGUES)('%s : zones de la société affichées dans les trois onglets, sans case active, ni saisie, ni retrait', async (langue) => {
    await afficherMonProfil(langue, { ficheModifiable: false })
    const zones = carte(TEXTES[langue].zones)
    expect(zones.textContent).toContain('Norte')
    const cases = champs(zones)
    expect(cases.length).toBeGreaterThan(0)
    for (const champ of cases) expect(champ, champ.outerHTML).toBeDisabled()
    expect(zones.querySelectorAll('.set-zone-tag-remove')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: TEXTES[langue].ongletDept }))
    expect(zones.textContent).toContain('13 - Porto')
    expect(champs(zones)).toHaveLength(0)
    expect(zones.querySelectorAll('.set-zone-tag-remove')).toHaveLength(0)

    fireEvent.click(screen.getByRole('button', { name: TEXTES[langue].ongletVille }))
    expect(zones.querySelector('.set-selected-box')?.textContent).toContain('Porto')
    expect(champs(zones)).toHaveLength(0)
    expect(zones.textContent).not.toContain(TEXTES[langue].aideClavier)
    expect(zones.querySelectorAll('.set-zone-tag-remove')).toHaveLength(0)
    // Seuls les onglets restent : ils ne changent que la vue.
    expect(boutons(zones).map((b) => b.textContent)).toHaveLength(3)
  })

  it.each(CAS_LECTURE_SEULE)('$langue, fiche $fiche : son mot de passe, son design et le lien de réservation de la société restent', async ({ langue, artisan, lien }) => {
    await afficherMonProfil(langue, { ficheModifiable: false, artisan })
    const motDePasse = champs(carte(TEXTES[langue].motDePasse))
    expect(motDePasse.length).toBeGreaterThan(0)
    for (const champ of motDePasse) expect(champ, champ.outerHTML).toBeEnabled()
    const design = screen.getAllByRole('radio')
    expect(design).toHaveLength(2)
    for (const choix of design) expect(choix).toBeEnabled()
    const carteLien = carte(TEXTES[langue].lienReservation)
    expect(champs(carteLien).map((champ) => champ.value)).toEqual([lien])
    // « Copier », puis « Partager » (sans navigator.share sous jsdom, il copie) : la même adresse.
    const writeText = vi.fn<(texte: string) => Promise<void>>().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    try {
      for (const bouton of boutons(carteLien)) fireEvent.click(bouton)
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
    }
    expect(writeText.mock.calls).toEqual([[lien], [lien]])
  })

  // « Lien copié » seulement quand le presse-papiers a pris le lien ; un refus (page sans focus, permission refusée)
  // est dit, plutôt qu'une copie annoncée qui n'a pas eu lieu.
  it.each(LANGUES)('%s : « Lien copié » seulement si la copie a réussi, sinon un message d’erreur', async (langue) => {
    await afficherMonProfil(langue, { orgRole: 'artisan', artisan: TITULAIRE })
    const [copier, partager] = boutons(carte(TEXTES[langue].lienReservation))
    const copie = { fr: fr.proDash.settings.lienCopie, pt: pt.proDash.settings.lienCopie }[langue]
    const refus = { fr: 'Impossible de copier le lien', pt: 'Não foi possível copiar a ligação' }[langue]
    const cliquer = async (bouton: HTMLElement, writeText: (texte: string) => Promise<void>, attendu: 'succes' | 'erreur') => {
      vi.mocked(toast.success).mockClear()
      vi.mocked(toast.error).mockClear()
      Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
      try {
        fireEvent.click(bouton)
        if (attendu === 'succes') await waitFor(() => expect(toast.success).toHaveBeenCalledWith(copie))
        else await waitFor(() => expect(toast.error).toHaveBeenCalledWith(refus))
      } finally {
        Reflect.deleteProperty(navigator, 'clipboard')
      }
      expect(attendu === 'succes' ? toast.error : toast.success).not.toHaveBeenCalled()
    }
    const refuse = () => Promise.reject(new DOMException('Document is not focused.', 'NotAllowedError'))
    // « Partager » copie aussi : jsdom n'a pas navigator.share.
    for (const bouton of [copier, partager]) {
      await cliquer(bouton, vi.fn<(texte: string) => Promise<void>>().mockResolvedValue(undefined), 'succes')
      await cliquer(bouton, vi.fn<(texte: string) => Promise<void>>(refuse), 'erreur')
    }
  })

  // Sans adresse publique (slug), l'identifiant de sa fiche, comme avant : `artisan.id`, puisqu'il n'a pas de
  // `fiche_societe_id`.
  const SANS_ADRESSE = { ...TITULAIRE, slug: null } as unknown as Artisan
  it.each(LANGUES.flatMap((langue) => [
    { langue, compte: 'artisan avec son adresse', orgRole: 'artisan', artisan: TITULAIRE, lien: `${SITE}/artisan/exemple-renovation` },
    { langue, compte: 'artisan sans adresse', orgRole: 'artisan', artisan: SANS_ADRESSE, lien: `${SITE}/artisan/fiche-1` },
    { langue, compte: 'gérant titulaire sans adresse', orgRole: 'pro_societe', artisan: SANS_ADRESSE, lien: `${SITE}/artisan/fiche-1` },
  ]))('$langue, $compte : le lien de réservation de sa propre fiche, comme avant', async ({ langue, orgRole, artisan, lien }) => {
    await afficherMonProfil(langue, { orgRole, artisan })
    expect(champs(carte(TEXTES[langue].lienReservation)).map((champ) => champ.value)).toEqual([lien])
  })

  // Fiche en portugais (`language` 'pt') : le lien mène à sa page portugaise (getProfilePath), /pt/empresa/ pour une
  // société, /pt/profissional/ sinon. /artisan/<…> renvoyait toujours vers la fiche française (next.config) : le client
  // portugais d'une société portugaise réservait sur une page en français. Sans adresse publique, l'identifiant de la
  // fiche : la page portugaise le lit, et redirige vers l'adresse quand la fiche en a une. Une fiche en français garde
  // /artisan/<…>.
  const PT = { language: 'pt' }
  it.each(LANGUES.flatMap((langue) => [
    { langue, compte: 'artisan portugais', orgRole: 'artisan', artisan: { ...TITULAIRE, ...PT }, lien: `${SITE}/pt/profissional/exemple-renovation` },
    { langue, compte: 'gérant d’une Lda.', orgRole: 'pro_societe', artisan: { ...TITULAIRE, ...PT, legal_form: 'Lda.' }, lien: `${SITE}/pt/empresa/exemple-renovation` },
    { langue, compte: 'gérant d’une Lda. sans adresse', orgRole: 'pro_societe', artisan: { ...SANS_ADRESSE, ...PT, legal_form: 'Lda.' }, lien: `${SITE}/pt/empresa/fiche-1` },
    { langue, compte: 'comptable d’une Lda.', orgRole: 'pro_societe', artisan: { ...INVITE, ...PT, legal_form: 'Lda.' }, lien: `${SITE}/pt/empresa/exemple-construcoes` },
    { langue, compte: 'artisan français', orgRole: 'artisan', artisan: { ...TITULAIRE, language: 'fr' }, lien: `${SITE}/artisan/exemple-renovation` },
  ]))('$langue, $compte : le lien de réservation dans la langue de la fiche', async ({ langue, orgRole, artisan, lien }) => {
    await afficherMonProfil(langue, { orgRole, artisan: artisan as unknown as Artisan })
    expect(champs(carte(TEXTES[langue].lienReservation)).map((champ) => champ.value)).toEqual([lien])
  })
})

describe('Mon profil d’un salarié de terrain (fiche de sa société réduite à l’en-tête)', () => {
  it.each(LANGUES)('%s : le nom de la société et une phrase qui dit pourquoi le reste manque, plutôt que des champs vides', async (langue) => {
    const page = await afficherMonProfil(langue, { ficheModifiable: false, artisan: INVITE_EN_TETE })
    expect(screen.getByText(TEXTES[langue].noteEnTete)).toBeInTheDocument()
    // Le nom seul, en lecture seule : ni coordonnées, ni présentation, ni mentions légales, ni assurance, même si le
    // formulaire en contenait.
    expect(champs(carte(TEXTES[langue].profil)).map((champ) => champ.value)).toEqual(['Exemple Construções'])
    expect(screen.getByDisplayValue('Exemple Construções')).toHaveAttribute('readonly')
    expect(screen.queryByText(TEXTES[langue].mentionsLegales)).toBeNull()
    // Ni agenda, ni paiement, ni zones, ni conditions d'intervention : ses réglages ne lui sont pas transmis.
    for (const titre of [TEXTES[langue].agenda, TEXTES[langue].paiement, TEXTES[langue].zones, TEXTES[langue].conditions]) {
      expect(screen.queryAllByText(titre, { exact: false }), titre).toHaveLength(0)
    }
    // Pas même une lecture des modes de paiement, que le serveur lui refuse.
    expect(adressesLues().filter((adresse) => adresse.includes('/api/artisan-payment-info'))).toEqual([])
    expect(boutonsDEcriture(page)).toHaveLength(0)
  })

  it.each(LANGUES)('%s : la fiche réduite à l’en-tête suffit, même si les droits lus par le navigateur disent le contraire', async (langue) => {
    // Le serveur n'envoie jamais l'en-tête seul à un compte qui peut modifier la fiche : la page ne rouvre ni champs vides
    // ni boutons qui écraseraient la fiche de la société.
    const page = await afficherMonProfil(langue, { ficheModifiable: true, artisan: INVITE_EN_TETE })
    expect(screen.getByText(TEXTES[langue].sousTitre)).toBeInTheDocument()
    expect(page.querySelector('.set-layout')).toHaveClass('set-lecture-seule')
    expect(screen.getByText(TEXTES[langue].noteEnTete)).toBeInTheDocument()
    expect(champs(carte(TEXTES[langue].profil)).map((champ) => champ.value)).toEqual(['Exemple Construções'])
    expect(screen.getByDisplayValue('Exemple Construções')).toHaveAttribute('readonly')
    expect(page.querySelectorAll('input[type="file"]')).toHaveLength(0)
    expect(screen.queryAllByText(TEXTES[langue].paiement, { exact: false })).toHaveLength(0)
    expect(adressesLues().filter((adresse) => adresse.includes('/api/artisan-payment-info'))).toEqual([])
    expect(boutonsDEcriture(page)).toHaveLength(0)
  })

  it.each(LANGUES)('%s : la fiche que Horaires complète ensuite (présentation) reste traitée comme reçue', async (langue) => {
    // La page décide à la lecture de la fiche (tests/pro-dashboard/coquille-btp.test.tsx) ; Mon profil suit sa décision,
    // pas la forme de `artisan`, qu'un autre écran peut compléter.
    const artisan = { ...INVITE_EN_TETE, bio: 'Apresentação da empresa.' } as unknown as Artisan
    const page = await afficherMonProfil(langue, { ficheModifiable: false, artisan, ficheEnTete: true })
    expect(screen.getByText(TEXTES[langue].noteEnTete)).toBeInTheDocument()
    expect(champs(carte(TEXTES[langue].profil)).map((champ) => champ.value)).toEqual(['Exemple Construções'])
    expect(adressesLues().filter((adresse) => adresse.includes('/api/artisan-payment-info'))).toEqual([])
    expect(boutonsDEcriture(page)).toHaveLength(0)
  })
})

// Garde de la règle n° 1 : l'artisan et le gérant titulaire (prop absente) gardent la page modifiable, à l'identique.
const CAS_MODIFIABLES = LANGUES.flatMap((langue) => [
  { langue, orgRole: 'artisan', artisan: TITULAIRE },
  { langue, orgRole: 'pro_societe', artisan: TITULAIRE },
])

describe('Mon profil modifiable (artisan, gérant titulaire, invité avec le droit)', () => {
  it.each(CAS_MODIFIABLES)('$orgRole, $langue : champs actifs, photo et logo, six boutons d’enregistrement, saisie des zones', async ({ langue, orgRole, artisan }) => {
    const page = await afficherMonProfil(langue, { orgRole, artisan })
    expect(screen.getByText(TEXTES[langue].sousTitreModifiable)).toBeInTheDocument()
    expect(page.querySelector('.set-layout')).not.toHaveClass('set-lecture-seule')
    for (const champ of champs(carte(TEXTES[langue].profil))) expect(champ, champ.outerHTML).toBeEnabled()
    expect(page.querySelectorAll('input[type="file"]')).toHaveLength(2)
    // En-tête, profil, paiement, agenda, zones, conditions.
    expect(boutonsDEcriture(page).filter((b) => (b.textContent ?? '').startsWith('💾'))).toHaveLength(6)
    expect(screen.getByRole('checkbox', { name: TEXTES[langue].validationAuto })).toBeEnabled()
    const zones = carte(TEXTES[langue].zones)
    fireEvent.click(screen.getByRole('button', { name: TEXTES[langue].ongletDept }))
    expect(zones.querySelector('input[type="text"]')).toBeEnabled()
  })

  it.each(LANGUES)('%s, invité avec le droit (ficheModifiable vrai) : la même page modifiable', async (langue) => {
    const page = await afficherMonProfil(langue, { ficheModifiable: true })
    expect(page.querySelector('.set-layout')).not.toHaveClass('set-lecture-seule')
    for (const champ of champs(carte(TEXTES[langue].profil))) {
      expect(champ, champ.outerHTML).toBeEnabled()
      expect(champ, champ.outerHTML).not.toHaveAttribute('readonly')
    }
    expect(boutonsDEcriture(page).filter((b) => (b.textContent ?? '').startsWith('💾'))).toHaveLength(6)
  })

  // Modes de paiement illisibles (lecture refusée ou en panne, pas de session) : la carte reste, mais sans les modes par
  // défaut ni « Enregistrer ». Un clic écrivait ces modes vides à la place des siens, IBAN compris.
  it.each(CAS_MODIFIABLES.flatMap((cas) => [
    { ...cas, lecture: 'refusée', paiement: 'refuse' as Paiement, sansSession: false },
    { ...cas, lecture: 'sans session', paiement: 'lu' as Paiement, sansSession: true },
  ]))('$orgRole, $langue, lecture $lecture : la carte de paiement le dit, sans modes par défaut ni « Enregistrer »', async ({ langue, orgRole, artisan, paiement, sansSession }) => {
    if (sansSession) session.jeton = null
    await afficherMonProfil(langue, { orgRole, artisan, paiement })
    const cartePaiement = carte(TEXTES[langue].paiement)
    expect(cartePaiement.textContent).toContain(TEXTES[langue].paiementIllisible)
    expect(champs(cartePaiement)).toHaveLength(0)
    expect(boutons(cartePaiement)).toHaveLength(0)
  })
})

// Défauts relevés sur main le 18/12/2026, dans les deux designs : photo et logo hors d'atteinte du clavier (champ fichier
// en display: none), identité visuelle en deux colonnes fixes qui débordaient de leur carte à 1024 px de large,
// « Partager » refusé par le navigateur passé sous silence.
describe('Mon profil : photo et logo au clavier, identité visuelle, partage du lien', () => {
  const champsFichier = (page: Element) => Array.from(page.querySelectorAll<HTMLInputElement>('input[type="file"]'))

  it.each(CAS_MODIFIABLES)('$orgRole, $langue : photo et logo s’atteignent au clavier, leur champ n’est masqué qu’à l’œil', async ({ langue, orgRole, artisan }) => {
    const page = await afficherMonProfil(langue, { orgRole, artisan })
    const fichiers = champsFichier(page)
    expect(fichiers).toHaveLength(2)
    for (const champ of fichiers) {
      // display: none le retirait de l'ordre de tabulation : son étiquette-bouton ne s'ouvrait qu'à la souris.
      expect(getComputedStyle(champ).display, champ.outerHTML).not.toBe('none')
      expect(champ).toHaveClass('sr-only')
      expect(champ.tabIndex).toBe(0)
      expect(champ.closest('label')).not.toBeNull()
    }
  })

  it('l’étiquette-bouton contient son champ masqué (le focus y amène la page) et en prend le contour du focus clavier', () => {
    const feuille = fs.readFileSync(path.resolve(__dirname, '../../app/globals.css'), 'utf8')
    // Sans ancêtre positionné, le champ (position absolue) se place hors du conteneur qui défile : relecture du 18/12/2026.
    expect(feuille).toMatch(/label:has\(> input\[type="file"\]\.sr-only\)\s*\{[^}]*position\s*:\s*relative/)
    expect(feuille).toMatch(/label:has\(> input\[type="file"\]\.sr-only:focus-visible\)\s*\{[^}]*outline\s*:\s*2px solid/)
  })

  it.each(LANGUES)('%s : photo et logo côte à côte, l’un sous l’autre quand la carte est trop étroite pour les deux', async (langue) => {
    const page = await afficherMonProfil(langue, { orgRole: 'artisan', artisan: TITULAIRE })
    const [photo, logo] = champsFichier(page)
    let rangee = photo.parentElement
    while (rangee && !rangee.contains(logo)) rangee = rangee.parentElement
    // Deux colonnes fixes (1fr 1fr) débordaient : 333 px de contenu pour 223 px de grille à 1024 px de large. Les deux
    // blocs passent à la ligne d'eux-mêmes : chacun garde sa largeur minimale (min-width auto), propre à chaque design.
    expect(rangee?.style.display).toBe('flex')
    expect(rangee?.style.flexWrap).toBe('wrap')
    const blocs = [...(rangee?.children ?? [])] as HTMLElement[]
    expect(blocs.map((bloc) => [bloc.contains(photo) || bloc.contains(logo), bloc.style.flexGrow, bloc.style.minWidth]))
      .toEqual([[true, '1', ''], [true, '1', '']])
  })

  it.each(LANGUES)('%s : « Partager » annulé ne dit rien ; refusé par le navigateur, le lien est copié', async (langue) => {
    await afficherMonProfil(langue, { orgRole: 'artisan', artisan: TITULAIRE })
    const [, partager] = boutons(carte(TEXTES[langue].lienReservation))
    const lien = `${SITE}/artisan/exemple-renovation`
    const copie = { fr: fr.proDash.settings.lienCopie, pt: pt.proDash.settings.lienCopie }[langue]
    const writeText = vi.fn<(texte: string) => Promise<void>>().mockResolvedValue(undefined)
    const share = vi.fn<(donnees: ShareData) => Promise<void>>()
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })
    Object.defineProperty(navigator, 'share', { value: share, configurable: true })
    vi.mocked(toast.success).mockClear()
    vi.mocked(toast.error).mockClear()
    try {
      // Annulé par l'utilisateur (AbortError) : ni copie ni message.
      share.mockRejectedValueOnce(new DOMException('Share canceled', 'AbortError'))
      await act(async () => { fireEvent.click(partager) })
      expect(share).toHaveBeenCalledWith({ url: lien })
      expect(writeText).not.toHaveBeenCalled()
      expect(toast.success).not.toHaveBeenCalled()
      expect(toast.error).not.toHaveBeenCalled()
      // Refusé par le navigateur (NotAllowedError) : le lien est copié, et c'est dit.
      share.mockRejectedValueOnce(new DOMException('Permission denied', 'NotAllowedError'))
      await act(async () => { fireEvent.click(partager) })
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith(copie))
      expect(writeText.mock.calls).toEqual([[lien]])
    } finally {
      Reflect.deleteProperty(navigator, 'clipboard')
      Reflect.deleteProperty(navigator, 'share')
    }
  })
})

// jsdom ne calcule pas les styles : on vérifie que chaque feuille grise les champs de la page en lecture seule.
describe('feuilles du tableau de bord : champs grisés de Mon profil en lecture seule', () => {
  const lire = (fichier: string) => fs.readFileSync(path.resolve(__dirname, '../../app/(commun)/pro/dashboard', fichier), 'utf8')

  it.each([
    ['Rétro', 'dashboard-v5.css'],
    ['nouveau design', 'design-nouveau.css'],
  ])('%s (%s) : un fond pour les listes désactivées et pour les champs texte en lecture seule', (_design, fichier) => {
    const feuille = lire(fichier)
    expect(feuille).toMatch(/\.set-lecture-seule \.v5-fi:disabled[^{]*\{[^}]*background\s*:/)
    expect(feuille).toMatch(/\.set-lecture-seule \.v5-fi\[readonly\][^{]*\{[^}]*background\s*:/)
    expect(feuille).toMatch(/\.set-lecture-seule \.set-reponse-ta\[readonly\][^{]*\{[^}]*background\s*:/)
  })

  it('les deux designs (dashboard-v5.css, chargée pour les deux) : listes désactivées lisibles sous Safari iOS', () => {
    // Safari iOS estompe un champ désactivé (opacité, couleur du texte) : l'une et l'autre sont forcées.
    expect(lire('dashboard-v5.css')).toMatch(/\.set-lecture-seule \.v5-fi:disabled[^{]*\{[^}]*opacity\s*:\s*1;[^}]*-webkit-text-fill-color\s*:\s*currentColor/)
  })

  it('les deux designs : rien ne se donne pour cliquable, ni au survol ni par le curseur', () => {
    const feuille = lire('dashboard-v5.css')
    // Cases « sur les devis / sur les factures » : la règle commune leur donne la main.
    expect(feuille).toMatch(/\.set-lecture-seule \.set-pay-sub label[^{]*\{[^}]*cursor\s*:\s*not-allowed/)
    // Mode de paiement ou zone non cochés : le fond et la bordure du survol sont annulés.
    expect(feuille).toMatch(/\.set-lecture-seule \.set-pay-item:hover:not\(:has\(input:checked\)\)\s*\{[^}]*background\s*:\s*#fff;[^}]*border-color\s*:\s*#F0F0F0/)
    expect(feuille).toMatch(/\.set-lecture-seule \.set-zone-cb:hover:not\(:has\(input:checked\)\)\s*\{[^}]*background\s*:\s*#fff;[^}]*border-color\s*:\s*#E8E8E8/)
  })
})
