'use client'

import { Building2, Contact, Euro, FileText, Flag, Layers, Lock, Mail, MapPin, Percent, Phone, type LucideIcon } from 'lucide-react'
import { statutAvecCapitalSocial } from '@/lib/statut-juridique-btp'
import { REGIME_ERROR_MESSAGES } from '@/lib/tva-calculator'
import { Champ } from '../../commun/Champ'
import type { TeinteTuile } from '../../commun/Etiquettes'
import { POINT } from '../../commun/formats'
import { inviteDuChamp, useCadre } from '../cadre'
import { Section } from '../Section'
import { ChampTexte } from './ChampsDuDocument'
import { AUTOLIQUIDATION, CONDITIONS_DE_L_AUTOLIQUIDATION, numeroLisible, SOUS_TRAITANCE, STATUT_VERROUILLE, useTextes, VERROUILLES } from './textes'

/** Donnée de l'inscription : elle se lit, avec son cadenas. */
function ChampVerrouille({ libelle, valeur, icone, couleur, title }: Readonly<{ libelle: string; valeur: string; icone: LucideIcon; couleur: TeinteTuile; title: string }>) {
  const { lecture } = useCadre()
  const { isPt } = useTextes()
  return (
    <Champ
      libelle={<>{libelle} <Lock className="i" aria-hidden="true" /></>} icone={icone} couleur={couleur} readOnly title={title} value={valeur}
      placeholder={inviteDuChamp(lecture, isPt)}
    />
  )
}

type Regime = ReturnType<typeof useCadre>['ed']['regimeTva']

/** Nom du régime ; la franchise ne se choisit pas ici, mais un document enregistré peut la porter. */
function nomDuRegime(regime: Regime, isPt: boolean): string {
  const noms: Readonly<Record<Regime, readonly [pt: string, fr: string]>> = {
    classique: ['IVA normal', 'TVA normale'],
    autoliquidation_btp: ['Autoliquidação (construção)', 'Autoliquidation (construction)'],
    franchise_293b: ['Isenção', 'Franchise de TVA'],
  }
  return noms[regime][isPt ? 0 : 1]
}

/** Conditions, oublis et références d'un document en autoliquidation. */
function Autoliquidation() {
  const { ed, lecture } = useCadre()
  const { tx, droit, exempleDe } = useTextes()
  return (
    <>
      {!lecture && (
        <p className="cap ft-sub">
          <b>{tx('Mode autoliquidation activé.')}</b> {droit(AUTOLIQUIDATION)}<br />
          <b>{tx('Conditions :')}</b> {droit(CONDITIONS_DE_L_AUTOLIQUIDATION)}
        </p>
      )}
      <div className="oc-g2 ft-sub">
        <ChampTexte
          libelle={tx('Référence marché principal')} icone={FileText} couleur="a" accessoire exemple={exempleDe('Ex : Marché 2025-DRAC-007 / Contrat n°...')}
          valeur={ed.marchePrincipalRef} changer={ed.setMarchePrincipalRef}
        />
        <ChampTexte
          libelle={tx("Maître d'ouvrage final (nom + adresse)")} icone={Building2} couleur="m" accessoire exemple={exempleDe('Ex : Mairie de Marseille, 13002')}
          valeur={ed.maitreOuvrageFinal} changer={ed.setMaitreOuvrageFinal}
        />
      </div>
      {!lecture && <p className="cap"><b>{tx('Cadre de sous-traitance')} {tx('(facultatif, recommandé)')}</b> {droit(SOUS_TRAITANCE)}</p>}
    </>
  )
}

/** Régime de TVA du document, et ce qu'il entraîne. */
function RegimeDuDocument() {
  const { ed, lecture } = useCadre()
  const { isPt, tx } = useTextes()
  const regimes: Regime[] = ['classique', 'autoliquidation_btp']
  if (!regimes.includes(ed.regimeTva)) regimes.push(ed.regimeTva)
  return (
    <>
      <Champ
        genre="liste" libelle={isPt ? 'Regime de IVA do documento' : 'Régime de TVA du document'} icone={Percent} couleur="y" value={ed.regimeTva}
        onChange={({ target: { value } }) => {
          const choisi = regimes.find((regime) => regime === value)
          if (choisi) ed.setRegimeTva(choisi)
        }}
      >
        {regimes.map((regime) => <option key={regime} value={regime}>{nomDuRegime(regime, isPt)}</option>)}
      </Champ>
      {!lecture && ed.regimeValidationErrors.length > 0 && (
        <p className="cap bad" role="alert">
          {ed.regimeValidationErrors.map((erreur) => <span key={erreur}>• {tx(REGIME_ERROR_MESSAGES[erreur])}<br /></span>)}
        </p>
      )}
      {ed.autoliquidationBTP && <Autoliquidation />}
    </>
  )
}

