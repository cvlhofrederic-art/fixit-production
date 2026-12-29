import './fuseau-paris'
import { describe, expect, it } from 'vitest'
import { constaterAnnulationImport } from '@/lib/administrateur-judiciaire/domain/import/annulation-import'
import type { EcritureJournal, EntreeConstatAnnulation } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'
import type { OrigineReleve, ReleveImporte } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { refusArretesIllisibles, type ArreteRapprochement } from '@/lib/administrateur-judiciaire/domain/rapprochement-bancaire'

/**
 * « Annuler tout l'import » (décision du 02/12/2026, point 913 · 4, choix A) : constat sur tous les relevés en place d'un
 * même fichier, relevé par relevé, avec les règles de l'annulation d'un relevé. Un seul refus fait tout refuser, et le
 * message dit quel relevé bloque. Fonctions pures, données fictives.
 */

const jour = (iso: string): Date => {
  const [annee, mois, quantieme] = iso.split('-').map(Number)
  return new Date(annee, mois - 1, quantieme)
}

/** Ligne de banque (encaissement) d'un relevé, au sous-compte 512 de la fiche B1. */
const ligne = (id: string, iso: string, releveId: string): EcritureJournal => ({
  id,
  journalId: 'J1',
  date: jour(iso),
  compte: '512-B1',
  libelle: `LIGNE ${id}`,
  montant: 100,
  sens: 'debit',
  releve: { releveId, montantMineur: 10_000, referenceBanque: null, numeroEcriture: null } as OrigineReleve,
})

const imputation = (de: EcritureJournal): EcritureJournal => ({
  id: `I-${de.id}`,
  journalId: de.journalId,
  date: de.date,
  compte: '450-P1',
  libelle: `Encaissement DURAND · relevé ${de.id}`,
  montant: de.montant,
  sens: 'credit',
})

/** Relevé d'un jour, d'une ligne, du même import. */
const releve = (id: string, iso: string, champs: Partial<ReleveImporte> = {}): ReleveImporte => ({
  id,
  importId: 'IMP',
  coproprieteId: 'C2',
  banqueId: 'B1',
  format: 'cfonb120',
  rang: 1,
  decimales: 2,
  nombreMouvements: 1,
  nombreMouvementsRepris: 1,
  dateImport: '2026-11-20',
  compte: { iban: 'FR7612345000100001234567849', rib: null, autreIdentifiant: null, titulaire: null },
  devise: 'EUR',
  identifiant: null,
  numeroSequence: null,
  dateOuverture: iso,
  dateCloture: iso,
  soldeOuvertureMineur: 0,
  soldeClotureMineur: 10_000,
  totalCreditsMineur: 10_000,
  totalDebitsMineur: 0,
  ...champs,
})

const arrete = (dateArrete: string, statut: ArreteRapprochement['statut']): ArreteRapprochement => ({
  id: `A-${dateArrete}`,
  banqueId: 'B1',
  dateArrete,
  soldeBanqueCentimes: 0,
  soldeComptaCentimes: 0,
  statut,
  elements: [],
})

// Un fichier de trois jours : 05/10, 12/10 et 20/10, une ligne par jour.
const RELEVES = [releve('R1', '2026-10-05'), releve('R2', '2026-10-12', { rang: 2 }), releve('R3', '2026-10-20', { rang: 3 })]
const LIGNES = [ligne('E1', '2026-10-05', 'R1'), ligne('E2', '2026-10-12', 'R2'), ligne('E3', '2026-10-20', 'R3')]

const entrees = (surcharge: Partial<EntreeConstatAnnulation> = {}, releves: readonly ReleveImporte[] = RELEVES): EntreeConstatAnnulation[] =>
  releves.map((unReleve) => ({
    releve: unReleve,
    ecritures: LIGNES,
    arretes: [],
    illisibles: 0,
    compteCloture: false,
    soldeOuverture: null,
    autresReleves: releves,
    ...surcharge,
  }))

