// tests/components/mes-donnees-rgpd-suppression.test.tsx
//
// Page « mes données » (components/legal/MesDonneesRgpd.tsx) reliée à DELETE /api/user/delete-account — lot RGPD du BTP
// pro (audit du 11/11/2026, constat stockage-local-miroir-12 : le bouton « Supprimer mon compte » échouait toujours,
// la requête partait sans la confirmation que la route exige), étendu le 26/11/2026 aux artisans et aux particuliers
// (lien « Supprimer mon compte » de l'appli Vitfix Pro, exigence Google Play). La requête de la page est rejouée telle
// quelle dans la route (base simulée) :
// - compte BTP, artisan, particulier : la confirmation part dans le corps, la route l'accepte et applique ses contrôles
//   (refus d'un compte qui détient une facture, message affiché, rien d'effacé ; sans document, compte supprimé, puis
//   déconnexion) ;
// - syndic, super admin, administrateur en « vue en tant que » : requête sans confirmation, que la route refuse elle-même
//   (décision C16 : la comptabilité des syndics n'est pas encore couverte par le contrôle des documents ; 403
//   suppression_en_ligne_fermee, ajouté par cette branche), son message affiché (FR, PT), rien d'effacé, aucun appel
//   au stockage ;
// - fichiers du compte (27/11/2026) : artisan (sa fiche) et particulier (sans fiche, sa photo sous clients/{compte}/)
//   sans document, la route efface leurs fichiers du stockage avant la déconnexion ; relevé des fichiers impossible :
//   refus affiché (FR, PT), rien d'effacé ;
// - pages PT et EN : les refus de la route s'affichent dans la langue de la page (EN : quatrième passe du 28/11/2026),
//   suppression non confirmée comprise (500 suppression_non_confirmee : le compte a peut-être été supprimé) ;
// - texte au-dessus du bouton (relecture adverse du 28/11/2026) : ce que la suppression garde, journal de sécurité et
//   documents comptables avec leur durée, en FR, PT et EN, plus jamais une suppression « totale ».
// Données fictives : @exemple.test.
import React from 'react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import en from '@/locales/en.json'
import fr from '@/locales/fr.json'
import pt from '@/locales/pt.json'
import { MOT_CONFIRMATION_SUPPRESSION } from '@/lib/suppression-compte'

const sessionSimulee = vi.hoisted(() => ({ id: '', role: 'pro_societe', roleOriginal: null as string | null, deconnexions: 0 }))

vi.mock('@/lib/supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({
        data: {
          session: {
            access_token: 'jeton',
            user: {
              id: sessionSimulee.id,
              email: 'societe@exemple.test',
              created_at: '2026-01-15T10:00:00Z',
              app_metadata: { role: sessionSimulee.role, ...(sessionSimulee.roleOriginal ? { _original_role: sessionSimulee.roleOriginal } : {}) },
              user_metadata: { full_name: 'Société Exemple' },
            },
          },
        },
      }),
      signOut: async () => {
        sessionSimulee.deconnexions += 1
        return {}
      },
    },
  },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), withScope: vi.fn() }))
vi.mock('@/lib/supabase-server', async () => ({ supabaseAdmin: (await import('../helpers/aj-signalement-invitation')).clientInvitationQr }))
vi.mock('@/lib/supabase-server-component', async () => (await import('../helpers/aj-signalement-routes')).mockCookies())
vi.mock('@/lib/auth-helpers', async () => (await import('../helpers/aj-signalement-routes')).mockAuth())
vi.mock('@/lib/rate-limit', async () => (await import('../helpers/aj-signalement-routes')).mockLimites())
vi.mock('@/lib/email', async () => (await import('../helpers/aj-signalement-routes')).mockEmail())
vi.mock('@/lib/logger', async () => {
  const { simulQr } = await import('../helpers/aj-signalement-routes')
  return { logger: { ...simulQr.logger, withTenant: () => simulQr.logger } }
})

