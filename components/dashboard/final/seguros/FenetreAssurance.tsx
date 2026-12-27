'use client'

import { useState } from 'react'
import { CalendarDays, Euro, FileText, ShieldCheck, Truck } from 'lucide-react'
import type { ActionsSeguros } from '@/hooks/dashboard/useSegurosEcran'
import { AUTRE_VIATURA, brouillonDe, versSaisie, viaturasProposees, type BrouillonSeguro, type RefusBrouillon } from '@/lib/btp/seguros-ecran'
import { LIMITES_SEGURO, PERIODICITES, TYPES_SEGURO, type CategorieSeguro, type Periodicite, type SeguroEcran } from '@/lib/btp/seguros-regles'
import type { Country } from '@/lib/config/companyTypes'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { ChampPrime } from './ChampPrime'
import { ContexteDeLaPolice } from './ContexteDeLaPolice'
import { cibleDe, nomDeLaViatura, nomDeLEcran, nomDuType, PAIEMENTS, phraseDeLaFaute, primeProposee, type Noms } from './textes'
import { useSuiteDeLEnvoi } from './useSuiteDeLEnvoi'

/** Champs déjà changés dans une fenêtre fermée sans enregistrer. */
export type SaisieGardee = Partial<BrouillonSeguro>

interface FenetreAssuranceProps {
  categorie: CategorieSeguro
  /** Assurance à modifier ; absente : une nouvelle. */
  seguro?: SeguroEcran
  /** Véhicule de la carte d'où l'on ajoute. */
  viaturaId?: string
  saisie: SaisieGardee
  changer: (champs: SaisieGardee) => void
  noms: Noms
  /** Pays de la société : les exemples donnés dans les champs. */
  pays: Country
  enregistrer: ActionsSeguros['enregistrer']
  /** L'assurance est enregistrée, ou n'existe plus : ce qui a été saisi ne sert plus. */
  fini: () => void
  fermer: () => void
}

const estEnErreur = (faute: RefusBrouillon | undefined, ...fautes: RefusBrouillon[]): boolean => faute !== undefined && fautes.includes(faute)

/** Fenêtre d'une assurance, nouvelle ou à modifier. */
export default function FenetreAssurance({ categorie, seguro, viaturaId, saisie, changer, noms, pays, enregistrer, fini, fermer }: Readonly<FenetreAssuranceProps>) {
  const { isPt } = noms
  const [faute, setFaute] = useState<RefusBrouillon>()
  const { refus, effacerLeRefus, conclure } = useSuiteDeLEnvoi(fini, isPt)
  const brouillon = { ...brouillonDe(categorie, seguro ?? null, viaturaId), prime: primeProposee(seguro?.prime ?? null), ...saisie }
  const modifier = (champs: SaisieGardee) => {
    setFaute(undefined)
    effacerLeRefus()
    changer(champs)
  }

  const valider = async () => {
    const lue = versSaisie(categorie, brouillon)
    if ('refus' in lue) {
      setFaute(lue.refus)
      return
    }
    conclure(await enregistrer(seguro?.id, lue.saisie), annonce(seguro !== undefined, isPt))
  }

  const vehicule = categorie === 'vehicule'
  // La carte d'où l'on vient a déjà dit le véhicule : le changer reste possible, plus bas.
  const viaturaDejaDite = seguro !== undefined || viaturaId !== undefined
  const champs = { brouillon, modifier, faute, isPt }
  const choixDeLaViatura = vehicule && <ChoixDeLaViatura {...champs} noms={noms} citee={seguro?.viaturaId} pays={pays} />
  const [ajouter, titreAjouter, modification] = isPt ? ['Adicionar', 'Adicionar seguro', 'Editar seguro'] : ['Ajouter', 'Ajouter une assurance', "Modifier l'assurance"]
  const enregistrement = isPt ? 'Guardar' : 'Enregistrer'
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={seguro ? modification : titreAjouter} icone={ShieldCheck} couleur="t" avecAnnuler action={seguro ? enregistrement : ajouter}
      erreur={faute ? phraseDeLaFaute(faute, isPt) : refus} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        {(!vehicule || viaturaDejaDite) && <ContexteDeLaPolice vehicule={vehicule} titre={cibleChoisie(categorie, brouillon, noms)} />}
        {!viaturaDejaDite && choixDeLaViatura}
        <Contrat {...champs} categorie={categorie} pays={pays} />
        <Periode {...champs} />
        <Paiement {...champs} />
        {viaturaDejaDite && choixDeLaViatura}
        {!vehicule && (
          <Champ
            libelle={isPt ? 'O que está seguro' : 'Ce qui est assuré'} icone={ShieldCheck} couleur="t" autoComplete="off" maxLength={LIMITES_SEGURO.objet}
            placeholder={isPt ? 'Ex.: armazém, máquina' : 'Ex. : dépôt, machine'} value={brouillon.objet} onChange={(e) => modifier({ objet: e.target.value })}
          />
        )}
        <Champ
          libelle={isPt ? 'Notas' : 'Notes'} genre="texte" icone={FileText} couleur="a" rows={2} maxLength={LIMITES_SEGURO.notes}
          value={brouillon.notes} onChange={(e) => modifier({ notes: e.target.value })}
        />
      </div>
    </Fenetre>
  )
}

