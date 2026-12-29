// Textes fiscaux de la Comptabilité (components/dashboard/ComptabiliteSection.tsx) : le pays décide de l'impôt, des taux,
// des échéances et du portail ; la langue de l'écran, des mots. Une société BTP a le pays de sa fiche ; l'artisan, celui de
// sa langue : il ne lit que les colonnes « France en français » et « Portugal en portugais ».

import { CALENDRIER_SOCIETE_PT_EN_FRANCAIS, calendrierFiscalPt, libelleTauxIrc, prochaineDeclarationIvaPt, tauxIrc, type EcheanceFiscale } from '@/lib/fiscalite-pt'
import type { Country } from '@/lib/config/companyTypes'

type Langue = 'fr' | 'pt'
type ParPays<T> = Readonly<Record<Country, Readonly<Record<Langue, T>>>>

interface TextesDeclaration {
  /** « Déclaration TVA — CA3 Mai 2026 », « … T2 2026 », « … 2026 » : la période choisie en haut de l'écran. */
  titre: (periode: string) => string
  portail: string
  deposer: string
  /** Libellés des deux postes de dépense qui citent une assurance ou un métier du pays. */
  assurance: string
  comptable: string
  /** Cotisations sociales estimées, et ce qui reste après elles, dans le résumé de l'assistante. */
  cotisations: { libelle: string; net: string }
  /** Avertissement sous l'assistante. */
  avertissement: string
}

const PORTAIL_FR = 'https://www.impots.gouv.fr/accueil'
const PORTAIL_PT = 'https://www.portaldasfinancas.gov.pt/'

export const TEXTES_DECLARATION: ParPays<TextesDeclaration> = {
  FR: {
    fr: {
      titre: (periode) => `Déclaration TVA — CA3 ${periode}`, portail: PORTAIL_FR, deposer: 'Déposer CA3',
      assurance: 'Assurance (RC Pro, décennale…)', comptable: 'Expert-comptable & juridique',
      cotisations: { libelle: 'URSSAF estimé', net: 'Net estimé' },
      avertissement: 'ℹ️ Léa fournit des informations indicatives basées sur vos données Vitfix. Pour des conseils fiscaux engageant votre responsabilité, consultez un expert-comptable agréé.',
    },
    pt: {
      titre: (periode) => `Declaração de IVA francesa (CA3): ${periode}`, portail: PORTAIL_FR, deposer: 'Submeter a CA3',
      assurance: 'Seguros (RC Prof., garantia decenal…)', comptable: 'Expert-comptable (contabilista) & jurídico',
      cotisations: { libelle: 'URSSAF est. (21,2%)', net: 'Resultado est.' },
      avertissement: 'ℹ️ Léa fornece informações indicativas baseadas nos seus dados Vitfix. Para aconselhamento fiscal vinculativo, consulte um expert-comptable (contabilista em França).',
    },
  },
  PT: {
    fr: {
      titre: (periode) => `Déclaration périodique de TVA (Portugal) : ${periode}`, portail: PORTAIL_PT, deposer: 'Déposer la déclaration',
      assurance: 'Assurance (RC Pro, accidents du travail…)', comptable: 'Comptable (contabilista certificado) & juridique',
      cotisations: { libelle: 'Séc. sociale est. (21,4 % de 70 %)', net: 'Résultat est.' },
      avertissement: 'ℹ️ Léa fournit des informations indicatives basées sur vos données Vitfix. Pour des conseils fiscaux engageant votre responsabilité, consultez un contabilista certificado (comptable au Portugal).',
    },
    pt: {
      titre: (periode) => `Declaração de IVA: ${periode}`, portail: PORTAIL_PT, deposer: 'Submeter declaração',
      assurance: 'Seguros (RC Prof., responsabilidade…)', comptable: 'Contabilista (TOC/ROC) & jurídico',
      cotisations: { libelle: 'Seg. Social est. (21,4% de 70%)', net: 'Resultado est.' },
      avertissement: 'ℹ️ A Léa fornece informações indicativas baseadas nos seus dados Vitfix. Para aconselhamento fiscal vinculativo, consulte um contabilista certificado.',
    },
  },
}