const { LanguageProvider } = await import('@/lib/i18n/context')
const { default: MesDonneesRgpd } = await import('@/components/legal/MesDonneesRgpd')
const { DELETE } = await import('@/app/api/user/delete-account/route')
const { baseQr } = await import('../helpers/aj-signalement-base')
const { reinitialiserSimulQr, simulQr } = await import('../helpers/aj-signalement-routes')
const { authQr, clientInvitationQr, reinitialiserAuthQr } = await import('../helpers/aj-signalement-invitation')
const { AuthRetryableFetchError } = await import('@supabase/supabase-js')
const { appelsStockageQr, objetsQr, poserObjetQr, reinitialiserStockageQr, stockageQr } = await import('../helpers/stockage-simule')
const { reinitialiserReplisQr } = await import('@/lib/aj-signalement/serveur')
const { suppressionEnLigneOuverte } = await import('@/lib/suppression-compte')

const MESSAGE_DOCUMENTS = 'Votre compte détient des documents comptables (devis ou factures) que la loi impose de conserver : contactez le support pour supprimer votre compte.'
const MESSAGE_DOCUMENTS_PT = 'A sua conta contém documentos contabilísticos (orçamentos ou faturas) que a lei obriga a conservar: contacte o suporte para eliminar a sua conta.'
const MESSAGE_FICHIERS = 'Vos fichiers n’ont pas pu être vérifiés et aucune donnée n’a été effacée : réessayez dans quelques minutes ou contactez le support.'
const MESSAGE_FERMEE = 'La suppression en ligne n’est pas ouverte à ce compte et aucune donnée n’a été effacée : contactez le support pour supprimer votre compte.'
const MESSAGE_FERMEE_PT = 'A eliminação online não está disponível para esta conta e nenhum dado foi apagado: contacte o suporte para eliminar a sua conta.'
const SOCIETE = '0d000000-0000-4000-8000-000000000001'
const FICHE = '0d000000-0000-4000-8000-0000000000f1'
const CORPS_CONFIRMATION = JSON.stringify({ confirmation: 'DELETE_MY_ACCOUNT' })

/** Requêtes parties de la page, rejouées dans la route ; la réponse de la route revient à la page. */
const requetes: Array<{ url: string; init: RequestInit }> = []

function connecter(role: string, roleOriginal: string | null = null): void {
  sessionSimulee.id = SOCIETE
  sessionSimulee.role = role
  sessionSimulee.roleOriginal = roleOriginal
  simulQr.user = { id: SOCIETE, email: 'societe@exemple.test', app_metadata: { role, ...(roleOriginal ? { _original_role: roleOriginal } : {}) } }
  authQr.comptes = [{ id: SOCIETE, email: 'societe@exemple.test', app_metadata: { role }, user_metadata: {} }]
}

/**
 * Libellés de la page, par langue : boutons lus dans locales/*.json (rgpd.deleteButton, rgpd.confirmDelete), mot de
 * confirmation dans lib/suppression-compte.ts ; seule la consigne du champ (aria-label) est le texte du composant.
 */
const PARCOURS = {
  fr: { bouton: fr.rgpd.deleteButton, champ: `Tapez ${MOT_CONFIRMATION_SUPPRESSION.fr} pour confirmer`, mot: MOT_CONFIRMATION_SUPPRESSION.fr, confirmer: fr.rgpd.confirmDelete },
  pt: { bouton: pt.rgpd.deleteButton, champ: `Escreva ${MOT_CONFIRMATION_SUPPRESSION.pt} para confirmar`, mot: MOT_CONFIRMATION_SUPPRESSION.pt, confirmer: pt.rgpd.confirmDelete },
  // Page EN (/en/privacy/my-data/) : variante « en » du composant.
  en: { bouton: en.rgpd.deleteButton, champ: `Type ${MOT_CONFIRMATION_SUPPRESSION.en} to confirm`, mot: MOT_CONFIRMATION_SUPPRESSION.en, confirmer: en.rgpd.confirmDelete },
} as const

async function demanderLaSuppression(langue: keyof typeof PARCOURS = 'fr'): Promise<void> {
  const p = PARCOURS[langue]
  render(
    <LanguageProvider initialLocale={langue}>
      <MesDonneesRgpd variante={langue === 'en' ? 'en' : 'fr'} />
    </LanguageProvider>,
  )
  fireEvent.click(await screen.findByRole('button', { name: p.bouton }))
  fireEvent.change(screen.getByLabelText(p.champ), { target: { value: p.mot } })
  fireEvent.click(screen.getByRole('button', { name: p.confirmer }))
}

