// Matériaux & Prix (components/dashboard/MateriauxSection.tsx) : le marché (enseignes, TVA, usages) est celui du pays de la
// société, les mots ceux de la langue de l'écran. Quand les deux vont ensemble (artisan, société dont l'écran est dans la
// langue du pays), la section garde ses textes ; ce fichier ne porte que les enseignes citées et les deux autres cas.

import type { Country } from '@/lib/config/companyTypes'

/** Enseignes citées en exemple dans les textes de la section. */
export const ENSEIGNES_CITEES: Readonly<Record<Country, Readonly<Record<'chantier' | 'societe' | 'produit' | 'boutiques', string>>>> = {
  FR: {
    chantier: 'Leroy Merlin, Brico Dépôt, Castorama…', societe: 'Point P, Brico Dépôt, Leroy Merlin Pro…',
    produit: 'Amazon, ManoMano, Leroy Merlin, Castorama…', boutiques: 'Amazon, ManoMano, Leroy Merlin, Castorama, Toolstation…',
  },
  PT: {
    chantier: 'Leroy Merlin PT, AKI, Maxmat…', societe: 'Leroy Merlin PT, AKI, Maxmat…',
    produit: 'Amazon, ManoMano, Leroy Merlin PT, AKI…', boutiques: 'Amazon, ManoMano, Leroy Merlin PT, AKI, Maxmat…',
  },
}

interface Montants { total: number; totalTtc: number; assujetti: boolean; tva: number; marge: number }

export interface TextesAutreLangue {
  /** Suite de « Marge insuffisante. » */
  minimum: (pct: number) => string
  conforme: (pct: number) => string
  coutAchat: string
  tvaRecuperee: (taux: number) => string
  tvaNonRecuperable: string
  coutReel: string
  montantAFacturer: string
  tvaCollectee: (taux: number) => string
  totalClient: string
  regime: (assujetti: boolean) => string
  exporter: (m: Montants) => string
  rappel: (m: Montants) => string
  conseilExport: string
}

/** Clé : pays de la société. PT, écran en français ; FR, écran en portugais. */
export const TEXTES_MARCHE_AUTRE_LANGUE: Readonly<Record<Country, TextesAutreLangue>> = {
  // Au Portugal, le panneau reste TVA comprise et n'affiche aucun statut (afficherStatutIva) : tvaRecuperee, tvaNonRecuperable,
  // tvaCollectee et totalClient n'y sont pas montrés.
  PT: {
    minimum: pct => `Minimum recommandé : ${pct} %`,
    conforme: pct => `✅ Marge au-dessus du minimum recommandé (${pct} % min)`,
    coutAchat: 'Coût achat matériaux (prix magasin TTC)',
    tvaRecuperee: () => '', tvaNonRecuperable: '', tvaCollectee: () => '', totalClient: '',
    coutReel: 'Coût réel de l\'entreprise (TTC)',
    montantAFacturer: 'Prix client (TTC)',
    regime: () => 'le régime (normal ou exonération de l\'article 53 du Code de l\'IVA) dépend de votre situation et n\'est pas déduit ici. Taux au Portugal continental : 23 % normal, 13 % intermédiaire, 6 % réduit.',
    exporter: m => `📄 Exporter vers un devis (${m.total} € TTC)`,
    rappel: m => `Prix TTC, avec une marge de ${m.marge} %`,
    conseilExport: 'pour y inclure les matériaux',
  },
  FR: {
    minimum: pct => `Referência francesa CAPEB/FFB: mínimo ${pct}%`,
    conforme: pct => `✅ Margem conforme às referências francesas da construção (${pct}% mín.)`,
    coutAchat: 'Custo de compra dos materiais (preço de loja c/ TVA)',
    tvaRecuperee: taux => `→ TVA da compra recuperada (${taux}%): crédito de TVA`,
    tvaNonRecuperable: '→ TVA da compra não recuperável (incluída no seu custo real)',
    coutReel: 'Custo real da empresa (s/ TVA recuperável)',
    montantAFacturer: 'Montante s/ TVA a faturar',
    tvaCollectee: taux => `+ TVA ${taux}% liquidada (art. 279-0 bis do CGI: renovação)`,
    totalClient: 'Total c/ TVA para o cliente',
    regime: assujetti => assujetti
      ? 'regime real: recupera a TVA das suas compras e liquida a TVA das suas vendas. Taxa aplicável: 10% na renovação de habitações com mais de 2 anos (art. 279-0 bis do CGI); 5,5% na renovação energética (isolamento, bomba de calor, janelas) (art. 278-0 bis do CGI); 20% em locais profissionais ou construção nova.'
      : 'franchise en base (isenção francesa): não está sujeito a TVA. As compras ficam a seu cargo c/ TVA (não recuperável). As suas faturas devem mencionar «TVA non applicable — art. 293 B du CGI».',
    exporter: m => `📄 Exportar para orçamento (${m.total} € s/ TVA${m.assujetti ? ` + TVA ${m.tva}% = ${m.totalTtc} € c/ TVA` : ', TVA não aplicável'})`,
    rappel: m => m.assujetti
      ? `TVA ${m.tva}% liquidada na revenda · Preço s/ TVA com margem de ${m.marge}%`
      : `Franchise en base, art. 293 B do CGI · Margem de ${m.marge}% sobre o custo c/ TVA`,
    conseilExport: 'para faturar os materiais com a TVA francesa de 10% (renovação)',
  },
}
