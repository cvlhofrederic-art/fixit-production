/**
 * Textes de loi d'un devis ou d'une facture de société BTP, relus à l'écran avant l'envoi : garanties légales et mentions
 * automatiques du PDF. Les deux éditeurs montrent les mêmes. Loi et langue sont celles du document (pays de la société),
 * pas celles de l'écran.
 */
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { getDecennaleEligibility, type DecennaleEligibility } from '@/lib/decennale-eligibility'
import { formaterImmatriculationRcs } from '@/lib/devis-btp-affichage'
import { formatDelaiExecution } from '@/lib/devis-btp-libelles'
import { mentionIdentificationBtp, statutPortugais } from '@/lib/statut-juridique-btp'

/** Fiche de la société. Ses métiers, que son type ne déclare pas partout, décident des garanties décennales. */
type SocieteDesMentions = object | null | undefined

function eligibilite(artisan: SocieteDesMentions): DecennaleEligibility {
  const { categories, type_activite: activite } = (artisan ?? {}) as { categories?: string[] | null; type_activite?: string | null }
  return getDecennaleEligibility(categories ?? activite ?? null)
}

const GARANTIES_PT: Readonly<Record<DecennaleEligibility, string>> = {
  never: 'Prestação de serviços fora do âmbito do art. 1225.º do Código Civil. Responsabilidade contratual de direito comum (art. 798.º) · Garantia de vícios ocultos (art. 913.º).',
  conditional: 'Garantia de defeitos de construção (art. 1225.º, 5 anos) aplicável apenas em caso de execução de obra. Para prestações de manutenção: responsabilidade contratual de direito comum (art. 798.º).',
  always: 'Garantia de defeitos de construção (5 anos, art. 1225.º do Código Civil Português) · Garantia legal de conformidade (Lei n.º 24/96) · Garantia de vícios ocultos (art. 913.º do Código Civil).',
}

/** Garanties légales applicables. Au Portugal, celles du Código Civil, jamais le droit français. */
export function texteDesGaranties({ artisan, langueDoc, clientType }: Readonly<{ artisan: SocieteDesMentions } & Pick<EditeurDevisBtp, 'langueDoc' | 'clientType'>>): string {
  const elig = eligibilite(artisan)
  if (langueDoc === 'pt') return GARANTIES_PT[elig]
  if (elig === 'never') {
    return "Prestation de service hors champ d'application de l'art. 1792 C. civ. (garanties 1792 réservées aux ouvrages de construction). Responsabilité contractuelle de droit commun (art. 1231-1 C. civ.) · Garantie des vices cachés (art. 1641 C. civ.) sur les biens fournis."
  }
  if (elig === 'conditional') {
    return "Garanties 1792 applicables uniquement si l'intervention constitue un ouvrage : parfait achèvement (1 an, art. 1792-6) · biennale (2 ans, art. 1792-3) · décennale (10 ans, art. 1792). Sinon : responsabilité contractuelle de droit commun (art. 1231-1 C. civ.)."
  }
  // Garantie légale de conformité : Code de la consommation, client particulier seulement
  const conformite = clientType === 'particulier' ? 'Garantie légale de conformité (art. L. 217-3 C. conso.) · ' : ''
  return `Garantie de parfait achèvement (1 an, art. 1792-6 C. civ.) · Garantie biennale de bon fonctionnement (2 ans, art. 1792-3) · Garantie décennale (10 ans, art. 1792) · ${conformite}Garantie des vices cachés (art. 1641 C. civ.).`
}

type Props = Readonly<{
  ed: Pick<EditeurDevisBtp,
    | 'langueDoc' | 'txDoc' | 'docType' | 'docValidity' | 'executionDelayDays' | 'executionDelayType' | 'debutChantierAffiche' | 'statutJuridique'
    | 'companyAddress' | 'companyRCS' | 'companyCapital' | 'tvaNumber' | 'tvaEnabled' | 'totaux' | 'insuranceType' | 'insuranceName'
    | 'insuranceNumber' | 'insuranceCoverage' | 'mediatorName' | 'mediatorUrl' | 'clientType' | 'clientSiret' | 'nifFacultatif' | 'paymentMode' | 'paymentDelay'
    | 'penaltyRate' | 'recoveryFee' | 'escompte'>
  artisan: SocieteDesMentions
}>

/** Sociétés françaises dont la mention porte le capital et l'immatriculation. */
const AVEC_CAPITAL: ReadonlySet<string> = new Set(['SARL', 'EURL', 'SAS', 'SASU', 'SA'])

