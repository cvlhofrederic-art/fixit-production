import { describe, expect, it } from 'vitest'
import {
  PRIORITES_REGLEMENT,
  STATUTS_REGLEMENT_FACTURE,
  anomaliesHorsPaieDeLaFacture,
  avecControleHorsPaie,
  STATUTS_SAISIE_FACTURE,
  changerStatutReglement,
  lireCodeStatutGesteam,
  retourFactureApresRejet,
  selectionnerFacturesAPayer,
  statutSaisieApresReglement,
  type FactureAPayer,
  type RejetReglementFacture,
} from '@/lib/administrateur-judiciaire/domain/statuts-facture'

/**
 * Statuts d'une facture fournisseur (cartographie Gestéam, tranche 43 § 3) : trois axes distincts — saisie, comptabilité,
 * règlement — plus le mode et la priorité de règlement. La colonne « Statut » de la liste Gestéam se lit
 * « <mode> / <statut de saisie> » (V/Saisie, C/Saisie, N/Saisie, V/Enr., V/Réglée).
 * La sélection des factures pour un ordre de virement ne prend qu'une facture au bon à payer, comptabilisée, payable par
 * virement, échue à la date de l'ordre, dont la priorité n'est pas « ne pas régler », dans la limite du solde disponible
 * quand la priorité impose un contrôle de solde.
 */

const facture = (id: string, surcharge: Partial<FactureAPayer> = {}): FactureAPayer => ({
  id,
  prestataireId: 'f-1',
  mode: 'Virement',
  statutSaisie: 'Enregistrée',
  comptabilisee: true,
  statutReglement: 'Bon à payer',
  priorite: 5,
  echeance: '2026-10-20',
  resteDuCentimes: 10_000,
  ...surcharge,
})

describe('statuts — référentiels Gestéam', () => {
  it('reprend les statuts de saisie et de règlement relevés', () => {
    expect([...STATUTS_SAISIE_FACTURE]).toEqual(['Pré-saisie', 'En saisie', 'Enregistrée', 'Rgt. partiel', 'Réglée', 'Non réglée'])
    expect([...STATUTS_REGLEMENT_FACTURE]).toEqual(['En attente', 'Acompte à régler', 'Bon à payer', 'En règlement', 'Réglée'])
  })

  it('ne connaît que les priorités observées : 5 à échéance avec contrôle de solde, 6 ne pas régler', () => {
    expect(Object.fromEntries(PRIORITES_REGLEMENT)).toEqual({
      5: { libelle: 'À échéance AVEC contrôle de solde', aEcheance: true, controleSolde: true, nePasRegler: false },
      6: { libelle: 'Ne pas régler', aEcheance: false, controleSolde: false, nePasRegler: true },
    })
  })
})

describe('statuts — lecture du code de la colonne Statut de Gestéam', () => {
  it('lit « <mode> / <statut de saisie> » pour les codes observés', () => {
    expect(lireCodeStatutGesteam('V/Saisie')).toEqual({ mode: 'Virement', statutSaisie: 'En saisie' })
    expect(lireCodeStatutGesteam('C/Saisie')).toEqual({ mode: 'Chèque', statutSaisie: 'En saisie' })
    expect(lireCodeStatutGesteam('N/Saisie')).toEqual({ mode: 'Pas de règlement', statutSaisie: 'En saisie' })
    expect(lireCodeStatutGesteam(' V/Enr. ')).toEqual({ mode: 'Virement', statutSaisie: 'Enregistrée' })
    expect(lireCodeStatutGesteam('V/Réglée')).toEqual({ mode: 'Virement', statutSaisie: 'Réglée' })
  })

  it('renvoie null pour une lettre ou une abréviation non confirmée, plutôt que de deviner', () => {
    expect(lireCodeStatutGesteam('P/Saisie')).toBeNull()
    expect(lireCodeStatutGesteam('V/Xyz')).toBeNull()
    expect(lireCodeStatutGesteam('Virement')).toBeNull()
  })

  it('lit null les abréviations relevées en passant mais non confirmées (V/Règl., V/Rég., C/Rég., V/Err.)', () => {
    for (const code of ['V/Règl.', 'V/Rég.', 'C/Rég.', 'V/Err.']) expect(lireCodeStatutGesteam(code)).toBeNull()
  })

  it('ne lit jamais une clé héritée de JavaScript comme un code', () => {
    for (const code of ['constructor/Saisie', 'toString/Enr.', 'V/constructor', 'V/__proto__'])
      expect(lireCodeStatutGesteam(code)).toBeNull()
  })
})

