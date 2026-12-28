import {
  BadgeCheck, ClipboardCheck, FileText, Handshake, HardHat, Landmark, ShieldCheck, UserCheck, Users, type LucideIcon,
} from 'lucide-react'
import type { TeinteTuile } from '../commun/Etiquettes'

/** Icône et couleur d'un document. */
interface Repere { icone: LucideIcon; teinte: TeinteTuile }

const REGISTRE: Repere = { icone: FileText, teinte: 'y' }
const SOCIAL: Repere = { icone: Users, teinte: 'b' }
const FISC: Repere = { icone: Landmark, teinte: 'g' }
const ASSURANCE: Repere = { icone: ShieldCheck, teinte: 'p' }
const QUALIFICATION: Repere = { icone: BadgeCheck, teinte: 'v' }
const PERSONNES: Repere = { icone: UserCheck, teinte: 'b' }

const REPERES: Readonly<Record<string, Repere>> = {
  kbis: REGISTRE,
  urssaf: SOCIAL,
  attestation_fiscale: FISC,
  seguro_acidentes_trabalho: { icone: HardHat, teinte: 'a' },
  alvara_impic: QUALIFICATION,
  rc_pro: ASSURANCE, decennale: ASSURANCE, decennale_paysage: ASSURANCE,
  aptidao_medica: PERSONNES, carte_btp: PERSONNES, habilitation_elec: PERSONNES,
  plano_seguranca_saude: { icone: ClipboardCheck, teinte: 'a' },
  statuts_societe: { icone: Handshake, teinte: 't' },
}

type Organisme = readonly [fr: string, pt: string]
const memeNom = (nom: string): Organisme => [nom, nom]

const ASSUREUR: Organisme = ['Assureur', 'Seguradora']
const AGRICULTURE = memeNom("Ministère de l'Agriculture")
const COFRAC: Organisme = ['Organisme accrédité Cofrac', 'Organismo acreditado Cofrac']

/** Qui délivre chaque document, d'après les notes d'aide de lib/walletConformite.ts et de lib/wallet-conformite-pt.ts. */
const ORGANISMES: ReadonlyArray<readonly [organisme: Organisme, documents: readonly string[]]> = [
  [['Registre du commerce', 'Registo comercial'], ['kbis']],
  [memeNom('URSSAF'), ['urssaf']],
  [['Administration fiscale', 'Administração fiscal'], ['attestation_fiscale']],
  [['Greffe du tribunal de commerce', 'Tribunal de comércio'], ['statuts_societe']],
  [ASSUREUR, ['rc_pro', 'decennale', 'decennale_paysage', 'seguro_acidentes_trabalho']],
  [memeNom('IMPIC'), ['alvara_impic']],
  [['Administration fiscale', 'Autoridade Tributária'], ['inicio_atividade']],
  [['Médecine du travail', 'Medicina do trabalho'], ['aptidao_medica']],
  [['Entreprise / ACT', 'Empresa / ACT'], ['plano_seguranca_saude']],
  [memeNom('Qualibat'), ['qualibat', 'qualibat_rge', 'qualibat_platrerie', 'qualibat_menuiserie_ext', 'qualifumisterie', 'quali_eau']],
  [memeNom("Qualibat, Qualit'EnR"), ['rge']],
  [memeNom("Qualit'EnR"), ['qualipv', 'rge_qualipv']],
  [memeNom('Qualifelec'), ['qualifelec', 'rge_qualifelec']],
  [memeNom('Qualifelec, AFNOR'), ['irve']],
  [memeNom('Qualigaz'), ['qualigaz']],
  [memeNom('Qualitoit'), ['qualitoit']],
  [memeNom('QualiPaysage'), ['qualipaysage', 'labels_ecocert_paysage']],
  [memeNom('AFNOR Certification'), ['nf_proprete', 'nf_demenagement']],
  [['Employeur, sur cartebtp.fr', 'Entidade patronal, em cartebtp.fr'], ['carte_btp']],
  [['Employeur', 'Entidade patronal'], ['habilitation_elec']],
  [['Organisme agréé', 'Organismo autorizado'], ['fluides_frigorigenes']],
  [memeNom('service-public.fr'), ['certiphyto', 'certiphyto_nuisibles']],
  [AGRICULTURE, ['certibiocide', 'certibiocide_nuisibles', 'agrement_3d']],
  [memeNom('CEPA'), ['cepa']],
  [memeNom('DRIEAT / DREAL'), ['licence_transport']],
  [COFRAC, ['amiante_ss4', 'cofrac_dpe', 'cofrac_amiante', 'cofrac_plomb', 'cofrac_gaz', 'cofrac_elec', 'cofrac_termites']],
  [memeNom('Géorisques'), ['cofrac_erp']],
  [memeNom('CCI'), ['carte_diagnostiqueur']],
  [memeNom('Fédération des Professionnels de la Piscine'), ['qualipiscine']],
]
const PAR_DOCUMENT = new Map(ORGANISMES.flatMap(([organisme, documents]) => documents.map((id) => [id, organisme] as const)))

/** Cases que les deux pays ont en commun, chacun avec son organisme : la Segurança Social n'est pas l'URSSAF. */
const AU_PORTUGAL: ReadonlyMap<string, Organisme> = new Map([
  ['urssaf', ['Sécurité sociale', 'Segurança Social']],
  ['attestation_fiscale', ['Administration fiscale', 'Autoridade Tributária']],
  ['statuts_societe', ['Registre du commerce', 'Registo comercial']],
] as const)

/** Organisme qui délivre un document ; undefined pour une case inconnue. */
export function organismeDe(id: string, portugais: boolean, isPt: boolean): string | undefined {
  const organisme = (portugais ? AU_PORTUGAL.get(id) : undefined) ?? PAR_DOCUMENT.get(id)
  return organisme?.[isPt ? 1 : 0]
}

/** Une qualification métier (Qualibat, RGE, Cofrac…) a l'icône d'un label ; une case inconnue, celle d'un fichier. */
export const repereDe = (id: string): Repere => REPERES[id] ?? (PAR_DOCUMENT.has(id) ? QUALIFICATION : REGISTRE)