/** TVA d'un artisan : il la facture, ou pas (lib/documents/ventes-comptables.ts, `regimeDeTva`). Le titre commence par son émoji. */
export const TVA_DE_L_ARTISAN = {
  fr: {
    titre: '📋 Assujetti à la TVA',
    message: 'Vos factures portent la TVA : vous la reversez à l\'État et vous récupérez celle de vos achats professionnels.',
    pasFacturee: 'Sur cette période, vous ne facturez pas la TVA : celle de vos achats ne se récupère pas.',
  },
  pt: {
    titre: '📋 Sujeito a IVA (regime normal)',
    message: 'As suas faturas incluem IVA: deve entregá-lo ao Estado e pode deduzir o das suas compras profissionais.',
    pasFacturee: 'Neste período não fatura IVA: o das suas compras não se recupera.',
  },
} as const

/** Catégorie d'une dépense saisie dans la Comptabilité : clé enregistrée, et ses mots. */
interface CategorieDeDepense {
  key: string
  icon: string
  /** Absents : le poste cite une assurance ou un métier du pays (`TEXTES_DECLARATION`). */
  fr?: string
  pt?: string
}

export const CATEGORIES_DE_DEPENSE: readonly CategorieDeDepense[] = [
  { key: 'materiel', icon: '🔧', fr: 'Matériaux & fournitures chantier', pt: 'Materiais & fornecimentos de obra' },
  { key: 'mainoeuvre', icon: '👷', fr: 'Main d\'œuvre & sous-traitance', pt: 'Mão de obra & subempreiteiros' },
  { key: 'transport', icon: '🚗', fr: 'Transport & carburant', pt: 'Transporte & combustível' },
  { key: 'outillage', icon: '🛠️', fr: 'Outillage & machines', pt: 'Ferramentas & equipamentos' },
  { key: 'assurance', icon: '🛡️' },
  { key: 'formation', icon: '📚', fr: 'Formation & certifications', pt: 'Formação & certificações' },
  { key: 'logiciel', icon: '💻', fr: 'Logiciels & abonnements', pt: 'Software & subscrições' },
  { key: 'telephone', icon: '📱', fr: 'Téléphone & internet', pt: 'Telefone & internet' },
  { key: 'comptable', icon: '🧮' },
  { key: 'publicite', icon: '📣', fr: 'Publicité & marketing', pt: 'Publicidade & marketing' },
  { key: 'bureau', icon: '🏢', fr: 'Frais de bureau', pt: 'Despesas de escritório' },
  { key: 'autre', icon: '📦', fr: 'Autres charges', pt: 'Outras despesas' },
]

/** Nom d'une catégorie ; une clé que le logiciel ne connaît pas est rangée dans « Autres charges ». */
export function nomDeCategorie(cle: string, isPt: boolean, textesPays: Pick<TextesDeclaration, 'assurance' | 'comptable'>): string {
  if (cle === 'assurance' || cle === 'comptable') return textesPays[cle]
  const categorie = CATEGORIES_DE_DEPENSE.find(({ key }) => key === cle) ?? CATEGORIES_DE_DEPENSE[CATEGORIES_DE_DEPENSE.length - 1]
  return (isPt ? categorie.pt : categorie.fr) ?? ''
}

/** Impôt et échéances d'une société (IS en France, IRC au Portugal) pour l'année affichée. */
export interface TextesSociete {
  /** Titre de la carte « Assujetti à la TVA », avec son émoji (le nouveau design le masque). */
  assujetti: string
  statut: string
  message: string
  taux: string
  estime: string
  surResultat: string
  prochaineDeclaration: string
  declaration: string
  calendrier: readonly EcheanceFiscale[]
  titreImpot: string
  tauxApplicable: string
  valeurTaux: string
}

/** Échéance de chaque trimestre, à la fin du mois qui le suit : en janvier, c'est encore le 31 janvier. */
const PROCHAINE_ECHEANCE_FR: Readonly<Record<Langue, readonly string[]>> = {
  fr: ['31 Jan', '30 Avril', '31 Juillet', '31 Oct'],
  pt: ['31 jan', '30 abril', '31 julho', '31 out'],
}