const appelsSuppressionCompte = () => authQr.appels.filter((a) => a.methode === 'deleteUser')

/** La requête est partie avec la confirmation que la route exige. */
function attendreRequeteConfirmee(): void {
  expect(requetes).toHaveLength(1)
  const { url, init } = requetes[0]
  expect(url).toBe('/api/user/delete-account')
  expect(init.method).toBe('DELETE')
  expect(init.headers).toEqual({ Authorization: 'Bearer jeton', 'Content-Type': 'application/json' })
  expect(init.body).toBe(CORPS_CONFIRMATION)
}

beforeEach(() => {
  reinitialiserSimulQr()
  reinitialiserReplisQr()
  reinitialiserAuthQr()
  baseQr.reinitialiser()
  reinitialiserStockageQr()
  requetes.length = 0
  sessionSimulee.deconnexions = 0
  baseQr.etat.tables.profiles_artisan = [{ id: FICHE, user_id: SOCIETE }]
  baseQr.etat.tables.factures = [{ id: 'f1', artisan_user_id: SOCIETE, artisan_id: FICHE, numero: 'FACT-2026-0001', status: 'sent' }]
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    requetes.push({ url, init })
    return DELETE(new NextRequest(`https://vitfix.io${url}`, { ...init, signal: init.signal ?? undefined }))
  }))
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('MesDonneesRgpd — suppression du compte reliée à la route', () => {
  it.each([
    ['compte BTP', 'pro_societe'],
    ['compte artisan', 'artisan'],
    ['compte particulier', 'client'],
    ['compte sans rôle (particulier)', 'particulier'],
  ])('%s : la confirmation part dans le corps, la route l’accepte et refuse ici un compte qui détient une facture', async (_cas, role) => {
    connecter(role)
    await demanderLaSuppression()
    expect(await screen.findByText(MESSAGE_DOCUMENTS)).toBeTruthy()
    attendreRequeteConfirmee()
    expect(baseQr.etat.ecritures).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
    expect(baseQr.table('factures')).toHaveLength(1)
    expect(sessionSimulee.deconnexions).toBe(0)
  })

  it.each([
    ['compte artisan', 'artisan'],
    ['compte particulier', 'client'],
  ])('%s sans aucun document : compte supprimé, fiche effacée, puis déconnexion', async (_cas, role) => {
    baseQr.etat.tables.factures = []
    connecter(role)
    await demanderLaSuppression()
    await vi.waitFor(() => expect(sessionSimulee.deconnexions).toBe(1))
    attendreRequeteConfirmee()
    expect(appelsSuppressionCompte()).toEqual([{ methode: 'deleteUser', args: [SOCIETE] }])
    expect(baseQr.table('profiles_artisan')).toEqual([])
    expect(screen.queryByText(/Données invalides|Erreur/)).toBeNull()
  })

  const AUTRE = '0b000000-0000-4000-8000-0000000000f1'

  it('compte artisan sans document, avec des fichiers : la route efface ceux de son compte et de sa fiche après le compte, puis déconnexion', async () => {
    baseQr.etat.tables.factures = []
    connecter('artisan')
    for (const [seau, chemin] of [
      ['artisan-photos', `${FICHE}/chantier.jpg`],
      ['profile-photos', `logos/${FICHE}/1764200000000_aaaaaaaa.png`],
      ['artisan-documents', `wallet/${FICHE}/rc_pro/attestation.pdf`],
      ['artisan-documents', `${SOCIETE}/kbis/piece-kbis.pdf`],
      ['artisan-photos', `${AUTRE}/chantier.jpg`],
    ]) poserObjetQr(seau, chemin)
    let appelsAvantLeCompte = -1
    authQr.avant.deleteUser = () => { appelsAvantLeCompte = stockageQr.appels.length }
    await demanderLaSuppression()
    await vi.waitFor(() => expect(sessionSimulee.deconnexions).toBe(1))
    attendreRequeteConfirmee()
    expect(objetsQr('artisan-photos')).toEqual([`${AUTRE}/chantier.jpg`])
    expect(objetsQr('profile-photos')).toEqual([])
    expect(objetsQr('artisan-documents')).toEqual([])
    expect(appelsStockageQr('remove').length).toBeGreaterThan(0)
    expect(stockageQr.appels.slice(appelsAvantLeCompte).every((a) => a.op === 'remove')).toBe(true)
  })

  it('compte particulier (sans fiche) sans document, avec sa photo de profil : la route efface clients/{compte}/, rien d’autre, puis déconnexion', async () => {
    baseQr.etat.tables.factures = []
    baseQr.etat.tables.profiles_artisan = []
    connecter('client')
    for (const [seau, chemin] of [
      ['profile-photos', `clients/${SOCIETE}/photo.jpg`],
      ['profile-photos', `clients/${AUTRE}/photo.jpg`],
      ['artisan-photos', `${FICHE}/chantier.jpg`], // dossier d'une fiche qui n'est pas la sienne
    ]) poserObjetQr(seau, chemin)
    let appelsAvantLeCompte = -1
    authQr.avant.deleteUser = () => { appelsAvantLeCompte = stockageQr.appels.length }
    await demanderLaSuppression()
    await vi.waitFor(() => expect(sessionSimulee.deconnexions).toBe(1))
    attendreRequeteConfirmee()
    expect(objetsQr('profile-photos')).toEqual([`clients/${AUTRE}/photo.jpg`])
    expect(objetsQr('artisan-photos')).toEqual([`${FICHE}/chantier.jpg`])
    expect(appelsStockageQr('remove').flatMap((a) => (a.chemins ?? []).map((c) => `${a.seau}/${c}`))).toEqual([`profile-photos/clients/${SOCIETE}/photo.jpg`])
    // Sans fiche, aucun dossier de fiche n'est parcouru : seulement ceux de son compte.
    expect(appelsStockageQr('list').every((a) => (a.chemin ?? '').includes(SOCIETE))).toBe(true)
    expect(stockageQr.appels.slice(appelsAvantLeCompte).every((a) => a.op === 'remove')).toBe(true)
  })

  it.each([
    ['compte syndic', 'syndic', null],
    ['collaborateur d’un syndic', 'syndic_admin', null],
    ['super admin', 'super_admin', null],
    ['administrateur en « vue en tant que » société BTP', 'pro_societe', 'super_admin'],
    ['administrateur en « vue en tant que » artisan', 'artisan', 'super_admin'],
  ])('%s : requête sans confirmation, refusée par la route (suppression en ligne fermée), son message affiché, rien n’est supprimé', async (_cas, role, roleOriginal) => {
    connecter(role, roleOriginal)
    await demanderLaSuppression()
    expect(await screen.findByText(MESSAGE_FERMEE)).toBeTruthy()
    expect(requetes).toHaveLength(1)
    expect(requetes[0].init).toEqual({ method: 'DELETE', headers: { Authorization: 'Bearer jeton' } })
    expect(baseQr.etat.lectures).toEqual([])
    expect(baseQr.etat.ecritures).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
    expect(sessionSimulee.deconnexions).toBe(0)
    // Refus avant toute lecture : ni limiteur, ni stockage.
    expect(simulQr.limites).toEqual([])
    expect(stockageQr.appels).toEqual([])
  })

  it('relevé des fichiers impossible (stockage en panne) : le refus de la route s’affiche, rien n’est effacé', async () => {
    baseQr.etat.tables.factures = []
    connecter('artisan')
    poserObjetQr('artisan-photos', `${FICHE}/chantier.jpg`)
    stockageQr.echecs.push({ op: 'list', seau: 'artisan-photos' })
    await demanderLaSuppression()
    expect(await screen.findByText(MESSAGE_FICHIERS)).toBeTruthy()
    attendreRequeteConfirmee()
    expect(appelsSuppressionCompte()).toEqual([])
    expect(baseQr.etat.ecritures).toEqual([])
    expect(objetsQr('artisan-photos')).toEqual([`${FICHE}/chantier.jpg`])
    expect(sessionSimulee.deconnexions).toBe(0)
  })
})

