/**
 * Aides pour répondre à un appel d'offres : structure type du mémoire technique et liste de contrôle avant le dépôt. Les
 * pièces citées sont celles du pays, les mots ceux de la langue de l'écran. Textes partagés par l'écran actuel et par le
 * design final.
 */

import type { Country } from '@/lib/config/companyTypes'

type Langue = 'pt' | 'fr'

// ── Mémoire technique ────────────────────────────────────────────────────────

/** Documents cités par la structure type : ceux du pays, dans la langue de l'écran. */
const PIECES_MEMOIRE: Record<Country, Record<Langue, { certifications: string; securite: string; cahier: string }>> = {
  FR: {
    fr: { certifications: 'Qualibat, RGE…', securite: 'PPSPS', cahier: 'du CCTP' },
    pt: { certifications: 'Qualibat, RGE…', securite: 'plano de segurança (PPSPS)', cahier: 'do caderno de encargos (CCTP)' },
  },
  PT: {
    fr: { certifications: 'alvará', securite: 'plan de sécurité et de santé', cahier: 'du cahier des charges' },
    pt: { certifications: 'alvará', securite: 'plano de segurança e saúde', cahier: 'do caderno de encargos' },
  },
}

export interface PartieDuMemoire {
  titre: string
  contenu: string
}

/** Les huit parties d'un mémoire technique, dans l'ordre. */
export function structureDuMemoire(pays: Country, isPt: boolean): PartieDuMemoire[] {
  const pieces = PIECES_MEMOIRE[pays][isPt ? 'pt' : 'fr']
  return isPt ? [
    { titre: 'Apresentação da empresa', contenu: `Histórico, números-chave, organograma, certificações (${pieces.certifications}), seguros.` },
    { titre: 'Compreensão do projeto', contenu: 'Reformulação dos desafios, análise do local, restrições, pontos de atenção.' },
    { titre: 'Metodologia de execução', contenu: 'Faseamento das obras, métodos construtivos, gestão de interfaces, acessos.' },
    { titre: 'Meios humanos e materiais', contenu: 'Equipa dedicada (CV), equipamento específico, subempreiteiros previstos, planeamento da mão de obra.' },
    { titre: 'Planeamento detalhado', contenu: 'Cronograma Gantt previsto, marcos-chave, caminho crítico, margem de segurança.' },
    { titre: 'Gestão de riscos', contenu: 'Identificação de riscos, medidas preventivas, plano de contingência, imprevistos climáticos.' },
    { titre: 'Qualidade / Segurança / Ambiente', contenu: `Plano QSA, gestão de resíduos, ruído, ${pieces.securite}, pegada de carbono.` },
    { titre: 'Referências semelhantes', contenu: '3 a 5 obras comparáveis com montantes, donos de obra, fotos, certificados de boa execução.' },
  ] : [
    { titre: 'Présentation de l\'entreprise', contenu: `Historique, chiffres clés, organigramme, certifications (${pieces.certifications}), assurances.` },
    { titre: 'Compréhension du projet', contenu: 'Reformulation des enjeux, analyse du site, contraintes identifiées, points de vigilance.' },
    { titre: 'Méthodologie d\'exécution', contenu: 'Phasage des travaux, méthodes constructives, gestion des interfaces inter-lots, accès chantier.' },
    { titre: 'Moyens humains et matériels', contenu: 'Équipe dédiée (CV), matériel spécifique, sous-traitants prévus, planning des effectifs.' },
    { titre: 'Planning détaillé', contenu: 'Gantt prévisionnel, jalons clés, chemin critique, marge de sécurité.' },
    { titre: 'Gestion des risques', contenu: 'Identification des risques, mesures préventives, plan de contingence, aléas climatiques.' },
    { titre: 'Qualité / Sécurité / Environnement', contenu: `Plan QSE, gestion des déchets, nuisances sonores, ${pieces.securite}, bilan carbone.` },
    { titre: 'Références similaires', contenu: '3 à 5 chantiers comparables avec montants, maîtres d\'ouvrage, photos, attestations de bonne exécution.' },
  ]
}

/** Nom du cahier des charges technique, avec son article : « du CCTP », « do caderno de encargos ». */
export const cahierDesCharges = (pays: Country, isPt: boolean): string => PIECES_MEMOIRE[pays][isPt ? 'pt' : 'fr'].cahier

// ── Liste de contrôle ────────────────────────────────────────────────────────

export interface RubriqueDeControle {
  cat: string
  items: string[]
}

const CHECKLIST_FRANCE: RubriqueDeControle[] = [
  { cat: 'Administratif', items: ['DC1 — Lettre de candidature', 'DC2 — Déclaration du candidat', 'DC4 — Acte spécial de sous-traitance', 'Attestation assurance RC Pro', 'Attestation assurance Décennale', 'Extrait Kbis < 3 mois', 'Attestation URSSAF à jour', 'Attestations fiscales', 'Certificat Qualibat / Qualifelec'] },
  { cat: 'Technique', items: ['Mémoire technique complet', 'Planning prévisionnel (Gantt)', 'PPSPS ou Plan de prévention', 'Note méthodologique', 'Références chantiers similaires (3 min)', 'CV des intervenants clés', 'Fiches techniques matériaux'] },
  { cat: 'Financier', items: ['DPGF / BPU complété', 'DQE si demandé', 'Sous-détail de prix', 'Décomposition du prix global', 'Justification des prix anormalement bas'] },
  { cat: 'Avant dépôt', items: ['Signature du candidat sur tous les documents', 'Acte d\'engagement paraphé et signé', 'Respect de la date limite de remise', 'Copie numérique conforme', 'Vérification cohérence prix / mémoire', 'Enveloppe séparée candidature / offre'] },
]