const CALENDRIER_FR: Readonly<Record<Langue, readonly EcheanceFiscale[]>> = {
  fr: [
    { titre: 'CA3 — Déclaration TVA', detail: 'Mensuelle', date: '15 mai' },
    { titre: 'Acompte IS — 1er versement', detail: '15% du bénéfice N-1', date: '15 mars' },
    { titre: 'Liasse fiscale', detail: 'Dépôt 2065', date: '30 avr. ⚠️' },
    { titre: 'Déclaration TVA + acompte IS', detail: '2e versement', date: '31 juil.' },
  ],
  pt: [
    { titre: 'CA3: declaração de IVA francesa', detail: 'Mensal', date: '15 mai' },
    { titre: 'IS: 1.º pagamento por conta', detail: '15% do lucro do ano anterior', date: '15 mar' },
    { titre: 'Liasse fiscale (declaração anual de resultados)', detail: 'Entrega do modelo 2065', date: '30 abr ⚠️' },
    { titre: 'Declaração de IVA + pagamento por conta do IS', detail: '2.º pagamento', date: '31 jul' },
  ],
}

export function textesSociete(pays: Country, isPt: boolean, annee: number, aujourdhui: Date): TextesSociete {
  if (pays === 'FR') {
    const prochaineDeclaration = PROCHAINE_ECHEANCE_FR[isPt ? 'pt' : 'fr'][Math.ceil(aujourdhui.getMonth() / 3) % 4]
    return isPt ? {
      assujetti: '📋 Sujeito a TVA (régime réel, França)',
      statut: 'Empresa de construção (régime réel, França)',
      message: 'Como sociedade no regime real francês, liquida a TVA a 20% em todas as suas faturas. A isenção de base (franchise en base, art. 293 B do CGI) não se aplica à sua sociedade.',
      taux: 'IS 15% até 42 500 € · 25% acima', estime: 'IS estimado', surResultat: 'IS estimado sobre o resultado', prochaineDeclaration,
      declaration: 'Declaração de TVA + pagamento por conta do IS', calendrier: CALENDRIER_FR.pt,
      titreImpot: `IS (imposto francês sobre as sociedades) estimado ${annee}`, tauxApplicable: 'Taxa de IS aplicável', valeurTaux: '15%',
    } : {
      assujetti: '📋 Assujetti à la TVA (régime réel)',
      statut: 'Société BTP (Régime réel)',
      message: 'En tant que société au régime réel, vous collectez la TVA à 20 % sur toutes vos factures. La franchise en base (art. 293B CGI) ne s\'applique pas aux sociétés.',
      taux: 'IS 15% ≤42 500€ · 25% au-delà', estime: 'IS estimé', surResultat: 'IS estimé sur résultat', prochaineDeclaration,
      declaration: 'Déclaration TVA + acompte IS', calendrier: CALENDRIER_FR.fr,
      titreImpot: `IS — Impôt sur les sociétés estimé ${annee}`, tauxApplicable: 'Taux IS applicable', valeurTaux: '15%',
    }
  }
  const { reduit, general } = tauxIrc(annee)
  const [pctReduit, pctGeneral] = [Math.round(reduit * 100), Math.round(general * 100)]
  return isPt ? {
    assujetti: '📋 Sujeito a IVA (regime normal)',
    statut: 'Empresa de construção (contabilidade organizada)',
    message: 'Como sociedade no regime normal de IVA, liquida IVA a 23% em todas as suas faturas. A isenção do artigo 53.º do CIVA não se aplica a sociedades.',
    taux: `IRC ${pctReduit}% até 50 000 € · ${pctGeneral}% acima`, estime: 'IRC estimado', surResultat: 'IRC estimado sobre o resultado',
    prochaineDeclaration: prochaineDeclarationIvaPt(aujourdhui),
    declaration: 'Declaração periódica de IVA', calendrier: calendrierFiscalPt(true),
    titreImpot: `IRC estimado ${annee}`, tauxApplicable: 'Taxas de IRC (PME)', valeurTaux: libelleTauxIrc(annee),
  } : {
    assujetti: '📋 Assujetti à la TVA (IVA, régime normal)',
    statut: 'Société BTP (comptabilité organisée, Portugal)',
    message: 'En tant que société au régime normal de TVA (IVA) au Portugal, vous collectez la TVA à 23 % sur toutes vos factures. L\'exonération de l\'article 53 du Code de l\'IVA ne s\'applique pas à votre société.',
    taux: `IRC ${pctReduit} % jusqu'à 50 000 € · ${pctGeneral} % au-delà`, estime: 'IRC estimé', surResultat: 'IRC estimé sur le résultat',
    prochaineDeclaration: prochaineDeclarationIvaPt(aujourdhui, true),
    declaration: 'Déclaration périodique de TVA', calendrier: CALENDRIER_SOCIETE_PT_EN_FRANCAIS,
    titreImpot: `IRC — Impôt portugais sur les sociétés estimé ${annee}`, tauxApplicable: 'Taux d\'IRC (PME)', valeurTaux: libelleTauxIrc(annee),
  }
}