function annonce(modifiee: boolean, isPt: boolean): string {
  if (modifiee) return isPt ? 'Seguro guardado' : 'Assurance enregistrée'
  return isPt ? 'Seguro adicionado' : 'Assurance ajoutée'
}

/** Ce que la saisie assure pour l'instant : le véhicule choisi change ce titre. */
const cibleChoisie = (categorie: CategorieSeguro, { viatura, objet }: BrouillonSeguro, noms: Noms): string =>
  cibleDe({ categorie, viaturaId: viatura === AUTRE_VIATURA ? null : viatura || null, objet: categorie === 'vehicule' ? objet.trim() || null : null }, noms)

interface ChampsProps {
  brouillon: BrouillonSeguro
  modifier: (champs: SaisieGardee) => void
  faute?: RefusBrouillon
  isPt: boolean
}

function ChoixDeLaViatura({ brouillon: { viatura, objet }, modifier, faute, noms, citee, pays, isPt }: Readonly<ChampsProps & { noms: Noms; citee?: string | null; pays: Country }>) {
  const proposees = viaturasProposees(noms.viaturas, citee)
  const horsListe = viatura !== '' && viatura !== AUTRE_VIATURA && !proposees.some(({ id }) => id === viatura)
  const autre = viatura === AUTRE_VIATURA
  const exemple = pays === 'PT' ? 'Renault Kangoo AA-00-BB' : 'Renault Kangoo AA-000-BB'
  return (
    <>
      <Champ
        libelle={isPt ? 'Viatura' : 'Véhicule'} genre="liste" icone={Truck} couleur="b" required enErreur={!autre && estEnErreur(faute, 'viatura')}
        value={viatura} onChange={(e) => modifier({ viatura: e.target.value })}
      >
        {!viatura && <option value="" disabled>{isPt ? 'Escolher a viatura' : 'Choisir le véhicule'}</option>}
        {/* Répertoire illisible : sans cette option, la liste montrerait un autre véhicule que le sien. */}
        {horsListe && <option value={viatura}>{isPt ? 'Viatura registada (nome indisponível)' : 'Véhicule enregistré (nom indisponible)'}</option>}
        {proposees.map((proposee) => <option key={proposee.id} value={proposee.id}>{nomDeLaViatura(proposee, isPt)}</option>)}
        <option value={AUTRE_VIATURA}>{isPt ? 'Outra viatura (fora do inventário)' : 'Autre véhicule (hors répertoire)'}</option>
      </Champ>
      {autre && (
        <Champ
          libelle={isPt ? 'Modelo e matrícula' : 'Modèle et immatriculation'} icone={Truck} couleur="b" required autoComplete="off" maxLength={LIMITES_SEGURO.objet}
          enErreur={estEnErreur(faute, 'viatura')} placeholder={isPt ? `Ex.: ${exemple}` : `Ex. : ${exemple}`} value={objet} onChange={(e) => modifier({ objet: e.target.value })}
        />
      )}
    </>
  )
}