function Identification({ ed }: Pick<Props, 'ed'>) {
  const { langueDoc, statutJuridique, companyCapital, companyRCS, companyAddress } = ed
  const fiche = { statut: statutJuridique, capital: companyCapital, registre: companyRCS, adresse: companyAddress }
  // Au Portugal, toute société lit sa forme, son capital et sa sede (avant : « Empresário em Nome Individual (ENI) »)
  if (langueDoc === 'pt') return <>{mentionIdentificationBtp({ ...fiche, langue: 'pt' })}<br /></>
  return (
    <>
      {statutJuridique === 'Entreprise Individuelle (EI)' && (
        <>Entrepreneur individuel (EI) — Loi n°2022-172 du 14 février 2022 relative au statut de l&apos;entrepreneur individuel.<br /></>
      )}
      {statutJuridique === 'Auto-entrepreneur' && (
        <>Micro-entrepreneur — Dispensé d&apos;immatriculation au RCS/RM (art. L. 123-1-1 C. com.). TVA non applicable, article 293 B du CGI.<br /></>
      )}
      {AVEC_CAPITAL.has(statutJuridique) && (
        <>{statutJuridique} au capital de {companyCapital || '[capital à renseigner]'} € — Immatriculée au {formaterImmatriculationRcs(companyRCS) || 'RCS [à renseigner]'}. Siège social : {companyAddress || '[adresse à renseigner]'}.<br /></>
      )}
      {/* Société portugaise vue en français : sa forme (Lda…), sans RCS français */}
      {statutPortugais(statutJuridique) && <>{mentionIdentificationBtp({ ...fiche, langue: 'fr' })}<br /></>}
    </>
  )
}

function Taxe({ ed }: Pick<Props, 'ed'>) {
  const { langueDoc, tvaEnabled, tvaNumber, totaux } = ed
  const enPortugal = langueDoc === 'pt'
  if (!tvaEnabled) {
    if (enPortugal) return <>IVA não aplicável, artigo 53.º do CIVA (regime de isenção).<br /></>
    return <>TVA non applicable, article 293 B du CGI (franchise en base de TVA).<br /></>
  }
  const auTaux = (cherche: number): boolean => !enPortugal && totaux.tvaEntries.some(([taux]) => taux === cherche)
  return (
    <>
      {tvaNumber && <>{enPortugal ? 'NIF intracomunitário' : 'N° TVA intracommunautaire'} : {tvaNumber}.<br /></>}
      {/* Taux réduit : remplace le CERFA supprimé en fév. 2025 (loi de finances 2025, art. 41) */}
      {auTaux(5.5) && (
        <>Travaux de rénovation énergétique sur un logement achevé depuis plus de 2 ans, éligibles au taux réduit de 5,5 % (art. 278-0 bis A du CGI). Attestation remplacée par la présente mention (loi de finances 2025, art. 41).<br /></>
      )}
      {auTaux(10) && (
        <>Travaux d&apos;amélioration, transformation, aménagement ou entretien sur un logement achevé depuis plus de 2 ans, éligibles au taux réduit de 10 % (art. 279-0 bis du CGI). Attestation remplacée par la présente mention (loi de finances 2025, art. 41).<br /></>
      )}
    </>
  )
}

const ASSURANCES: Readonly<Record<'pt' | 'fr', Readonly<Record<string, string>>>> = {
  pt: { rc_pro: 'RC Pro', decennale: 'Decenal', both: 'RC Pro + Decenal' },
  fr: { rc_pro: 'RC Pro', decennale: 'Décennale', both: 'RC Pro + Décennale' },
}

/** Assurance du BTP, obligatoire. */
function Assurance({ ed }: Pick<Props, 'ed'>) {
  const { langueDoc, insuranceName, insuranceNumber, insuranceType, insuranceCoverage } = ed
  if (!insuranceName || !insuranceNumber) return null
  if (langueDoc === 'pt') {
    return <>Seguro {ASSURANCES.pt[insuranceType] ?? ASSURANCES.pt.both} : {insuranceName}, apólice n° {insuranceNumber}, cobertura {insuranceCoverage || 'Portugal continental'}.<br /></>
  }
  return <>Assurance {ASSURANCES.fr[insuranceType] ?? ASSURANCES.fr.both} : {insuranceName}, contrat n° {insuranceNumber}, couverture {insuranceCoverage || 'France métropolitaine'}.<br /></>
}