describe('MesDonneesRgpd — page PT : les refus de la route en portugais', () => {
  it('artisan qui détient une facture : le refus de la route, traduit', async () => {
    connecter('artisan')
    await demanderLaSuppression('pt')
    expect(await screen.findByText(MESSAGE_DOCUMENTS_PT)).toBeTruthy()
    expect(screen.queryByText(MESSAGE_DOCUMENTS)).toBeNull()
    attendreRequeteConfirmee()
    expect(appelsSuppressionCompte()).toEqual([])
  })

  it('référence restante (la base refuse la suppression du compte) : texte portugais, rien n’est effacé', async () => {
    baseQr.etat.tables.factures = []
    connecter('artisan')
    authQr.echecs.deleteUser = 'Database error deleting user'
    await demanderLaSuppression('pt')
    expect(await screen.findByText('Não foi possível concluir a eliminação da sua conta e nenhum dado foi apagado: contacte o suporte.')).toBeTruthy()
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
  })

  it('relevé des fichiers impossible : texte portugais, jamais le message français, rien n’est effacé', async () => {
    baseQr.etat.tables.factures = []
    connecter('artisan')
    poserObjetQr('artisan-photos', `${FICHE}/chantier.jpg`)
    stockageQr.echecs.push({ op: 'list', seau: 'artisan-photos' })
    await demanderLaSuppression('pt')
    expect(await screen.findByText('Não foi possível verificar os seus ficheiros e nenhum dado foi apagado: tente novamente dentro de alguns minutos ou contacte o suporte.')).toBeTruthy()
    expect(screen.queryByText(MESSAGE_FICHIERS)).toBeNull()
    expect(appelsSuppressionCompte()).toEqual([])
    expect(objetsQr('artisan-photos')).toEqual([`${FICHE}/chantier.jpg`])
  })

  it.each([
    ['syndic', 'syndic', null],
    ['administrateur en « vue en tant que » artisan', 'artisan', 'super_admin'],
  ])('%s, suppression en ligne fermée : texte portugais, jamais le message français', async (_cas, role, roleOriginal) => {
    connecter(role, roleOriginal)
    await demanderLaSuppression('pt')
    expect(await screen.findByText(MESSAGE_FERMEE_PT)).toBeTruthy()
    expect(screen.queryByText(MESSAGE_FERMEE)).toBeNull()
    expect(appelsSuppressionCompte()).toEqual([])
  })

  it('autre refus (trop de demandes) : texte portugais générique, jamais le message de la route', async () => {
    connecter('artisan')
    simulQr.refuser = ['delete_account_']
    await demanderLaSuppression('pt')
    expect(await screen.findByText('Erro ao eliminar a conta.')).toBeTruthy()
    expect(screen.queryByText('trop_de_demandes')).toBeNull()
    expect(appelsSuppressionCompte()).toEqual([])
  })

  it('type de compte en portugais', async () => {
    connecter('artisan')
    render(
      <LanguageProvider initialLocale="pt">
        <MesDonneesRgpd />
      </LanguageProvider>,
    )
    expect(await screen.findByText('Profissional')).toBeTruthy()
    expect(screen.queryByText('Artisan')).toBeNull()
  })
})

