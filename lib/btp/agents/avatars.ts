/**
 * Avatars des agents IA du logiciel BTP Pro (société, rôle pro_societe), en France comme au Portugal : images fournies
 * par Frédéric le 30/11/2026, « uniquement pour BTP Pro PT et FR ». Elles sont propres au BTP : le syndic,
 * l'Administrateur judiciaire, le copropriétaire et l'artisan gardent les leurs (public/*-avatar.png et .webp).
 *
 * Fichiers : public/images/agents-btp/<agent>.webp, 256 × 256 px sur fond blanc, recadrés pour que le personnage tienne
 * dans le grand rond de la page agent (originaux 1024 px hors du dépôt).
 *
 * Utilisés par la page de chaque agent (rubrique « Agents IA »), la bulle Fixy du tableau de bord et Léa dans l'onglet
 * « Assistant IA » de la Comptabilité, ces deux derniers écrans étant partagés avec l'artisan : ils ne les reçoivent
 * que pour une société.
 */
import type { AgentBtp } from './agents'

export const AVATARS_AGENTS_BTP: Readonly<Record<AgentBtp, string>> = {
  fixy: '/images/agents-btp/fixy.webp',
  max: '/images/agents-btp/max.webp',
  lea: '/images/agents-btp/lea.webp',
  alfredo: '/images/agents-btp/alfredo.webp',
  tempo: '/images/agents-btp/tempo.webp',
}
