'use client'

import { useId, type FormEvent, type ReactNode } from 'react'
import { Building2, Contact, Euro, FileText, Mail, Percent, Phone, Save, ShieldCheck } from 'lucide-react'
import type { Country } from '@/lib/config/companyTypes'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { BoutonEnregistrer } from './Boutons'
import Images, { type ImagesProps } from './Images'
import { motsLegaux } from './legal'
import type { Fiche } from './useFiche'

interface ProfilProfessionnelProps extends ImagesProps {
  fiche: Fiche
  pays: Country
  /** Compte à qui sa société n'envoie que son nom et son logo (salarié de terrain). */
  enTeteSeulement: boolean
}

/** Carte « Profil professionnel » : images, coordonnées, mentions légales et assurance reprises sur les documents. */
export default function ProfilProfessionnel({ fiche, pays, enTeteSeulement, ...images }: Readonly<ProfilProfessionnelProps>) {
  const isPt = useLocale() === 'pt'
  const idTitre = useId()
  const { modifiable } = images
  const { formulaire, idFormulaire, champ, enCours, enregistrer } = fiche
  const surEnvoi = (e: FormEvent) => {
    e.preventDefault()
    // Sans bouton, un formulaire part encore par Entrée depuis son seul champ, même en lecture seule.
    if (modifiable) void enregistrer()
  }
  const nom = (
    <Champ
      {...champ('company_name')} required readOnly={!modifiable} icone={Building2} couleur="m" autoComplete="organization"
      libelle={isPt ? 'Nome completo / Empresa' : 'Nom complet / Entreprise'}
    />
  )
  return (
    <form className="card pf-card" aria-labelledby={idTitre} id={idFormulaire} noValidate ref={formulaire} onSubmit={surEnvoi}>
      <h2 className="oc-h" id={idTitre}>{isPt ? 'Perfil profissional' : 'Profil professionnel'}</h2>
      <Images {...images} />
      {enTeteSeulement ? (
        <>
          <div className="oc-g2">{nom}</div>
          <p className="cap">
            {isPt
              ? 'Os contactos, os dados legais e as definições da sua empresa não são partilhados com a sua conta.'
              : 'Les coordonnées, les mentions légales et les réglages de votre société ne sont pas transmis à votre compte.'}
          </p>
        </>
      ) : (
        <>
          <Coordonnees champ={champ} modifiable={modifiable} isPt={isPt}>{nom}</Coordonnees>
          <Mentions champ={champ} pays={pays} modifiable={modifiable} isPt={isPt} />
          <Assurance champ={champ} pays={pays} modifiable={modifiable} isPt={isPt} />
          <p className="cap">
            {isPt
              ? 'O logótipo, as menções legais, o seguro e o IBAN aparecem automaticamente nos PDF dos orçamentos e das faturas.'
              : "Le logo, les mentions légales, l'assurance et l'IBAN apparaissent automatiquement sur les PDF des devis et des factures."}
          </p>
          {modifiable && <BoutonEnregistrer icone={Save} enCours={enCours} libelle={isPt ? 'Guardar o perfil' : 'Enregistrer le profil'} />}
        </>
      )}
    </form>
  )
}

type PartieProps = Readonly<{ champ: Fiche['champ']; modifiable: boolean; isPt: boolean }>

function Coordonnees({ champ, modifiable, isPt, children }: PartieProps & Readonly<{ children: ReactNode }>) {
  return (
    <>
      <div className="oc-g2">
        {children}
        <Champ {...champ('email')} type="email" readOnly={!modifiable} icone={Mail} couleur="t" libelle={isPt ? 'Email profissional' : 'E-mail professionnel'} />
        <Champ {...champ('phone')} type="tel" readOnly={!modifiable} icone={Phone} couleur="t" libelle={isPt ? 'Telefone' : 'Téléphone'} />
      </div>
      <Champ
        genre="texte" rows={3} {...champ('bio')} readOnly={!modifiable} icone={FileText} couleur="a" libelle={isPt ? 'Descrição / Bio' : 'Description / Bio'}
        placeholder={isPt ? 'Descreva a sua atividade…' : 'Décrivez votre activité…'}
      />
    </>
  )
}

