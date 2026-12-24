import { describe, expect, it } from 'vitest'
import { composerDateIso } from '@/lib/administrateur-judiciaire/domain/dates'
import {
  MENTION_RELANCES_PAR_DEFAUT,
  RELANCES_PAR_DEFAUT,
  SEUIL_ALERTE_ASSURANCE_JOURS,
  avecTelecomPrefere,
  etatAssurance,
  etatVigilance,
  masquerIban,
  nouvelleFicheEntreprise,
  relancesSontParDefaut,
  telecomPrefere,
  type RelancesService,
  type TelecomEntreprise,
} from '@/lib/administrateur-judiciaire/domain/fiche-entreprise'
import { VALIDITE_VIGILANCE_MOIS } from '@/lib/administrateur-judiciaire/domain/vigilance-entreprises'
import { enTeteDuModule } from './en-tete-module'

const LE_4_JUIN = composerDateIso(2026, 6, 4)

describe('fiche entreprise — état d’une attestation d’assurance', () => {
  it('sans date de fin, l’attestation n’est pas fournie', () => {
    expect(etatAssurance(null, LE_4_JUIN)).toEqual({ etat: 'Non fournie', jusquAu: null })
  })

  it('échue la veille, à jour le jour même de sa fin', () => {
    expect(etatAssurance(composerDateIso(2026, 6, 3), LE_4_JUIN).etat).toBe('Échue')
    expect(etatAssurance(LE_4_JUIN, LE_4_JUIN).etat).toBe('Échoit bientôt')
  })

  it(`« échoit bientôt » dans les ${SEUIL_ALERTE_ASSURANCE_JOURS} jours, « à jour » au-delà`, () => {
    expect(SEUIL_ALERTE_ASSURANCE_JOURS).toBe(30)
    expect(etatAssurance(composerDateIso(2026, 7, 4), LE_4_JUIN).etat).toBe('Échoit bientôt')
    expect(etatAssurance(composerDateIso(2026, 7, 5), LE_4_JUIN)).toEqual({ etat: 'À jour', jusquAu: composerDateIso(2026, 7, 5) })
  })

  it('refuse une date qui n’est pas ISO', () => {
    expect(() => etatAssurance('31/12/2026', LE_4_JUIN)).toThrow(/AAAA-MM-JJ/)
  })
})

describe('fiche entreprise — attestation de vigilance', () => {
  it(`valable ${VALIDITE_VIGILANCE_MOIS} mois, comme le contrôle avant ordre de service`, () => {
    expect(etatVigilance(null, LE_4_JUIN)).toEqual({ etat: 'Non fournie', jusquAu: null })
    expect(etatVigilance(composerDateIso(2026, 1, 5), LE_4_JUIN)).toEqual({ etat: 'À jour', jusquAu: composerDateIso(2026, 7, 5) })
    expect(etatVigilance(composerDateIso(2025, 12, 4), LE_4_JUIN)).toEqual({ etat: 'À renouveler', jusquAu: LE_4_JUIN })
  })
})

describe('fiche entreprise — courriel et téléphone préférés', () => {
  const telecoms: TelecomEntreprise[] = [
    { type: 'Courriel', nature: 'Général', prefere: true, valeur: 'a@example.com' },
    { type: 'Courriel', nature: 'Compta', prefere: false, valeur: 'b@example.com' },
    { type: 'Téléphone', nature: 'Bureau', prefere: true, valeur: '01 00 00 00 00' },
  ]

  it('lit le télécom préféré de chaque genre', () => {
    expect(telecomPrefere(telecoms, 'Courriel')).toBe('a@example.com')
    expect(telecomPrefere(telecoms, 'Téléphone')).toBe('01 00 00 00 00')
    expect(telecomPrefere([], 'Courriel')).toBe('')
  })

  it('remplace le préféré sans toucher aux autres ; un 06 devient un mobile', () => {
    const remplaces = avecTelecomPrefere(telecoms, 'Téléphone', '06 11 22 33 44')
    expect(remplaces).toEqual([
      { type: 'Mobile', nature: 'Général', prefere: true, valeur: '06 11 22 33 44' },
      telecoms[0],
      telecoms[1],
    ])
  })

  it('une saisie vide retire le préféré', () => {
    expect(avecTelecomPrefere(telecoms, 'Courriel', '  ')).toEqual([telecoms[1], telecoms[2]])
  })

  it('une fiche neuve a les réglages courants et aucune pièce', () => {
    const fiche = nouvelleFicheEntreprise({ numero: '00001' })
    expect(fiche.numero).toBe('00001')
    expect(fiche.reglement).toEqual({ mode: 'Virement', delaiJours: 30, unVirementPar: 'Facture', priorite: 2, iban: null, bic: null })
    expect([fiche.vigilanceLe, fiche.kbisLe, fiche.contacts.length]).toEqual([null, null, 0])
  })
})