function Contrat({ brouillon, modifier, faute, categorie, pays, isPt }: Readonly<ChampsProps & { categorie: CategorieSeguro; pays: Country }>) {
  const types: readonly string[] = TYPES_SEGURO[categorie]
  // Un type que cette version ne connaît pas reste choisi tant qu'on ne le change pas.
  const choix = types.includes(brouillon.typeAssurance) ? types : [brouillon.typeAssurance, ...types]
  const exemple = pays === 'PT' ? 'Fidelidade' : 'AXA'
  return (
    <>
      <div className="duo2">
        <Champ
          libelle={isPt ? 'Tipo de seguro' : "Type d'assurance"} genre="liste" icone={ShieldCheck} couleur="t" required
          value={brouillon.typeAssurance} onChange={(e) => modifier({ typeAssurance: e.target.value })}
        >
          {choix.map((type) => <option key={type} value={type}>{nomDuType(type, isPt)}</option>)}
        </Champ>
        <Champ
          libelle={isPt ? 'Seguradora' : 'Assureur'} icone={ShieldCheck} couleur="t" required autoComplete="off" maxLength={LIMITES_SEGURO.assureur}
          enErreur={estEnErreur(faute, 'assureur')} placeholder={isPt ? `Ex.: ${exemple}` : `Ex. : ${exemple}`} value={brouillon.assureur} onChange={(e) => modifier({ assureur: e.target.value })}
        />
      </div>
      <div className="duo2">
        <Champ
          libelle={isPt ? 'N.º de apólice' : 'N° de police'} icone={ShieldCheck} couleur="t" autoComplete="off" maxLength={LIMITES_SEGURO.numeroPolice}
          value={brouillon.numeroPolice} onChange={(e) => modifier({ numeroPolice: e.target.value })}
        />
        <Champ
          libelle={isPt ? 'Mediador' : 'Courtier'} icone={ShieldCheck} couleur="t" autoComplete="off" maxLength={LIMITES_SEGURO.intermediaire}
          value={brouillon.intermediaire} onChange={(e) => modifier({ intermediaire: e.target.value })}
        />
      </div>
    </>
  )
}

const Periode = ({ brouillon, modifier, faute, isPt }: Readonly<ChampsProps>) => (
  <div className="duo2">
    <Champ
      libelle={isPt ? 'Data de início' : 'Date de début'} type="date" icone={CalendarDays} couleur="b"
      value={brouillon.dateDebut} onChange={(e) => modifier({ dateDebut: e.target.value })}
    />
    <Champ
      libelle={isPt ? 'Data de renovação' : 'Date de renouvellement'} type="date" icone={CalendarDays} couleur="b" required enErreur={estEnErreur(faute, 'echeance', 'dates')}
      value={brouillon.echeance} onChange={(e) => modifier({ echeance: e.target.value })}
    />
  </div>
)

const MODES_DE_PAIEMENT = Object.keys(PERIODICITES) as Periodicite[]
const avecMajuscule = (mot: string): string => mot.charAt(0).toUpperCase() + mot.slice(1)

const Paiement = ({ brouillon, modifier, faute, isPt }: Readonly<ChampsProps>) => (
  <ChampPrime valeur={brouillon.prime} changer={(prime) => modifier({ prime })} enErreur={estEnErreur(faute, 'prime')} isPt={isPt}>
    <Champ
      libelle={isPt ? 'Pagamento do prémio' : 'Paiement de la prime'} genre="liste" icone={Euro} couleur="g"
      value={brouillon.periodicite} onChange={(e) => modifier({ periodicite: e.target.value as Periodicite })}
    >
      {MODES_DE_PAIEMENT.map((mode) => <option key={mode} value={mode}>{avecMajuscule(isPt ? PAIEMENTS[mode].pt : PAIEMENTS[mode].fr)}</option>)}
    </Champ>
  </ChampPrime>
)
