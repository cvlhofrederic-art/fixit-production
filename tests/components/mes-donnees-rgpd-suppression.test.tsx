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
// - syndic, super admin, administrateur en « vue en tant que » : requête sans confirmation, refusée, rien d'effacé
//   (décision C16 : la comptabilité des syndics n'est pas encore couverte par le contrôle des documents) ;
// - page PT : les refus de la route s'affichent en portugais.
// Données fictives : @exemple.test.
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { NextRequest } from 'next/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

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
const { authQr, reinitialiserAuthQr } = await import('../helpers/aj-signalement-invitation')
const { reinitialiserReplisQr } = await import('@/lib/aj-signalement/serveur')
const { suppressionEnLigneOuverte } = await import('@/lib/suppression-compte')

const MESSAGE_DOCUMENTS = 'Votre compte détient des documents comptables (devis ou factures) que la loi impose de conserver : contactez le support pour supprimer votre compte.'
const MESSAGE_DOCUMENTS_PT = 'A sua conta contém documentos contabilísticos (orçamentos ou faturas) que a lei obriga a conservar: contacte o suporte para eliminar a sua conta.'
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

/** Libellés de la page (locales/*.json et lib/suppression-compte.ts), par langue. */
const PARCOURS = {
  fr: { bouton: 'Supprimer mon compte', champ: 'Tapez SUPPRIMER pour confirmer', mot: 'SUPPRIMER', confirmer: 'Confirmer la suppression' },
  pt: { bouton: 'Eliminar a minha conta', champ: 'Escreva ELIMINAR para confirmar', mot: 'ELIMINAR', confirmer: 'Confirmar eliminação' },
} as const

async function demanderLaSuppression(langue: keyof typeof PARCOURS = 'fr'): Promise<void> {
  const p = PARCOURS[langue]
  render(
    <LanguageProvider initialLocale={langue}>
      <MesDonneesRgpd />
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

  it.each([
    ['compte syndic', 'syndic', null],
    ['collaborateur d’un syndic', 'syndic_admin', null],
    ['super admin', 'super_admin', null],
    ['administrateur en « vue en tant que » société BTP', 'pro_societe', 'super_admin'],
    ['administrateur en « vue en tant que » artisan', 'artisan', 'super_admin'],
  ])('%s : requête sans confirmation, refusée, rien n’est supprimé', async (_cas, role, roleOriginal) => {
    connecter(role, roleOriginal)
    await demanderLaSuppression()
    expect(await screen.findByText('Données invalides')).toBeTruthy()
    expect(requetes).toHaveLength(1)
    expect(requetes[0].init).toEqual({ method: 'DELETE', headers: { Authorization: 'Bearer jeton' } })
    expect(baseQr.etat.ecritures).toEqual([])
    expect(appelsSuppressionCompte()).toEqual([])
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

  it('autre refus (syndic, requête sans confirmation) : texte portugais générique, jamais le message français', async () => {
    connecter('syndic')
    await demanderLaSuppression('pt')
    expect(await screen.findByText('Erro ao eliminar a conta.')).toBeTruthy()
    expect(screen.queryByText('Données invalides')).toBeNull()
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
