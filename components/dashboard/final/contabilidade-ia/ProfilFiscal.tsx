'use client'

import type { ChangeEvent, FocusEvent, ReactNode } from 'react'
import { Building2, Euro, Globe, Landmark, Lock, MapPin, Pencil, Percent, type LucideIcon } from 'lucide-react'
import type { ReglageChiffre, useSaisieDesReglages } from '@/hooks/dashboard/useSaisieDesReglages'
import { JOURS_OUVRES_PAR_MOIS, coutDuGerant } from '@/lib/btp/compta-btp'
import { paysFicheBtp, REGIMES_TVA, tauxDuType, typeDeLaFicheBtp } from '@/lib/btp/pays-societe'
import { getCompanyTypesByCountry, type Country } from '@/lib/config/companyTypes'
import { tauxIrc } from '@/lib/fiscalite-pt'
import type { BTPSettings, useBTPSettings } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import type { Artisan } from '@/lib/types'
import { Champ } from '../commun/Champ'
import { Tuile, type TeinteTuile } from '../commun/Etiquettes'
import { ABSENT, euros, INSECABLE } from '../commun/formats'
import { estManque } from '../commun/manque'
import { Lea } from './Lea'
import { nombreSur } from './lignes'
import { NonLu } from './Manques'
import { ouTiret, tauxEcrit } from './mots'
import type { Contabilidade } from './useContabilidade'

interface ProfilFiscalProps {
  donnees: Contabilidade
  artisan: Artisan
  reglages: ReturnType<typeof useBTPSettings>
  saisie: ReturnType<typeof useSaisieDesReglages>
}

/** Onglet Profil fiscal : ce que coûte le gérant, l'objectif de marge, et ce que dit la fiche de l'entreprise. */
export default function ProfilFiscal(props: Readonly<ProfilFiscalProps>) {
  const isPt = useLocale() === 'pt'
  const { donnees } = props
  const { settings, relire } = donnees
  return (
    <div className="cia-top">
      <article className="card se-form">
        <h2 className="oc-h">{isPt ? 'Remuneração do gerente' : 'Rémunération du gérant'}</h2>
        {estManque(settings)
          ? <NonLu manque={settings} relire={relire} />
          : <><Champs {...props} /><p className="cap">{isPt ? 'Cada campo é guardado ao ser alterado.' : "Chaque champ est enregistré dès qu'il est modifié."}</p></>}
        <FicheDeLEntreprise {...props} />
      </article>
      <article className="card cia-rc">
        <h2 className="oc-h">{isPt ? 'CUSTO REAL MENSAL DO GERENTE' : 'COÛT RÉEL MENSUEL DU GÉRANT'}</h2>
        {estManque(settings) ? <NonLu manque={settings} relire={relire} /> : <CoutDuGerant donnees={donnees} reglages={settings} regle={props.reglages.enregistres} />}
      </article>
    </div>
  )
}

// ── Réglages ─────────────────────────────────────────────────────────────────

/** Forme juridique de la fiche : elle fait foi. Une fiche sans langue est celle de secours, sa forme n'est pas lue. */
const formeDeLaFiche = (artisan: Artisan, pays: Country): string | undefined => (paysFicheBtp(artisan) === null ? undefined : typeDeLaFicheBtp(artisan, pays))

const nomDeLImpot = (pays: Country): string => (pays === 'PT' ? 'IRC' : 'IS')

