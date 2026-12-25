'use client'

import { useCallback } from 'react'
import { DEMO_AUTOMATISATIONS } from '@/components/administrateur-judiciaire/data/automatisations'
import {
  DEMO_DERNIERS_APPELS_COMPTABILITE,
  DEMO_ECRITURES_COMPTABILITE,
  DEMO_EXERCICES_COMPTABLES,
} from '@/components/administrateur-judiciaire/data/comptabilite'
import { DEMO_ORDRES_DE_SERVICE } from '@/components/administrateur-judiciaire/data/ordres-de-service'
import { ErreurIANonActivee, fermerNiveauIA, niveauIAOuvert } from '@/components/administrateur-judiciaire/ia/niveau-ia-ouvert'
import { CODE_IA_NON_ACTIVEE } from '@/lib/administrateur-judiciaire/autorisation-ia'
import { useDonneesLocales } from '@/lib/administrateur-judiciaire/db/hooks'
import { construireContexteAgent, type AgentAJ } from '@/lib/administrateur-judiciaire/ia/contexte-agent'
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
}

/**
 * Appel d'un agent IA de la succursale (Claude, via /api/administrateur-judiciaire/agent) avec le contexte de la base
 * locale : copropriétés et mandats, débiteurs, échéances, tâches, contrats… tels qu'affichés à l'écran. Rejette en cas
 * d'échec (réseau, IA indisponible, annulation) : l'appelant garde son comportement de démonstration.
 *
 * IA par cabinet (décision du 18/12/2026) : si le niveau « texte » n'est pas ouvert au cabinet, RIEN ne part. Le
 * contrôle est la première instruction, avant toute lecture de la base et avant l'envoi (règle d'assemblage : tout
 * traitement ajouté ici, pseudonymes compris, vient après lui). Rejet : ErreurIANonActivee, aussi quand la route répond
 * 403 ia_non_activee (drapeau de la page périmé) ; le niveau est alors fermé dans la page, pour que l'essai suivant ne
 * reposte pas le contexte.
 */
export function useAgentIA() {
  const donnees = useDonneesLocales()
  return useCallback(
    async (agent: AgentAJ, message: string, options: OptionsAgentIA = {}) => {
      if (!niveauIAOuvert('texte')) throw new ErreurIANonActivee('texte')
      const coproprieteConnue = donnees.copros.some((copro) => copro.nom === options.copropriete)
      const reponse = await fetch('/api/administrateur-judiciaire/agent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: options.signal,
        body: JSON.stringify({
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
        }),
      })
      const corps = (await reponse.json().catch(() => null)) as { text?: unknown; error?: unknown } | null
      if (reponse.status === 403 && corps?.error === CODE_IA_NON_ACTIVEE) {
        fermerNiveauIA('texte')
        throw new ErreurIANonActivee('texte')
      }
      if (!reponse.ok || typeof corps?.text !== 'string' || !corps.text.trim()) {
        throw new Error(`Agent IA indisponible (HTTP ${reponse.status})`)
      }
      return corps.text
    },
    [donnees],
  )
}
