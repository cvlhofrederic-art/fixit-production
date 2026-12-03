import type { ReactNode } from 'react'
import { BandeLogoQr, CLASSES_CARTE_PAGE_QR, EnveloppeApparenceQr } from '@/components/vitfixsignal/apparence'

/**
 * Page pleine de l'espace « Vitfix Signal » hors coquille : états de la garde (vérification, renvoi vers la connexion,
 * session indisponible) et page de connexion professionnelle. Fond blanc, carte centrée de 32 rem au plus (bande noire
 * en tête avec le logo, décision du 02/12/2026), 16 px de marge sur téléphone. `titre` : h1 lu par les lecteurs d'écran,
 * non affiché (un titre par page, sans rien changer à l'écran ; états pleine page de l'espace d'un cabinet, relecture du
 * lot 6). `variante` : « public » pour la connexion (étiquettes de champ de 13 px), « espace » pour les états de la garde.
 * `bande` : bande noire en tête de carte ; par défaut celle du logo Vitfix Signal, `null` pour aucune (la connexion d'un cabinet
 * qui a un logo : son logo est le premier élément de la carte), ou une autre bande (nom du cabinet).
 */
export default function PagePleineQr({ children, titre, variante = 'espace', bande = <BandeLogoQr /> }: Readonly<{ children: ReactNode; titre?: string; variante?: 'public' | 'espace'; bande?: ReactNode }>) {
  return (
    <EnveloppeApparenceQr variante={variante} lang="fr" className="flex min-h-screen items-center justify-center bg-white px-4 py-10">
      <div className={CLASSES_CARTE_PAGE_QR}>
        {bande}
        {titre && <h1 className="sr-only">{titre}</h1>}
        {children}
      </div>
    </EnveloppeApparenceQr>
  )
}
