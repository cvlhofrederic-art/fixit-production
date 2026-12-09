// tests/lib/vitfixsignal-cloture.test.ts
//
// Clôture d'un signalement (décision du 07/12/2026) : statuts de clôture, commentaire du gestionnaire (texte simple,
// nettoyé, 1 000 caractères au plus) et corps de la route PATCH (prevenirDeclarant, commentaire).
// Règles du corps : les deux champs ne valent qu'à la clôture (terminee, annulee) ; un commentaire n'existe que pour
// être envoyé (prevenirDeclarant vrai) : ce qui est enregistré est toujours ce qui a été adressé au déclarant.

import { describe, expect, it } from 'vitest'
import {
  COLONNES_CLOTURE_QR, COMMENTAIRE_CLOTURE_MAX_QR, ERREURS_EMAIL_CLOTURE_QR, RATTACHES_CLOTURE_MAX_QR, STATUTS_CLOTURE_QR, TEXTES_ETAT_EMAIL_CLOTURE_QR,
  TEXTES_PANNEAU_CLOTURE_QR, bornerCommentaireClotureQr, bornerErreurEmailClotureQr, clotureEmporteRattachesQr, estStatutClotureQr, etatEmailClotureQr,
  longueurCommentaireClotureQr, nettoyerCommentaireClotureQr, raisonEmailClotureQr, texteRattachesClotureQr,
} from '@/lib/vitfixsignal/cloture'
import { STATUTS_OUVERTS_QR, STATUTS_SIGNALEMENT_QR } from '@/lib/vitfixsignal/types'
import { statutSignalementQrSchema } from '@/lib/validation'

describe('statuts de clôture', () => {
  it('terminee et annulee, et eux seuls : tout statut est ouvert ou de clôture', () => {
    expect(STATUTS_CLOTURE_QR).toEqual(['terminee', 'annulee'])
    expect([...STATUTS_OUVERTS_QR, ...STATUTS_CLOTURE_QR].sort((a, b) => a.localeCompare(b)))
      .toEqual([...STATUTS_SIGNALEMENT_QR].sort((a, b) => a.localeCompare(b)))
    expect(estStatutClotureQr('terminee')).toBe(true)
    expect(estStatutClotureQr('annulee')).toBe(true)
    expect(estStatutClotureQr('en_cours')).toBe(false)
    expect(estStatutClotureQr(null)).toBe(false)
  })

  it('bornes : 1 000 caractères de commentaire, 50 signalements rattachés par clôture', () => {
    expect(COMMENTAIRE_CLOTURE_MAX_QR).toBe(1000)
    expect(RATTACHES_CLOTURE_MAX_QR).toBe(50)
  })
})

describe('nettoyerCommentaireClotureQr : texte simple', () => {
  it('garde les retours à la ligne, ramène CRLF et séparateurs Unicode à \\n, coupe les blancs de fin', () => {
    expect(nettoyerCommentaireClotureQr('  La fuite est réparée.  \r\nLe plombier est passé ce matin. Bonne journée.  '))
      .toBe('La fuite est réparée.\nLe plombier est passé ce matin.\nBonne journée.')
  })

  it('au plus une ligne vide entre deux paragraphes', () => {
    expect(nettoyerCommentaireClotureQr('Un\n\n\n\n\nDeux')).toBe('Un\n\nDeux')
  })

  it('retire les caractères de contrôle et les invisibles (ni tabulation, ni zéro de largeur, ni sens d’écriture forcé)', () => {
    expect(nettoyerCommentaireClotureQr('Ré\u200bpa\u202eré\tce\u0007 matin')).toBe('Réparé ce matin')
  })

  it('ne touche pas au texte : chevrons, esperluette et guillemets restent (échappés plus tard, dans l’e-mail)', () => {
    expect(nettoyerCommentaireClotureQr('<b>Réparé</b> & "contrôlé"')).toBe('<b>Réparé</b> & "contrôlé"')
  })

  it('vide ou blanc : chaîne vide', () => {
    expect(nettoyerCommentaireClotureQr(' \n\t ')).toBe('')
  })
})

