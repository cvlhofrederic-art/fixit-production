import FotoObra from '@/components/seo/FotoObra'
import { mesPorExtenso, type FotoEquipa } from '@/lib/seo/pt-provas-locais'

// Galerie « Trabalhos da equipa VITFIX » : photos réelles des travaux de l'équipe dont le lieu n'est pas encore confirmé
// (data/seo/local-proof.json, clé `fotos_equipa`), sur des pages qui couvrent toute la zone (hubs métier, articles). Chaque
// photo est une figure : balise img (FotoObra, largeurs préparées) et, juste dessous, sa légende visible (le travail montré
// et le mois, jamais un lieu). Rien n'est rendu sans photo. Cartes reprises des cartes de chantier.

export const TITULO_GALERIA_EQUIPA = 'Trabalhos da equipa VITFIX'

export default function GaleriaTrabalhosEquipa({
  fotos,
  fundo = 'bg-white',
  cartao = 'bg-warm-gray',
}: Readonly<{ fotos: readonly FotoEquipa[]; fundo?: string; cartao?: string }>) {
  if (fotos.length === 0) return null
  return (
    <section id="trabalhos" className={`py-14 md:py-18 ${fundo}`}>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-2">{TITULO_GALERIA_EQUIPA}</h2>
        <p className="text-text-muted text-sm mb-6 max-w-2xl">Fotografias tiradas pela própria equipa durante as obras.</p>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {fotos.map((f) => (
            <figure key={f.foto} className={`rounded-2xl ${cartao} border border-border/40 overflow-hidden`}>
              <FotoObra foto={f.foto} alt={f.foto_alt} />
              <figcaption className="p-5 text-sm text-dark/85 leading-relaxed">
                {f.legenda} · {mesPorExtenso(f.mes)}
              </figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  )
}
