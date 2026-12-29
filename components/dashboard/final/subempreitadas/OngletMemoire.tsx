'use client'

import { structureDuMemoire } from '@/lib/btp/reponse-appel-offres'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'

const CONSEILS = {
  pt: [
    'O júri lê dezenas de memórias. Responda ponto por ponto aos critérios de avaliação do programa do concurso, pela mesma ordem e com os mesmos títulos.',
    'Prefira factos verificáveis (fotografias de obras, quantidades, prazos cumpridos) a frases genéricas, e limite a memória ao número de páginas pedido.',
    'Uma memória adaptada ao local, que mostre que a visita foi feita, vale mais do que um texto-modelo longo.',
  ],
  fr: [
    "Le jury lit des dizaines de mémoires. Répondez point par point aux critères d'évaluation du règlement de consultation, dans le même ordre et avec les mêmes titres.",
    'Préférez des faits vérifiables (photos de chantiers, quantités, délais tenus) aux phrases génériques, et limitez le mémoire au nombre de pages demandé.',
    "Un mémoire adapté au site, qui montre que la visite a été faite, vaut plus qu'un long texte type.",
  ],
} as const

/** Structure type d'un mémoire technique, avec les pièces du pays de la société. */
export function OngletMemoire({ pays }: Readonly<{ pays: Country }>) {
  const isPt = useLocale() === 'pt'
  return (
    <div className="mem-wrap">
      <article className="card mem">
        {structureDuMemoire(pays, isPt).map(({ titre, contenu }, i) => (
          <section key={titre}><h3 aria-level={2}><span>{i + 1}</span>{titre}</h3><p>{contenu}</p></section>
        ))}
      </article>
      <aside className="card mem-tip">
        <h2 className="oc-h">{isPt ? 'Conselho de especialista' : "Conseil d'expert"}</h2>
        {CONSEILS[isPt ? 'pt' : 'fr'].map((conseil) => <p key={conseil}>{conseil}</p>)}
      </aside>
    </div>
  )
}