function Mentions({ champ, pays, modifiable, isPt }: PartieProps & Readonly<{ pays: Country }>) {
  const mots = motsLegaux(pays, isPt)
  return (
    <>
      <h3 className="oc-h3">{mots.titre}</h3>
      <div className="oc-g2">
        <Champ {...champ('rcs_number')} readOnly={!modifiable} icone={Contact} couleur="m" libelle={mots.registre} placeholder={mots.exempleRegistre} />
        <Champ {...champ('ape_code')} readOnly={!modifiable} icone={Contact} couleur="m" libelle={mots.activite} placeholder={mots.exempleActivite} />
        {/* Texte, comme sur les documents : « 5 000 » s'y imprime tel qu'il est écrit. */}
        <Champ {...champ('share_capital')} inputMode="decimal" readOnly={!modifiable} icone={Euro} couleur="g" libelle="Capital social (€)" />
        <Champ
          {...champ('tva_intra')} readOnly={!modifiable} icone={Percent} couleur="y" placeholder={mots.exempleTva}
          libelle={isPt ? 'N.º de IVA intracomunitário' : 'N° de TVA intracommunautaire'}
        />
      </div>
    </>
  )
}

const TYPES_D_ASSURANCE = [
  { valeur: '', fr: 'Non indiqué', pt: 'Não indicado' },
  { valeur: 'rc_pro', fr: 'RC professionnelle', pt: 'RC profissional' },
  { valeur: 'decennale', fr: 'Décennale', pt: 'Decenal' },
  { valeur: 'both', fr: 'RC professionnelle et décennale', pt: 'RC profissional e decenal' },
] as const

function Assurance({ champ, pays, modifiable, isPt }: PartieProps & Readonly<{ pays: Country }>) {
  const mots = motsLegaux(pays, isPt)
  const type = champ('insurance_type')
  const connu = TYPES_D_ASSURANCE.some(({ valeur }) => valeur === type.value)
  return (
    <>
      <h3 className="oc-h3">{mots.titreAssurance}</h3>
      <div className="oc-g2">
        <Champ genre="liste" {...type} disabled={!modifiable} icone={ShieldCheck} couleur="t" libelle={isPt ? 'Tipo de seguro' : "Type d'assurance"}>
          {TYPES_D_ASSURANCE.map(({ valeur, fr, pt }) => <option key={valeur} value={valeur}>{isPt ? pt : fr}</option>)}
          {!connu && <option value={type.value}>{type.value}</option>}
        </Champ>
        <Champ {...champ('insurance_name')} readOnly={!modifiable} icone={ShieldCheck} couleur="t" libelle={isPt ? 'Nome da seguradora' : "Nom de l'assureur"} placeholder={mots.exempleAssureur} />
        <Champ {...champ('insurance_number')} readOnly={!modifiable} icone={ShieldCheck} couleur="t" libelle={isPt ? 'N.º da apólice' : 'N° de police'} placeholder={isPt ? 'Ex.: RC-2024-123456' : 'Ex : RC-2024-123456'} />
        <Champ {...champ('insurance_coverage')} readOnly={!modifiable} icone={ShieldCheck} couleur="t" libelle={isPt ? 'Cobertura geográfica' : 'Couverture géographique'} placeholder={mots.exempleCouverture} />
        <Champ {...champ('mediator_name')} readOnly={!modifiable} icone={ShieldCheck} couleur="t" libelle={mots.mediateur} placeholder={mots.exempleMediateur} />
        <Champ {...champ('mediator_url')} type="url" readOnly={!modifiable} icone={ShieldCheck} couleur="t" libelle={mots.siteMediateur} placeholder="https://" />
      </div>
      {/* Pour une société portugaise, la phrase sous la carte le dit déjà. */}
      {pays === 'FR' && <p className="cap">{mots.assurance}</p>}
    </>
  )
}