describe('corps de PATCH signalements/[id] (statutSignalementQrSchema)', () => {
  const lire = (corps: unknown) => statutSignalementQrSchema.safeParse(corps)

  it('corps d’avant inchangés : { statut } et { statut, statutAttendu }, sans champ ajouté', () => {
    expect(lire({ statut: 'en_cours' })).toMatchObject({ success: true, data: { statut: 'en_cours' } })
    const cloture = lire({ statut: 'terminee', statutAttendu: 'en_cours' })
    expect(cloture.success && cloture.data).toEqual({ statut: 'terminee', statutAttendu: 'en_cours' })
  })

  it.each(['terminee', 'annulee'] as const)('%s : prevenirDeclarant booléen, commentaire nettoyé', (statut) => {
    const r = lire({ statut, statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: '  Réparé\r\nce matin.  ' })
    expect(r.success && r.data).toEqual({ statut, statutAttendu: 'en_cours', prevenirDeclarant: true, commentaire: 'Réparé\nce matin.' })
    expect(lire({ statut, prevenirDeclarant: false }).success).toBe(true)
  })

  it('commentaire vide ou blanc : comme absent', () => {
    const r = lire({ statut: 'terminee', prevenirDeclarant: true, commentaire: '  \n ' })
    expect(r.success && r.data).toEqual({ statut: 'terminee', prevenirDeclarant: true })
    expect(lire({ statut: 'terminee', prevenirDeclarant: false, commentaire: '' }).success).toBe(true)
  })

  it('1 000 caractères acceptés (comptés comme la base, émojis compris) ; 1 001 refusés, jamais coupés', () => {
    expect(lire({ statut: 'terminee', prevenirDeclarant: true, commentaire: 'a'.repeat(1000) }).success).toBe(true)
    expect(lire({ statut: 'terminee', prevenirDeclarant: true, commentaire: '🙂'.repeat(1000) }).success).toBe(true)
    expect(lire({ statut: 'terminee', prevenirDeclarant: true, commentaire: 'a'.repeat(1001) }).success).toBe(false)
  })

  it('prevenirDeclarant : booléen seulement', () => {
    expect(lire({ statut: 'terminee', prevenirDeclarant: 'oui' }).success).toBe(false)
    expect(lire({ statut: 'terminee', prevenirDeclarant: 1 }).success).toBe(false)
  })

  it('commentaire sans e-mail au déclarant : refusé (un commentaire n’existe que pour être envoyé)', () => {
    expect(lire({ statut: 'terminee', commentaire: 'Réparé.' }).success).toBe(false)
    expect(lire({ statut: 'terminee', prevenirDeclarant: false, commentaire: 'Réparé.' }).success).toBe(false)
  })

  it.each(['en_attente', 'acceptee', 'en_cours'] as const)('%s (pas une clôture) : ni prevenirDeclarant ni commentaire', (statut) => {
    expect(lire({ statut, prevenirDeclarant: true }).success).toBe(false)
    expect(lire({ statut, prevenirDeclarant: false }).success).toBe(false)
    expect(lire({ statut, prevenirDeclarant: true, commentaire: 'Réparé.' }).success).toBe(false)
  })

  it('clé inconnue toujours refusée', () => {
    expect(lire({ statut: 'terminee', prevenirDeclarant: true, email: 'declarant@exemple.test' }).success).toBe(false)
  })
})

describe('textes du panneau de clôture', () => {
  const T = TEXTES_PANNEAU_CLOTURE_QR

  it('case, commentaire et mise en garde : textes de la décision du 07/12/2026', () => {
    expect(T.prevenir).toBe('Prévenir le déclarant par e-mail')
    expect(T.aideCommentaire).toBe('Ce commentaire est envoyé tel quel au déclarant : n’y mettez aucune information sur d’autres personnes.')
    expect(T.confirmer).toBe('Confirmer')
    expect(T.retour).toBe('Retour')
  })

  it('signalement traité : rien pour zéro, singulier, pluriel ; phrase générale si le nombre n’a pas pu être lu', () => {
    expect(texteRattachesClotureQr(0, 'terminee')).toBeNull()
    expect(texteRattachesClotureQr(1, 'terminee')).toBe('1 signalement rattaché à celui-ci est encore ouvert : il sera clôturé aussi, avec le même statut.')
    expect(texteRattachesClotureQr(3, 'terminee')).toBe('3 signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut.')
    expect(texteRattachesClotureQr(null, 'terminee')).toBe('Les signalements rattachés à celui-ci et encore ouverts seront clôturés aussi, avec le même statut.')
  })

  it('classé sans suite (décision du 07/12/2026) : les rattachés restent ouverts, le panneau le dit', () => {
    expect(texteRattachesClotureQr(0, 'annulee')).toBeNull()
    expect(texteRattachesClotureQr(1, 'annulee')).toBe('1 signalement rattaché à celui-ci reste ouvert.')
    expect(texteRattachesClotureQr(4, 'annulee')).toBe('4 signalements rattachés à celui-ci restent ouverts.')
    expect(texteRattachesClotureQr(null, 'annulee')).toBe('Les signalements rattachés à celui-ci, s’il y en a, restent ouverts.')
  })

  it('plafond d’une clôture atteint (50) : « au moins 50 », et les suivants resteront ouverts ; en dessous, le nombre exact', () => {
    expect(texteRattachesClotureQr(49, 'terminee')).toBe('49 signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut.')
    const plafond = 'Au moins 50 signalements rattachés à celui-ci sont encore ouverts : les 50 premiers seront clôturés aussi, avec le même statut ; les suivants resteront ouverts.'
    expect(texteRattachesClotureQr(RATTACHES_CLOTURE_MAX_QR, 'terminee')).toBe(plafond)
    expect(texteRattachesClotureQr(RATTACHES_CLOTURE_MAX_QR + 10, 'terminee')).toBe(plafond)
    expect(texteRattachesClotureQr(49, 'annulee')).toBe('49 signalements rattachés à celui-ci restent ouverts.')
    expect(texteRattachesClotureQr(RATTACHES_CLOTURE_MAX_QR, 'annulee')).toBe('Au moins 50 signalements rattachés à celui-ci restent ouverts.')
  })

  it('saisie du commentaire : bornée à 1 000 caractères comptés comme le compteur (un émoji = un), jamais avant', () => {
    const court = 'Réparé ce matin. 🙂'
    expect(bornerCommentaireClotureQr(court)).toBe(court)
    // 1 000 émojis : 2 000 unités UTF-16 (maxLength aurait coupé à 500), mais 1 000 caractères — tout est gardé.
    const mille = '🙂'.repeat(COMMENTAIRE_CLOTURE_MAX_QR)
    expect(mille).toHaveLength(2 * COMMENTAIRE_CLOTURE_MAX_QR)
    expect(longueurCommentaireClotureQr(mille)).toBe(COMMENTAIRE_CLOTURE_MAX_QR)
    expect(bornerCommentaireClotureQr(mille)).toBe(mille)
    // Au-delà : coupé à 1 000 caractères entiers, sans demi-émoji.
    const trop = bornerCommentaireClotureQr(`${mille}🙂 suite`)
    expect(trop).toBe(mille)
    expect(bornerCommentaireClotureQr(`${'a'.repeat(999)}🙂🙂`)).toBe(`${'a'.repeat(999)}🙂`)
    expect(bornerCommentaireClotureQr('a'.repeat(1200))).toHaveLength(COMMENTAIRE_CLOTURE_MAX_QR)
  })

  it('attente et envoi : des textes lisibles, pas des points de suspension seuls', () => {
    expect(T.verification).toBe('Vérification des signalements rattachés…')
    expect(T.envoi).toBe('Envoi…')
  })
})

