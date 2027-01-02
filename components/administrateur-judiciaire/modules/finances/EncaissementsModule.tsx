'use client'

import { EncaissementsDemo } from '@/components/administrateur-judiciaire/modules/finances/encaissements/EncaissementsDemo'
import { EncaissementsReel } from '@/components/administrateur-judiciaire/modules/finances/encaissements/EncaissementsReel'
import { MODE_ACTIF } from '@/lib/administrateur-judiciaire/mode'

/**
 * Écran « Encaissements », EN BROUILLON (décision du 17/12/2026 du responsable du projet : l'écran seul, à montrer sur
 * captures avant toute fusion ; « Banque & recouvrement » et son ancien circuit ne changent pas ici, la bascule fait
 * l'objet d'une seconde PR fusionnée le même jour). En données réelles : paiement d'un copropriétaire, rejet de la banque
 * et annulation d'une pièce pour erreur de saisie, avec un aperçu avant chaque écriture, sur la base locale
 * (encaissements/EncaissementsReel.tsx). En démonstration : un écran expliqué où rien ne se lit ni ne s'écrit
 * (encaissements/EncaissementsDemo.tsx ; statut « demo » dans ce mode, registry.ts). Le mode est fixe pendant la session
 * (mode.ts) : le choix ne change jamais d'un rendu à l'autre.
 */
export function EncaissementsModule() {
  return MODE_ACTIF === 'reel' ? <EncaissementsReel /> : <EncaissementsDemo />
}