const CHECKLIST_PORTUGAL: RubriqueDeControle[] = [
  { cat: 'Habilitação', items: ['Alvará de construção válido', 'Declaração de não dívida (AT)', 'Declaração de não dívida à Segurança Social', 'Certidão permanente', 'Seguro de responsabilidade civil', 'Seguro de acidentes de trabalho'] },
  { cat: 'Técnico', items: ['Memória descritiva técnica', 'Plano de trabalhos', 'Plano de segurança e saúde', 'Referências de obras similares', 'CV da equipa técnica', 'Fichas técnicas dos materiais'] },
  { cat: 'Financeiro', items: ['Mapa de quantidades preenchido', 'Lista de preços unitários', 'Cronograma financeiro', 'Caução provisória (se exigida)'] },
  { cat: 'Antes da submissão', items: ['Assinaturas em todos os documentos', 'Cumprimento do prazo de entrega', 'Cópia digital conforme', 'Verificação da coerência entre preços e memória descritiva'] },
]

// Liste « France » traduite : les formulaires français (DC1, DC2, DC4, Kbis, URSSAF, DPGF…) y sont décrits, sans leur
// sigle. Catégories distinctes de celles de la liste « Portugal » : les cases cochées sont rangées par catégorie.
const CHECKLIST_FRANCE_PT: RubriqueDeControle[] = [
  { cat: 'Administrativo', items: ['Carta de candidatura', 'Declaração do candidato', 'Declaração de subempreitada', 'Certificado de seguro de responsabilidade civil profissional', 'Certificado de seguro de responsabilidade decenal', 'Certidão comercial com menos de 3 meses', 'Declaração de situação regularizada perante a Segurança Social', 'Declarações de situação tributária regularizada', 'Certificados de qualificação profissional'] },
  { cat: 'Proposta técnica', items: ['Memória descritiva completa', 'Planeamento previsto (Gantt)', 'Plano de segurança e saúde ou plano de prevenção', 'Nota metodológica', 'Referências de obras semelhantes (mínimo 3)', 'CV dos principais intervenientes', 'Fichas técnicas dos materiais'] },
  { cat: 'Proposta financeira', items: ['Mapa de quantidades e lista de preços unitários preenchidos', 'Estimativa de quantidades, se exigida', 'Decomposição dos preços unitários', 'Decomposição do preço global', 'Justificação dos preços anormalmente baixos'] },
  { cat: 'Antes do envio', items: ['Assinatura do candidato em todos os documentos', 'Declaração de compromisso rubricada e assinada', 'Cumprimento da data limite de entrega', 'Cópia digital conforme', 'Verificação da coerência entre preços e memória descritiva', 'Candidatura e proposta em invólucros separados'] },
]

// Liste « Portugal » pour une société portugaise qui lit ses écrans en français. Catégories distinctes de celles de la
// liste « France », pour la même raison.
const CHECKLIST_PORTUGAL_FR: RubriqueDeControle[] = [
  { cat: 'Habilitation', items: ['Alvará de construction en cours de validité', 'Attestation de non-dette fiscale (AT)', 'Attestation de non-dette à la Sécurité sociale', 'Certificat permanent du registre du commerce', 'Assurance responsabilité civile', 'Assurance accidents du travail'] },
  { cat: 'Dossier technique', items: ['Mémoire descriptif technique', 'Plan de travaux', 'Plan de sécurité et de santé', 'Références de chantiers similaires', 'CV de l\'équipe technique', 'Fiches techniques des matériaux'] },
  { cat: 'Dossier financier', items: ['Bordereau des quantités complété', 'Liste des prix unitaires', 'Échéancier financier', 'Caution provisoire (si exigée)'] },
  { cat: 'Avant la remise', items: ['Signatures sur tous les documents', 'Respect du délai de remise', 'Copie numérique conforme', 'Vérification de la cohérence entre prix et mémoire descriptif'] },
]

/**
 * Pièces à vérifier avant de déposer une offre. `pays` : celui de l'appel d'offres ; `societe` : celui de la société, car
 * une société française garde la liste portugaise dans sa langue d'origine.
 */
export function listeDeControle(pays: Country, societe: Country, isPt: boolean): RubriqueDeControle[] {
  if (pays === 'FR') return isPt ? CHECKLIST_FRANCE_PT : CHECKLIST_FRANCE
  return !isPt && societe === 'PT' ? CHECKLIST_PORTUGAL_FR : CHECKLIST_PORTUGAL
}

/** Repère d'une case cochée. */
export const caseDe = (cat: string, rang: number): string => `${cat}_${rang}`