describe('statuts — statut de saisie après règlement', () => {
  it('passe à « Rgt. partiel » puis « Réglée » selon le réglé, et refuse un réglé hors bornes', () => {
    expect(statutSaisieApresReglement(10_000, 0)).toBe('Enregistrée')
    expect(statutSaisieApresReglement(10_000, 4_000)).toBe('Rgt. partiel')
    expect(statutSaisieApresReglement(10_000, 10_000)).toBe('Réglée')
    expect(() => statutSaisieApresReglement(10_000, 12_000)).toThrow(/réglé/i)
    expect(() => statutSaisieApresReglement(10_000, -1)).toThrow(/réglé/i)
  })
})

describe('statuts — transitions du statut de règlement', () => {
  it('suit En attente → Bon à payer → En règlement → Réglée (une fois l’ordre émis)', () => {
    const bap = changerStatutReglement(facture('a', { statutReglement: 'En attente' }), 'Bon à payer')
    expect(bap.statutReglement).toBe('Bon à payer')
    const enReglement = changerStatutReglement(bap, 'En règlement')
    expect(changerStatutReglement(enReglement, 'Réglée', { ordre: 'Émis' }).statutReglement).toBe('Réglée')
  })

  it('lie la sortie d’un ordre et le paiement au statut de l’ordre (pas de double paiement)', () => {
    const enReglement = facture('a', { statutReglement: 'En règlement' })
    expect(() => changerStatutReglement(enReglement, 'Bon à payer')).toThrow(/ordre/i)
    expect(() => changerStatutReglement(enReglement, 'Bon à payer', { ordre: 'Émis' })).toThrow(/déjà émis/i)
    expect(() => changerStatutReglement(enReglement, 'Réglée', { ordre: 'Enregistré' })).toThrow(/pas émis/i)
    expect(changerStatutReglement(enReglement, 'Bon à payer', { ordre: 'Enregistré' }).statutReglement).toBe('Bon à payer')
  })

  it('n’accorde le bon à payer qu’à une facture enregistrée et comptabilisée', () => {
    expect(() =>
      changerStatutReglement(facture('a', { statutReglement: 'En attente', statutSaisie: 'En saisie' }), 'Bon à payer'),
    ).toThrow(/enregistrée/i)
    expect(() =>
      changerStatutReglement(facture('a', { statutReglement: 'En attente', comptabilisee: false }), 'Bon à payer'),
    ).toThrow(/comptabilisée/i)
  })

  it('refuse un saut d’étape et le retour en arrière depuis « Réglée »', () => {
    expect(() => changerStatutReglement(facture('a', { statutReglement: 'En attente' }), 'En règlement')).toThrow(/transition/i)
    expect(() => changerStatutReglement(facture('a', { statutReglement: 'Réglée' }), 'Bon à payer')).toThrow(/transition/i)
  })

  it('permet de retirer le bon à payer', () => {
    expect(changerStatutReglement(facture('a'), 'En attente').statutReglement).toBe('En attente')
  })

  it('passe par « Acompte à régler » pour un acompte ; après paiement, revient en attente pour le solde', () => {
    const acompte = changerStatutReglement(facture('a', { statutReglement: 'En attente' }), 'Acompte à régler')
    const enReglement = changerStatutReglement(acompte, 'En règlement')
    expect(changerStatutReglement(enReglement, 'En attente', { ordre: 'Émis' }).statutReglement).toBe('En attente')
    expect(changerStatutReglement(enReglement, 'Acompte à régler', { ordre: 'Enregistré' }).statutReglement).toBe(
      'Acompte à régler',
    )
    expect(changerStatutReglement(acompte, 'Bon à payer').statutReglement).toBe('Bon à payer')
  })

  it('ne modifie pas la facture reçue', () => {
    const f = facture('a', { statutReglement: 'En attente' })
    changerStatutReglement(f, 'Bon à payer')
    expect(f.statutReglement).toBe('En attente')
  })
})

