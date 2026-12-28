// Échec d'enregistrement d'un devis ou d'une facture : le message suit la langue de l'écran pour une société BTP
// (constat du 27/12/2026 : sur /pt, il restait en français). Sans langue donnée, c'est l'artisan : ses messages en
// français ne changent pas d'un mot.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const getSession = vi.fn()
vi.mock('@/lib/supabase', () => ({
  supabase: { auth: { getSession: () => getSession(), refreshSession: async () => ({ data: { session: null }, error: new Error('refusé') }), getUser: vi.fn() }, from: vi.fn() },
}))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }))

const DOC = { id: '11111111-1111-4111-8111-111111111111', docType: 'facture', docNumber: 'FACT-2026-001', status: 'envoye' }
const connecte = { data: { session: { access_token: 'jeton', expires_at: Math.floor(Date.now() / 1000) + 3600 } } }

/** Le serveur répond `status` (ou la connexion tombe, ou personne n'est connecté) ; rend le titre, le détail et le bouton du message. */
async function echec(cas: number | 'coupure' | 'sans session', langue?: 'fr' | 'pt', corps = '{}') {
  // Module rechargé : le délai entre deux messages du même type (30 s) repart de zéro.
  vi.resetModules()
  getSession.mockResolvedValue(cas === 'sans session' ? { data: { session: null } } : connecte)
  vi.stubGlobal('fetch', vi.fn(async () => {
    if (cas === 'coupure') throw new Error('Failed to fetch')
    return { status: cas, text: async () => corps }
  }))
  const { toast } = await import('sonner')
  vi.mocked(toast.error).mockClear()
  const { syncDocumentSafe } = await import('@/lib/document-sync')
  vi.useFakeTimers()
  const envoi = langue ? syncDocumentSafe(DOC, 'fiche-1', langue) : syncDocumentSafe(DOC, 'fiche-1')
  await vi.runAllTimersAsync() // nouvelles tentatives après une erreur 5xx
  await envoi
  vi.useRealTimers()
  expect(toast.error).toHaveBeenCalledTimes(1)
  const [titre, options] = vi.mocked(toast.error).mock.calls[0]
  const { description, action } = options as { description: string; action?: { label: string } }
  return [titre, description, ...(action ? [action.label] : [])]
}

const COLLISION = '{"error":"numero_collision"}'
const CAS = [['sans session'], ['coupure'], [401], [403], [409], [409, COLLISION], [400], [500]] as const

describe('message d’échec de l’enregistrement', () => {
  beforeEach(() => { vi.useRealTimers() })

  it('artisan, ou écran français : les messages d’avant, au mot près', async () => {
    const attendus = [
      ['Session expirée — reconnecte-toi pour synchroniser', 'Tes données restent en sécurité localement.', 'Se reconnecter'],
      ['Réseau indisponible — document sauvé localement', 'Réessai automatique au prochain login.'],
      ['Session expirée — reconnecte-toi pour synchroniser', 'Tes données restent en sécurité localement.', 'Se reconnecter'],
      ['Accès refusé pour la synchronisation', 'Vérifie que ton compte est actif (ou contacte le gérant).'],
      ['Conflit de statut sur ce document', 'Rafraîchis la page pour récupérer la dernière version.'],
      ['Numéro déjà utilisé par un autre document de votre compte', 'Ce document n\'a pas été enregistré sur le serveur : il reste dans ce navigateur, avec son numéro. Le document qui porte déjà ce numéro n\'a pas été modifié.'],
      ['Document invalide — sync refusée', '{}'],
      ['Sync DB échouée — document sauvé localement', 'Code 500. Réessai au prochain login.'],
    ]
    for (const [rang, [cas, corps]] of CAS.entries()) {
      expect(await echec(cas, undefined, corps)).toEqual(attendus[rang])
      expect(await echec(cas, 'fr', corps)).toEqual(attendus[rang])
    }
    expect(await echec(400, undefined, '')).toEqual(['Document invalide — sync refusée', 'Vérifie les champs obligatoires.'])
  })

  it('société sur un écran portugais : tout en portugais, sans promettre un nouvel essai qui n’existe pas', async () => {
    const attendus = [
      ['Sessão expirada: o documento não foi guardado no servidor', 'Os seus dados continuam guardados neste navegador. Inicie sessão novamente.', 'Iniciar sessão'],
      ['Sem ligação: o documento pode não ter chegado ao servidor', 'Continua guardado neste navegador.'],
      ['Sessão expirada: o documento não foi guardado no servidor', 'Os seus dados continuam guardados neste navegador. Inicie sessão novamente.', 'Iniciar sessão'],
      ['Acesso recusado: o documento não foi guardado no servidor', 'Verifique se a sua conta está ativa ou contacte o gerente.'],
      ['Conflito de estado neste documento', 'Recarregue a página para ver a versão mais recente.'],
      ['Número já utilizado por outro documento da sua conta', 'Este documento não foi guardado no servidor: continua neste navegador, com o mesmo número. O documento que já tem esse número não foi alterado.'],
      ['Documento recusado pelo servidor', 'Verifique os campos obrigatórios.'],
      ['O servidor não guardou o documento', 'Código 500. Continua guardado neste navegador.'],
    ]
    for (const [rang, [cas, corps]] of CAS.entries()) expect(await echec(cas, 'pt', corps ?? '')).toEqual(attendus[rang])
  })

  it('refus motivé : la raison du serveur telle quelle en français, la même en portugais avec son numéro', async () => {
    const raisons = [
      ['Renseignez la facture annulée par cet avoir : avoir non enregistré sur le serveur.', 'Indique o número da fatura anulada por esta nota de crédito: a nota de crédito não foi guardada no servidor.'],
      ['AV-2026-100 est un avoir, pas une facture : avoir non enregistré sur le serveur.', 'AV-2026-100 é uma nota de crédito, não uma fatura: a nota de crédito não foi guardada no servidor.'],
      ['Ce document est un avoir, pas une facture : avoir non enregistré sur le serveur.', 'Este documento é uma nota de crédito, não uma fatura: a nota de crédito não foi guardada no servidor.'],
      ["La facture FACT-2026-199 annulée par cet avoir n'est pas enregistrée sur le serveur : avoir non enregistré.", 'A fatura FACT-2026-199, anulada por esta nota de crédito, não está guardada no servidor: a nota de crédito não foi guardada.'],
      ['doc.clientEmail: email invalide', 'Indique um e-mail válido para o cliente.'],
      // Raison inconnue : jamais montrée telle quelle sur un écran portugais.
      ['doc.lines: Invalid input', 'Verifique os campos obrigatórios.'],
    ]
    for (const [error, enPortugais] of raisons) {
      const corps = JSON.stringify({ error })
      expect(await echec(400, undefined, corps)).toEqual(['Document invalide — sync refusée', error])
      expect(await echec(400, 'pt', corps)).toEqual(['Documento recusado pelo servidor', enPortugais])
    }
  })
})
