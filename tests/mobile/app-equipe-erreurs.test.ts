// @vitest-environment node
// tests/mobile/app-equipe-erreurs.test.ts — ce que « Vitfix Equipa » dit au salarié quand quelque chose échoue, et
// comment elle met en forme les heures. Défauts relevés par l'audit du 26/11/2026, avant la première soumission :
//   • les refus de /api/btp/pointage s'affichaient bruts (« chantier_non_affecte », « Accès réservé aux sociétés
//     BTP », « Too many requests ») ;
//   • une coupure réseau à la connexion se lisait « palavra-passe incorreta » ;
//   • les heures arrivaient en « 2026-11-26 », « 07:58:12 », « 7.5 h » ;
//   • avec une position approximative (iOS, plusieurs kilomètres), l'appli disait « Está na obra » à tort.
import { describe, expect, it } from 'vitest'
import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js'
import { documentRetire, echecApi, echecConnexion, ErreurApi, ErreurReseau } from '@/apps/equipe/src/erreurs'
import { dateLisible, dureeLisible, heureCourte } from '@/apps/equipe/src/format'
import { situerChantiers } from '@/apps/equipe/src/position'
import type { ChantierDuTelephone } from '@/lib/btp/pointage-regles'

/** Codes de refus que rend app/api/btp/pointage/route.ts à un salarié (lus dans la route le 26/11/2026). */
const CODES_DE_LA_ROUTE = [
  'chantier_non_affecte',
  'pointage_auto_desactive',
  'chantier_sans_position',
  'fiche_absente',
  'fiche_ambigue',
  'aucun_pointage_en_cours',
  'pointage_different',
]

/** Un message portugais ne contient ni code brut, ni français, ni anglais. */
function portugaisPropre(message: string): void {
  expect(message).not.toMatch(/_/)
  expect(message).not.toMatch(/\b(Erreur|Accès|réservé|autorisé|Réessayez|Too many|requests|Error)\b/i)
  expect(message.length).toBeGreaterThan(10)
}

describe('echecApi — refus du serveur traduits, jamais affichés bruts', () => {
  it.each(CODES_DE_LA_ROUTE)('code « %s » : un message portugais, sans le code', code => {
    const { message, reconnexion } = echecApi(new ErreurApi(409, code), 'pointage', 'pt')
    portugaisPropre(message)
    expect(message).not.toContain(code)
    expect(reconnexion).toBe(false)
  })

  it('« chantier_non_affecte » : le texte du tableau de bord (une seule traduction)', () => {
    expect(echecApi(new ErreurApi(403, 'chantier_non_affecte'), 'pointage', 'pt').message).toBe(
      'Esta obra não lhe está atribuída (ou já não está em curso).',
    )
    expect(echecApi(new ErreurApi(403, 'chantier_non_affecte'), 'pointage', 'fr').message).toBe(
      'Ce chantier ne vous est pas affecté (ou n’est plus en cours).',
    )
  })

  it('coupure réseau : « Sem ligação », pas « session expirée »', () => {
    const { message, reconnexion } = echecApi(new ErreurReseau(), 'chargement', 'pt')
    expect(message).toBe('Sem ligação. Verifique a rede e tente de novo.')
    expect(reconnexion).toBe(false)
  })

  it('401 (session absente ou révoquée) : proposer de se reconnecter', () => {
    const { message, reconnexion } = echecApi(new ErreurApi(401, 'Non autorisé'), 'chargement', 'pt')
    expect(reconnexion).toBe(true)
    portugaisPropre(message)
  })

  it('403 sans code connu (co-gérant désactivé, compte hors BTP) : pas d’accès, en portugais', () => {
    const { message, reconnexion } = echecApi(new ErreurApi(403, 'Accès réservé aux sociétés BTP'), 'chargement', 'pt')
    expect(reconnexion).toBe(false)
    portugaisPropre(message)
    expect(message).toContain('não tem acesso')
  })

  it('429 et 5xx : des messages dédiés, jamais l’anglais ni le statut', () => {
    portugaisPropre(echecApi(new ErreurApi(429, 'Too many requests'), 'pointage', 'pt').message)
    const panne = echecApi(new ErreurApi(503, ''), 'chargement', 'pt').message
    portugaisPropre(panne)
    expect(panne).not.toContain('503')
  })

  it('refus sans code connu : le message par défaut de l’action (chargement ≠ pointage)', () => {
    const chargement = echecApi(new ErreurApi(400, 'Données invalides'), 'chargement', 'pt').message
    const pointage = echecApi(new ErreurApi(400, 'Données invalides'), 'pointage', 'pt').message
    expect(chargement).toBe('Não foi possível carregar. Tente de novo.')
    expect(pointage).toBe('O registo não foi guardado. Tente novamente.')
    expect(echecApi(new Error('inattendue'), 'chargement', 'fr').message).toBe('Chargement impossible. Réessayez.')
  })

  it('fiche Obra (1.1) : un document retiré se dit en le nommant, son titre tel quel ; les refus de la fiche', () => {
    // GET /api/btp/documents-obra/{id} rend 404 « introuvable » ; la fiche relue n'a plus ce document. Le message prend
    // sa place dans la liste, sous le document d'avant : il le nomme, et ne demande pas d'actualiser (c'est fait).
    // Espaces insécables : sans elles, un guillemet restait seul en bout de ligne sur un iPhone de 414 points.
    expect(documentRetire('Ficha 9', 'pt')).toEqual({
      message: 'O documento «\u00a0Ficha 9\u00a0» já não está disponível.',
      reconnexion: false,
    })
    expect(documentRetire('Ficha 9', 'fr').message).toBe('Le document «\u00a0Ficha 9\u00a0» n’est plus disponible.')
    expect(documentRetire('Corte $& $$ $`', 'pt').message).toBe('O documento «\u00a0Corte $& $$ $`\u00a0» já não está disponível.')
    portugaisPropre(documentRetire('Ficha 9', 'pt').message)
    // GET /api/btp/equipa/obra : obra plus affectée, la traduction du pointage.
    expect(echecApi(new ErreurApi(404, 'chantier_non_affecte'), 'obra', 'pt').message).toBe(
      'Esta obra não lhe está atribuída (ou já não está em curso).',
    )
    expect(echecApi(new ErreurApi(401, 'non_authentifie'), 'obra', 'pt').reconnexion).toBe(true)
    portugaisPropre(echecApi(new ErreurApi(503, 'migration_requise'), 'obra', 'pt').message)
    expect(echecApi(new ErreurApi(400, 'chemin_invalide'), 'obra', 'pt').message).toBe('Não foi possível carregar. Tente de novo.')
  })
})