describe('décision du 30/11/2026 (questions produit, F38) — une facture ne porte pas la paie', () => {
  const salaire = { controleHorsPaie: { lignes: [{ comptePlan: '64100' }], typeTiers: 'Fournisseur' as const } }
  const tiersSalarie = { controleHorsPaie: { lignes: [{ comptePlan: '61500' }], typeTiers: 'Salarié' as const } }
  const ordinaire = { controleHorsPaie: { lignes: [{ comptePlan: '61500' }, { comptePlan: '64400' }], typeTiers: 'Fournisseur' as const } }

  it('lit les anomalies de la facture : 641, 642, 643 ou tiers « Salarié » ; rien sans les données du contrôle', () => {
    expect(anomaliesHorsPaieDeLaFacture(facture('a', salaire)).map((a) => a.code)).toEqual(['salaire_en_facture'])
    expect(anomaliesHorsPaieDeLaFacture(facture('a', tiersSalarie)).map((a) => a.code)).toEqual(['tiers_salarie_en_fournisseur'])
    expect(anomaliesHorsPaieDeLaFacture(facture('a', ordinaire))).toEqual([])
    expect(anomaliesHorsPaieDeLaFacture(facture('a'))).toEqual([])
    expect(anomaliesHorsPaieDeLaFacture(facture('a', { controleHorsPaie: null }))).toEqual([])
  })

  it('bon à payer, acompte à régler et entrée dans un ordre refusés ; le retrait du bon à payer reste possible', () => {
    for (const champs of [salaire, tiersSalarie]) {
      const enAttente = facture('a', { statutReglement: 'En attente', ...champs })
      expect(() => changerStatutReglement(enAttente, 'Bon à payer')).toThrow(/Bon à payer refusé : facture a : .* — Décision du 30\/11\/2026 \(questions produit, F38\)/)
      expect(() => changerStatutReglement(enAttente, 'Acompte à régler')).toThrow(/^Acompte à régler refusé : facture a : .* — Décision du 30\/11\/2026 \(questions produit, F38\)/)
      expect(() => changerStatutReglement(facture('a', champs), 'En règlement')).toThrow(/Ordre de virement refusé : facture a : /)
      expect(changerStatutReglement(facture('a', champs), 'En attente').statutReglement).toBe('En attente')
    }
    expect(() => changerStatutReglement(facture('a', { statutReglement: 'En attente', ...salaire }), 'Bon à payer')).toThrow(
      /Compte 64100 \(frais de personnel\) : salaire, charges sociales et taxe sur les salaires ne passent pas par une facture/,
    )
    expect(changerStatutReglement(facture('a', { statutReglement: 'En attente', ...ordinaire }), 'Bon à payer').statutReglement).toBe('Bon à payer')
  })

  it('avecControleHorsPaie donne au contrôle ses données, depuis les lignes de la facture ventilée et le type du tiers', () => {
    const nue = facture('a', { statutReglement: 'En attente' })
    const lignes = [
      { comptePlan: '61500', montantTtcCentimes: 12_000 },
      { comptePlan: '64100', montantTtcCentimes: 150_000 },
    ]
    const portee = avecControleHorsPaie(nue, { lignes, typeTiers: 'Fournisseur' })
    expect(portee.controleHorsPaie).toEqual({ lignes: [{ comptePlan: '61500' }, { comptePlan: '64100' }], typeTiers: 'Fournisseur' })
    expect(nue.controleHorsPaie).toBeUndefined()
    expect(() => changerStatutReglement(portee, 'Bon à payer')).toThrow(/Bon à payer refusé : facture a : Compte 64100/)
    // Type du tiers non connu : seules les lignes sont contrôlées ; tiers « Salarié » : refus même sans ligne de paie.
    expect(anomaliesHorsPaieDeLaFacture(avecControleHorsPaie(nue, { lignes: [lignes[0]], typeTiers: null }))).toEqual([])
    expect(anomaliesHorsPaieDeLaFacture(avecControleHorsPaie(nue, { lignes: [lignes[0]], typeTiers: 'Salarié' })).map((a) => a.code)).toEqual([
      'tiers_salarie_en_fournisseur',
    ])
    // Sans ce passage, la facture n'est pas contrôlée : c'est le reste à brancher chez les appelants.
    expect(changerStatutReglement(nue, 'Bon à payer').statutReglement).toBe('Bon à payer')
  })

  it('une facture déjà dans un ordre non émis en sort encore ; déjà « Bon à payer », elle n’entre dans aucun ordre (motif « salaire_en_facture »)', () => {
    const enReglement = facture('a', { statutReglement: 'En règlement', ...salaire })
    expect(changerStatutReglement(enReglement, 'Bon à payer', { ordre: 'Enregistré' }).statutReglement).toBe('Bon à payer')
    const selection = selectionnerFacturesAPayer([facture('a', salaire), facture('b', tiersSalarie), facture('c', ordinaire), facture('d')], {
      date: '2026-10-25',
      soldeDisponibleCentimes: 100_000,
    })
    expect(selection.retenues.map((f) => f.id)).toEqual(['c', 'd'])
    expect(selection.ecartees).toEqual([
      { factureId: 'a', motif: 'salaire_en_facture' },
      { factureId: 'b', motif: 'salaire_en_facture' },
    ])
  })
})