describe('Décision du 30/11/2026 (questions produit, F75) — réglages de relance par défaut, réglage commun du cabinet', () => {
  const DU_CABINET: RelancesService = {
    devis: { delaiRelanceJours: 10, maxDemandesEnCours: 6, alerteAuDela: 5 },
    interventions: { delaiRelanceJours: 2, maxDemandesEnCours: 12, alerteAuDela: 9 },
  }

  it('sans réglage du cabinet : les valeurs gardées (devis : 8 jours, 5, 4 ; interventions : 3 jours, 10, 8)', () => {
    const attendues: RelancesService = {
      devis: { delaiRelanceJours: 8, maxDemandesEnCours: 5, alerteAuDela: 4 },
      interventions: { delaiRelanceJours: 3, maxDemandesEnCours: 10, alerteAuDela: 8 },
    }
    expect(RELANCES_PAR_DEFAUT).toEqual(attendues)
    expect(nouvelleFicheEntreprise().relances).toEqual(attendues)
    expect(nouvelleFicheEntreprise({}, {}).relances).toEqual(attendues)
    expect(nouvelleFicheEntreprise({}, { relancesParDefaut: null }).relances).toEqual(attendues)
  })

  it('réglage commun du cabinet : il vaut pour toutes les nouvelles fiches, sans toucher aux fiches déjà réglées', () => {
    const reglages = { relancesParDefaut: DU_CABINET }
    expect(nouvelleFicheEntreprise({ numero: '00002' }, reglages).relances).toEqual(DU_CABINET)
    expect(nouvelleFicheEntreprise({ numero: '00003' }, reglages).relances).toEqual(DU_CABINET)
    const propres: RelancesService = { ...DU_CABINET, devis: { delaiRelanceJours: 15, maxDemandesEnCours: 2, alerteAuDela: 1 } }
    expect(nouvelleFicheEntreprise({ relances: propres }, reglages).relances).toEqual(propres)
  })

  it('chaque fiche reçoit sa propre copie : la modifier ne change ni les valeurs par défaut ni le réglage du cabinet', () => {
    const fiche = nouvelleFicheEntreprise()
    fiche.relances.devis.delaiRelanceJours = 99
    expect(RELANCES_PAR_DEFAUT.devis.delaiRelanceJours).toBe(8)
    expect(nouvelleFicheEntreprise().relances.devis.delaiRelanceJours).toBe(8)
    const reglee = nouvelleFicheEntreprise({}, { relancesParDefaut: DU_CABINET })
    reglee.relances.interventions.alerteAuDela = 1
    expect(DU_CABINET.interventions.alerteAuDela).toBe(9)
  })

  it('réglage du cabinet invalide refusé : délai, maximum et seuil en nombres entiers, délai et maximum au moins égaux à 1', () => {
    const avec = (devis: Partial<RelancesService['devis']>) => ({ relancesParDefaut: { ...DU_CABINET, devis: { ...DU_CABINET.devis, ...devis } } })
    expect(() => nouvelleFicheEntreprise({}, avec({ delaiRelanceJours: 0 }))).toThrow(/Réglage du cabinet/)
    expect(() => nouvelleFicheEntreprise({}, avec({ maxDemandesEnCours: 2.5 }))).toThrow(/Réglage du cabinet/)
    expect(() => nouvelleFicheEntreprise({}, avec({ alerteAuDela: -1 }))).toThrow(/Réglage du cabinet/)
    expect(nouvelleFicheEntreprise({}, avec({ alerteAuDela: 0 })).relances.devis.alerteAuDela).toBe(0)
  })

  it('mention de la fiche (libellé exporté, affichage non codé) et valeurs encore par défaut', () => {
    expect(MENTION_RELANCES_PAR_DEFAUT).toBe('valeurs par défaut du cabinet, à ajuster')
    expect(relancesSontParDefaut(nouvelleFicheEntreprise())).toBe(true)
    expect(relancesSontParDefaut(nouvelleFicheEntreprise({}, { relancesParDefaut: DU_CABINET }))).toBe(false)
    expect(relancesSontParDefaut(nouvelleFicheEntreprise({}, { relancesParDefaut: DU_CABINET }), { relancesParDefaut: DU_CABINET })).toBe(true)
    const ajustee = nouvelleFicheEntreprise()
    ajustee.relances.devis.maxDemandesEnCours = 6
    expect(relancesSontParDefaut(ajustee)).toBe(false)
  })

  it('un réglage propre à un service prévaut sur « relances » : la fiche n’est plus aux valeurs par défaut, même égales', () => {
    const neuve = nouvelleFicheEntreprise()
    expect(relancesSontParDefaut({ ...neuve, relancesParService: {} })).toBe(true)
    expect(relancesSontParDefaut({ ...neuve, relancesParService: { Copropriété: undefined } })).toBe(true)
    expect(relancesSontParDefaut({ ...neuve, relancesParService: { Copropriété: DU_CABINET } })).toBe(false)
    expect(relancesSontParDefaut({ ...neuve, relancesParService: { Copropriété: RELANCES_PAR_DEFAUT } })).toBe(false)
    const { texte } = enTeteDuModule('fiche-entreprise')
    expect(texte).toContain('Limite connue : la comparaison se fait avec le réglage actuel du cabinet')
  })

  it('en-tête : la décision F75 remplace la marque des valeurs par défaut', () => {
    const { texte } = enTeteDuModule('fiche-entreprise')
    expect(texte).toContain('Décision du 30/11/2026 (questions produit, F75) :')
    expect(texte).toContain('« valeurs par défaut du cabinet, à ajuster »')
    expect(texte).not.toContain('🔴 Valeurs par défaut des relances')
    expect(texte).not.toContain('à valider par')
  })
})

describe('fiche entreprise — IBAN masqué', () => {
  it('garde les quatre premiers et les quatre derniers caractères', () => {
    expect(masquerIban('FR76 3000 6000 0112 3456 7890 189')).toBe('FR76 •••• •••• •••• 0189')
    expect(masquerIban('fr7630006000011234567890189')).toBe('FR76 •••• •••• •••• 0189')
  })

  it('un IBAN absent ou trop court reste illisible', () => {
    expect(masquerIban(null)).toBe('')
    expect(masquerIban('FR76')).toBe('••••')
  })
})
