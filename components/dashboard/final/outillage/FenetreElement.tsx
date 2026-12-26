'use client'

import { useState } from 'react'
import { Boxes, Contact, FileText, Flag, Hammer, Layers, MapPin, PackageMinus, Trash2, Truck, User } from 'lucide-react'
import { toast } from 'sonner'
import type { ActionsOutillage } from '@/hooks/dashboard/useOutillage'
import {
  brouillonDe, categorieChoisie, responsablesProposes, saisieDeLOutil, type BrouillonOutil, type DefautDeSaisie,
} from '@/lib/btp/outillage-ecran'
import { contenuDe, DEPOT, emplacementDuChoix, valeurChoix } from '@/lib/btp/outillage-emplacements'
import { CATEGORIES_OUTIL, ETATS_OUTIL, LIMITES_OUTIL, type EtatOutil, type OutilEcran, type TypeOutil } from '@/lib/btp/outillage-regles'
import { Champ } from '../commun/Champ'
import { Fenetre } from '../commun/Fenetre'
import { messageDuRefus, nomDeLEcran, nomDeLEtat, nomDuGroupe, type Lieux } from './lignes'
import { OptionsDuLieu } from './OptionsDuLieu'

interface FenetreElementProps {
  type: TypeOutil
  /** Élément à modifier ; absent : un nouvel élément. */
  element?: OutilEcran
  /** Saisie d'un nouvel élément, gardée par l'écran quand la fenêtre se ferme. */
  nouveau: BrouillonOutil
  setNouveau: (brouillon: BrouillonOutil) => void
  /** Le nouvel élément est enregistré : sa saisie ne sert plus. */
  ajoute: () => void
  /** Un nouvel élément passe d'outil à véhicule, ou l'inverse, par sa catégorie. */
  changerDeType: (type: TypeOutil, brouillon: BrouillonOutil) => void
  lieux: Lieux
  enregistrer: ActionsOutillage['enregistrer']
  /** Depuis la fiche d'un véhicule : le vider, ou le supprimer. */
  decharger: (viatura: OutilEcran) => void
  supprimer: (viatura: OutilEcran) => void
  fermer: () => void
}

type Modifier = (champs: Partial<BrouillonOutil>) => void
interface ChampsProps {
  brouillon: BrouillonOutil
  modifier: Modifier
  defaut?: DefautDeSaisie
  isPt: boolean
}

/** Fenêtre d'un outil ou d'un véhicule, nouveau ou à modifier. */
export default function FenetreElement({ type, element, nouveau, setNouveau, ajoute, changerDeType, lieux, enregistrer, decharger, supprimer, fermer }: Readonly<FenetreElementProps>) {
  const { isPt } = lieux
  const [modifie, setModifie] = useState(() => (element ? brouillonDe(element) : undefined))
  const [defaut, setDefaut] = useState<DefautDeSaisie>()
  const [erreur, setErreur] = useState('')
  const brouillon = modifie ?? nouveau
  const corriger = () => {
    setDefaut(undefined)
    setErreur('')
  }
  const modifier: Modifier = (champs) => {
    const suite = { ...brouillon, ...champs }
    corriger()
    if (element) setModifie(suite)
    else setNouveau(suite)
  }

  const valider = async () => {
    const saisie = saisieDeLOutil(type, !element, brouillon)
    if ('defaut' in saisie) {
      setDefaut(saisie.defaut)
      setErreur(phraseDuDefaut(saisie.defaut, isPt))
      return
    }
    const resultat = await enregistrer(element?.id ?? null, saisie.outil)
    if (!resultat) return
    if (!resultat.ok) {
      setErreur(messageDuRefus(resultat.code, isPt))
      return
    }
    toast.success(element ? modificationsGardees(isPt) : ajoutAnnonce(saisie.outil.nom, isPt))
    if (!element) ajoute()
    fermer()
  }

  const [ajouter, enregistrement] = isPt ? ['Adicionar', 'Guardar'] : ['Ajouter', 'Enregistrer']
  const titreModifier = isPt ? 'Editar' : 'Modifier'
  const champs = { brouillon, modifier, defaut, isPt }
  return (
    <Fenetre
      ecran={nomDeLEcran(isPt)} titre={element ? titreModifier : ajouter} icone={Truck} couleur="a"
      action={element ? enregistrement : ajouter} erreur={erreur} fermer={fermer} valider={valider}
    >
      <div className="dlg-fields">
        <Identite {...champs} type={type} nouveau={!element} changerDeType={(autre, suite) => { corriger(); changerDeType(autre, suite) }} />
        <LieuEtEtat {...champs} lieux={lieux} sansViaturas={type === 'vehicule'} />
        {type === 'vehicule' && <Responsable {...champs} lieux={lieux} />}
        <Champ
          libelle={isPt ? 'Notas' : 'Notes'} genre="texte" icone={FileText} couleur="a" rows={2} maxLength={LIMITES_OUTIL.notes}
          value={brouillon.notes} onChange={(e) => modifier({ notes: e.target.value })}
        />
        {type === 'vehicule' && element && (
          <GestesDuVehicule contient={contenuDe(lieux.contexte.outils, element.id).length > 0} decharger={() => decharger(element)} supprimer={() => supprimer(element)} isPt={isPt} />
        )}
      </div>
    </Fenetre>
  )
}

