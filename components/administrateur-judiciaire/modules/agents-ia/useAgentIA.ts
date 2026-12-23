'use client'

import { useCallback } from 'react'
import { DEMO_AUTOMATISATIONS } from '@/components/administrateur-judiciaire/data/automatisations'
import {
  DEMO_DERNIERS_APPELS_COMPTABILITE,
  DEMO_ECRITURES_COMPTABILITE,
  DEMO_EXERCICES_COMPTABLES,
} from '@/components/administrateur-judiciaire/data/comptabilite'
import { DEMO_ORDRES_DE_SERVICE } from '@/components/administrateur-judiciaire/data/ordres-de-service'
import { useConfirmerNoms } from '@/components/administrateur-judiciaire/ia/ConfirmationNoms'
import { useDonneesLocales } from '@/lib/administrateur-judiciaire/db/hooks'
import { construireContexteAgent, type AgentAJ } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
import { posterIA, type ChoixNom, type Confirmer } from '@/lib/administrateur-judiciaire/ia/envoi-ia'
import { AUJOURDHUI_ISO, MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'

export interface TourConversationIA {
  role: 'user' | 'assistant'
  content: string
}

export interface OptionsAgentIA {
  historique?: TourConversationIA[]
  /** Copropriété choisie à l'écran ; ignorée si elle n'existe pas dans la base (sélecteur de démo en mode réel). */
  copropriete?: string
  /** État d'écran de démonstration hors base (ex. automatisations de Tempo, modifiées dans le Tableau). */
  donneesEcran?: Record<string, unknown>
  /** Annulation (nouvelle conversation pendant l'attente). */
  signal?: AbortSignal
  /** Noms affichés par l'écran hors de la base (expéditeur d'un courriel) : remplacés eux aussi avant l'envoi. */
  nomsEcran?: readonly string[]
  /**
   * Fenêtre des mots douteux propre à l'écran (ex. la discussion, qui remet la question dans le champ) ; à défaut,
   * celle de la coquille (décision du 23/12/2026).
   */
  confirmer?: Confirmer
  /** Choix déjà faits dans la discussion en cours, gardés en mémoire jusqu'à la fin de la discussion. */
  memoire?: Map<string, ChoixNom>
}

/**
 * Appel d'un agent IA de la succursale (Claude, par la couche d'envoi ia/envoi-ia.ts) avec le contexte de la base
 * locale : copropriétés et mandats, débiteurs, échéances, tâches, contrats… tels qu'affichés à l'écran. Les noms sont
 * remplacés par des pseudonymes dans le navigateur avant l'envoi (décision du 18/12/2026) et rétablis dans la réponse
 * rendue : la conversation de l'écran ne garde que du texte en clair. Rejette en cas d'échec (préparation locale,
 * réseau, IA indisponible, annulation) : l'appelant garde son comportement de démonstration.
 */
export function useAgentIA() {
  const donnees = useDonneesLocales()
  const confirmerCoquille = useConfirmerNoms()
  return useCallback(
    async (agent: AgentAJ, message: string, options: OptionsAgentIA = {}) => {
      const coproprieteConnue = donnees.copros.some((copro) => copro.nom === options.copropriete)
      const { statut, donnees: corps, retablir } = await posterIA(
        'agent',
        {
          agent,
          message,
          historique: (options.historique ?? []).slice(-20).map((tour) => ({ ...tour, content: tour.content.slice(0, 6000) })),
          contexte: construireContexteAgent({
            aujourdhui: AUJOURDHUI_ISO,
            mode: MODE_ACTIF,
            coproprieteSelectionnee: coproprieteConnue ? (options.copropriete ?? '') : '',
            copros: donnees.copros,
            lots: donnees.lots,
            coproprietaires: donnees.coproprietaires,
            prestataires: donnees.prestataires,
            echeances: donnees.echeances,
            taches: donnees.taches,
            notifications: donnees.notifications,
            contrats: donnees.contrats,
            impayes: donnees.impayes,
            // Écrans de démonstration non branchés sur la base (envoyés en mode démo seulement).
            ecransDemo: {
              ordresDeService: DEMO_ORDRES_DE_SERVICE,
              automatisations: DEMO_AUTOMATISATIONS,
              comptabilite: {
                derniersAppelsDeFonds: DEMO_DERNIERS_APPELS_COMPTABILITE,
                ecritures: DEMO_ECRITURES_COMPTABILITE,
                exercices: DEMO_EXERCICES_COMPTABLES,
              },
              ...options.donneesEcran,
            },
          }),
        },
        { signal: options.signal, nomsEcran: options.nomsEcran, confirmer: options.confirmer ?? confirmerCoquille, memoire: options.memoire },
      )
      if (statut < 200 || statut > 299 || typeof corps?.text !== 'string' || !corps.text.trim()) {
        throw new Error(`Agent IA indisponible (HTTP ${statut})`)
      }
      return retablir(corps.text)
    },
    [donnees, confirmerCoquille],
  )
}
