'use client'

import { useRef, useState } from 'react'
import { Building2, Layers, MapPin, Trees, Users } from 'lucide-react'
import type { EditeurDevisBtp } from '@/hooks/dashboard/devis-btp/useEditeurDevisBtp'
import { Champ } from '../../commun/Champ'
import { useCadre } from '../cadre'
import { ChampTexte } from './ChampsDuDocument'
import { useTextes } from './textes'

/** Adresse du lieu et ses précisions, dans l'ordre où elles s'écrivent. */
type Lieu = readonly [adresse: string, batiment: string, etage: string, espacesCommuns: string, exterieur: string]
const VIDE: Lieu = ['', '', '', '', '']

const lieuDe = (ed: EditeurDevisBtp): Lieu =>
  [ed.interventionAddress, ed.interventionBatiment, ed.interventionEtage, ed.interventionEspacesCommuns, ed.interventionExterieur]
const estRempli = (lieu: Lieu): boolean => lieu.some((texte) => texte.trim() !== '')

function ecrire(ed: EditeurDevisBtp, [adresse, batiment, etage, espacesCommuns, exterieur]: Lieu): void {
  ed.setInterventionAddress(adresse)
  ed.setInterventionBatiment(batiment)
  ed.setInterventionEtage(etage)
  ed.setInterventionEspacesCommuns(espacesCommuns)
  ed.setInterventionExterieur(exterieur)
}

const AUTRE = '__custom__'

/** Adresse du lieu : l'une de celles que la fiche du client garde, ou une autre à écrire. */
function AdresseDuLieu() {
  const { ed } = useCadre()
  const { isPt, tx, exemple } = useTextes()
  const { interventionAddress: adresse, setInterventionAddress: changer, selectedClientInterventionAddresses: enregistres } = ed
  const libelle = isPt ? 'Local de intervenção' : "Lieu d'intervention"
  const connu = enregistres.some(({ address }) => address === adresse)
  const valeurDuChoix = connu || adresse === '' ? adresse : AUTRE
  const saisie = <ChampTexte libelle={enregistres.length > 0 ? tx('Saisir un autre lieu…') : libelle} icone={MapPin} couleur="p" exemple={exemple('lieu')} valeur={adresse} changer={changer} />
  if (enregistres.length === 0) return saisie
  return (
    <>
      <Champ
        genre="liste" libelle={libelle} icone={MapPin} couleur="p" value={valeurDuChoix}
        onChange={({ target: { value } }) => changer(value === AUTRE ? '' : value)}
      >
        <option value="">{tx('-- Sélectionner un lieu enregistré --')}</option>
        {enregistres.map(({ id, label, address }) => <option key={id} value={address}>{[label, address].filter(Boolean).join(' · ')}</option>)}
        <option value={AUTRE}>{tx('Saisir un autre lieu…')}</option>
      </Champ>
      {(adresse === '' || !connu) && saisie}
    </>
  )
}

/** Case du lieu : cochée dès que le document en porte un. La décocher le retire du document, et le garde pour qui la recoche. */
export function useLieuDifferent() {
  const { ed } = useCadre()
  const lieu = lieuDe(ed)
  const [coche, setCoche] = useState(false)
  // Le lieu retiré n'est rendu qu'au même client : chez un autre, il serait faux.
  const retire = useRef<{ client: string; lieu: Lieu } | null>(null)
  const different = coche || estRempli(lieu)
  const changer = (oui: boolean) => {
    setCoche(oui)
    if (!oui) {
      retire.current = { client: ed.clientName, lieu }
      ecrire(ed, VIDE)
    } else if (retire.current?.client === ed.clientName) {
      ecrire(ed, retire.current.lieu)
    }
  }
  return { different, changer }
}

export function CaseDuLieu({ different, changer }: Readonly<ReturnType<typeof useLieuDifferent>>) {
  const { lecture } = useCadre()
  const { isPt } = useTextes()
  if (lecture && !different) return null
  return (
    <label className="oc-chk">
      <input type="checkbox" checked={different} onChange={(e) => changer(e.target.checked)} />{' '}
      {isPt ? 'O local de intervenção é diferente da morada do cliente' : "Le lieu d'intervention est différent de l'adresse du client"}
    </label>
  )
}

/** Lieu des travaux quand ce n'est pas l'adresse du client. */
export function ChampsDuLieu() {
  const { ed } = useCadre()
  const { isPt, tx, exempleDe } = useTextes()
  return (
    <>
      <AdresseDuLieu />
      <ChampTexte libelle={tx('Bâtiment')} icone={Building2} couleur="m" accessoire exemple={exempleDe('Ex : B')} valeur={ed.interventionBatiment} changer={ed.setInterventionBatiment} />
      <ChampTexte libelle={isPt ? 'Andar do local' : 'Étage du lieu'} icone={Layers} couleur="v" accessoire exemple={exempleDe('Ex : 6')} valeur={ed.interventionEtage} changer={ed.setInterventionEtage} />
      <ChampTexte
        libelle={tx('Espaces communs')} icone={Users} couleur="v" accessoire exemple={exempleDe("Ex : Hall, cage d'escalier")}
        valeur={ed.interventionEspacesCommuns} changer={ed.setInterventionEspacesCommuns}
      />
      <ChampTexte libelle={tx('Extérieur')} icone={Trees} couleur="g" accessoire exemple={exempleDe('Ex : Parking, jardin')} valeur={ed.interventionExterieur} changer={ed.setInterventionExterieur} />
    </>
  )
}
