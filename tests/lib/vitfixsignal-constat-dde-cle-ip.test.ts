// tests/lib/vitfixsignal-constat-dde-cle-ip.test.ts
//
// Vitfix Signal, constat Signal'Eau (vague de correction du lot 1, 10/12/2026) : clé de débit par adresse IP des routes
// publiques du constat. Un abonné reçoit en IPv6 un préfixe /64 entier : compter par adresse lui laisserait 2^64
// compteurs. La clé d'une IPv6 est donc son préfixe /64 ; celle d'une IPv4 reste l'adresse. Module pur
// lib/vitfixsignal/constat-dde/cle-ip.ts (lib/rate-limit.ts n'est pas modifié). Adresses de documentation (RFC 3849,
// RFC 5737).

import { describe, expect, it } from 'vitest'
import { NextRequest } from 'next/server'
import { cleIpDebitQr, ipDebitConstatQr } from '@/lib/vitfixsignal/constat-dde/cle-ip'

describe('cleIpDebitQr', () => {
  it.each(['203.0.113.7', '198.51.100.250', '10.0.0.1'])('IPv4 inchangée : %s', (ip) => {
    expect(cleIpDebitQr(ip)).toBe(ip)
  })

  it.each([
    ['2001:db8:aaaa:bbbb:1:2:3:4', '2001:db8:aaaa:bbbb::/64'],
    ['2001:db8:aaaa:bbbb:ffff:ffff:ffff:ffff', '2001:db8:aaaa:bbbb::/64'],
    ['2001:db8:aaaa:bbbb::', '2001:db8:aaaa:bbbb::/64'],
    ['2001:db8:aaaa:bbbb::1', '2001:db8:aaaa:bbbb::/64'],
    ['2001:0DB8:AAAA:BBBB:0001:0002:0003:0004', '2001:db8:aaaa:bbbb::/64'],
    ['2001:db8:aaaa:bbbc::1', '2001:db8:aaaa:bbbc::/64'],
    ['2001:db8::1', '2001:db8:0:0::/64'],
    ['2001:db8:0:0:1::', '2001:db8:0:0::/64'],
    ['2001:db8:1::', '2001:db8:1:0::/64'],
    ['::1', '0:0:0:0::/64'],
    ['::', '0:0:0:0::/64'],
    ['fe80::1%eth0', 'fe80:0:0:0::/64'],
    ['[2001:db8:aaaa:bbbb::1]', '2001:db8:aaaa:bbbb::/64'],
    ['  2001:db8:aaaa:bbbb::1  ', '2001:db8:aaaa:bbbb::/64'],
    ['64:ff9b::203.0.113.7', '64:ff9b:0:0::/64'],
  ])('IPv6 %s → préfixe /64 %s', (ip, cle) => {
    expect(cleIpDebitQr(ip)).toBe(cle)
  })

  it('deux adresses du même /64 ont la même clé ; deux /64 voisins, des clés différentes', () => {
    expect(cleIpDebitQr('2001:db8:1:2:aaaa::1')).toBe(cleIpDebitQr('2001:db8:1:2:bbbb::2'))
    expect(cleIpDebitQr('2001:db8:1:2::1')).not.toBe(cleIpDebitQr('2001:db8:1:3::1'))
  })

  it.each(['::ffff:203.0.113.7', '::FFFF:203.0.113.7', '0:0:0:0:0:ffff:203.0.113.7'])('IPv4 portée par une IPv6 (%s) : la clé est l’IPv4', (ip) => {
    expect(cleIpDebitQr(ip)).toBe('203.0.113.7')
  })

  it.each(['unknown', '', 'pas une adresse', '2001:db8:::1', 'zzzz::1', '1:2:3:4:5:6:7:8:9', '1:2:3', '1::2::3', '12345::1', '::ffff:999.0.0.1', ':'])(
    'valeur qui n’est pas une adresse lisible (« %s ») : rendue telle quelle, sans exception', (valeur) => {
      expect(cleIpDebitQr(valeur)).toBe(valeur)
    })
})

describe('ipDebitConstatQr', () => {
  const requete = (entetes: Record<string, string>) => new NextRequest('https://vitfix.io/api/vitfixsignal/constat/suivi', { method: 'POST', headers: entetes })

  it('lit l’adresse comme getClientIP (cf-connecting-ip d’abord), puis la ramène à sa clé', () => {
    expect(ipDebitConstatQr(requete({ 'cf-connecting-ip': '2001:db8:aaaa:bbbb:1:2:3:4', 'x-forwarded-for': '203.0.113.9' }))).toBe('2001:db8:aaaa:bbbb::/64')
    expect(ipDebitConstatQr(requete({ 'cf-connecting-ip': '203.0.113.7' }))).toBe('203.0.113.7')
    expect(ipDebitConstatQr(requete({ 'x-forwarded-for': '2001:db8:1:2::9, 203.0.113.9' }))).toBe('2001:db8:1:2::/64')
    expect(ipDebitConstatQr(requete({}))).toBe('unknown')
  })
})
