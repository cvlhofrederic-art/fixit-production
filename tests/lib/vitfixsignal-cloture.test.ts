// tests/lib/vitfixsignal-cloture.test.ts
//
// Clôture d'un signalement (décision du 07/12/2026) : statuts de clôture, commentaire du gestionnaire (texte simple,
// nettoyé, 1 000 caractères au plus) et corps de la route PATCH (prevenirDeclarant, commentaire).
// Règles du corps : les deux champs ne valent qu'à la clôture (terminee, annulee) ; un commentaire n'existe que pour
// être envoyé (prevenirDeclarant vrai) : ce qui est enregistré est toujours ce qui a été adressé au déclarant.

import { describe, expect, it } from 'vitest'
import {
  COMMENTAIRE_CLOTURE_MAX_QR, RATTACHES_CLOTURE_MAX_QR, STATUTS_CLOTURE_QR, TEXTES_PANNEAU_CLOTURE_QR, estStatutClotureQr,
  nettoyerCommentaireClotureQr, texteRattachesClotureQr,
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
    expect(nettoyerCommentaireClotureQr('Ré​pa‮ré\tce\u0007 matin')).toBe('Réparé ce matin')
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

  it('signalements rattachés : rien pour zéro, singulier, pluriel ; phrase générale si le nombre n’a pas pu être lu', () => {
    expect(texteRattachesClotureQr(0)).toBeNull()
    expect(texteRattachesClotureQr(1)).toBe('1 signalement rattaché à celui-ci est encore ouvert : il sera clôturé aussi, avec le même statut.')
    expect(texteRattachesClotureQr(3)).toBe('3 signalements rattachés à celui-ci sont encore ouverts : ils seront clôturés aussi, avec le même statut.')
    expect(texteRattachesClotureQr(null)).toBe('Les signalements rattachés à celui-ci et encore ouverts seront clôturés aussi, avec le même statut.')
  })
})
