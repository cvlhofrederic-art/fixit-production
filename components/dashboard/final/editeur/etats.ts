// Ce que l'éditeur dit du document en cours : sections complètes, points de conformité. Fonctions pures, sans affichage.
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import type { CleDeSection, EtatDeSection } from './cadre'

const rempli = (...textes: readonly string[]): boolean => textes.every((texte) => texte.trim() !== '')

/** Vrai si la section est remplie ; facultative tant qu'elle est vide. */
const facultatif = (complet: boolean): EtatDeSection => (complet ? true : null)

/** Lignes décrites des tables affichées, tables ajoutées comprises. */
export const lignesDecrites = (ed: EditeurDevisBtp) => [
  ...ed.lines,
  ...(ed.materialLinesEnabled ? ed.materialLines : []),
  ...(ed.fraisLinesEnabled ? ed.fraisLines : []),
  ...ed.customTables.flatMap((table) => table.lines ?? []),
].filter((ligne) => rempli(ligne.description ?? ''))

const toutesChiffrees = (ed: EditeurDevisBtp): boolean => {
  const lignes = lignesDecrites(ed)
  return lignes.length > 0 && lignes.every((ligne) => ligne.priceHT !== 0)
}

const chiffres = (numero: string): string => numero.replaceAll(/\s/g, '')
/** Numéro fiscal d'un client professionnel : NIF de 9 chiffres au Portugal, SIRET de 14 en France. */
const numeroDuClient = (ed: EditeurDevisBtp): boolean => (ed.langueDoc === 'pt' ? /^\d{9}$/ : /^\d{14}$/).test(chiffres(ed.clientSiret))
const enSituation = (ed: EditeurDevisBtp): boolean => (ed.situationNumber ?? 0) > 0
const dechetsRemplis = ({ dechetsChantier: d }: EditeurDevisBtp): boolean => (
  rempli(d.nature, d.quantiteEstimee, d.modalitesTri, d.installationNom, d.coutGestion)
)

function etatDuType(ed: EditeurDevisBtp): EtatDeSection {
  if (ed.docType === 'devis') return true
  if (ed.factureSubType === 'avoir') return rempli(ed.parentInvoiceNumber) && ed.avoirMotif.trim().length >= 5
  return ed.factureSubType !== 'situation' || enSituation(ed)
}

/** État de chaque section, comme la maquette : complète, à compléter, ou facultative. */
export function etatsDesSections(ed: EditeurDevisBtp): Record<CleDeSection, EtatDeSection> {
  const devis = ed.docType === 'devis'
  const assuree = rempli(ed.insuranceName, ed.insuranceNumber)
  return {
    type: etatDuType(ed),
    objet: rempli(ed.docTitle),
    entreprise: rempli(ed.companyName) && ed.conformite.siret,
    assurance: devis ? assuree : facultatif(assuree),
    client: rempli(ed.clientName, ed.clientAddress) && (ed.clientType === 'particulier' || numeroDuClient(ed)),
    document: rempli(ed.docDate) && (!devis || (ed.docValidity > 0 && ed.executionDelayDays > 0)),
    lignes: toutesChiffrees(ed),
    // Un échéancier actif sans aucune phase n'imprime rien : le devis est complet sans lui.
    phases: ed.acomptesEnabled && ed.acomptes.length > 0 ? Math.round(ed.totalAcomptePct * 100) === 10_000 : null,
    paiement: rempli(ed.paymentMode, ed.paymentDelay),
    garanties: true,
    notes: facultatif(rempli(ed.notes)),
    joints: facultatif(ed.attachedRapportId !== null || ed.selectedPhotoIds.size > 0),
    dechets: devis ? dechetsRemplis(ed) : facultatif(dechetsRemplis(ed)),
  }
}

export interface PointDeConformite {
  libelle: string
  ok: boolean
  /** Section où le corriger. */
  section: CleDeSection
}

/** Ce que la loi du pays de la société fait contrôler, dit dans la langue de l'écran. */
const MOTS_DE_LA_LOI = {
  PT: {
    pt: { entreprise: 'Designação e NIPC da empresa', siege: 'Sede e alvará', mediateur: 'Entidade RAL', client: 'NIF do cliente (profissional)' },
    fr: { entreprise: "Dénomination et NIPC de l'entreprise", siege: 'Siège et alvará', mediateur: 'Entité RAL (litiges)', client: 'NIF du client (professionnel)' },
  },
  FR: {
    pt: { entreprise: 'Designação e número fiscal da empresa', siege: 'Sede e registo comercial', mediateur: 'Mediador de consumo', client: 'Número fiscal do cliente (profissional)' },
    fr: { entreprise: "Dénomination et SIRET de l'entreprise", siege: 'Siège et RCS', mediateur: 'Médiateur de la consommation', client: 'SIRET du client (professionnel)' },
  },
} as const

