'use client'

import { useEffect, useRef, useState } from 'react'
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
 * Retours de la relecture du 02/12/2026 :
 * - focus : il reste sur le bouton cliqué pendant le constat, y revient quand la fenêtre se ferme, et va au titre
 *   « Relevés importés » après une réussite, ou quand le bouton cliqué a disparu de la liste (relevé annulé ailleurs) ;
 * - refus : son message est le seul endroit qui dit ce qui bloque. Il reste affiché jusqu'à sa croix, ou jusqu'à la
 *   demande suivante, pour ne pas rester à côté d'une réussite.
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
  const { push, dismiss } = useToast()
  const [cible, setCible] = useState<AnnulationAConfirmer | null>(null)
  const [constatEnCours, setConstatEnCours] = useState(false)
  const [annonce, setAnnonce] = useState('')
  const [reussites, setReussites] = useState(0)
  const refTitre = useRef<HTMLHeadingElement>(null)
  /** Bouton cliqué, tant que le focus peut devoir y revenir. */
  const refBouton = useRef<Element | null>(null)
  /** Lu au clic : un second clic peut arriver avant le rendu qui suit le premier. */
  const refConstat = useRef(false)
  /** Message du dernier refus, encore affiché. */
  const refRefus = useRef<number | undefined>(undefined)
  const lignes = lignesRelevesImportes(relevesImportes, comptes)

  // Après une réussite : le focus rendu par la fenêtre au bouton cliqué, qui va disparaître, passe au titre.
  useEffect(() => {
    if (reussites === 0) return
    refBouton.current = null
    refTitre.current?.focus()
  }, [reussites])

  // Bouton cliqué disparu de la liste relue, focus perdu : au titre. Un focus posé ailleurs n'est jamais déplacé.
  useEffect(() => {
    if (cible !== null || !refBouton.current || refBouton.current.isConnected) return
    refBouton.current = null
    if (document.activeElement === document.body) refTitre.current?.focus()
  })

  const fermerRefus = () => {
    if (refRefus.current !== undefined) dismiss(refRefus.current)
    refRefus.current = undefined
  }

  const refuser = (motif: string) => {
    refRefus.current = push({ kind: 'warn', title: 'Annulation refusée', desc: motif, duration: 0 })
    // Refus possible pour ce qu'un autre onglet a écrit depuis la lecture : l'écran relit et le montre.
    relireReleves()
    relireArretes()
  }

  const demander = async (constater: (coproprieteId: string) => Promise<Constat>) => {
    if (!copro || refConstat.current) return
    refConstat.current = true
    refBouton.current = document.activeElement
    setConstatEnCours(true)
    fermerRefus()
    try {
      const constat = await constater(copro.id)
      if ('refus' in constat) refuser(constat.refus)
      else setCible(constat)
    } catch (erreur) {
      refuser(messageErreur(erreur))
    } finally {
      refConstat.current = false
      setConstatEnCours(false)
    }
  }

  const confirmer = async (saisie: SaisieAnnulation): Promise<boolean> => {
    if (!cible) return false
    fermerRefus()
    try {
      const { annonce: resultat, ...message } = await enFileEcrituresTresorerie(() => cible.annuler(saisie))
      push({ kind: 'success', ...message })
      setAnnonce(resultat)
      setCible((courante) => (courante === cible ? null : courante))
      setReussites((nombre) => nombre + 1)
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
        occupe={occupe}
        enPause={constatEnCours || cible !== null}
        refTitre={refTitre}
        onAnnuler={(ligne) => void demander((coproprieteId) => constatDuReleve(coproprieteId, ligne))}
        onAnnulerImport={(importId) => void demander((coproprieteId) => constatDeLImport(coproprieteId, importId, comptes))}
      />
      {cible && <AnnulationReleveModal textes={cible.textes} onClose={() => setCible(null)} onConfirmer={confirmer} />}
    </>
  )
}