describe('sélection des factures pour un ordre de virement', () => {
  it('retient les factures au bon à payer, échues, payables par virement, par échéance puis identifiant', () => {
    const resultat = selectionnerFacturesAPayer(
      [facture('b', { echeance: '2026-10-25' }), facture('a', { echeance: '2026-10-10' }), facture('c', { echeance: '2026-10-25' })],
      { date: '2026-10-28', soldeDisponibleCentimes: 100_000 },
    )
    expect(resultat.retenues.map((f) => f.id)).toEqual(['a', 'b', 'c'])
    expect(resultat.totalCentimes).toBe(30_000)
    expect(resultat.ecartees).toEqual([])
  })

  it('écarte, avec le motif, ce qui ne peut pas partir', () => {
    const resultat = selectionnerFacturesAPayer(
      [
        facture('cheque', { mode: 'Chèque' }),
        facture('attente', { statutReglement: 'En attente' }),
        facture('non-compta', { comptabilisee: false }),
        facture('saisie', { statutSaisie: 'En saisie' }),
        facture('ne-pas', { priorite: 6 }),
        facture('pas-echue', { echeance: '2026-11-15' }),
        facture('prio-inconnue', { priorite: 3 }),
        facture('soldee', { resteDuCentimes: 0 }),
      ],
      { date: '2026-10-28', soldeDisponibleCentimes: 100_000 },
    )
    expect(resultat.retenues).toEqual([])
    expect(resultat.ecartees.map((e) => [e.factureId, e.motif])).toEqual([
      ['cheque', 'mode'],
      ['attente', 'pas_de_bon_a_payer'],
      ['non-compta', 'non_comptabilisee'],
      ['saisie', 'non_enregistree'],
      ['ne-pas', 'ne_pas_regler'],
      ['pas-echue', 'non_echue'],
      ['prio-inconnue', 'priorite_inconnue'],
      ['soldee', 'rien_a_regler'],
    ])
  })

  it('accepte une facture en règlement partiel pour son reste dû', () => {
    const resultat = selectionnerFacturesAPayer([facture('p', { statutSaisie: 'Rgt. partiel', resteDuCentimes: 4_000 })], {
      date: '2026-10-28',
      soldeDisponibleCentimes: 100_000,
    })
    expect(resultat.totalCentimes).toBe(4_000)
  })

  it('arrête la sélection au solde disponible : aucune facture plus récente payée avant une plus ancienne', () => {
    const resultat = selectionnerFacturesAPayer(
      [
        facture('a', { echeance: '2026-10-01', resteDuCentimes: 6_000 }),
        facture('b', { echeance: '2026-10-02', resteDuCentimes: 6_000 }),
        facture('c', { echeance: '2026-10-03', resteDuCentimes: 3_000 }),
      ],
      { date: '2026-10-28', soldeDisponibleCentimes: 10_000 },
    )
    expect(resultat.retenues.map((f) => f.id)).toEqual(['a'])
    expect(resultat.ecartees).toEqual([
      { factureId: 'b', motif: 'solde_insuffisant' },
      { factureId: 'c', motif: 'solde_insuffisant' },
    ])
    expect(resultat.totalCentimes).toBe(6_000)
  })

  it('sélectionne un acompte pour son montant (borné par le reste dû), et écarte un acompte sans montant', () => {
    const resultat = selectionnerFacturesAPayer(
      [
        facture('ac', { statutReglement: 'Acompte à régler', acompteCentimes: 3_000 }),
        facture('ac-trop', { statutReglement: 'Acompte à régler', acompteCentimes: 50_000, resteDuCentimes: 4_000 }),
        facture('ac-vide', { statutReglement: 'Acompte à régler' }),
      ],
      { date: '2026-10-28', soldeDisponibleCentimes: 100_000 },
    )
    expect(resultat.montants).toEqual([
      { factureId: 'ac', montantCentimes: 3_000 },
      { factureId: 'ac-trop', montantCentimes: 4_000 },
    ])
    expect(resultat.totalCentimes).toBe(7_000)
    expect(resultat.ecartees).toEqual([{ factureId: 'ac-vide', motif: 'acompte_sans_montant' }])
  })

  it('écarte une facture aux données invalides sans bloquer l’ordre', () => {
    const resultat = selectionnerFacturesAPayer([facture('ok'), facture('brouillon', { echeance: '' })], {
      date: '2026-10-28',
      soldeDisponibleCentimes: 100_000,
    })
    expect(resultat.retenues.map((f) => f.id)).toEqual(['ok'])
    expect(resultat.ecartees).toEqual([{ factureId: 'brouillon', motif: 'donnee_invalide' }])
  })

  it('refuse une date ou un solde invalides, et une facture en double', () => {
    expect(() => selectionnerFacturesAPayer([], { date: '28/10/2026', soldeDisponibleCentimes: 0 })).toThrow(/date/i)
    expect(() => selectionnerFacturesAPayer([], { date: '2026-10-28', soldeDisponibleCentimes: 1.5 })).toThrow(/solde/i)
    expect(() =>
      selectionnerFacturesAPayer([facture('a'), facture('a')], { date: '2026-10-28', soldeDisponibleCentimes: 0 }),
    ).toThrow(/double/i)
  })
})