// ── Quatrième passe du 28/11/2026 : page EN, et suppression du compte non confirmée ──
// La page EN (variante « en ») affichait en français les refus de la route ; une suppression du compte restée sans
// réponse et impossible à relire rend 500 suppression_non_confirmee (le compte a peut-être été supprimé) : chaque page
// le dit dans sa langue, sans dire que rien n'a été effacé.

const MESSAGE_NON_CONFIRMEE = 'Nous n’avons pas pu confirmer la suppression de votre compte : elle a peut-être abouti. Contactez le support, qui vérifie et termine la suppression si besoin.'
const MESSAGE_NON_CONFIRMEE_PT = 'Não foi possível confirmar a eliminação da sua conta: pode já ter sido concluída. Contacte o suporte, que verifica e conclui a eliminação, se necessário.'
const MESSAGE_NON_CONFIRMEE_EN = 'We could not confirm that your account was deleted: it may already have been. Contact support, who will check and complete the deletion if needed.'

/** Suppression du compte sans réponse (coupure réseau : AuthRetryableFetchError, statut 0), relecture du compte refusée. */
function couperSuppressionEtRelecture(): void {
  const espion = vi.spyOn(clientInvitationQr.auth.admin, 'deleteUser').mockImplementation(async (id: string) => {
    authQr.appels.push({ methode: 'deleteUser', args: [id] })
    authQr.comptes = authQr.comptes.filter((c) => c.id !== id)
    return { data: null, error: new AuthRetryableFetchError('fetch failed', 0) }
  })
  authQr.echecs.getUserById = 'fetch failed'
  onTestFinished(() => espion.mockRestore())
}

