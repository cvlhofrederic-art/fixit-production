/**
 * Client HTTP de l'API InvoiceXpress v2 (https://docs.invoicexpress.com/v2), côté serveur seulement.
 *
 * Configuration lue dans l'environnement du Worker, jamais envoyée au navigateur :
 *   INVOICEXPRESS_ACCOUNT_NAME  sous-domaine du compte (https://<compte>.app.invoicexpress.com)
 *   INVOICEXPRESS_API_KEY       clé de l'API (paramètre `api_key` de chaque requête, seule forme documentée)
 *   INVOICEXPRESS_SEQUENCE_ID   facultatif : série à utiliser ; à défaut, la série par défaut du compte
 * En production : `wrangler secret put INVOICEXPRESS_API_KEY` (et de même pour les deux autres).
 *
 * La clé ne figure dans aucun message d'erreur ni journal : seul le chemin appelé y est écrit.
 */

/** Configuration du compte InvoiceXpress. */
export interface ConfigInvoiceXpress {
  conta: string
  chave: string
  sequenciaId: string | null
}

/** Sous-domaine de compte accepté : lettres, chiffres et tirets (aucune autre adresse ne peut être visée). */
const CONTA_VALIDA = /^[a-z0-9][a-z0-9-]{0,62}$/i

/** Configuration lue dans l'environnement, ou null si elle manque ou n'est pas valide. */
export function lerConfigInvoiceXpress(env: Record<string, string | undefined> = process.env): ConfigInvoiceXpress | null {
  const conta = (env.INVOICEXPRESS_ACCOUNT_NAME || '').trim()
  const chave = (env.INVOICEXPRESS_API_KEY || '').trim()
  const sequencia = (env.INVOICEXPRESS_SEQUENCE_ID || '').trim()
  if (!conta || !chave || !CONTA_VALIDA.test(conta)) return null
  return { conta, chave, sequenciaId: /^\d+$/.test(sequencia) ? sequencia : null }
}

/** Erreur de l'API InvoiceXpress : statut HTTP et messages rendus (`errors[].error`, ou `errors.message`). */
export class ErroApiInvoiceXpress extends Error {
  constructor(
    readonly status: number,
    readonly mensagens: string[],
    readonly caminho: string,
  ) {
    super(`InvoiceXpress ${status} sur ${caminho}${mensagens.length ? ` : ${mensagens.join(' ; ')}` : ''}`)
    this.name = 'ErroApiInvoiceXpress'
  }
}

/** Messages d'erreur du corps d'une réponse, sous les deux formes documentées. */
export function mensagensDeErro(corpo: unknown): string[] {
  if (!corpo || typeof corpo !== 'object') return []
  const erros = (corpo as { errors?: unknown }).errors
  if (Array.isArray(erros)) {
    return erros
      .map(e => (e && typeof e === 'object' ? (e as { error?: unknown }).error : e))
      .filter((m): m is string => typeof m === 'string' && m.trim() !== '')
      .slice(0, 5)
  }
  if (erros && typeof erros === 'object') {
    const m = (erros as { message?: unknown }).message
    return typeof m === 'string' && m.trim() !== '' ? [m] : []
  }
  return []
}

export interface RespostaInvoiceXpress {
  status: number
  corpo: unknown
}

export interface OpcoesPedido {
  metodo?: 'GET' | 'POST' | 'PUT'
  corpo?: unknown
  query?: Record<string, string>
  /** Statuts rendus tels quels au lieu d'une erreur (ex. 404 d'une recherche, 202 d'une génération en cours). */
  aceitar?: number[]
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>

const DELAI_MS = 20_000

/**
 * Appelle l'API. Une seule reprise après un 429 (limite de 780 requêtes par minute du compte), après le délai indiqué
 * par `Retry-After` (2 s au plus). Toute réponse hors 2xx et hors `aceitar` lève ErroApiInvoiceXpress.
 */
export async function pedidoInvoiceXpress(
  config: ConfigInvoiceXpress,
  caminho: string,
  opcoes: OpcoesPedido = {},
  fetchImpl: FetchLike = fetch,
  esperar: (ms: number) => Promise<void> = ms => new Promise(r => setTimeout(r, ms)),
): Promise<RespostaInvoiceXpress> {
  const url = new URL(`https://${config.conta}.app.invoicexpress.com/${caminho.replace(/^\//, '')}`)
  for (const [k, v] of Object.entries(opcoes.query || {})) url.searchParams.set(k, v)
  url.searchParams.set('api_key', config.chave)
  const metodo = opcoes.metodo || 'GET'

  for (let tentativa = 0; tentativa < 2; tentativa++) {
    const controlo = new AbortController()
    const temporizador = setTimeout(() => controlo.abort(), DELAI_MS)
    let res: Response
    try {
      res = await fetchImpl(url.toString(), {
        method: metodo,
        headers: { Accept: 'application/json', ...(opcoes.corpo !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
        signal: controlo.signal,
        // Jamais suivie (la clé est dans l'adresse) : une 3xx tombe en erreur plus bas. « error » est refusé par les Workers.
        redirect: 'manual',
      })
    } catch (erro) {
      // Réseau ou délai dépassé : statut 0, sans l'adresse (elle porte la clé).
      const motivo = erro instanceof Error && erro.name === 'AbortError' ? 'délai dépassé' : 'réseau injoignable'
      throw new ErroApiInvoiceXpress(0, [motivo], caminho)
    } finally {
      clearTimeout(temporizador)
    }

    if (res.status === 429 && tentativa === 0) {
      const apos = Number(res.headers.get('Retry-After'))
      await esperar(Number.isFinite(apos) && apos > 0 ? Math.min(apos * 1000, 2000) : 1000)
      continue
    }

    const texto = await res.text()
    let corpo: unknown = null
    if (texto) {
      try { corpo = JSON.parse(texto) } catch { corpo = null }
    }
    if ((res.status >= 200 && res.status < 300) || (opcoes.aceitar || []).includes(res.status)) {
      return { status: res.status, corpo }
    }
    throw new ErroApiInvoiceXpress(res.status, mensagensDeErro(corpo), caminho)
  }
  throw new ErroApiInvoiceXpress(429, ['limite de requêtes atteinte'], caminho)
}