function ValiditeDuDevis({ ed }: Pick<Props, 'ed'>) {
  const { langueDoc, docValidity, executionDelayDays, executionDelayType, debutChantierAffiche } = ed
  if (langueDoc === 'pt') {
    return (
      <>
        Orçamento gratuito, conforme o artigo 8.º da Lei n.º 24/96 (Defesa do Consumidor).<br />
        Este orçamento é válido por {docValidity} dias a partir da data de emissão.<br />
        {executionDelayDays > 0 && <>Prazo de execução estimado : {formatDelaiExecution(executionDelayDays, executionDelayType, 'pt')}.<br /></>}
        {debutChantierAffiche && <>Início da obra previsto em {debutChantierAffiche}.<br /></>}
        Orçamento recebido antes da execução dos trabalhos.<br /><br />
      </>
    )
  }
  return (
    <>
      Devis gratuit — Conformément à l&apos;article L. 111-1 du Code de la consommation.<br />
      Ce devis est valable {docValidity} jours à compter de sa date d&apos;émission.<br />
      {executionDelayDays > 0 && <>Délai d&apos;exécution estimé : {formatDelaiExecution(executionDelayDays, executionDelayType, 'fr')}.<br /></>}
      {debutChantierAffiche && <>Début des travaux prévu le {debutChantierAffiche}.<br /></>}
      Devis reçu avant l&apos;exécution des travaux — Arrêté du 24 janvier 2017 relatif à la publicité des prix des prestations de dépannage, réparation et entretien.<br /><br />
    </>
  )
}

function ReglementDeLaFacture({ ed }: Pick<Props, 'ed'>) {
  const { langueDoc, txDoc, paymentDelay, paymentMode, penaltyRate, recoveryFee, escompte } = ed
  if (langueDoc === 'pt') {
    return (
      <>
        Condições de pagamento : {txDoc(paymentDelay)}.<br />
        Penalidades por atraso : taxa de juro legal em vigor (Decreto-Lei n.º 62/2013).<br />
        Indemnização de cobrança : 40 € (apenas B2B, Decreto-Lei n.º 62/2013).<br />
        {escompte && <>{txDoc(escompte)}.<br /></>}
      </>
    )
  }
  return (
    <>
      Conditions de paiement : {paymentDelay}. Mode de règlement : {paymentMode}.<br />
      Pénalités de retard : {penaltyRate} (art. L. 441-10 C. com.).<br />
      Indemnité forfaitaire de recouvrement : {recoveryFee} (art. D. 441-5 C. com.).<br />
      {escompte && <>{escompte}.<br /></>}
    </>
  )
}

function Acceptation({ langueDoc }: Pick<EditeurDevisBtp, 'langueDoc'>) {
  if (langueDoc === 'pt') {
    return <>ACEITAÇÃO : O PDF gerado inclui zona de assinatura do cliente e do prestador. Assinatura eletrónica conforme eIDAS igualmente proposta no envio.<br /><br /></>
  }
  return <>ACCEPTATION : Le PDF généré inclut une zone signature client + prestataire. La mention manuscrite « Bon pour accord » est recommandée mais non obligatoire (Cass. 1re civ., 30 oct. 2008). Signature électronique conforme eIDAS également proposée à l&apos;envoi.<br /><br /></>
}

/**
 * Contrat hors établissement, client particulier, France seulement : au Portugal, ce droit ne s'applique pas à la
 * construction (DL 24/2014, art. 4.º, n.º 1, al. f).
 */
function Retractation() {
  return (
    <>
      DROIT DE RÉTRACTATION (contrat hors établissement) : Conformément à l&apos;article L. 221-18 du Code de la consommation, le client consommateur dispose d&apos;un délai de 14 jours calendaires à compter de la signature pour exercer son droit de rétractation, sans motif ni pénalité. Un formulaire-type de rétractation est joint au PDF (annexe art. R. 221-1 C. conso.).<br /><br />
      Aucun paiement ne peut être exigé avant l&apos;expiration d&apos;un délai de 7 jours à compter de la signature (art. L. 221-10 C. conso.), sauf travaux d&apos;entretien ou réparation demandés en urgence (plafond 200 € TTC pour pièces et fournitures).<br /><br />
    </>
  )
}