/** Questions toutes prêtes de l'assistante pour une société dont l'écran n'est pas dans la langue de son pays. */
export const QUESTIONS_AUTRE_LANGUE: Readonly<Record<Country, ReadonlyArray<{ label: string; q: string }>>> = {
  // Société portugaise, écran en français.
  PT: [
    { label: '🔧 Matériaux vs main d\'œuvre', q: 'Donne-moi le total dépensé en matériaux et en main d\'œuvre séparément depuis le début de l\'année, avec le détail ligne par ligne.' },
    { label: '💳 IRC et charges', q: 'Calcule mon IRC estimé (taux des PME puis taux général) et les cotisations à la Segurança Social pour cette année. Détaille le calcul.' },
    { label: '📊 Bénéfice net réel', q: 'Quel est mon bénéfice net réel après charges d\'exploitation, Segurança Social et IRC ? Fais le calcul complet.' },
    { label: '📅 Analyse du mois', q: 'Analyse mes revenus et dépenses du mois dernier : combien j\'ai facturé, dépensé, et quel est mon résultat net ?' },
    { label: '📈 Marge par chantier', q: 'Analyse la rentabilité de chaque chantier : CA facturé vs charges engagées, et identifie les plus et moins rentables.' },
    { label: '🚗 Frais de déplacement', q: 'Combien j\'ai dépensé en transport et déplacements ? Y a-t-il des frais kilométriques à optimiser ?' },
    { label: '🏗️ Charges déductibles BTP', q: 'Quelles sont toutes les charges déductibles spécifiques au BTP que je peux enregistrer au Portugal ?' },
    { label: '📋 Préparer la déclaration annuelle', q: 'Prépare un récapitulatif de mes données pour la déclaration annuelle (Modelo 22, IES) : résultat, charges, IVA collecté et déductible.' },
  ],
  // Société française, écran en portugais.
  FR: [
    { label: '🔧 Materiais vs mão de obra', q: 'Dá-me o total gasto em materiais e em mão de obra separadamente desde o início do ano, com o detalhe linha a linha.' },
    { label: '💳 IS e encargos', q: 'Calcula o meu IS estimado (15% + 25%) e os encargos sociais do gerente para este ano. Detalha o cálculo.' },
    { label: '📊 Resultado líquido real', q: 'Qual é o meu resultado líquido real depois dos custos de exploração, do IS e dos encargos do gerente? Faz o cálculo completo.' },
    { label: '📅 Análise do mês', q: 'Analisa as minhas receitas e despesas do mês passado: quanto faturei, gastei, e qual é o meu resultado líquido?' },
    { label: '📈 Margem por obra', q: 'Analisa a rentabilidade de cada obra: faturação face aos custos, e identifica as mais e as menos rentáveis.' },
    { label: '🚗 Despesas de deslocação', q: 'Quanto gastei em transporte e deslocações? Há despesas quilométricas a otimizar?' },
    { label: '🏗️ Despesas dedutíveis', q: 'Quais são todas as despesas dedutíveis específicas da construção que posso registar em França?' },
    { label: '📋 Preparar a liasse fiscale', q: 'Prepara um resumo dos meus dados para a liasse fiscale: resultado, encargos, TVA liquidada e dedutível.' },
  ],
}
