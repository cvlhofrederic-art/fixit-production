import { fontesFotoObra } from '@/lib/seo/fotos-obras'

// Photo réelle d'un chantier (data/seo/local-proof.json) en tête de sa carte, en 4:3. Balise img native avec srcset des
// largeurs préparées par scripts/seo/preparar-fotos-obras.mjs (lib/seo/fotos-obras.ts) : l'optimiseur de Next ne
// redimensionne rien sur ce déploiement et ajouterait une redirection 308. Google indexe la balise img (pas une image CSS),
// lit son texte alternatif et le texte de la carte, juste à côté. Chargement différé : les chantiers sont sous le hero.

/** Largeur d'affichage des cartes : une colonne sur mobile, deux à partir de md, conteneur max-w-5xl. */
export const TAMANHOS_CARTAO_OBRA = '(min-width: 1024px) 472px, (min-width: 768px) 50vw, 100vw'

export default function FotoObra({ foto, alt, sizes = TAMANHOS_CARTAO_OBRA }: Readonly<{ foto: string; alt: string; sizes?: string }>) {
  const { src, srcSet } = fontesFotoObra(foto)
  return (
    <div className="relative w-full aspect-[4/3] bg-warm-gray">
      {/* eslint-disable-next-line @next/next/no-img-element -- largeurs préparées à l'avance : /_next/image ne les optimise pas ici */}
      <img
        src={src}
        srcSet={srcSet}
        sizes={srcSet ? sizes : undefined}
        alt={alt}
        loading="lazy"
        decoding="async"
        className="absolute inset-0 h-full w-full object-cover"
      />
    </div>
  )
}