function Champs({ donnees: { pays }, artisan, reglages: { settings, enregistres }, saisie }: Readonly<ProfilFiscalProps>) {
  const isPt = useLocale() === 'pt'
  const nonRegle = isPt ? 'não definido' : 'non réglé'
  const nonEnregistre = isPt ? 'Não guardado: verifique o valor.' : `Non enregistré${INSECABLE}: vérifiez la valeur.`
  // Avant le premier enregistrement, une liste montre qu'elle n'est pas réglée plutôt que le choix de l'application.
  const choixDe = (valeur: string): string => (enregistres ? valeur : '')
  const aChoisir = !enregistres && <option value="" disabled>{nonRegle}</option>
  const chiffre = (champ: ReglageChiffre) => ({
    type: 'number' as const, min: '0', step: 'any', value: saisie.texteDe(champ), enErreur: saisie.refuse(champ), placeholder: nonRegle, aide: saisie.refuse(champ) ? nonEnregistre : undefined,
    'aria-invalid': saisie.refuse(champ) || undefined,
    onChange: ({ target }: ChangeEvent<HTMLInputElement>) => saisie.saisir(champ, target.value, target.validity.badInput),
    onBlur: ({ target }: FocusEvent<HTMLInputElement>) => saisie.quitter(champ, target.validity.badInput),
  })
  const impot = nomDeLImpot(pays)
  const enRetroSeulement = isPt
    ? 'Só altera o cartão Margem do design Retro: o imposto deste ecrã segue a tabela do ano.'
    : "Ne change que la carte Marge du design Rétro : l'impôt de cet écran suit le barème de l'année."
  return (
    <div className="oc-g2">
      <Champ {...chiffre('salaire_patron_mensuel')} libelle={isPt ? 'Salário mensal' : 'Salaire mensuel'} icone={Euro} couleur="g" />
      <Champ
        genre="liste" value={choixDe(settings.salaire_patron_type)} libelle={isPt ? 'Tipo de salário' : 'Type de salaire'} icone={Euro} couleur="g"
        onChange={({ target }) => saisie.choisir({ salaire_patron_type: target.value === 'brut' ? 'brut' : 'net' })}
      >
        {aChoisir}
        <option value="net">{isPt ? 'Líquido' : 'Net'}</option>
        <option value="brut">{isPt ? 'Bruto' : 'Brut'}</option>
      </Champ>
      <Champ {...chiffre('taux_cotisations_patron')} libelle={isPt ? 'Contribuições patronais (%)' : 'Cotisations patronales (%)'} icone={Percent} couleur="y" />
      <Champ {...chiffre('amortissements_mensuels')} libelle={isPt ? 'Amortizações mensais' : 'Amortissements mensuels'} icone={Pencil} couleur="a" />
      <Champ {...chiffre('objectif_marge_pct')} max="100" libelle={isPt ? 'Objetivo de margem' : 'Objectif de marge'} icone={Percent} couleur="y" />
      <Champ
        genre="liste" value={choixDe(settings.regime_tva)} libelle={isPt ? 'Regime de IVA' : 'Régime de TVA'} icone={Percent} couleur="y"
        onChange={({ target }) => saisie.choisir({ regime_tva: target.value })}
      >
        {aChoisir}
        {REGIMES_TVA[pays].map(({ cle, pt, fr }) => <option key={cle} value={cle}>{isPt ? pt : fr}</option>)}
      </Champ>
      <Champ {...chiffre('taux_is')} max="100" title={enRetroSeulement} libelle={isPt ? `Taxa de ${impot} (%)` : `Taux ${impot} (%)`} icone={Landmark} couleur="g" />
      {!formeDeLaFiche(artisan, pays) && (
        <Champ
          genre="liste" value={choixDe(settings.company_type)} libelle={isPt ? 'Tipo de empresa' : "Type d'entreprise"} icone={Building2} couleur="m"
          onChange={({ target }) => saisie.choisir({ company_type: target.value, statut_juridique: target.value, ...tauxDuType(target.value, pays) })}
        >
          {aChoisir}
          {getCompanyTypesByCountry(pays).map(({ key, label_pt: pt, label_fr: fr }) => <option key={key} value={key}>{isPt ? pt : fr}</option>)}
        </Champ>
      )}
    </div>
  )
}

// ── Fiche de l'entreprise ────────────────────────────────────────────────────

const Ligne = ({ icone, teinte, nom, children }: Readonly<{ icone: LucideIcon; teinte: TeinteTuile; nom: string; children: ReactNode }>) => (
  <div><Tuile icone={icone} teinte={teinte} grande /><dt>{nom}</dt><dd>{children}</dd></div>
)

function baremeDit(pays: Country, annee: number, isPt: boolean): string {
  if (pays === 'FR') {
    return isPt
      ? `${tauxEcrit(25)} · PME: ${tauxEcrit(15)} sobre os primeiros ${euros(42500)} de lucro tributável`
      : `${tauxEcrit(25)} · PME${INSECABLE}: ${tauxEcrit(15)} sur les premiers ${euros(42500)} de bénéfice imposable`
  }
  const { reduit, general } = tauxIrc(annee)
  const [petit, plein] = [tauxEcrit(reduit * 100), tauxEcrit(general * 100)]
  return isPt ? `${plein} · PME: ${petit} sobre os primeiros ${euros(50000)} de lucro tributável` : `${plein} · PME${INSECABLE}: ${petit} sur les premiers ${euros(50000)} de bénéfice imposable`
}