describe('constat de l’annulation de tout un import', () => {
  it('rien ne s’y oppose : relevés et lignes comptés, constat de chaque relevé rendu', () => {
    const constat = constaterAnnulationImport(entrees())
    expect(constat).toMatchObject({ lignes: 3, aVentiler: 0, refus: null, arreteEnCours: null, lignesArreteEnCours: 0, repriseEnPartie: false })
    expect(constat.releves.map(({ releve: { id }, constat: { lignes } }) => [id, lignes])).toEqual([
      ['R1', 1],
      ['R2', 1],
      ['R3', 1],
    ])
  })

  it('moins de deux relevés à annuler : refus, l’annulation d’un seul relevé suffit', () => {
    expect(constaterAnnulationImport(entrees({}, [])).refus).toBe('Tous les relevés de cet import sont déjà annulés.')
    expect(constaterAnnulationImport(entrees({}, [RELEVES[0]])).refus).toBe(
      'Il ne reste qu’un relevé à annuler dans cet import : utiliser « Annuler ce relevé ».',
    )
  })

  it('un seul relevé refusé : tout est refusé, le relevé et le motif sont dits', () => {
    const constat = constaterAnnulationImport(entrees({ ecritures: [...LIGNES, imputation(LIGNES[1])] }))
    expect(constat.refus).toBe(
      'Aucun relevé de cet import n’est annulé, à cause du relevé du 12/10/2026 au 12/10/2026. ' +
        '1 encaissement de ce relevé est imputé à un copropriétaire (contrepartie 450). Cet écran ne défait pas encore une imputation : le relevé ne peut pas être annulé pour l’instant.',
    )
  })

  it('plusieurs relevés refusés : le premier est dit, les autres sont comptés', () => {
    const deux = constaterAnnulationImport(entrees({ ecritures: [...LIGNES, imputation(LIGNES[1]), imputation(LIGNES[2])] }))
    expect(deux.refus).toMatch(/à cause du relevé du 12\/10\/2026 au 12\/10\/2026\. 1 encaissement .* 1 autre relevé de cet import est refusé aussi\.$/)
    const trois = constaterAnnulationImport(entrees({ ecritures: [...LIGNES, ...LIGNES.map(imputation)] }))
    expect(trois.refus).toMatch(/à cause du relevé du 05\/10\/2026 au 05\/10\/2026\. 1 encaissement .* 2 autres relevés de cet import sont refusés aussi\.$/)
  })

  it('nombres qui ne concordent pas : le relevé est dit', () => {
    expect(constaterAnnulationImport(entrees({ ecritures: LIGNES.slice(0, 2) })).refus).toBe(
      'Aucun relevé de cet import n’est annulé, à cause du relevé du 20/10/2026 au 20/10/2026. ' +
        'Ce relevé annonce 1 ligne, aucune n’est retrouvée dans le journal de banque : à reprendre dans la base locale.',
    )
  })

  it('arrêté illisible : il bloque le compte, aucun relevé n’est désigné', () => {
    expect(constaterAnnulationImport(entrees({ illisibles: 2 })).refus).toBe(`Aucun relevé de cet import n’est annulé. ${refusArretesIllisibles(2)}`)
  })

  it('période arrêtée : la marche à suivre est celle du relevé qui demande de défaire le plus d’arrêtés, quel que soit l’ordre du fichier', () => {
    const arretes = [arrete('2026-10-08', 'Clôturé'), arrete('2026-10-15', 'Clôturé')]
    // R1 (05/10) est couvert par les deux arrêtés, R2 (12/10) par le dernier seul, R3 (20/10) par aucun.
    const constat = constaterAnnulationImport(entrees({ arretes }, [RELEVES[2], RELEVES[1], RELEVES[0]]))
    expect(constat.refus).toMatch(/^Aucun relevé de cet import n’est annulé, à cause du relevé du 05\/10\/2026 au 05\/10\/2026\. 1 ligne est datée au plus tard du 15\/10\/2026/)
    expect(constat.refus).toContain('2 arrêtés clôturés sont concernés, jusqu’à celui du 08/10/2026')
    expect(constat.refus).toMatch(/1 autre relevé de cet import est refusé aussi\.$/)
  })

  // Un abandon d'arrêté est définitif : la marche à suivre ne doit jamais le demander pour un import qui restera refusé.
  it('un relevé en période arrêtée et un autre imputé : le refus sans issue est dit, jamais la déclôture', () => {
    const constat = constaterAnnulationImport(entrees({ arretes: [arrete('2026-10-08', 'Clôturé')], ecritures: [...LIGNES, imputation(LIGNES[2])] }))
    expect(constat.refus).toMatch(/à cause du relevé du 20\/10\/2026 au 20\/10\/2026\. 1 encaissement de ce relevé est imputé/)
    expect(constat.refus).not.toMatch(/déclôturer|abandonner/)
  })

  it('compte clôturé : refus du domaine, avec sa fin « ne s’annule plus depuis cet écran »', () => {
    const constat = constaterAnnulationImport(entrees({ compteCloture: true, arretes: [arrete('2026-10-08', 'Clôturé')] }))
    expect(constat.refus).toBe(
      'Aucun relevé de cet import n’est annulé, à cause du relevé du 05/10/2026 au 05/10/2026. ' +
        'Ce compte est clôturé et son arrêté clôturé du 08/10/2026 couvre 1 ligne de ce relevé\u00A0: ' +
        'il ne se déclôture plus, et ce relevé ne s’annule plus depuis cet écran.',
    )
    // Deux arrêtés (décision du 03/12/2026, point 913 · b4, choix B) : le relevé du 12/10 n'est couvert que par le second.
    const deux = constaterAnnulationImport(entrees({ compteCloture: true, arretes: [arrete('2026-10-08', 'Clôturé'), arrete('2026-10-15', 'Clôturé')] }))
    expect(deux.refus).toBe(
      'Aucun relevé de cet import n’est annulé, à cause du relevé du 05/10/2026 au 05/10/2026. ' +
        'Ce compte est clôturé et 2 de ses arrêtés clôturés, du 08/10/2026 au 15/10/2026, couvrent 1 ligne de ce relevé\u00A0: ' +
        'ils ne se déclôturent plus, et ce relevé ne s’annule plus depuis cet écran. 1 autre relevé de cet import est refusé aussi.',
    )
    expect(constaterAnnulationImport(entrees({ compteCloture: true })).refus).toBeNull()
  })

  it('arrêté en cours : rendu avec le nombre de lignes qui en sortent', () => {
    const constat = constaterAnnulationImport(entrees({ arretes: [arrete('2026-10-15', 'En cours')] }))
    expect(constat).toMatchObject({ refus: null, arreteEnCours: '2026-10-15', lignes: 3, lignesArreteEnCours: 2 })
  })

  it('solde d’ouverture : lignes du solde et lignes de l’arrêté en cours comptées sur tout l’import', () => {
    const arretes = [arrete('2026-10-15', 'En cours')]
    const avec = (au: string) => constaterAnnulationImport(entrees({ arretes, soldeOuverture: { centimes: 100, au } }))
    expect(constaterAnnulationImport(entrees({ arretes }))).toMatchObject({ lignes: 3, lignesDansLeSolde: 3, lignesArreteEnCours: 2 })
    expect(avec('2026-10-05')).toMatchObject({ lignes: 3, lignesDansLeSolde: 2, lignesArreteEnCours: 1, arreteEnCours: '2026-10-15' })
    expect(avec('2026-10-20')).toMatchObject({ lignes: 3, lignesDansLeSolde: 0, lignesArreteEnCours: 0, arreteEnCours: '2026-10-15' })
  })

  it('relevé repris en partie : signalé s’il vient d’un autre import, pas s’il est annulé avec les autres', () => {
    const partiel = { nombreMouvements: 5 }
    const dansLImport = [RELEVES[0], releve('R2', '2026-10-12', { rang: 2, ...partiel }), RELEVES[2]]
    expect(constaterAnnulationImport(entrees({}, dansLImport)).repriseEnPartie).toBe(false)
    const ailleurs = releve('X1', '2026-11-02', { importId: 'AUTRE', ...partiel })
    expect(constaterAnnulationImport(entrees({ autresReleves: [...RELEVES, ailleurs] })).repriseEnPartie).toBe(true)
  })

  it('un relevé sans ligne s’annule avec les autres', () => {
    const vide = releve('R4', '2026-10-21', { rang: 4, nombreMouvements: 0, nombreMouvementsRepris: 0 })
    expect(constaterAnnulationImport(entrees({}, [...RELEVES, vide]))).toMatchObject({ refus: null, lignes: 3 })
  })
})