/** Mentions de la société sur le document : elles se corrigent ici, pour ce document seulement. */
function MentionsDeLaSociete() {
  const { ed } = useCadre()
  const { tx, droit, exemple, enPortugal, isPt } = useTextes()
  const aCapital = statutAvecCapitalSocial(ed.statutJuridique)
  const formesACapital = enPortugal && !isPt ? '(Lda, SA)' : tx('(SARL/SAS/SA)')
  const registre = enPortugal && !isPt ? 'Registre du commerce / Alvará' : tx('RCS / RM')
  const activite = enPortugal && !isPt ? 'Code CAE' : tx('Code APE / NAF')
  return (
    <div className="oc-g2 ft-sub">
      <ChampVerrouille libelle={tx('Statut juridique')} valeur={ed.statutJuridique} icone={Flag} couleur="b" title={droit(STATUT_VERROUILLE)} />
      <ChampTexte libelle={tx('Adresse siège social')} requis icone={MapPin} couleur="p" exemple={tx('Adresse complète')} valeur={ed.companyAddress} changer={ed.setCompanyAddress} />
      <ChampTexte libelle={registre} requis icone={Contact} couleur="m" exemple={exemple('registre')} valeur={ed.companyRCS} changer={ed.setCompanyRCS} />
      <ChampTexte libelle={tx('N° TVA intracommunautaire')} icone={Contact} couleur="m" exemple={exemple('taxe')} valeur={ed.tvaNumber} changer={ed.setTvaNumber} />
      <ChampTexte libelle={tx('Téléphone')} requis icone={Phone} couleur="t" valeur={ed.companyPhone} changer={ed.setCompanyPhone} />
      <ChampTexte libelle={tx('Email')} requis nature="email" icone={Mail} couleur="t" valeur={ed.companyEmail} changer={ed.setCompanyEmail} />
      <ChampTexte libelle={activite} icone={Layers} couleur="v" exemple={exemple('activite')} valeur={ed.companyAPE} changer={ed.setCompanyAPE} />
      <ChampTexte
        libelle={aCapital ? tx('Capital social') : `${tx('Capital social')} ${formesACapital}`}
        requis={aCapital} icone={Euro} couleur="g" exemple={exemple('capital')} valeur={ed.companyCapital} changer={ed.setCompanyCapital}
      />
    </div>
  )
}

/** Société qui émet le document : son identité verrouillée, le régime de TVA, puis ses mentions. */
export function Entreprise() {
  const { ed, lecture } = useCadre()
  const { isPt, tx, droit, numeroFiscal } = useTextes()
  const numero = numeroLisible(ed.companySiret)
  const verrou = droit(VERROUILLES)
  return (
    <Section
      cle="entreprise" titre={isPt ? 'INFORMAÇÕES DA EMPRESA' : "INFORMATIONS DE L'ENTREPRISE"}
      resume={<>{[ed.companyName, numero, nomDuRegime(ed.regimeTva, isPt)].filter(Boolean).join(POINT)}</>}
    >
      <div className="oc-g2">
        <ChampVerrouille libelle={isPt ? 'Designação' : 'Désignation'} valeur={ed.companyName} icone={Building2} couleur="m" title={verrou} />
        <ChampVerrouille libelle={numeroFiscal} valeur={numero} icone={Contact} couleur="m" title={verrou} />
      </div>
      <p className="cap">{isPt ? 'Dados de «O meu perfil».' : 'Données de « Mon profil ».'}</p>
      <RegimeDuDocument />
      <MentionsDeLaSociete />
      {!lecture && (
        <p className="cap ft-sub">
          <b>{tx('Données non vérifiées')}</b> {tx("— Les informations entreprise n'ont pas pu être confirmées via le registre officiel. Remplissez manuellement.")}
        </p>
      )}
    </Section>
  )
}