function FicheDeLEntreprise({ donnees: { pays, annee }, artisan }: Readonly<ProfilFiscalProps>) {
  const isPt = useLocale() === 'pt'
  const cle = formeDeLaFiche(artisan, pays)
  const forme = getCompanyTypesByCountry(pays).find(({ key }) => key === cle)
  const numero = (pays === 'PT' ? artisan.nif || artisan.siret : artisan.siret)?.trim()
  const nomDuNumero = pays === 'PT' ? 'NIPC' : 'SIRET'
  const quel = numero ? ` · ${nomDuNumero} ${numero}` : ''
  const france = isPt ? 'França' : 'France'
  return (
    <div className="cf-lock">
      <h3><Lock className="i" aria-hidden="true" />{isPt ? 'Perfil fiscal da empresa' : "Profil fiscal de l'entreprise"}</h3>
      <p className="cap">
        {isPt ? `Vem da ficha da empresa (O meu perfil${quel}) e não se altera aqui.` : `Vient de la fiche de l'entreprise (Mon profil${quel}) et ne se modifie pas ici.`}
      </p>
      <dl className="dm-dl jn-dl">
        <Ligne icone={Globe} teinte="b" nom={isPt ? 'País' : 'Pays'}>{pays === 'PT' ? 'Portugal' : france}</Ligne>
        {forme && <Ligne icone={Building2} teinte="m" nom={isPt ? 'Tipo de empresa' : "Type d'entreprise"}>{isPt ? forme.label_pt : forme.label_fr}</Ligne>}
        <Ligne icone={Landmark} teinte="g" nom={`${nomDeLImpot(pays)} ${annee}`}>{baremeDit(pays, annee, isPt)}</Ligne>
        {pays === 'PT' && (
          <Ligne icone={MapPin} teinte="p" nom={isPt ? 'Derrama municipal' : 'Derrama municipale'}>
            {isPt ? `Até ${tauxEcrit(1.5)} do lucro tributável` : `Jusqu'à ${tauxEcrit(1.5)} du bénéfice imposable`}
          </Ligne>
        )}
      </dl>
      {pays === 'PT' && (
        <p className="cf-lea">
          <Lea />
          <span>
            <b>Léa</b>
            {isPt
              ? ` · Segurança Social de um empresário em nome individual (ENI) ou EIRL: ${tauxEcrit(25.2)} sobre o rendimento relevante. Numa Lda., os gerentes descontam pelo regime dos membros dos órgãos estatutários.`
              : ` · Sécurité sociale d'un entrepreneur individuel (ENI) ou EIRL${INSECABLE}: ${tauxEcrit(25.2)} sur le revenu de référence (rendimento relevante). Dans une Lda., les gérants cotisent au régime des membres des organes statutaires.`}
          </span>
        </p>
      )}
    </div>
  )
}

// ── Coût du gérant ───────────────────────────────────────────────────────────

const MOIS_PAR_AN = 12

type LigneDeCout = readonly [nom: string, valeur: string]

/** Du salaire réglé à ce qu'il coûte ; des tirets tant qu'il ne l'est pas. */
function coutEnLignes(cout: ReturnType<typeof coutDuGerant>, { salaire_patron_type: type, salaire_patron_mensuel: salaire }: BTPSettings, isPt: boolean): LigneDeCout[] {
  const estime = isPt ? ' (estimado)' : ' (estimé)'
  const [net, brut] = isPt ? ['Salário líquido', 'Salário bruto'] : ['Salaire net', 'Salaire brut']
  const [indique, mensuel] = isPt ? ['indicado', 'mensal'] : ['indiqué', 'mensuel']
  const nonRegle = isPt ? 'não definido' : 'non réglé'
  const cotisations = isPt ? 'Contribuições patronais' : 'Cotisations patronales'
  const [parMois, parAn] = isPt ? ['Custo mensal', 'Custo anual'] : ['Coût mensuel', 'Coût annuel']
  const [regle, calcule] = type === 'brut' ? [brut, net] : [net, brut]
  if (!cout) return [[`${regle} ${indique}`, nonRegle], ...[`${calcule} ${mensuel}`, cotisations, parMois, parAn].map((nom): LigneDeCout => [nom, ABSENT])]
  const taux = tauxEcrit(cout.charge_rate * 100)
  return [
    [`${regle} ${indique}`, euros(nombreSur(salaire))], [`${calcule} ${mensuel}`, euros(type === 'brut' ? cout.net : cout.gross) + estime],
    [`${cotisations} (${taux})`, euros(cout.charges)], [parMois, euros(cout.total_cost)], [parAn, euros(cout.total_cost * MOIS_PAR_AN)],
  ]
}

function CoutDuGerant({ donnees: { parMois }, reglages, regle }: Readonly<{ donnees: Contabilidade; reglages: BTPSettings; regle: boolean }>) {
  const isPt = useLocale() === 'pt'
  const cout = regle ? coutDuGerant(reglages, { zeroEstUnReglage: true }) : null
  const aCouvrir: readonly LigneDeCout[] = [
    [isPt ? 'Amortizações' : 'Amortissements', ouTiret(parMois, ({ amortissements }) => euros(amortissements))],
    [isPt ? 'Encargos fixos' : 'Charges fixes', ouTiret(parMois, ({ fixes }) => euros(fixes))],
    [isPt ? 'TOTAL mensal a cobrir' : 'TOTAL mensuel à couvrir', ouTiret(parMois, ({ total }) => euros(total))],
  ]
  const parJour = isPt ? `Por dia útil (${JOURS_OUVRES_PAR_MOIS} dias)` : `Par jour ouvré (${JOURS_OUVRES_PAR_MOIS} jours)`
  return (
    <div>
      <Lignes lignes={coutEnLignes(cout, reglages, isPt)} />
      <div className="oc-rv oc-fim"><span>{parJour}</span><b>{cout ? euros(cout.total_cost / JOURS_OUVRES_PAR_MOIS) : ABSENT}</b></div>
      <Lignes lignes={aCouvrir} />
      <div className="oc-rv oc-fim"><span>{parJour}</span><b>{ouTiret(parMois, (lu) => euros(lu.parJour))}</b></div>
    </div>
  )
}

const Lignes = ({ lignes }: Readonly<{ lignes: readonly LigneDeCout[] }>) => <>{lignes.map(([nom, valeur]) => <div key={nom} className="oc-rv"><span>{nom}</span><b>{valeur}</b></div>)}</>
