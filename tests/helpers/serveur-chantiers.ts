/** Serveur et base simulés des essais de l'écran Chantiers : à part, pour que `vi.mock` les charge sans l'écran. */

/** Ce que le serveur et la base rendent, et ce qu'ils ont reçu. */
export const etat = {
  /** Lignes de chaque table, comme GET /api/btp les rend ; null : la lecture échoue. */
  base: {} as Record<string, Array<Record<string, unknown>> | null>,
  /** Tables que le serveur a coupées. */
  coupees: [] as string[],
  /** Documents pour l'équipe, comme GET /api/btp/documents-obra les rend ; null : la lecture échoue. */
  documentsObra: [] as Array<Record<string, unknown>> | null,
  clients: [] as Array<Record<string, unknown>>,
  ecritures: [] as Array<Record<string, unknown>>,
  /** Réponse à une écriture : null, elle passe ; sinon la raison du refus. */
  refus: null as string | null,
  /** Retient la réponse aux écritures. */
  attente: null as Promise<void> | null,
  /** Lignes rendues par une requête en base, d'après son texte. */
  supabase: (_requete: string): unknown => [],
}

/** Module `@/lib/supabase` simulé. */
export function baseSimulee() {
  const requete = (table: string) => {
    let texte = table
    const chaine: Record<string, unknown> = {}
    for (const methode of ['select', 'update', 'eq', 'is', 'not', 'order', 'limit']) chaine[methode] = (...valeurs: unknown[]) => { texte += `.${methode}(${JSON.stringify(valeurs)})`; return chaine }
    chaine.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve({ data: etat.supabase(texte), error: null }).then(ok, ko)
    return chaine
  }
  const session = { access_token: 'jeton-essai', user: { id: 'u' } }
  return { supabase: { from: requete, auth: { getSession: async () => ({ data: { session }, error: null }), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => undefined } } }) } } }
}

const enTable = (nom: string): string => nom.replace('_btp', '')

/** Réponse de `fetch` : les lectures d'après `etat.base`, et les écritures, gardées dans `etat.ecritures` puis appliquées. */
export async function repondre(url: RequestInfo | URL, { method = 'GET', body }: RequestInit = {}): Promise<Response> {
  const adresse = String(url)
  if (method !== 'GET') return ecrire(adresse, method, body)
  if (adresse.includes('artisan-clients')) return Response.json({ clients: etat.clients })
  if (adresse.includes('documents-obra')) {
    return etat.documentsObra ? Response.json({ documents: etat.documentsObra, disponible: true }) : Response.json({ error: 'erreur' }, { status: 500 })
  }
  const table = adresse.split('table=')[1]
  if (table === 'settings') return Response.json({ settings: { country: 'PT', cout_horaire_ouvrier: 20, charges_patronales_pct: 50 } })
  const lignes = etat.base[table]
  if (lignes === null) return Response.json({ error: 'panne' }, { status: 500 })
  return Response.json({ [table]: lignes ?? [], ...(etat.coupees.includes(table) ? { plafondsAtteints: { [table]: 500 } } : {}) })
}

async function ecrire(adresse: string, method: string, body: RequestInit['body']): Promise<Response> {
  const formulaire = body instanceof FormData ? Object.fromEntries(body) : undefined
  const recu = formulaire ?? (typeof body === 'string' ? JSON.parse(body) : { adresse })
  etat.ecritures.push(adresse.includes('documents-obra') ? { method, ...recu } : recu)
  await etat.attente
  if (etat.refus) return Response.json({ error: etat.refus }, { status: 403 })
  if (adresse.includes('documents-obra')) {
    return Response.json({ document: { id: 'doc-neuf', chantierId: recu.obra, categorie: recu.categorie, titre: recu.titre ?? 'Sem título', nomFichier: 'x.pdf', typeMime: 'application/pdf', taille: 2_048, creeLe: '2026-12-02T10:00:00Z' } })
  }
  const { table, action, data } = recu
  const nom = enTable(String(table))
  const id = recu.id ?? `neuf-${etat.ecritures.length}`
  const avant = etat.base[nom] ?? []
  if (action === 'insert') etat.base[nom] = [{ id, ...data }, ...avant]
  else if (action === 'delete') etat.base[nom] = avant.filter((ligne) => ligne.id !== id)
  else etat.base[nom] = avant.map((ligne) => (ligne.id === id ? { ...ligne, ...data } : ligne))
  return Response.json({ row: { id, ...data } })
}
