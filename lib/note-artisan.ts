/**
 * Note à afficher pour un professionnel : sa moyenne s'il a au moins un avis, sinon rien. Une fiche sans avis affichait
 * « 5.0 », une note que personne n'avait donnée (26/12/2026) ; chaque écran écrit à la place son texte ou un tiret.
 */
export function noteArtisan(fiche: { rating_avg?: number | null; rating_count?: number | null } | null | undefined): number | null {
  return fiche?.rating_count ? fiche.rating_avg || null : null
}
