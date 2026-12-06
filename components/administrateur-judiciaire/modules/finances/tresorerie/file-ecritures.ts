'use client'

import { useDonneesStore } from '@/lib/administrateur-judiciaire/db/donnees-store'
import { ajDb, type Ecriture } from '@/lib/administrateur-judiciaire/db/schema'
import { estReleveAnnule } from '@/lib/administrateur-judiciaire/domain/import/releves-importes'
import { AUJOURDHUI_ISO } from '@/lib/administrateur-judiciaire/mode'

/*
 * File des écritures de l'écran « Banque et recouvrement », partagée par l'import du relevé (ImportRelevePanel.tsx), les
 * imputations de « Lignes de relevé » et les étapes de recouvrement (TresorerieModule.tsx). Déplacée telle quelle de
 * TresorerieModule.tsx. Correctifs de défauts hérités de la maquette : écritures concurrentes de l'écran.
 * - Les imputations d'encaissement (manuelles ou de la boucle d'import) et les étapes de recouvrement lisent le solde
 *   ou le dossier dans l'état puis écrivent une valeur absolue : lancées ensemble, la dernière écrasait l'autre
 *   (encaissement absent du solde alors que sa contrepartie 450 existe). Elles passent désormais par une file unique,
 *   chacune démarrant à la fin de la précédente (sans écriture en cours, démarrage immédiat, comme avant).
 * - Une imputation dont l'encaissement a été imputé entre-temps (select changé deux fois de suite, ou ligne imputée à
 *   la main pendant que la boucle d'import allait l'imputer) n'écrit rien : plus de double contrepartie 450.
 * La file est au niveau du module : la boucle d'import continue si l'écran est quitté puis rouvert.
 * Décision du 28/11/2026 du référent métier (point #858 · 9, choix A), annulation d'un relevé importé par erreur : la
 * file ne règle que les écritures de CET onglet. Un autre onglet, ouvert avant une annulation, montre encore la ligne
 * annulée et pourrait l'imputer : une contrepartie 450, le solde du copropriétaire augmenté et son dossier d'impayé
 * diminué, pour un paiement jamais reçu sur ce compte. L'imputation relit donc la BASE juste avant d'écrire (et non
 * l'état de l'onglet) : elle est refusée si le relevé de la ligne est annulé, et n'écrit rien si une contrepartie 450
 * la cite déjà. L'annulation, elle, contrôle les imputations dans sa transaction (db/annulation-releve.ts).
 * Retour de la relecture du 01/12/2026 : cette relecture ne lit plus tout le journal de la copropriété (un import de
 * 300 encaissements reconnus faisait 300 lectures complètes). Elle lit trois choses, par leur clé ou par un index :
 * la ligne ; son relevé gardé (une ligne ne s'annule qu'avec son relevé, dans la même transaction : relevé annulé =
 * ligne annulée ; une ligne sans relevé gardé, CSV ou ancienne, ne s'annule pas) ; les écritures datées du même jour
 * (index « date »), où est toute contrepartie 450 de la ligne, que l'imputation du store date du jour de la ligne
 * (imputerEncaissement). Une ligne sans date lisible n'a pas d'entrée dans cet index : pour elle seule, le journal est lu.
 * 🔴 Limite : la lecture et l'écriture de l'imputation ne sont pas dans une même transaction. L'écriture est celle du
 * store, qui met l'état de l'écran à jour en fin d'écriture ; l'envelopper dans une transaction de la base ferait
 * tourner le rendu de l'écran dans cette transaction (essayé : les lectures suivantes de l'écran échouent,
 * « TransactionInactiveError »). Il reste donc, entre deux onglets, les quelques millisecondes qui séparent la lecture
 * de l'écriture, au lieu de toute la durée de vie d'un onglet périmé.
 */
let derniereEcritureTresorerie: Promise<unknown> = Promise.resolve()

/** Exécute l'écriture à la suite des précédentes (qu'elles aient réussi ou échoué). */
export function enFileEcrituresTresorerie<T>(executer: () => Promise<T>): Promise<T> {
  const execution = derniereEcritureTresorerie.then(executer)
  derniereEcritureTresorerie = execution.catch(() => {
    // L'échec est remonté à l'appelant par `execution` ; la file passe à l'écriture suivante.
  })
  return execution
}

/** Vrai si une contrepartie 450-* du journal cite déjà cette écriture de banque (« … relevé <id> »), dans l'état à jour. */
const encaissementDejaImpute = (ecritureId: string): boolean => citeeParUne450(useDonneesStore.getState().ecritures, ecritureId)

/** Vrai si une contrepartie 450-* de ces écritures cite cette écriture de banque à la fin de son libellé. */
function citeeParUne450(ecritures: readonly { compte: string; libelle: string }[], ecritureId: string): boolean {
  return ecritures.some((ecriture) => ecriture.compte.startsWith('450-') && (ecriture.libelle.match(/relevé (\S+)$/) || [])[1] === ecritureId)
}

/** Refus de l'imputation d'une ligne annulée avec son relevé (état de l'onglet périmé). */
export const LIGNE_ANNULEE = 'Ligne annulée avec son relevé : recharger l’écran.'

/**
 * Impute l'encaissement à son tour dans la file des écritures de l'écran. Renvoie false, sans rien écrire, si
 * l'encaissement a été imputé entre-temps, dans cet onglet ou dans un autre. Lève LIGNE_ANNULEE, sans rien écrire, si la
 * ligne a été annulée avec son relevé. La base est relue juste avant l'écriture (voir l'en-tête, et sa limite).
 */
export const imputerEnFile = (ecritureId: string, coproprietaireId: string): Promise<boolean> =>
  enFileEcrituresTresorerie(async () => {
    if (encaissementDejaImpute(ecritureId)) return false
    const ligne = await ajDb.ecritures.get(ecritureId)
    // Ligne absente de la base : l'écriture du store la refuse elle-même, avec son message.
    if (ligne) {
      const releve = ligne.releve ? await ajDb.relevesImportes.get(ligne.releve.releveId) : undefined
      if (releve && estReleveAnnule(releve)) throw new Error(LIGNE_ANNULEE)
      if (citeeParUne450(await ecrituresDuJour(ligne), ecritureId)) return false
    }
    await useDonneesStore.getState().imputerEncaissement(ecritureId, coproprietaireId, AUJOURDHUI_ISO)
    return true
  })

/** Écritures de la base datées du jour de cette ligne (index « date ») ; ligne sans date lisible : celles de son journal. */
function ecrituresDuJour(ligne: Pick<Ecriture, 'date' | 'journalId'>): Promise<Ecriture[]> {
  return !(ligne.date instanceof Date) || Number.isNaN(ligne.date.getTime())
    ? ajDb.ecritures.where('journalId').equals(ligne.journalId).toArray()
    : ajDb.ecritures.where('date').equals(ligne.date).toArray()
}