const ajoutAnnonce = (nom: string, isPt: boolean): string => `${nom} ${isPt ? 'adicionado' : 'ajouté'}`
const modificationsGardees = (isPt: boolean): string => (isPt ? 'Alterações guardadas' : 'Modifications enregistrées')

function phraseDuDefaut(defaut: DefautDeSaisie, isPt: boolean): string {
  switch (defaut) {
    case 'categorie': return isPt ? 'Escolha a categoria da ferramenta.' : "Choisissez la catégorie de l'outil."
    case 'nom': return isPt ? 'Indique um nome.' : 'Indiquez un nom.'
    case 'quantite': return isPt ? 'A quantidade vai de 1 a 999.' : 'La quantité va de 1 à 999.'
    case 'emplacement': return isPt ? 'Escolha a localização.' : 'Choisissez la localisation.'
  }
}

interface IdentiteProps extends ChampsProps, Pick<FenetreElementProps, 'type' | 'changerDeType'> {
  nouveau: boolean
}

function Identite(champs: Readonly<IdentiteProps>) {
  const { type, brouillon, modifier, defaut, isPt } = champs
  const vehicule = type === 'vehicule'
  const [immatriculation, reference] = isPt ? ['Matrícula', 'Referência / n.º de série'] : ['Immatriculation', 'Référence / n° de série']
  return (
    <>
      <div className="duo2">
        <Categorie {...champs} />
        <Champ
          libelle={isPt ? 'Nome' : 'Nom'} icone={Hammer} couleur="y" required autoComplete="off" maxLength={LIMITES_OUTIL.nom} enErreur={defaut === 'nom'}
          value={brouillon.nom} onChange={(e) => modifier({ nom: e.target.value })}
        />
      </div>
      <div className="duo2">
        <Champ
          libelle={vehicule ? immatriculation : reference} icone={Contact} couleur="m" autoComplete="off" maxLength={LIMITES_OUTIL.reference}
          value={brouillon.reference} onChange={(e) => modifier({ reference: e.target.value })}
        />
        {/* Un véhicule est unique : sa quantité se lit, sans se changer. */}
        <Champ
          libelle={isPt ? 'Quantidade' : 'Quantité'} icone={Boxes} couleur="a" type="number" inputMode="numeric" min={1} max={LIMITES_OUTIL.quantiteMax}
          readOnly={vehicule} enErreur={defaut === 'quantite'} value={brouillon.quantite} onChange={(e) => modifier({ quantite: e.target.value })}
        />
      </div>
    </>
  )
}

const VEHICULE: TypeOutil = 'vehicule'

