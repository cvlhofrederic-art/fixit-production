'use client'

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Euro, HardHat, Phone, Plus, Users } from 'lucide-react'
import { useClients, type FiltreFamille } from '@/hooks/dashboard/useClients'
import type { FicheClient, FormulaireClient } from '@/lib/base-clients'
import { caParClient, rangerParClient } from '@/lib/btp/clients'
import { somme, type FacturePainel } from '@/lib/btp/painel'
import { paysFicheBtp } from '@/lib/btp/pays-societe'
import { estDuType } from '@/lib/documents/liste-effective'
import { useTranslation } from '@/lib/i18n/context'
import { BarreOutils, Filtres, Recherche } from '../commun/BarreOutils'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { compte, euros, nombre, POINT, pourcent } from '../commun/formats'
import { Indicateur, RangeeIndicateurs, type Chiffres } from '../commun/Indicateurs'
import { donneeOuManque, estManque, indicateurAbsent } from '../commun/manque'
import { useFacturation, usePatienceEpuisee, type EntreeFacturation } from '../commun/useFacturation'
import { useObras } from '../commun/useObras'
import FenetreClient from './FenetreClient'
import FicheDuClient from './FicheDuClient'
import { attachesDe } from './historique'
import { correspond, estActif, FAMILLES, lignesDesClients, parNom, type Dossiers, type Famille, type LigneClient } from './lignes'
import ListeDesClients from './ListeDesClients'
import { saisieDeLaFiche, saisieVide } from './saisie'
import SuppressionClient from './SuppressionClient'

interface EntreeClientsFinal extends EntreeEcran, Omit<EntreeFacturation, 'artisan'> {
  /** Ouvre l'agenda sur un rendez-vous au nom du client. */
  onNewRdv: (nom: string) => void
  /** Ouvre un devis prérempli avec la fiche du client. */
  onNewDevis: (client: FicheClient) => void
}