/**
 * Points contrôlés, chacun dans un champ réel du document : ceux du logiciel et ceux de la maquette. Un point que rien ne
 * contrôle (garanties, texte automatique) n'est pas dans la liste, plutôt que toujours vert.
 */
export function pointsDeConformite(ed: EditeurDevisBtp, isPt: boolean): PointDeConformite[] {
  const devis = ed.docType === 'devis'
  const loi = MOTS_DE_LA_LOI[ed.langueDoc === 'pt' ? 'PT' : 'FR'][isPt ? 'pt' : 'fr']
  const lignes = lignesDecrites(ed)
  const points: (PointDeConformite | false)[] = [
    { section: 'entreprise', ok: rempli(ed.companyName) && ed.conformite.siret, libelle: loi.entreprise },
    { section: 'entreprise', ok: rempli(ed.companyAddress) && ed.conformite.rcs, libelle: loi.siege },
    devis && { section: 'assurance', ok: ed.conformite.assurance, libelle: isPt ? 'Seguro de responsabilidade civil' : 'Assurance responsabilité civile' },
    { section: 'assurance', ok: ed.conformite.mediateur, libelle: loi.mediateur },
    { section: 'client', ok: ed.conformite.client, libelle: isPt ? 'Nome do cliente' : 'Nom du client' },
    ed.clientType === 'professionnel' && { section: 'client', ok: numeroDuClient(ed), libelle: loi.client },
    { section: 'client', ok: rempli(ed.clientAddress), libelle: isPt ? 'Morada do cliente' : 'Adresse du client' },
    devis && { section: 'client', ok: rempli(ed.interventionAddress || ed.clientAddress), libelle: isPt ? 'Local de intervenção' : "Lieu d'intervention" },
    devis
      ? { section: 'document', ok: rempli(ed.docDate) && ed.docValidity > 0, libelle: isPt ? 'Data de emissão e validade' : "Date d'émission et validité" }
      : { section: 'document', ok: rempli(ed.docDate, ed.paymentDelay), libelle: isPt ? 'Data de emissão e vencimento' : "Date d'émission et échéance" },
    devis && { section: 'document', ok: ed.executionDelayDays > 0, libelle: isPt ? 'Prazo de execução' : "Délai d'exécution" },
    { section: 'lignes', ok: lignes.length > 0, libelle: isPt ? 'Descrição dos trabalhos' : 'Description des travaux' },
    { section: 'lignes', ok: toutesChiffrees(ed), libelle: isPt ? 'Preços unitários e IVA por linha' : 'Prix unitaires et TVA par ligne' },
    { section: 'paiement', ok: rempli(ed.paymentMode, ed.paymentDelay), libelle: isPt ? 'Condições de pagamento' : 'Conditions de paiement' },
    { section: 'paiement', ok: rempli(ed.penaltyRate), libelle: isPt ? 'Juros de mora' : 'Pénalités de retard' },
    { section: 'paiement', ok: rempli(ed.escompte), libelle: isPt ? 'Desconto (menção)' : 'Escompte (mention)' },
    devis && { section: 'dechets', ok: dechetsRemplis(ed), libelle: isPt ? 'Gestão de resíduos' : 'Gestion des déchets' },
    ed.autoliquidationBTP && { section: 'entreprise', ok: ed.regimeValidationErrors.length === 0, libelle: isPt ? 'Menção «IVA · autoliquidação»' : 'Mention « TVA · autoliquidation »' },
    ed.factureSubType === 'avoir' && !devis && { section: 'type', ok: etatDuType(ed) === true, libelle: isPt ? 'Referência da fatura anulada' : 'Référence de la facture annulée' },
    ed.factureSubType === 'situation' && !devis && { section: 'type', ok: enSituation(ed), libelle: isPt ? 'N.º de situação e avanço' : 'N° de situation et avancement' },
  ]
  return points.filter((point) => point !== false)
}

/** Ce qui manque à un document qu'on vient de valider sans que cela l'empêche : objet, numéro fiscal, phases qui ne font pas le total. */
export function avertissements(ed: EditeurDevisBtp, isPt: boolean): string[] {
  const enPortugal = ed.langueDoc === 'pt'
  const oublis: (string | false)[] = [
    !rempli(ed.docTitle) && (isPt ? 'o objeto está vazio' : "l'objet est vide"),
    ed.clientType === 'professionnel' && !numeroDuClient(ed) && (isPt ? `o ${enPortugal ? 'NIF' : 'número fiscal'} do cliente falta ou está incompleto` : `le ${enPortugal ? 'NIF' : 'SIRET'} du client manque ou est incomplet`),
    ed.docType === 'devis' && etatsDesSections(ed).phases === false && (isPt ? 'as fases não somam 100 %' : 'les phases ne font pas 100 %'),
  ]
  return oublis.filter((oubli) => oubli !== false)
}
