import type { OptionsEcriture } from '@/lib/administrateur-judiciaire/db/repository'
import { repoComptesCoproprietaires } from '@/lib/administrateur-judiciaire/db/repositories'
import { ajDb } from '@/lib/administrateur-judiciaire/db/schema'
import { verifierAujourdhui } from '@/lib/administrateur-judiciaire/domain/dates'
import { detteAEcrire } from '@/lib/administrateur-judiciaire/domain/reprise-soldes'

/**
 * Décision du 24/11/2026 (#825, question 1) — écriture, sur les comptes D2 du syndicat repris d'une ancienne fiche, de la
 * dette de leur solde dû relevé (la règle, la contrepartie et les points à valider : domain/reprise-soldes.ts).
 *
 * Les comptes que crée la reprise des fiches reçoivent leur dette avec le compte (db/migration-d2.ts). Ceux repris avant
 * la reprise des soldes la reçoivent ici ; aucun écran ne l'appelle encore (déclencheur : question posée au référent
 * métier). Une seule transaction : un refus (syndicat inconnu, jour invalide ou antérieur au relevé d'un compte) n'écrit
 * rien. Chaque dette écrite est une mise à jour du compte, tracée au journal d'activité (avant, après, auteur). Relancée :
 * rien de plus, une dette écrite ne se réécrit pas. Aucune écriture au journal des traitements (à valider : question 4,
 * domain/reprise-soldes.ts). Rend les comptes dont la dette vient d'être écrite, dans l'ordre des séries.
 */
export function ecrireDettesReprises(coproprieteId: string, { aujourdhui, actor = null }: OptionsEcriture & { aujourdhui: string }): Promise<string[]> {
  return ajDb.transaction('rw', [ajDb.coproprietes, ajDb.comptesCoproprietaires, ajDb.activityLog], async () => {
    verifierAujourdhui(aujourdhui)
    if (!(await ajDb.coproprietes.get(coproprieteId))) throw new Error(`Copropriété introuvable (id=${coproprieteId}).`)
    const comptes = await ajDb.comptesCoproprietaires.where('coproprieteId').equals(coproprieteId).toArray()
    const ecrits: string[] = []
    for (const compte of comptes.sort((a, b) => a.serie.localeCompare(b.serie))) {
      const dette = detteAEcrire(compte.reprise, aujourdhui)
      if (!dette || !compte.reprise) continue
      await repoComptesCoproprietaires.update(compte.id, { reprise: { ...compte.reprise, dette } }, { actor })
      ecrits.push(compte.id)
    }
    return ecrits
  })
}
