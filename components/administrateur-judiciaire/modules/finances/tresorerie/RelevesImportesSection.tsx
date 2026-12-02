'use client'

import { useState } from 'react'
import { AnnulationReleveModal } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/AnnulationReleveModal'
import type { CompteAffiche } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/comptes-bancaires-vue'
import { enFileEcrituresTresorerie } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/file-ecritures'
import {
  descriptionAnnulation,
  lignesRelevesImportes,
  resultatAnnulationImport,
  textesAnnulationImport,
  textesAnnulationReleve,
  type LigneReleveImporte,
  type ReleveListe,
  type TextesAnnulation,
} from '@/components/administrateur-judiciaire/modules/finances/tresorerie/releves-importes-vue'
import { RelevesImportesListe } from '@/components/administrateur-judiciaire/modules/finances/tresorerie/RelevesImportesListe'
import { useToast } from '@/components/administrateur-judiciaire/ui/toast'
import {
  annulerImport,
  annulerReleveImporte,
  controlerAnnulationImport,
  controlerAnnulationReleve,
} from '@/lib/administrateur-judiciaire/db/annulation-releve'
import type { CoproprieteVue } from '@/lib/administrateur-judiciaire/domain/coproprietes'
import type { SaisieAnnulation } from '@/lib/administrateur-judiciaire/domain/import/annulation-releve'

/**
 * Bas du panneau « Importer un relevé » (décision du 28/11/2026 du référent métier, point #858 · 9, choix A) : la liste
 * des relevés importés gardés de la copropriété et l'annulation d'un relevé importé par erreur.
 * - « Annuler ce relevé » : le constat est d'abord fait en lecture seule (db/annulation-releve.ts). Un refus est dit
 *   tout de suite par un message « Annulation refusée », et la confirmation ne s'ouvre pas. Sinon la confirmation
 *   s'ouvre, avec ce constat.
 * - Confirmation : l'annulation passe par la file des écritures de l'écran (file-ecritures.ts), à la suite des
 *   imputations et des étapes de recouvrement en cours. La base refait le constat dans sa transaction et fait foi : un
 *   refus à ce moment (relevé annulé ou encaissement imputé entre-temps, arrêté clôturé ailleurs) est dit de même, la
 *   fenêtre restant ouverte, et les relevés et les arrêtés sont relus.
 * - Après une annulation : les relevés sont relus (la ligne passe à « Annulé le … »), l'analyse en cours dans le
 *   panneau est abandonnée par l'appelant (elle a été faite avec les anciens relevés), et le résultat est annoncé aux
 *   lecteurs d'écran. Les lignes annulées quittent « Lignes de relevé » et les soldes : l'écran les écarte lui-même
 *   (lignesVivantes, TresorerieModule.tsx), les écritures contraires étant ajoutées à son état par l'écriture.
 * - « Annuler tout l'import » (décision du 02/12/2026, point 913 · 4, choix A) : le même chemin, sur tous les relevés en
 *   place d'un fichier ; tout ou rien, dans une seule transaction.
 * Les boutons sont inactifs pendant un import, un constat ou une annulation.
 */

/** Annulation à confirmer : les textes de la fenêtre, et l'écriture, qui rend le message et l'annonce de sa réussite. */
interface AnnulationAConfirmer {
  textes: TextesAnnulation
  annuler: (saisie: SaisieAnnulation) => Promise<{ title: string; desc: string; annonce: string }>
}

/** Constat d'un relevé ou de tout un import : son refus, ou l'annulation à confirmer. */
type Constat = { refus: string } | AnnulationAConfirmer

async function constatDuReleve(coproprieteId: string, ligne: LigneReleveImporte): Promise<Constat> {
  const constat = await controlerAnnulationReleve(coproprieteId, ligne.id)
  if (constat.refus) return { refus: constat.refus }
  return {
    textes: textesAnnulationReleve(ligne, constat),
    annuler: async (saisie) => {
      const { releve } = await annulerReleveImporte(coproprieteId, ligne.id, saisie)
      return {
        title: 'Relevé annulé',
        desc: descriptionAnnulation(ligne, releve.annulation?.lignes ?? 0),
        annonce: `Relevé ${ligne.periode} annulé.`,
      }
    },
  }
}

