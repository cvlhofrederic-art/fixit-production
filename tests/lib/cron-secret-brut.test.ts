// @vitest-environment node
// tests/lib/cron-secret-brut.test.ts — secret transmis tel quel dans un en-tête dédié (lib/cron/secret-brut.ts) :
// x-cron-secret, x-cron-key, x-gmail-webhook-token (test d'intrusion du 18/12/2026, F12 et F13). Appelée directement,
// sans passer par Headers : seul ce test prouve la garde du secret vide côté serveur.

import { describe, expect, it } from 'vitest'
import { secretBrutValide } from '@/lib/cron/secret-brut'

describe('secretBrutValide', () => {
  it('accepte exactement le secret, refuse toute autre valeur', () => {
    expect(secretBrutValide('s3cret', 's3cret')).toBe(true)
    expect(secretBrutValide('s3cre', 's3cret')).toBe(false)
    expect(secretBrutValide('s3cretX', 's3cret')).toBe(false)
    expect(secretBrutValide('S3CRET', 's3cret')).toBe(false)
    // Même longueur, contenu différent : le contenu est bien comparé
    expect(secretBrutValide('xxxxxx', 's3cret')).toBe(false)
  })

  it('format brut seulement : « Bearer <secret> » ou un en-tête qui contient le secret sont refusés', () => {
    expect(secretBrutValide('Bearer s3cret', 's3cret')).toBe(false)
    expect(secretBrutValide('avant-s3cret-apres', 's3cret')).toBe(false)
  })

  it('secret absent ou vide côté serveur : refus, même pour un en-tête vide ou « undefined »', () => {
    expect(secretBrutValide('', '')).toBe(false)
    expect(secretBrutValide('quelconque', '')).toBe(false)
    expect(secretBrutValide('undefined', undefined)).toBe(false)
    expect(secretBrutValide('null', null)).toBe(false)
  })

  it('en-tête absent ou vide : refus', () => {
    expect(secretBrutValide(null, 's3cret')).toBe(false)
    expect(secretBrutValide(undefined, 's3cret')).toBe(false)
    expect(secretBrutValide('', 's3cret')).toBe(false)
  })
})
