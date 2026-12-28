import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { administrateurJudiciaireActif } from '@/lib/administrateur-judiciaire/flag'
import { controlerAccesAJ } from '@/lib/administrateur-judiciaire/acces-cabinet-serveur'
import { niveauxIAOuverts } from '@/lib/administrateur-judiciaire/autorisation-ia-serveur'
import '@/components/administrateur-judiciaire/styles/aj.css'
// Après aj.css (feuille générée, réécrite à chaque extraction) : règles écrites à la main du haut de page.
import '@/components/administrateur-judiciaire/styles/aj-selecteur-copro.css'
// En dernier : correctifs de aj.css écrits à la main (boutons désactivés, pastilles et cadre du module sur téléphone).
import '@/components/administrateur-judiciaire/styles/aj-correctifs.css'

/**
 * Succursale « Administrateur Judiciaire » — logiciel du syndic judiciaire
 * (loi du 10 juillet 1965, décret du 17 mars 1967), séparé du logiciel Syndic.
 *
 * - Garde : lib/administrateur-judiciaire/flag.ts (404 en production tant que non activé), puis accès réservé au cabinet
 *   (lib/administrateur-judiciaire/acces-cabinet-serveur.ts, même contrôle que les trois routes d'API) : sans session →
 *   connexion syndic (défense : le middleware traite ce cas avant) ; compte refusé → connexion générale, qui renvoie un
 *   compte connecté vers son espace, comme pour les autres rôles (aucune page neuve). Module en français seulement
 *   (décision du 28/11/2026) : /fr/. Ce garde n'est pas une frontière de sécurité (application cliente, code public,
 *   données dans le navigateur) : seules les routes d'API protègent des données.
 * - IA par cabinet, en deux niveaux (décision du 18/12/2026) : les niveaux ouverts au cabinet sont écrits sur #aj-root
 *   (data-ia-texte, data-ia-pieces, « oui » ou « non »). L'écran les lit pour ne RIEN envoyer quand un niveau est fermé
 *   (components/administrateur-judiciaire/ia/niveau-ia-ouvert.ts). Pas une frontière de sécurité non plus : les deux
 *   routes d'IA refusent elles-mêmes (lib/administrateur-judiciaire/autorisation-ia-serveur.ts).
 * - Styles : feuille de la maquette scopée sous #aj-root (aucun effet hors de ce wrapper), puis les règles écrites à
 *   la main du sélecteur de copropriété et de la barre de recherche du haut de page (aj-selecteur-copro.css), enfin les
 *   correctifs de aj.css écrits à la main (aj-correctifs.css).
 * - noindex : outil métier, jamais indexé.
 */
export const metadata: Metadata = {
  title: 'VitFix Pro — Syndic judiciaire',
  robots: { index: false, follow: false, nocache: true },
}

export default async function AdministrateurJudiciaireLayout({ children }: { children: React.ReactNode }) {
  if (!administrateurJudiciaireActif()) {
    notFound()
  }
  const controle = await controlerAccesAJ('page')
  if (controle.acces === 'connexion') redirect('/fr/syndic/login/')
  if (controle.acces === 'refuse') redirect('/fr/auth/login/')
  const ia = await niveauxIAOuverts(controle.cabinetId)
  return (
    <div id="aj-root" lang="fr" data-ia-texte={ia.texte ? 'oui' : 'non'} data-ia-pieces={ia.pieces ? 'oui' : 'non'}>
      {children}
    </div>
  )
}