/** Catégorie d'un outil. « Véhicules » fait d'un nouvel élément un véhicule ; enregistré, un élément ne change plus de type. */
function Categorie({ type, brouillon, modifier, defaut, nouveau, changerDeType, isPt }: Readonly<IdentiteProps>) {
  const vehicule = type === VEHICULE
  const choisir = (valeur: string) => {
    const suite = { ...brouillon, categorie: categorieChoisie(valeur) }
    if ((valeur === VEHICULE) === vehicule) modifier(suite)
    else if (valeur === VEHICULE) changerDeType(VEHICULE, { ...suite, quantite: '1', emplacement: horsDesVehicules(brouillon.emplacement) })
    else changerDeType('outil', suite)
  }
  return (
    <Champ
      // Un outil d'avant les catégories se modifie sans être forcé d'en choisir une.
      libelle={isPt ? 'Categoria' : 'Catégorie'} genre="liste" icone={Layers} couleur="v" required={nouveau || vehicule || brouillon.categorie !== null}
      enErreur={defaut === 'categorie'} value={vehicule ? VEHICULE : brouillon.categorie ?? ''} onChange={(e) => choisir(e.target.value)}
    >
      {!vehicule && !brouillon.categorie && <option value="" disabled>{isPt ? 'Escolher a categoria' : 'Choisir la catégorie'}</option>}
      {(nouveau || !vehicule) && CATEGORIES_OUTIL.map((categorie) => <option key={categorie} value={categorie}>{nomDuGroupe(categorie, isPt)}</option>)}
      {(nouveau || vehicule) && <option value={VEHICULE}>{nomDuGroupe('vehicule', isPt)}</option>}
    </Champ>
  )
}

/** Un véhicule ne se range pas dans un autre. */
const horsDesVehicules = (valeur: string): string => (emplacementDuChoix(valeur)?.type === 'viatura' ? valeurChoix(DEPOT) : valeur)

function LieuEtEtat({ brouillon, modifier, defaut, isPt, lieux, sansViaturas }: Readonly<ChampsProps & { lieux: Lieux; sansViaturas: boolean }>) {
  return (
    <div className="duo2">
      <Champ
        libelle={isPt ? 'Localização' : 'Localisation'} genre="liste" icone={MapPin} couleur="p" enErreur={defaut === 'emplacement'}
        value={brouillon.emplacement} onChange={(e) => modifier({ emplacement: e.target.value })}
      >
        <OptionsDuLieu lieux={lieux} valeur={brouillon.emplacement} sansViaturas={sansViaturas} />
      </Champ>
      <Champ libelle={isPt ? 'Estado' : 'Statut'} genre="liste" icone={Flag} couleur="b" value={brouillon.etat} onChange={(e) => modifier({ etat: e.target.value as EtatOutil })}>
        {ETATS_OUTIL.map((etat) => <option key={etat} value={etat}>{nomDeLEtat(etat, isPt)}</option>)}
      </Champ>
    </div>
  )
}

function Responsable({ brouillon, modifier, isPt, lieux }: Readonly<ChampsProps & { lieux: Lieux }>) {
  const { choix, horsListe } = responsablesProposes(lieux.contexte, brouillon.responsableId, isPt)
  return (
    <div className="ff-resp">
      <Champ
        libelle={isPt ? 'Responsável' : 'Responsable'} genre="liste" icone={User} couleur="v"
        value={brouillon.responsableId} onChange={(e) => modifier({ responsableId: e.target.value })}
      >
        <option value="">{isPt ? 'Sem responsável' : 'Sans responsable'}</option>
        {/* Une fiche désactivée ou supprimée reste choisie tant qu'on ne la change pas. */}
        {horsListe && <option value={brouillon.responsableId}>{isPt ? 'Colaborador já não ativo' : "Employé qui n'est plus actif"}</option>}
        {choix.map(({ id, nom }) => <option key={id} value={id}>{nom}</option>)}
      </Champ>
    </div>
  )
}

interface GestesDuVehiculeProps {
  contient: boolean
  decharger: () => void
  supprimer: () => void
  isPt: boolean
}

function GestesDuVehicule({ contient, decharger, supprimer, isPt }: Readonly<GestesDuVehiculeProps>) {
  return (
    <div className="fv-act">
      {contient && (
        <button type="button" className="btn btn-sm" onClick={decharger}><PackageMinus className="i" aria-hidden="true" />{isPt ? 'Descarregar ferramentas…' : 'Décharger des outils…'}</button>
      )}
      <button type="button" className="btn btn-sm del" onClick={supprimer}><Trash2 className="i" aria-hidden="true" />{isPt ? 'Eliminar a viatura' : 'Supprimer le véhicule'}</button>
    </div>
  )
}
