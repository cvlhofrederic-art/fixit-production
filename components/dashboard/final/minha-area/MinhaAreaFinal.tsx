'use client'

import { useState } from 'react'
import { useDepotDocument, useOuvertureDocument } from '@/hooks/dashboard/useDocumentsSalarie'
import { useMesPointages, useMinhaArea } from '@/hooks/dashboard/useMinhaArea'
import { cleDate } from '@/lib/agenda/dates'
import { messageDocumentsSalaries, type EspaceSalarie } from '@/lib/btp/espace-salarie'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { COUPER } from '../commun/classes'
import { Compteur, Role } from '../commun/Etiquettes'
import { apostropheDroite } from '../commun/formats'
import { Onglets } from '../commun/Onglets'
import { CompteNonRelie, NonLu } from './Avis'
import { CATEGORIES_ENVOYEES } from './EnvoiJustificatif'
import { estRelie, personneDe, type EspaceRelie } from './fiche'
import IndicateursMinhaArea from './IndicateursMinhaArea'
import OngletContrat from './OngletContrat'
import OngletDocuments from './OngletDocuments'
import OngletDroits from './OngletDroits'
import OngletHeures from './OngletHeures'

interface EntreeMinhaArea extends EntreeEcran {
  /** Documents pas encore ouverts : la pastille du menu les compte aussi. */
  onNouveauxChange: (nouveaux: number) => void
}

type Onglet = 'documents' | 'contrat' | 'heures' | 'droits'

/** Ce qui concerne le salarié connecté, et lui seul : ses documents, son contrat, ses heures, ses droits. */
export default function MinhaAreaFinal({ aller, rubrique, onNouveauxChange }: Readonly<EntreeMinhaArea>) {
  const isPt = useLocale() === 'pt'
  const minhaArea = useMinhaArea(isPt, onNouveauxChange)
  const { espace, erreur, charger } = minhaArea
  return (
    <EcranFinal pret={espace !== null}>
      <EnTeteEcran
        titre={isPt ? 'A minha área' : 'Mon espace'} rubrique={rubrique} aller={aller}
        sousTitre={espace && <Identite espace={espace} isPt={isPt} />} classeSousTitre="ma-sub"
      />
      {erreur && <article className="card ma-c"><NonLu relire={charger} isPt={isPt}>{apostropheDroite(messageDocumentsSalaries(erreur, isPt))}</NonLu></article>}
      {!espace && !erreur && <EnLecture />}
      {espace && (estRelie(espace) ? <EspaceDuSalarie {...minhaArea} espace={espace} isPt={isPt} /> : <SansFiche {...minhaArea} espace={espace} isPt={isPt} />)}
    </EcranFinal>
  )
}

/** Sous le titre : son nom, son rôle et son métier, puis sa société. Sans fiche reliée : la société seule. */
function Identite({ espace, isPt }: Readonly<{ espace: EspaceSalarie; isPt: boolean }>) {
  const societe = espace.societe.nom && <span style={COUPER}>{espace.societe.nom}</span>
  if (!estRelie(espace)) return societe
  const { nom, type, role, metier } = personneDe(espace.fiche, isPt)
  return <>{nom && <span style={COUPER}>{nom}</span>}<Role type={type}>{role}</Role>{metier && <span style={COUPER}>{metier}</span>}{societe}</>
}

type Partie<E extends EspaceSalarie> = Omit<ReturnType<typeof useMinhaArea>, 'espace'> & { espace: E; isPt: boolean }

function EspaceDuSalarie({ espace, nouveaux, marquerOuvert, retirer, ajouter, charger, droits, isPt }: Readonly<Partie<EspaceRelie>>) {
  const [onglet, setOnglet] = useState<Onglet>('documents')
  const pointages = useMesPointages()
  const ouverture = useOuvertureDocument(isPt, marquerOuvert)
  // Ici, et non dans l'onglet : un fichier choisi attend pendant qu'on lit les autres.
  const depot = useDepotDocument({ membreId: espace.fiche.id, categories: CATEGORIES_ENVOYEES, isPt, onDepose: ajouter })
  const aujourdhui = cleDate(new Date())
  return (
    <>
      <IndicateursMinhaArea espace={espace} nouveaux={nouveaux} pointages={pointages} aujourdhui={aujourdhui} isPt={isPt} />
      <OngletsMinhaArea actif={onglet} onChoisir={setOnglet} nouveaux={nouveaux} isPt={isPt} />
      {onglet === 'documents' && <OngletDocuments espace={espace} ouverture={ouverture} salarie={{ marquerOuvert, retirer, depot }} isPt={isPt} />}
      {onglet === 'contrat' && <OngletContrat espace={espace} ouverture={ouverture} isPt={isPt} />}
      {onglet === 'heures' && <OngletHeures pointages={pointages} mois={espace.heures} aujourdhui={aujourdhui} isPt={isPt} />}
      {onglet === 'droits' && <OngletDroits droits={droits} pays={espace.societe.pays} relire={charger} isPt={isPt} />}
    </>
  )
}

/** Aucune fiche, ou deux : quoi demander à son responsable, et ce qui ne dépend pas de la fiche (documents de l'entreprise, droits). */
function SansFiche({ espace, charger, droits, isPt }: Readonly<Partie<EspaceSalarie>>) {
  const [onglet, setOnglet] = useState<Onglet>('documents')
  const ouverture = useOuvertureDocument(isPt)
  return (
    <>
      <OngletsMinhaArea actif={onglet} onChoisir={setOnglet} nouveaux={0} isPt={isPt} />
      {onglet === 'droits' ? <OngletDroits droits={droits} pays={espace.societe.pays} relire={charger} isPt={isPt} /> : <CompteNonRelie espace={espace} isPt={isPt} />}
      {onglet === 'documents' && <div className="mt"><OngletDocuments espace={espace} ouverture={ouverture} isPt={isPt} /></div>}
    </>
  )
}

interface OngletsProps {
  actif: Onglet
  onChoisir: (onglet: Onglet) => void
  nouveaux: number
  isPt: boolean
}

function OngletsMinhaArea({ actif, onChoisir, nouveaux, isPt }: Readonly<OngletsProps>) {
  const documents = isPt ? 'Documentos' : 'Documents'
  const choix = [
    { id: 'documents', libelle: nouveaux > 0 ? <>{documents}<Compteur alerte>{nouveaux}</Compteur></> : documents },
    { id: 'contrat', libelle: isPt ? 'O meu contrato' : 'Mon contrat' },
    { id: 'heures', libelle: isPt ? 'As minhas horas' : 'Mes heures' },
    { id: 'droits', libelle: isPt ? 'Os meus direitos' : 'Mes droits' },
  ] as const
  return <Onglets genre="ecran" libelle={isPt ? 'A minha área' : 'Mon espace'} choix={choix} actif={actif} onChoisir={onChoisir} />
}