async function constatDeLImport(coproprieteId: string, importId: string, comptes: readonly CompteAffiche[]): Promise<Constat> {
  const constat = await controlerAnnulationImport(coproprieteId, importId)
  if (constat.refus) return { refus: constat.refus }
  return {
    textes: textesAnnulationImport(constat, comptes),
    annuler: async (saisie) => {
      const { releves } = await annulerImport(coproprieteId, importId, saisie),
        lignes = releves.reduce((total, releve) => total + (releve.annulation?.lignes ?? 0), 0)
      return { title: 'Import annulé', ...resultatAnnulationImport(constat, comptes, { releves: releves.length, lignes }) }
    },
  }
}

const messageErreur = (erreur: unknown): string => (erreur instanceof Error ? erreur.message : String(erreur))

export interface RelevesImportesSectionProps {
  copro: CoproprieteVue | undefined
  /** Comptes lisibles de la copropriété, actifs et clôturés : le nom de la fiche de chaque relevé. */
  comptes: readonly CompteAffiche[]
  /** Relevés importés gardés de la copropriété, toutes fiches de compte confondues, annulés compris. */
  relevesImportes: readonly ReleveListe[]
  /** Vrai pendant un import du panneau. */
  occupe: boolean
  relireReleves: () => void
  relireArretes: () => void
  /** Appelée après une annulation réussie : l'appelant abandonne l'analyse en cours. */
  apresAnnulation: () => void
}

export function RelevesImportesSection({
  copro,
  comptes,
  relevesImportes,
  occupe,
  relireReleves,
  relireArretes,
  apresAnnulation,
}: Readonly<RelevesImportesSectionProps>) {
  const { push } = useToast()
  const [cible, setCible] = useState<AnnulationAConfirmer | null>(null)
  const [constatEnCours, setConstatEnCours] = useState(false)
  const [annonce, setAnnonce] = useState('')
  const lignes = lignesRelevesImportes(relevesImportes, comptes)

  const refuser = (motif: string) => {
    push({ kind: 'warn', title: 'Annulation refusée', desc: motif })
    // Refus possible pour ce qu'un autre onglet a écrit depuis la lecture : l'écran relit et le montre.
    relireReleves()
    relireArretes()
  }

  const demander = async (constater: (coproprieteId: string) => Promise<Constat>) => {
    if (!copro || constatEnCours) return
    setConstatEnCours(true)
    try {
      const constat = await constater(copro.id)
      if ('refus' in constat) refuser(constat.refus)
      else setCible(constat)
    } catch (erreur) {
      refuser(messageErreur(erreur))
    } finally {
      setConstatEnCours(false)
    }
  }

  const confirmer = async (saisie: SaisieAnnulation): Promise<boolean> => {
    if (!cible) return false
    try {
      const { annonce: resultat, ...message } = await enFileEcrituresTresorerie(() => cible.annuler(saisie))
      push({ kind: 'success', ...message })
      setAnnonce(resultat)
      setCible(null)
      apresAnnulation()
      relireReleves()
      return true
    } catch (erreur) {
      refuser(messageErreur(erreur))
      return false
    }
  }

  return (
    <>
      <p className="sr-only" aria-live="polite">
        {annonce}
      </p>
      <RelevesImportesListe
        lignes={lignes}
        occupe={occupe || constatEnCours || cible !== null}
        onAnnuler={(ligne) => void demander((coproprieteId) => constatDuReleve(coproprieteId, ligne))}
        onAnnulerImport={(importId) => void demander((coproprieteId) => constatDeLImport(coproprieteId, importId, comptes))}
      />
      {cible && <AnnulationReleveModal textes={cible.textes} onClose={() => setCible(null)} onConfirmer={confirmer} />}
    </>
  )
}
