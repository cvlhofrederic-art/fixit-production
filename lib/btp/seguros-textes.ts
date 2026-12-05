import { joursEntre, parEcheance, etatSeguro, type ContexteSeguros, type SeguroEcran, type ViaturaSeguro } from '@/lib/btp/seguros-regles'

// ═══════════════════════════════════════════════════════════════════════════════
// Textes du module Seguros (04-05/12/2026) partagés par l'écran (components/dashboard/btp/seguros/textes.ts), l'alerte
// du Painel (components/dashboard/HomeSection.tsx) et l'e-mail de rappel (lib/btp/seguros-rappels-serveur.ts), en
// portugais (PT-PT) et en français.
// ═══════════════════════════════════════════════════════════════════════════════

/** Libellé de chaque type d'assurance (codes de TYPES_SEGURO, lib/btp/seguros-regles.ts). */
const LIBELLES_TYPE: Readonly<Record<string, { pt: string; fr: string }>> = {
  tiers: { pt: 'Responsabilidade civil (terceiros)', fr: 'Responsabilité civile (au tiers)' },
  tous_risques: { pt: 'Danos próprios (todos os riscos)', fr: 'Tous risques' },
  flotte: { pt: 'Seguro de frota', fr: 'Flotte automobile' },
  accidents_travail: { pt: 'Acidentes de trabalho', fr: 'Accidents du travail' },
  responsabilite_civile: { pt: 'Responsabilidade civil (exploração)', fr: 'Responsabilité civile professionnelle' },
  tous_risques_chantier: { pt: 'Seguro de obra (todos os riscos)', fr: 'Tous risques chantier' },
  decennale: { pt: 'Seguro decenal', fr: 'Garantie décennale' },
  multirisque: { pt: 'Multirriscos (instalações)', fr: 'Multirisque (locaux)' },
  materiel: { pt: 'Máquinas e equipamentos', fr: 'Matériel et engins' },
  sante: { pt: 'Saúde', fr: 'Santé et prévoyance' },
  autre: { pt: 'Outro seguro', fr: 'Autre assurance' },
}

export function libelleType(code: string, isPt: boolean): string {
  const libelle = LIBELLES_TYPE[code] ?? LIBELLES_TYPE.autre
  return isPt ? libelle.pt : libelle.fr
}

/** JJ/MM/AAAA, sans passer par le fuseau du navigateur. */
export function dateCourte(date: string): string {
  const [a, m, j] = date.split('-')
  return `${j}/${m}/${a}`
}

/** « vence hoje », « daqui a 12 dias », « venceu há 3 dias »… */
export function delai(aujourdhui: string, echeance: string, isPt: boolean): string {
  const jours = joursEntre(aujourdhui, echeance)
  if (jours === 0) return isPt ? 'vence hoje' : 'expire aujourd’hui'
  if (jours === 1) return isPt ? 'vence amanhã' : 'expire demain'
  if (jours > 1) return isPt ? `daqui a ${jours} dias` : `dans ${jours} jours`
  if (jours === -1) return isPt ? 'venceu ontem' : 'expirée hier'
  return isPt ? `venceu há ${-jours} dias` : `expirée depuis ${-jours} jours`
}

type SeguroNomme = Pick<SeguroEcran, 'categorie' | 'viaturaId' | 'objet' | 'typeAssurance'>
type ViaturaNommee = Pick<ViaturaSeguro, 'id' | 'nom' | 'reference'>

/**
 * Ce qui est assuré, en clair. Viatura : son nom et sa matrícula dans le répertoire, sinon ce qui a été écrit (objet) ;
 * entreprise : le type d'assurance, suivi de l'objet s'il y en a un.
 */
export function nomDuSeguro(s: SeguroNomme, viaturas: readonly ViaturaNommee[], isPt: boolean): string {
  if (s.categorie === 'vehicule') {
    const viatura = s.viaturaId ? viaturas.find(v => v.id === s.viaturaId) : undefined
    if (viatura) return viatura.reference ? `${viatura.nom} (${viatura.reference})` : viatura.nom
    return s.objet ?? (isPt ? 'Viatura' : 'Véhicule')
  }
  const type = libelleType(s.typeAssurance, isPt)
  return s.objet ? `${type} (${s.objet})` : type
}