describe('MesDonneesRgpd — page EN : les refus de la route en anglais', () => {
  it('artisan qui détient une facture : le refus de la route, traduit', async () => {
    connecter('artisan')
    await demanderLaSuppression('en')
    expect(await screen.findByText('Your account holds accounting documents (quotes or invoices) that the law requires us to keep: contact support to delete your account.')).toBeTruthy()
    expect(screen.queryByText(MESSAGE_DOCUMENTS)).toBeNull()
    attendreRequeteConfirmee()
    expect(appelsSuppressionCompte()).toEqual([])
  })

  it('référence restante (la base refuse la suppression du compte) : texte anglais, rien n’est effacé', async () => {
    baseQr.etat.tables.factures = []
    connecter('artisan')
    authQr.echecs.deleteUser = 'Database error deleting user'
    await demanderLaSuppression('en')
    expect(await screen.findByText('Your account could not be deleted and no data has been erased: contact support.')).toBeTruthy()
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
  })

  it('relevé des fichiers impossible : texte anglais, jamais le message français, rien n’est effacé', async () => {
    baseQr.etat.tables.factures = []
    connecter('artisan')
    poserObjetQr('artisan-photos', `${FICHE}/chantier.jpg`)
    stockageQr.echecs.push({ op: 'list', seau: 'artisan-photos' })
    await demanderLaSuppression('en')
    expect(await screen.findByText('Your files could not be checked and no data has been erased: try again in a few minutes or contact support.')).toBeTruthy()
    expect(screen.queryByText(MESSAGE_FICHIERS)).toBeNull()
    expect(objetsQr('artisan-photos')).toEqual([`${FICHE}/chantier.jpg`])
  })

  it.each([
    ['syndic', 'syndic', null],
    ['administrateur en « vue en tant que » artisan', 'artisan', 'super_admin'],
  ])('%s, suppression en ligne fermée : texte anglais, jamais le message français', async (_cas, role, roleOriginal) => {
    connecter(role, roleOriginal)
    await demanderLaSuppression('en')
    expect(await screen.findByText('Online deletion is not available for this account and no data has been erased: contact support to delete your account.')).toBeTruthy()
    expect(screen.queryByText(MESSAGE_FERMEE)).toBeNull()
    expect(appelsSuppressionCompte()).toEqual([])
  })

  it('autre refus (trop de demandes) : texte anglais générique, jamais le message de la route', async () => {
    connecter('artisan')
    simulQr.refuser = ['delete_account_']
    await demanderLaSuppression('en')
    expect(await screen.findByText('Error while deleting your account.')).toBeTruthy()
    expect(screen.queryByText('trop_de_demandes')).toBeNull()
  })
})

// Relecture adverse du 28/11/2026 (reprise de la quatrième passe) : depuis que la page EN a sa table des refus, le refus
// d'un gestionnaire AJ Signalement (403, { error: 'demande_au_cabinet', message }, sans code) y rendait le texte
// générique, comme sur la page PT ; avant, la page EN affichait le message de la route. Chaque page dit à ce
// gestionnaire de s'adresser à son cabinet, dans sa langue.
describe('MesDonneesRgpd — compte AJ Signalement géré par son cabinet (403 demande_au_cabinet)', () => {
  it.each([
    ['fr', 'Votre compte AJ Signalement est géré par votre employeur : adressez votre demande au cabinet.'],
    ['pt', 'A sua conta AJ Signalement é gerida pela sua entidade empregadora: dirija o pedido ao gabinete.'],
    ['en', 'Your AJ Signalement account is managed by your employer: send your request to the firm.'],
  ] as const)('%s : le message dit de s’adresser au cabinet, jamais le texte générique ; rien n’est supprimé', async (langue, attendu) => {
    baseQr.etat.tables.factures = []
    connecter('gestionnaire_signalement')
    await demanderLaSuppression(langue)
    expect(await screen.findByText(attendu)).toBeTruthy()
    for (const generique of ['Erro ao eliminar a conta.', 'Error while deleting your account.']) expect(screen.queryByText(generique)).toBeNull()
    attendreRequeteConfirmee()
    expect(appelsSuppressionCompte()).toEqual([])
    expect(baseQr.table('profiles_artisan')).toHaveLength(1)
  })
})