describe('cascade et raisons d’un e-mail non envoyé', () => {
  it('seul un signalement traité emporte ses rattachés', () => {
    expect(clotureEmporteRattachesQr('terminee')).toBe(true)
    expect(clotureEmporteRattachesQr('annulee')).toBe(false)
  })

  it('raison simple pour l’écran : limite, adresse absente, sinon échec (jamais le texte enregistré)', () => {
    expect(raisonEmailClotureQr(ERREURS_EMAIL_CLOTURE_QR.limite)).toBe('limite')
    expect(raisonEmailClotureQr(ERREURS_EMAIL_CLOTURE_QR.adresse)).toBe('adresse')
    expect(raisonEmailClotureQr(ERREURS_EMAIL_CLOTURE_QR.copropriete)).toBe('echec')
    expect(raisonEmailClotureQr(ERREURS_EMAIL_CLOTURE_QR.interne)).toBe('echec')
    expect(raisonEmailClotureQr('boîte refusée : [e-mail]')).toBe('echec')
  })

  it('erreur bornée à 500 caractères sans couper une paire de substitution', () => {
    const borne = bornerErreurEmailClotureQr(`${'a'.repeat(499)}🙂🙂 suite`)
    expect(Array.from(borne)).toHaveLength(500)
    expect(borne.endsWith('🙂')).toBe(true)
    // Un demi-codet isolé fait lever encodeURIComponent : coupée par slice(0, 500), la même chaîne en finirait par un.
    expect(() => encodeURIComponent(borne)).not.toThrow()
    expect(() => encodeURIComponent(`${'a'.repeat(499)}🙂`.slice(0, 500))).toThrow()
    expect(bornerErreurEmailClotureQr('court')).toBe('court')
  })

  it('colonnes de la migration : la date de la clôture d’abord', () => {
    expect(COLONNES_CLOTURE_QR).toEqual(['cloture_le', 'cloture_commentaire', 'cloture_email_envoye_le', 'cloture_email_erreur'])
  })
})

describe('état de l’e-mail de clôture montré dans le détail', () => {
  const date = (iso: string) => `<${iso}>`

  it('aucun e-mail demandé : rien', () => {
    expect(etatEmailClotureQr(undefined, date)).toBeNull()
    expect(etatEmailClotureQr(null, date)).toBeNull()
    expect(etatEmailClotureQr({ emailEnvoyeLe: null, emailNonEnvoye: null, commentaire: null }, date)).toBeNull()
  })

  it('parti : « envoyé au déclarant le … », avec la date mise en forme par l’écran', () => {
    expect(etatEmailClotureQr({ emailEnvoyeLe: '2026-12-07T09:00:02Z', emailNonEnvoye: null, commentaire: 'Réparé.' }, date))
      .toBe('E-mail de clôture envoyé au déclarant le <2026-12-07T09:00:02Z>.')
  })

  it('non parti : une phrase par raison simple, sans détail technique', () => {
    for (const raison of ['limite', 'adresse', 'echec'] as const) {
      const texte = etatEmailClotureQr({ emailEnvoyeLe: null, emailNonEnvoye: raison, commentaire: null }, date)
      expect(texte).toBe(TEXTES_ETAT_EMAIL_CLOTURE_QR.nonEnvoye[raison])
      expect(texte).toMatch(/^E-mail de clôture non envoyé au déclarant : .+\.$/)
      expect(texte).not.toMatch(/\d{3}|SMTP|limite d’envoi|interne|\[e-mail\]/)
    }
  })
})