/** Écran Base clients du design final : chaque client avec ses chantiers, ce qui lui a été facturé et sa fiche. */
export default function ClientsFinal({ artisan, droits, rubrique, aller, onNewRdv, onNewDevis, ...page }: Readonly<EntreeClientsFinal>) {
  const { t, locale } = useTranslation()
  const isPt = locale === 'pt'
  const base = useClients({ artisan, orgRole: 'pro_societe', relireAvantEcriture: true })
  const { clients, recherche, famille } = base
  const { obras, toutesLesObras, numeros, enLecture: obrasEnLecture } = useObras({ artisan, droits })
  const patienceEpuisee = usePatienceEpuisee()
  const { lues, repondu } = useFacturation({ artisan, ...page }, patienceEpuisee)
  const [ouvert, setOuvert] = useState<string>()
  const [aSupprimer, setASupprimer] = useState<LigneClient>()
  /** Saisies fermées sans enregistrer, par fiche ; la clé vide est celle d'un nouveau client. */
  const brouillons = useRef(new Map<string, FormulaireClient>())

  const documents = page.documents as FacturePainel[]
  const devis = donneeOuManque(droits.ouvre('devis'), lues, documents)
  const factures = donneeOuManque(droits.ouvre('factures'), lues, documents)
  // La copie gardée par ce navigateur peut être incomplète : elle ne prouve pas qu'un client n'a ni devis ni facture.
  const surLaCopie = page.lectureDocuments !== 'faite' && (droits.ouvre('devis') || droits.ouvre('factures'))
  const manques = [toutesLesObras, devis, factures].filter(estManque)
  /** Ce qui empêche de dire qu'un client n'a rien à son nom. */
  const doutes = surLaCopie ? ['non lue' as const, ...manques] : manques
  const dossiers = useMemo((): Dossiers => ({
    obras: rangerParClient(obras, ({ client }) => client), toutesLesObras,
    ca: estManque(factures) ? factures : caParClient(factures),
  }), [obras, toutesLesObras, factures])
  const lignes = useMemo(() => lignesDesClients(clients, dossiers, isPt, t), [clients, dossiers, isPt, t])

  const paysSociete = paysFicheBtp(artisan) ?? (isPt ? 'PT' : 'FR')
  const ouvrir = (fiche?: FicheClient) => {
    if (fiche) base.ouvrirModification(fiche)
    else base.ouvrirNouveau()
    base.setFormulaire(brouillons.current.get(fiche?.id ?? '') ?? (fiche ? saisieDeLaFiche(fiche, paysSociete, isPt, t) : saisieVide(paysSociete, t)))
  }
  const fermer = () => {
    brouillons.current.set(base.idEnModification ?? '', base.formulaire)
    base.fermerFenetre()
  }
  const enregistre = ({ id }: FicheClient) => {
    brouillons.current.delete(base.idEnModification ?? '')
    if (base.idEnModification) return
    // Un nouveau client se montre, même si la liste était filtrée.
    base.setRecherche('')
    base.setFamille('tous')
    setOuvert(id)
  }

  const modifiable = droits.modifie('clients')
  const pret = patienceEpuisee || (repondu && !base.chargement && !obrasEnLecture)
  // Sans réponse du serveur, les clients qui ont un compte manquent : tout total serait faux.
  const incomplete = base.chargement || base.echecLecture
  const enModification = lignes.find(({ id }) => id === base.idEnModification)
  const montrees = lignes.filter((ligne) => estDeLaFamille(ligne, famille) && correspond(ligne, recherche))
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Base de clientes' : 'Base clients'}
        sousTitre={isPt ? 'Donos de obra, síndicos, arquitetos' : "Maîtres d'ouvrage, syndics, architectes"}
        rubrique={rubrique} aller={aller} lectureSeule={!modifiable}
        actions={modifiable && (
          <button type="button" className="btn btn-y" onClick={() => ouvrir()}><Plus className="i" aria-hidden="true" />{isPt ? 'Novo cliente' : 'Nouveau client'}</button>
        )}
      />
      {!pret && <EnLecture />}
      {pret && lignes.length === 0 && !incomplete && (
        <EtatVide carte icone={Users} titre={t('proDash.clients.pasEncoreClients')} phrase={t('proDash.clients.clientsApparaitront')}>
          {modifiable && <button type="button" className="btn btn-y" onClick={() => ouvrir()}><Plus className="i" aria-hidden="true" />{t('proDash.clients.creerPremierClient')}</button>}
        </EtatVide>
      )}
      {pret && (lignes.length > 0 || incomplete) && (
        <>
          {lignes.length > 0 && <Indicateurs lignes={lignes} dossiers={dossiers} incomplete={incomplete} isPt={isPt} />}
          <BarreOutils>
            <Recherche
              classe="oc-q" libelle={isPt ? 'Pesquisar um cliente' : 'Rechercher un client'} invite={isPt ? 'Pesquisar…' : 'Rechercher…'}
              valeur={recherche} onChanger={base.setRecherche}
            />
            <Filtres
              libelle={isPt ? 'Filtrar clientes' : 'Filtrer les clients'} actif={famille} onChoisir={base.setFamille}
              choix={[
                { id: 'tous', libelle: isPt ? 'Todos' : 'Tous', nombre: lignes.length },
                { id: 'particuliers', libelle: 'B2C', nombre: base.nombreDeParticuliers },
                { id: 'entreprises', libelle: 'B2B', nombre: base.nombreDEntreprises },
              ]}
            />
          </BarreOutils>
          <ListeDesClients
            lignes={montrees} filtre={`${famille}|${recherche}`} baseVide={lignes.length === 0} incomplete={incomplete}
            ouvert={ouvert} basculer={(id) => setOuvert(id === ouvert ? undefined : id)}
            ficheDe={(ligne) => (
              <FicheDuClient
                ligne={ligne} paysSociete={paysSociete} numeros={numeros} manques={manques}
                documents={documents.filter((doc) => !estManque(estDuType(doc, 'devis') ? devis : factures))}
              />
            )}
            gestes={{
              devis: droits.modifie('devis') ? onNewDevis : undefined, rendezVous: droits.modifie('calendar') ? onNewRdv : undefined,
              modifier: modifiable ? ouvrir : undefined, supprimer: modifiable ? setASupprimer : undefined,
            }}
          />
        </>
      )}
      {base.fenetreOuverte && (
        <FenetreClient
          {...base} fiche={enModification?.fiche} rattachee={enModification !== undefined && attachesDe(enModification, lignes, obras, documents, doutes) === 'lié'}
          paysSociete={paysSociete} enregistre={enregistre} fermer={fermer}
        />
      )}
      {aSupprimer && (
        <SuppressionClient client={aSupprimer} attaches={attachesDe(aSupprimer, lignes, obras, documents, doutes)} supprimer={base.supprimer} fermer={() => setASupprimer(undefined)} />
      )}
    </EcranFinal>
  )
}

const estUnParticulier = ({ famille }: LigneClient): boolean => famille === 'particuliers'
const estDeLaFamille = (ligne: LigneClient, filtre: FiltreFamille): boolean => filtre === 'tous' || estUnParticulier(ligne) === (filtre === 'particuliers')

// ── Indicateurs ──────────────────────────────────────────────────────────────

interface IndicateursProps {
  lignes: readonly LigneClient[]
  dossiers: Dossiers
  incomplete: boolean
  isPt: boolean
}