const RAPPEL_DES_GARANTIES_PT: Readonly<Record<DecennaleEligibility, string>> = {
  never: 'GARANTIAS : prestação de serviços fora do âmbito do art. 1225.º do Código Civil. Responsabilidade contratual de direito comum (art. 798.º) · Garantia de vícios ocultos (art. 913.º).',
  conditional: 'GARANTIAS : garantia de defeitos de construção (art. 1225.º, 5 anos) aplicável apenas em caso de execução de obra. Para prestações de manutenção : responsabilidade contratual de direito comum (art. 798.º).',
  always: 'GARANTIAS LEGAIS : garantia de defeitos de construção (5 anos, art. 1225.º do Código Civil Português). Garantia legal de conformidade (Lei n.º 24/96). Garantia de vícios ocultos (art. 913.º do Código Civil).',
}

function rappelDesGaranties({ ed, artisan }: Props): string {
  const elig = eligibilite(artisan)
  if (ed.langueDoc === 'pt') return RAPPEL_DES_GARANTIES_PT[elig]
  if (elig === 'never') {
    return "PRESTATION DE SERVICE : hors champ d'application de l'art. 1792 C. civ. (garanties réservées aux ouvrages de construction). Responsabilité contractuelle de droit commun (art. 1231-1 C. civ.) · Garantie des vices cachés (art. 1641 C. civ.) applicable aux biens fournis."
  }
  if (elig === 'conditional') {
    return "GARANTIES LÉGALES : applicables uniquement aux travaux constituant un ouvrage (art. 1792 C. civ.) — parfait achèvement (1 an, art. 1792-6), biennale (2 ans, art. 1792-3), décennale (10 ans, art. 1792). Prestations d'entretien : responsabilité contractuelle de droit commun (art. 1231-1 C. civ.)."
  }
  const suite = ed.clientType === 'particulier'
    ? 'Garantie légale de conformité (art. L. 217-3 C. conso.) et garantie des vices cachés (art. 1641 C. civ.).'
    : 'Garantie des vices cachés (art. 1641 C. civ.).'
  return `GARANTIES LÉGALES : parfait achèvement (1 an), bon fonctionnement (2 ans), décennale (10 ans) — articles 1792 et suivants du Code civil. ${suite}`
}

/** Médiateur de la consommation, ou entidade RAL au Portugal. */
function Mediation({ ed }: Pick<Props, 'ed'>) {
  const { langueDoc, mediatorName, mediatorUrl } = ed
  const adresse = mediatorUrl ? ` — ${mediatorUrl}` : ''
  if (langueDoc === 'pt') {
    return (
      <>
        Resolução alternativa de litígios (Lei n.º 144/2015) : em caso de litígio, o cliente pode recorrer gratuitamente a uma entidade de resolução alternativa de litígios.
        {mediatorName && <> Entidade RAL : {mediatorName}{adresse}.</>}
      </>
    )
  }
  return (
    <>
      Médiation de la consommation (art. L. 612-1 C. conso.) : en cas de litige, le client peut recourir gratuitement à un médiateur de la consommation.
      {mediatorName && <> Médiateur désigné : {mediatorName}{adresse}.</>}
    </>
  )
}

/** Mentions légales que le PDF porte d'office, dans l'ordre où il les imprime. */
export function MentionsLegalesBtp({ ed, artisan }: Props) {
  const { langueDoc, docType } = ed
  const devis = docType === 'devis'
  const devisFrancais = devis && langueDoc !== 'pt'
  // Un client sans numéro d'entreprise est un consommateur ; le NIF facultatif d'un particulier n'en est pas un.
  const consommateur = ed.clientSiret.trim().length === 0 || (ed.nifFacultatif && ed.clientType === 'particulier')
  return (
    <>
      <Identification ed={ed} />
      <Taxe ed={ed} />
      <Assurance ed={ed} />
      {devis && <ValiditeDuDevis ed={ed} />}
      {/* Un ancien avoir, de type « avoir », n'est ni un devis ni une facture à régler : aucune condition de paiement. */}
      {docType === 'facture' && <ReglementDeLaFacture ed={ed} />}
      {devis && <Acceptation langueDoc={langueDoc} />}
      {devisFrancais && consommateur && <Retractation />}
      {rappelDesGaranties({ ed, artisan })}<br /><br />
      {/* Obligatoire en France depuis le 01/07/2021 (loi AGEC) */}
      {devisFrancais && (
        <>DÉCHETS DE CHANTIER (Décret n°2020-1817 du 29/12/2020, loi AGEC) : une estimation des quantités de déchets générés, les modalités de tri sur chantier, les points de collecte identifiés et les coûts associés à leur gestion sont détaillés dans le descriptif des prestations ou en annexe.<br /><br /></>
      )}
      {consommateur && <Mediation ed={ed} />}
    </>
  )
}