describe('echecConnexion — une panne réseau ne se lit jamais « mot de passe incorrect »', () => {
  it('AuthRetryableFetchError (statut 0) : sans réseau', () => {
    expect(echecConnexion(new AuthRetryableFetchError('Failed to fetch', 0), 'pt')).toBe(
      'Sem ligação. Verifique a rede e tente de novo.',
    )
  })

  it('identifiants refusés (400) : e-mail ou palavra-passe incorretos', () => {
    expect(echecConnexion(new AuthApiError('Invalid login credentials', 400, 'invalid_credentials'), 'pt')).toBe(
      'E-mail ou palavra-passe incorretos.',
    )
  })

  it('429 et 5xx : ni « incorretos » ni panne réseau', () => {
    const trop = echecConnexion(new AuthApiError('Too many requests', 429, 'over_request_rate_limit'), 'pt')
    expect(trop).toContain('Demasiadas tentativas')
    expect(echecConnexion(new AuthApiError('Internal error', 500, undefined), 'pt')).toContain('não está disponível')
  })

  it('erreur inconnue : sans réseau (jamais l’accusation d’un mauvais mot de passe)', () => {
    expect(echecConnexion(new TypeError('Load failed'), 'fr')).toBe('Pas de connexion. Vérifiez le réseau et réessayez.')
  })
})

describe('format — heures lisibles, comme sur le tableau de bord', () => {
  it('date AAAA-MM-JJ → jour et date courts, dans la langue', () => {
    expect(dateLisible('2026-11-26', 'pt')).toMatch(/26\/11/)
    expect(dateLisible('2026-11-26', 'pt')).not.toContain('2026-11-26')
    expect(dateLisible('2026-11-26', 'fr')).toBe('jeu. 26/11')
  })

  it('heure sans les secondes', () => {
    expect(heureCourte('07:58:12')).toBe('07:58')
    expect(heureCourte('17:05')).toBe('17:05')
  })

  it('durée « 7 h 30 », pas « 7.5 h »', () => {
    expect(dureeLisible(7.5)).toBe('7 h 30')
    expect(dureeLisible(8)).toBe('8 h 00')
  })

  it('valeur inattendue : rendue telle quelle, sans lever d’erreur', () => {
    expect(dateLisible('hier', 'pt')).toBe('hier')
    expect(heureCourte('bientôt')).toBe('bientôt')
    expect(dureeLisible(Number.NaN)).toBe('')
  })
})

describe('position — « Está na obra » seulement avec une position précise', () => {
  const chantier: ChantierDuTelephone = {
    id: 'c1',
    titre: 'Obra Gaia',
    adresse: 'Rua A',
    latitude: 41.1,
    longitude: -8.6,
    rayonM: 100,
  }

  it('position précise dans le rayon : sur place', () => {
    const [situe] = situerChantiers([chantier], { etat: 'connue', latitude: 41.1, longitude: -8.6, precisionM: 20 })
    expect(situe.surPlace).toBe(true)
    expect(situe.distanceM).toBe(0)
  })

  it('position approximative (iOS, 3 km) : la distance reste, mais pas « sur place »', () => {
    const [situe] = situerChantiers([chantier], { etat: 'connue', latitude: 41.1, longitude: -8.6, precisionM: 3000 })
    expect(situe.surPlace).toBe(false)
    expect(situe.distanceM).toBe(0)
  })
})
