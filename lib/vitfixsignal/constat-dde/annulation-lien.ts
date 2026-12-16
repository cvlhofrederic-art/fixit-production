// ── Vitfix Signal — constat Signal'Eau : annulation du lien de l'autre partie, sans dépendance ───────────────────────
//
// Plan Signal'Eau du 09/12/2026, tâche 13, correction du tour 1 (arbitrage 39). « Effacer mes réponses » annule
// d'abord au serveur le lien d'invitation en cours (POST /api/vitfixsignal/constat/suivi, action « annuler »), sinon il
// resterait ouvert jusqu'à son échéance sans plus aucun moyen de le suivre. Utilisé par la carte de reprise de la page du
// QR code et par l'outil.
// AUCUN IMPORT dans ce fichier : il entre dans le paquet de la page du QR code, qui ne doit charger ni zod ni les règles
// des liens (garde de tests/lib/vitfixsignal-constat-dde-formes.test.ts) ; d'où l'adresse de la route écrite ici.
// Sans cookie, jamais en cache, sans en-tête Referer ; la clé de suivi part dans le corps, jamais dans une adresse.

/** Annulation faite, ou plus rien d'ouvert : annulé, déjà repris, expiré, ou lien inconnu de la route (404). */
const ETATS_FERMES = ['annule', 'repris', 'expire']

/**
 * Annule le lien `id` (clé de suivi `suivi`). Vrai si plus rien ne reste ouvert ; faux sinon (lien encore en attente ou
 * répondu, refus, limite, réseau coupé). Ne lève jamais.
 */
export async function annulerLienConstatQr(id: string, suivi: string, fetchImpl: typeof fetch = fetch): Promise<boolean> {
  try {
    const reponse = await fetchImpl('/api/vitfixsignal/constat/suivi', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, suivi, action: 'annuler' }),
      cache: 'no-store',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    })
    const corps: unknown = await reponse.json().catch(() => null)
    const etat = typeof corps === 'object' && corps !== null ? (corps as { etat?: unknown }).etat : undefined
    if (reponse.status === 404) return etat === 'introuvable'
    return reponse.status === 200 && typeof etat === 'string' && ETATS_FERMES.includes(etat)
  } catch {
    // Réseau coupé : faux ; l'écran le dit avec l'échéance du lien, et l'effacement se fait quand même.
    return false
  }
}

const DATE_HEURE = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' })
/** Date et heure d'un lien (création, échéance), à l'heure du téléphone ; '' si la date est illisible. */
export function dateHeureLienConstatQr(iso: string): string {
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? '' : DATE_HEURE.format(date)
}