// ── Alerte du Painel ─────────────────────────────────────────────────────────

export interface AlerteAccueilSeguros {
  niveau: 'err' | 'warn'
  texte: string
}

/**
 * Lignes de la carte « Alertas de obra » du Painel BTP : au plus une pour les assurances expirées (la plus ancienne
 * nommée) et une pour celles à renouveler dans les 30 jours (la plus proche nommée). Rien si tout est à jour.
 */
export function alertesAccueilSeguros(
  contexte: Pick<ContexteSeguros, 'seguros' | 'viaturas' | 'aujourdhui'>,
  isPt: boolean,
): AlerteAccueilSeguros[] {
  const { aujourdhui } = contexte
  const tries = parEcheance(contexte.seguros)
  const expires = tries.filter(s => etatSeguro(aujourdhui, s.echeance) === 'expire')
  const aRenouveler = tries.filter(s => etatSeguro(aujourdhui, s.echeance) === 'a_renouveler')
  const nom = (s: SeguroEcran) => nomDuSeguro(s, contexte.viaturas, isPt)
  const alertes: AlerteAccueilSeguros[] = []

  const [plusAncien] = expires
  if (plusAncien) {
    const n = expires.length
    const quand = delai(aujourdhui, plusAncien.echeance, isPt)
    let texte: string
    if (n === 1) {
      texte = isPt
        ? `Seguro vencido: ${nom(plusAncien)}, ${plusAncien.assureur} (${quand})`
        : `Assurance expirée : ${nom(plusAncien)}, ${plusAncien.assureur} (${quand})`
    } else {
      texte = isPt
        ? `${n} seguros vencidos, entre eles ${nom(plusAncien)} (${quand})`
        : `${n} assurances expirées, dont ${nom(plusAncien)} (${quand})`
    }
    alertes.push({ niveau: 'err', texte })
  }

  const [prochain] = aRenouveler
  if (prochain) {
    const n = aRenouveler.length
    const quand = delai(aujourdhui, prochain.echeance, isPt)
    let texte: string
    if (n === 1) {
      texte = isPt
        ? `Seguro a renovar: ${nom(prochain)}, ${prochain.assureur} (${quand})`
        : `Assurance à renouveler : ${nom(prochain)}, ${prochain.assureur} (${quand})`
    } else {
      texte = isPt
        ? `${n} seguros a renovar nos próximos 30 dias; o próximo: ${nom(prochain)} (${quand})`
        : `${n} assurances à renouveler dans les 30 jours ; la prochaine : ${nom(prochain)} (${quand})`
    }
    alertes.push({ niveau: 'warn', texte })
  }
  return alertes
}

// ── E-mail de rappel ─────────────────────────────────────────────────────────

/**
 * Une assurance dans l'e-mail de rappel : ce qui est assuré, le type (pour une viatura), l'assureur et la police, puis
 * la date de renouvellement et le délai. Ex. : « Carrinha Renault (AA-00-BB) — Danos próprios (todos os riscos) —
 * Fidelidade, apólice 123: vence a 04/01/2027 (daqui a 30 dias) ».
 */
export function ligneRappelSeguro(s: SeguroEcran, viaturas: readonly ViaturaNommee[], aujourdhui: string, isPt: boolean): string {
  const parties = [nomDuSeguro(s, viaturas, isPt)]
  if (s.categorie === 'vehicule') parties.push(libelleType(s.typeAssurance, isPt))
  const police = s.numeroPolice ? (isPt ? `, apólice ${s.numeroPolice}` : `, police ${s.numeroPolice}`) : ''
  parties.push(`${s.assureur}${police}`)
  const quand = isPt
    ? `: vence a ${dateCourte(s.echeance)} (${delai(aujourdhui, s.echeance, true)})`
    : ` : échéance le ${dateCourte(s.echeance)} (${delai(aujourdhui, s.echeance, false)})`
  return parties.join(' — ') + quand
}
