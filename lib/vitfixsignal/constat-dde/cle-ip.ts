// ── Vitfix Signal — constat Signal'Eau : clé de débit par adresse IP des routes publiques du constat ────────────────
//
// Vague de correction du lot 1 (10/12/2026). Les routes publiques du constat (lien, lecture, réponse, suivi, devis) sont
// limitées par adresse IP. En IPv6, un abonné reçoit un préfixe /64 entier (2^64 adresses) : compter par adresse lui
// laisserait autant de compteurs qu'il veut. La clé d'une IPv6 est donc son préfixe /64 ; celle d'une IPv4 reste
// l'adresse. Aide propre à ces routes : lib/rate-limit.ts et les autres routes du site ne changent pas.

import type { NextRequest } from 'next/server'
import { getClientIP } from '@/lib/rate-limit'

const GROUPE_HEXA = /^[0-9a-f]{1,4}$/
const OCTET_DECIMAL = /^(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/
const GROUPES_IPV6 = 8
const GROUPES_PREFIXE = 4

/** Les quatre octets d'une IPv4 en notation pointée, ou null. */
function octetsIpv4(texte: string): number[] | null {
  const parties = texte.split('.')
  return parties.length === 4 && parties.every((p) => OCTET_DECIMAL.test(p)) ? parties.map(Number) : null
}

/** Groupes d'une suite « a:b:c » (vide : aucun groupe) ; un groupe mal formé → null. */
function groupesHexa(suite: string): number[] | null {
  if (suite === '') return []
  const groupes = suite.split(':')
  return groupes.every((g) => GROUPE_HEXA.test(g)) ? groupes.map((g) => Number.parseInt(g, 16)) : null
}

/**
 * Les huit groupes d'une IPv6 écrite en minuscules (« :: » développé, IPv4 finale en notation pointée admise), ou null
 * si le texte n'en est pas une.
 */
function groupesIpv6(texte: string): number[] | null {
  let adresse = texte
  let fin: number[] = []
  const dernier = adresse.slice(adresse.lastIndexOf(':') + 1)
  if (dernier.includes('.')) {
    const octets = octetsIpv4(dernier)
    if (!octets) return null
    fin = [octets[0] * 256 + octets[1], octets[2] * 256 + octets[3]]
    adresse = adresse.slice(0, adresse.lastIndexOf(':') + 1)
    // « a:b: » (IPv4 après un seul « : ») : le séparateur part ; « a:: » (IPv4 après « :: ») : le « :: » reste.
    if (!adresse.endsWith('::')) adresse = adresse.slice(0, -1)
  }
  const moities = adresse.split('::')
  if (moities.length > 2) return null
  const tete = groupesHexa(moities[0])
  const queue = moities.length === 2 ? groupesHexa(moities[1]) : []
  if (!tete || !queue) return null
  const connus = tete.length + queue.length + fin.length
  if (moities.length === 1) return connus === GROUPES_IPV6 ? [...tete, ...fin] : null
  if (connus >= GROUPES_IPV6) return null
  return [...tete, ...new Array<number>(GROUPES_IPV6 - connus).fill(0), ...queue, ...fin]
}

/**
 * Clé de débit d'une adresse IP : l'IPv4 telle quelle ; le préfixe /64 d'une IPv6, écrit « a:b:c:d::/64 » (minuscules,
 * sans zéro de tête) ; l'IPv4 que porte une IPv6 « ::ffff:a.b.c.d ». Crochets, identifiant de zone (« %eth0 ») et blancs
 * ignorés. Une valeur qui n'est pas une adresse lisible (« unknown », texte quelconque) est rendue telle quelle.
 * Ne lève jamais.
 */
export function cleIpDebitQr(ip: string): string {
  const texte = ip.trim().toLowerCase()
  if (!texte.includes(':')) return ip
  const sansCrochets = texte.startsWith('[') && texte.endsWith(']') ? texte.slice(1, -1) : texte
  const zone = sansCrochets.indexOf('%')
  const groupes = groupesIpv6(zone === -1 ? sansCrochets : sansCrochets.slice(0, zone))
  if (!groupes) return ip
  const [a, b, c, d, e, f, g, h] = groupes
  if (a === 0 && b === 0 && c === 0 && d === 0 && e === 0 && f === 0xffff) return `${g >> 8}.${g & 0xff}.${h >> 8}.${h & 0xff}`
  return `${groupes.slice(0, GROUPES_PREFIXE).map((groupe) => groupe.toString(16)).join(':')}::/64`
}

/** Clé de débit de l'adresse IP de la requête (getClientIP, puis cleIpDebitQr). */
export const ipDebitConstatQr = (request: NextRequest): string => cleIpDebitQr(getClientIP(request))