function Indicateurs({ lignes, dossiers, incomplete, isPt }: Readonly<IndicateursProps>) {
  const chiffres = (calculer: (lignes: readonly LigneClient[], isPt: boolean) => Chiffres, manque?: unknown): Chiffres => {
    if (incomplete) return indicateurAbsent('non lue', isPt)
    return estManque(manque) ? indicateurAbsent(manque, isPt) : calculer(lignes, isPt)
  }
  return (
    <RangeeIndicateurs classe="rg" libelle={isPt ? 'Indicadores' : 'Indicateurs'}>
      <Indicateur icone={Users} libelle={isPt ? 'Clientes' : 'Clients'} {...chiffres(parFamille)} />
      <Indicateur icone={HardHat} ton="info" libelle={isPt ? 'Com obra' : 'Avec un chantier'} {...chiffres(avecUnChantier, dossiers.toutesLesObras)} />
      <Indicateur icone={Euro} ton="ok" libelle={isPt ? 'Faturação acumulada' : 'CA cumulé'} {...chiffres(caCumule, dossiers.ca)} />
      <Indicateur icone={Phone} libelle={isPt ? 'Fichas sem contacto' : 'Fiches sans contact'} {...chiffres(sansContact)} />
    </RangeeIndicateurs>
  )
}

/** Infobulle : « Copropriétés · 12 ». */
const bulle = (nom: string, valeur: ReactNode) => <><b>{nom}</b>{POINT}<span>{valeur}</span></>
/** Part d'un total, en %. */
const part = (partie: number, total: number): number => (partie / (total || 1)) * 100

/** Particuliers, copropriétés, institutions… : la famille la plus nombreuse d'abord. */
function parFamille(lignes: readonly LigneClient[], isPt: boolean): Chiffres {
  const particuliers = lignes.filter(estUnParticulier).length
  const professionnels = lignes.length - particuliers
  const familles = (Object.keys(FAMILLES) as Famille[])
    .map((cle) => ({ ...FAMILLES[cle], combien: lignes.filter(({ famille }) => famille === cle).length }))
    .filter(({ combien }) => combien > 0).sort((a, b) => b.combien - a.combien)
  return {
    valeur: nombre(lignes.length),
    legende: [
      compte(particuliers, isPt ? 'particular' : 'particulier', isPt ? 'particulares' : 'particuliers', isPt),
      compte(professionnels, isPt ? 'profissional' : 'professionnel', isPt ? 'profissionais' : 'professionnels', isPt),
    ].join(', '),
    graphique: { type: 'parts', elements: familles.map(({ pt, fr, part: couleur, combien }) => ({ valeur: combien, couleur, bulle: bulle(isPt ? pt : fr, nombre(combien)) })) },
  }
}

/** Clients qui ont au moins un chantier, hors chantiers annulés. */
function avecUnChantier(lignes: readonly LigneClient[], isPt: boolean): Chiffres {
  const avec = lignes.filter(({ obras }) => obras.some(estActif)).length
  const enCours = lignes.filter(({ obras }) => obras.some(({ statut }) => statut === 'En cours')).length
  return {
    valeur: nombre(avec), legende: `${nombre(enCours)} ${isPt ? 'com obra em curso' : 'avec un chantier en cours'}`,
    graphique: { type: 'graduations', pourcentage: part(avec, lignes.length), couleur: 'b', bulle: <><b>{pourcent(part(avec, lignes.length))}</b> {isPt ? 'da base' : 'de la base'}</> },
  }
}

/** Clients montrés par les barres. */
const PREMIERS = 8

/** Facturé à tous les clients de la base, hors taxe, et à chacun des premiers. */
function caCumule(lignes: readonly LigneClient[], isPt: boolean): Chiffres {
  const clients = parNom(lignes).map(({ nom, ca = 0 }) => ({ nom, ca }))
  const premiers = clients.filter(({ ca }) => ca > 0).sort((a, b) => b.ca - a.ca).slice(0, PREMIERS)
  return {
    valeur: euros(somme(clients.map(({ ca }) => ca))),
    legende: premiers.length > 0 && <><span>{isPt ? 'melhor:' : '1er :'}</span> <span>{premiers[0].nom}</span></>,
    graphique: { type: 'barres', valeurs: premiers.map(({ ca }) => ca), bulle: (i) => bulle(premiers[i].nom, euros(premiers[i].ca)) },
  }
}

/** Fiches sans téléphone ni e-mail. */
function sansContact(lignes: readonly LigneClient[], isPt: boolean): Chiffres {
  const sans = lignes.filter(({ telephone, email }) => !telephone && !email).length
  return {
    ton: sans > 0 ? 'warn' : 'ok', valeur: nombre(sans), legende: isPt ? 'telefone ou e-mail por indicar' : 'téléphone ou e-mail à compléter',
    graphique: {
      type: 'graduations', pourcentage: part(sans, lignes.length), couleur: 'a',
      bulle: <><b>{nombre(lignes.length - sans)}</b> {isPt ? 'fichas completas' : 'fiches complètes'}</>,
    },
  }
}
