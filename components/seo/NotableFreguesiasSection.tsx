import type { CityData } from '@/lib/data/seo-pages-data'
import { deConcelho } from '@/lib/seo/pt-meta'

interface Props {
  city: CityData
}

export function NotableFreguesiasSection({ city }: Props) {
  const enriched = city.notableFreguesias ?? []
  const allFreguesias = city.freguesias

  return (
    <section className="py-14 md:py-18 bg-white">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
        <h2 className="font-display text-[clamp(1.5rem,3vw,2rem)] font-bold tracking-tight mb-3">
          Freguesias {deConcelho(city.name)}
        </h2>
        {/* Phase 3 SEO PT : plus de « todas as N freguesias » (couverture non vérifiée, décompte non officiel)
            ni de liste en bloc (interdit 3.2 du plan) : quelques freguesias en prose. */}
        <p className="text-text-muted mb-6">
          Freguesias do concelho {deConcelho(city.name)}: {allFreguesias.slice(0, 5).join(', ')}{allFreguesias.length > 5 ? ', entre outras.' : '.'}
        </p>

        {enriched.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5 mb-8">
            {enriched.map(f => (
              <article
                key={f.name}
                className="p-5 rounded-2xl bg-warm-gray/40 border border-border/40 hover:border-yellow/40 transition-colors"
              >
                <h3 className="font-display font-bold text-dark mb-2">{f.name}</h3>
                <p className="text-sm text-text-muted leading-relaxed">{f.context}</p>
              </article>
            ))}
          </div>
        ) : null}
      </div>
    </section>
  )
}