describe('statuts — retour de la facture après un virement rejeté ou retourné (décision J9 du 30/10/2026)', () => {
  const REJET: RejetReglementFacture = { reglementId: 'r-1', le: '2026-11-03', motif: 'AC04 — compte clos', montantCentimes: 10_000 }
  const TOTAL = { totalTtcCentimes: 10_000 }
  const reglee = facture('a', { statutSaisie: 'Réglée', statutReglement: 'Réglée', resteDuCentimes: 0 })

  it('« Réglée » revient « Bon à payer » : reste dû et statut de saisie rétablis, date et motif du rejet gardés', () => {
    expect(retourFactureApresRejet(reglee, { ...REJET, motif: ' AC04 — compte clos  ' }, TOTAL)).toEqual({
      ...reglee,
      statutReglement: 'Bon à payer',
      statutSaisie: 'Enregistrée',
      resteDuCentimes: 10_000,
      rejets: [REJET],
    })
  })

  it('rejet d’une part du réglé seulement (le solde payé à part reste acquis) : « Rgt. partiel », reste dû = montant rejeté', () => {
    expect(retourFactureApresRejet(reglee, { ...REJET, montantCentimes: 4_000 }, TOTAL)).toMatchObject({
      statutReglement: 'Bon à payer',
      statutSaisie: 'Rgt. partiel',
      resteDuCentimes: 4_000,
    })
  })

  it('acompte rejeté : la facture « En attente » du solde revient « Acompte à régler » pour le montant rejeté', () => {
    const apresAcompte = facture('a', { statutSaisie: 'Rgt. partiel', statutReglement: 'En attente', resteDuCentimes: 6_000, acompteCentimes: 4_000 })
    expect(retourFactureApresRejet(apresAcompte, { ...REJET, montantCentimes: 4_000 }, TOTAL)).toMatchObject({
      statutReglement: 'Acompte à régler',
      statutSaisie: 'Enregistrée',
      resteDuCentimes: 10_000,
      acompteCentimes: 4_000,
    })
  })

  it('la facture revenue est reprise par la sélection d’un nouvel ordre de virement ; après un rejet pour coordonnées, pas avant que l’IBAN soit vérifié (Décision du 20/11/2026, partie C, F92)', () => {
    const autreMotif = retourFactureApresRejet(reglee, { ...REJET, motif: 'AM04 — provision insuffisante' }, TOTAL)
    const selection = selectionnerFacturesAPayer([autreMotif], { date: '2026-11-04', soldeDisponibleCentimes: 100_000 })
    expect(selection.montants).toEqual([{ factureId: 'a', montantCentimes: 10_000 }])
    const compteClos = retourFactureApresRejet(reglee, REJET, TOTAL)
    expect(selectionnerFacturesAPayer([compteClos], { date: '2026-11-04', soldeDisponibleCentimes: 100_000 }).ecartees).toEqual([
      { factureId: 'a', motif: 'iban_a_confirmer' },
    ])
  })

  it('double rejet d’un même règlement refusé ; deux règlements successifs rejetés : les deux rejets gardés', () => {
    const revenue = retourFactureApresRejet(reglee, REJET, TOTAL)
    const repayee = { ...revenue, statutReglement: 'Réglée' as const, statutSaisie: 'Réglée' as const, resteDuCentimes: 0 }
    expect(() => retourFactureApresRejet(repayee, REJET, TOTAL)).toThrow(/r-1 déjà rejeté le 2026-11-03/)
    const second = { ...REJET, reglementId: 'r-2', le: '2026-11-10', motif: 'MS03 — motif non communiqué' }
    expect(retourFactureApresRejet(repayee, second, TOTAL).rejets).toEqual([REJET, second])
  })

  it('refusé quand un nouveau cycle de règlement a commencé (bon à payer, acompte à régler, en règlement)', () => {
    for (const statutReglement of ['Bon à payer', 'Acompte à régler', 'En règlement'] as const)
      expect(() =>
        retourFactureApresRejet(facture('a', { statutReglement, statutSaisie: 'Rgt. partiel', resteDuCentimes: 5_000 }), REJET, { totalTtcCentimes: 15_000 }),
      ).toThrow(/nouveau cycle/)
  })

  it('contrôles : montant rejeté au plus le réglé, en centimes entiers > 0 ; règlement, date AAAA-MM-JJ, motif ; total cohérent', () => {
    expect(() => retourFactureApresRejet(reglee, { ...REJET, montantCentimes: 12_000 }, TOTAL)).toThrow(/plus que le réglé/)
    const jamaisPayee = facture('a', { statutReglement: 'En attente', resteDuCentimes: 10_000 })
    expect(() => retourFactureApresRejet(jamaisPayee, REJET, TOTAL)).toThrow(/plus que le réglé/)
    for (const montantCentimes of [0, -1, 10.5]) expect(() => retourFactureApresRejet(reglee, { ...REJET, montantCentimes }, TOTAL)).toThrow(/Montant/)
    expect(() => retourFactureApresRejet(reglee, { ...REJET, reglementId: ' ' }, TOTAL)).toThrow(/règlement rejeté/)
    expect(() => retourFactureApresRejet(reglee, { ...REJET, le: '03/11/2026' }, TOTAL)).toThrow(/AAAA-MM-JJ/)
    expect(() => retourFactureApresRejet(reglee, { ...REJET, motif: '' }, TOTAL)).toThrow(/motif/)
    expect(() => retourFactureApresRejet(facture('a', { statutReglement: 'Réglée', resteDuCentimes: 2_000 }), REJET, { totalTtcCentimes: 1_000 })).toThrow(
      /Total/,
    )
  })

  it('hors de ce retour, « Réglée » reste sans transition à la main ; la facture reçue n’est pas modifiée', () => {
    expect(() => changerStatutReglement(reglee, 'Bon à payer')).toThrow(/transition/i)
    retourFactureApresRejet(reglee, REJET, TOTAL)
    expect(reglee).toMatchObject({ statutReglement: 'Réglée', resteDuCentimes: 0 })
    expect(reglee.rejets).toBeUndefined()
  })
})