describe('MesDonneesRgpd — suppression du compte non confirmée (500 suppression_non_confirmee)', () => {
  it.each([
    ['fr', MESSAGE_NON_CONFIRMEE],
    ['pt', MESSAGE_NON_CONFIRMEE_PT],
    ['en', MESSAGE_NON_CONFIRMEE_EN],
  ] as const)('%s : le message de la page dit que la suppression a peut-être abouti, jamais que rien n’a été effacé ; pas de déconnexion', async (langue, attendu) => {
    baseQr.etat.tables.factures = []
    connecter('artisan')
    couperSuppressionEtRelecture()
    await demanderLaSuppression(langue)
    expect(await screen.findByText(attendu)).toBeTruthy()
    expect(attendu).not.toMatch(/aucune donnée|nenhum dado|no data/)
    attendreRequeteConfirmee()
    expect(sessionSimulee.deconnexions).toBe(0)
  })
})

// Relecture adverse du 28/11/2026 : au-dessus du bouton, rgpd.deleteDesc promettait « Toutes vos données personnelles
// seront définitivement supprimées », quand la page publique dit garder le journal de sécurité (1 an) et les documents
// comptables (10 ans). Même réserve dans les trois langues de la page, et dans le texte de repli du composant.
describe('MesDonneesRgpd — ce que la suppression garde, dit au-dessus du bouton', () => {
  const DESCRIPTIONS = {
    fr: { texte: fr.rgpd.deleteDesc, garde: ['journal de sécurité (1 an)', 'les devis et les factures (10 ans)'], total: /Toutes vos données/ },
    pt: { texte: pt.rgpd.deleteDesc, garde: ['registo de segurança (1 ano)', 'os orçamentos e as faturas (10 anos)'], total: /Todos os seus dados/ },
    en: { texte: en.rgpd.deleteDesc, garde: ['security log (1 year)', 'quotes and invoices (10 years)'], total: /all associated data/ },
  } as const

  it.each(['fr', 'pt', 'en'] as const)('%s : plus de suppression « totale », le journal de sécurité et les documents comptables nommés avec leur durée', async (langue) => {
    const attendu = DESCRIPTIONS[langue]
    connecter('artisan')
    render(
      <LanguageProvider initialLocale={langue}>
        <MesDonneesRgpd variante={langue === 'en' ? 'en' : 'fr'} />
      </LanguageProvider>,
    )
    expect(await screen.findByText(attendu.texte)).toBeTruthy()
    expect(attendu.texte).not.toMatch(attendu.total)
    for (const mention of attendu.garde) expect(attendu.texte, mention).toContain(mention)
  })

  it('texte de repli du composant : celui de locales/fr.json', () => {
    const source = readFileSync(join(process.cwd(), 'components/legal/MesDonneesRgpd.tsx'), 'utf8')
    const repli = /t\('rgpd\.deleteDesc', '((?:[^'\\]|\\.)*)'\)/.exec(source)?.[1] ?? ''
    // Échappements du source (é, \') décodés : la chaîne telle que JavaScript la lit.
    const decode = repli.replace(/\\u([0-9a-fA-F]{4})/g, (_, code: string) => String.fromCharCode(Number.parseInt(code, 16))).replace(/\\'/g, '\'')
    expect(decode).toBe(fr.rgpd.deleteDesc)
  })
})

describe('suppressionEnLigneOuverte', () => {
  it.each([
    ['artisan', false, true],
    ['client', false, true],
    ['particulier', false, true],
    ['pro_societe', false, true],
    ['pro_conciergerie', false, true],
    ['gestionnaire_signalement', false, true],
    ['syndic', false, false],
    ['syndic_tech', false, false],
    ['super_admin', false, false],
    ['artisan', true, false],
  ])('%s (vue en tant que : %s) → %s', (role, vueEnTantQue, attendu) => {
    expect(suppressionEnLigneOuverte(role, vueEnTantQue)).toBe(attendu)
  })
})
