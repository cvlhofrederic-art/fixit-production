'use client'

import { useMemo, useState } from 'react'
import { CloudSun, FileText, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import { useMeteoObras } from '@/hooks/dashboard/useMeteoObras'
import { cleDate, dateDeCle } from '@/lib/agenda/dates'
import { SEUILS_ALERTE_METEO } from '@/lib/btp/alerte-meteo'
import { parDebut, prochainsJours } from '@/lib/btp/meteo-obras'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { estSousCompteSociete } from '@/lib/documents/identite-documents'
import { useLocale } from '@/lib/i18n/context'
import { decrireChantier } from '../commun/chantier'
import { EcranFinal, EnLecture, EnTeteEcran, LienEcran, type Aller, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { rendreLeFocus } from '../commun/focus'
import { compte, INSECABLE } from '../commun/formats'
import { phraseDuManque } from '../commun/manque'
import { usePatienceEpuisee } from '../commun/useFacturation'
import { useObras, type Obra } from '../commun/useObras'
import { heureDeLecture, type Suivi } from './alertes'
import { CarteMeteo } from './CarteMeteo'
import ImportDevis from './ImportDevis'
import { IndicateursMeteo } from './IndicateursMeteo'

/** Écran Météo du design final : ce que le temps des cinq prochains jours change sur chaque chantier. */
export default function MeteoFinal({ artisan, droits, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const { obras, numeros, listeRecue, enLecture, relire } = useObras({ artisan, droits })
  const pays = paysDeLaSociete(artisan, isPt)
  const maintenant = new Date()
  const chantiers = useChantiersSuivis(obras, numeros, pays, cleDate(maintenant))
  // L'import est la seule chose qui s'écrit ici, et sur l'appareil : sans les devis, l'écran se consulte.
  const importDevis = droits.ouvre('devis')
  const gestionnaire = droits.modifie('chantiers')
  const meteo = useMeteoObras({
    chantiers, chantiersEnLecture: enLecture, compte: artisan.user_id || artisan.id, ficheId: artisan.id, pays, isPt,
    importDevis, devisParLeServeur: estSousCompteSociete(artisan), continu: true,
  })
  const [importOuvert, setImportOuvert] = useState(false)
  const [devisChoisi, setDevisChoisi] = useState<string>()

  const suivre = (lieu: Suivi['lieu']): Suivi => {
    const carte = meteo.carteDe(lieu)
    const jours = carte ? prochainsJours(carte, maintenant) : []
    const raison = meteo.echecDe(lieu)?.raison
    return jours.length > 0 ? { lieu, jours, raison, lueA: carte?.lueA } : { lieu, raison: raison ?? (carte && 'à relire') }
  }
  const suivis = meteo.suivis.map(suivre)
  const lieuxSuivis = meteo.cartesLieux.map(suivre)
  // Les adresses à chercher partent une par seconde : l'écran n'attend que les chantiers déjà localisés.
  const premieresLues = !meteo.enAttente || meteo.cartes.length > 0 || meteo.echecs.size > 0
  const pret = useUneFoisVrai(usePatienceEpuisee() || (!enLecture && premieresLues))

  const actualiser = async () => {
    if (meteo.enChargement) return
    const lues = await meteo.actualiser()
    if (lues !== undefined) annoncer(lues, meteo.elements.length, isPt)
  }
  const retirer = (devisId: string) => {
    meteo.retirer(devisId)
    toast.success(isPt ? 'Local retirado' : 'Adresse retirée')
    rendreLeFocus(null)
  }
  return (
    <EcranFinal pret={pret}>
      <EnTeteEcran
        titre={isPt ? 'Meteorologia das obras' : 'Météo des chantiers'}
        sousTitre={isPt ? 'Previsões automáticas por obra · dados Open-Meteo' : 'Prévisions automatiques par chantier · données Open-Meteo'}
        rubrique={rubrique} aller={aller} lectureSeule={!importDevis}
        actions={
          <>
            {importDevis && (
              <button type="button" className="btn" onClick={() => { meteo.lireDevis(); setImportOuvert(true) }}>
                <FileText className="i" aria-hidden="true" />{isPt ? 'Importar morada de um orçamento' : "Importer l'adresse d'un devis"}
              </button>
            )}
            {/* aria-disabled : `disabled` ferait perdre sa place au clavier le temps du chargement. */}
            <button type="button" className="btn btn-y" disabled={meteo.elements.length === 0} aria-disabled={meteo.enChargement} onClick={() => { void actualiser() }}>
              <RefreshCw className="i" aria-hidden="true" />{libelleActualiser(meteo.enChargement, isPt)}
            </button>
          </>
        }
      />
      {!pret && <EnLecture />}
      {pret && (
        <>
          <IndicateursMeteo chantiers={suivis} liste={listeRecue} />
          {suivis.length > 0 && (
            <div className="mt-g mt">
              {suivis.map((suivi) => <CarteMeteo key={suivi.lieu.id} suivi={suivi} pays={pays} maintenant={maintenant} corrigeable={gestionnaire} />)}
            </div>
          )}
          {listeRecue === 'non lue' && <ListeNonLue relire={() => { void relire() }} isPt={isPt} />}
          {listeRecue === 'incomplète' && <p className="vazio">{phraseDuManque('incomplète', isPt)}</p>}
          {listeRecue === true && meteo.actifs.length === 0 && <div className="mt-g mt"><p className="vazio">{aucunChantier(gestionnaire, isPt)}</p></div>}
          {meteo.sansLieu.length > 0 && <SansVille noms={meteo.sansLieu.map(({ numero, titre }) => numero ?? titre)} aller={gestionnaire ? aller : undefined} isPt={isPt} />}
          {importDevis && (
            <>
              <h2 className="sec-t">{isPt ? 'Locais de intervenção dos orçamentos' : "Lieux d'intervention des devis"}</h2>
              <div className="mt-g">
                {meteo.lieux.map(({ devisId }, i) => (
                  <CarteMeteo key={devisId} suivi={lieuxSuivis[i]} pays={pays} maintenant={maintenant} corrigeable retirer={() => retirer(devisId)} />
                ))}
                {meteo.lieux.length === 0 && (
                  <p className="vazio">
                    {isPt ? 'Nenhum local importado. Use «Importar morada de um orçamento».' : "Aucune adresse importée. Utilisez « Importer l'adresse d'un devis »."}
                  </p>
                )}
              </div>
            </>
          )}
          <p className="cap mt-foot">{piedDePage(heureDesPrevisions([...suivis, ...lieuxSuivis], maintenant), isPt)}</p>
        </>
      )}
      {importOuvert && (
        <ImportDevis
          devis={meteo.devis} enErreur={meteo.erreurDevis} lieux={meteo.lieux} choisi={devisChoisi} choisir={setDevisChoisi}
          importer={(devis) => { meteo.importer(devis); setDevisChoisi(undefined) }} fermer={() => setImportOuvert(false)}
        />
      )}
    </EcranFinal>
  )
}

/** Chantiers prêts pour la météo, du premier commencé au dernier ; ceux qui sont clos s'écartent ensuite. */
function useChantiersSuivis(obras: readonly Obra[], numeros: ReadonlyMap<string, string>, paysSociete: 'FR' | 'PT', jour: string) {
  return useMemo(() => obras
    .map((obra) => {
      const { id, numero, titre, statut, fiche } = decrireChantier(obra, { aujourdhui: dateDeCle(jour), paysSociete, numeros })
      const { adresse = '', ville = '', codePostal = '', latitude, longitude, dateDebut } = fiche
      return { id, numero, titre, statut, adresse, ville, codePostal, latitude, longitude, dateDebut, alerteMeteo: fiche.alerteMeteo === true }
    })
    .sort(parDebut), [obras, numeros, paysSociete, jour])
}

/** Vrai dès la première fois : une relecture n'efface pas l'écran déjà montré. */
function useUneFoisVrai(valeur: boolean): boolean {
  const [vrai, setVrai] = useState(valeur)
  if (valeur && !vrai) setVrai(true)
  return vrai || valeur
}

/** La plus ancienne lecture à l'écran : importer un lieu ne rajeunit pas les autres. Une carte en échec dit déjà la sienne. */
function heureDesPrevisions(montres: readonly Suivi[], maintenant: Date): string | undefined {
  const lues = montres.filter(({ jours, raison }) => jours && !raison)
  const instants = (lues.length > 0 ? lues : montres).flatMap(({ lueA }) => lueA ?? [])
  return instants.length > 0 ? heureDeLecture(Math.min(...instants), maintenant) : undefined
}

function libelleActualiser(enChargement: boolean, isPt: boolean): string {
  if (enChargement) return isPt ? 'A atualizar…' : 'Mise à jour…'
  return isPt ? 'Atualizar' : 'Actualiser'
}

function annoncer(lues: number, total: number, isPt: boolean): void {
  if (lues === 0) {
    toast.error(isPt ? 'Previsões não atualizadas. Tente novamente.' : 'Prévisions non mises à jour. Réessayez.')
    return
  }
  const lieux = compte(lues, isPt ? 'local' : 'lieu', isPt ? 'locais' : 'lieux', isPt)
  if (lues < total) toast.warning(isPt ? `Previsões atualizadas: ${lieux} de ${total}` : `Prévisions mises à jour${INSECABLE}: ${lieux} sur ${total}`)
  else toast.success(isPt ? `Previsões atualizadas (${lieux})` : `Prévisions mises à jour (${lieux})`)
}

function aucunChantier(gestionnaire: boolean, isPt: boolean): string {
  if (gestionnaire) return isPt ? 'Sem obras em curso ou pendentes.' : 'Aucun chantier en cours ou en attente.'
  return isPt ? 'Sem obras em curso atribuídas.' : 'Aucun chantier en cours attribué.'
}

/** Seuils qui déclenchent une alerte, heure des prévisions et alerte de la veille. */
function piedDePage(heure: string | undefined, isPt: boolean): string {
  const { pluieMm, gelC, chaleurC, ventKmh } = SEUILS_ALERTE_METEO
  if (isPt) {
    return [
      `Limiares de obra: chuva acima de ${pluieMm} mm, gelo abaixo de ${gelC} °C, calor acima de ${chaleurC} °C e vento acima de ${ventKmh} km/h.`,
      heure && `Dados Open-Meteo, atualizados às ${heure}.`,
      'O alerta da véspera por notificação e e-mail ativa-se na ficha da obra (opção «Alerta meteorológico por notificação»).',
    ].filter(Boolean).join(' ')
  }
  return [
    `Seuils de chantier${INSECABLE}: pluie au-dessus de ${pluieMm} mm, gel en dessous de ${gelC} °C, chaleur au-dessus de ${chaleurC} °C et vent au-dessus de ${ventKmh} km/h.`,
    heure && `Données Open-Meteo, mises à jour à ${heure}.`,
    "L'alerte de la veille par notification et e-mail s'active dans la fiche du chantier (option « Alerte météo par notification »).",
  ].filter(Boolean).join(' ')
}

function ListeNonLue({ relire, isPt }: Readonly<{ relire: () => void; isPt: boolean }>) {
  return (
    <EtatVide carte icone={CloudSun} titre={isPt ? 'Não foi possível carregar as obras' : 'Impossible de charger les chantiers'}>
      <button type="button" className="btn btn-y" onClick={relire}><RefreshCw className="i" aria-hidden="true" />{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
    </EtatVide>
  )
}

interface SansVilleProps {
  noms: readonly string[]
  /** Absent : ce compte ne modifie pas les chantiers. */
  aller?: Aller
  isPt: boolean
}

/** Chantiers actifs que la météo ne sait pas situer. */
function SansVille({ noms, aller, isPt }: Readonly<SansVilleProps>) {
  const combien = `${compte(noms.length, isPt ? 'obra' : 'chantier', isPt ? 'obras' : 'chantiers', isPt)} ${isPt ? 'sem cidade nem morada: ' : `sans ville ni adresse${INSECABLE}: `}`
  const aPrevenir = isPt ? 'O seu responsável tem de indicar a cidade para ativar a meteorologia.' : 'Votre responsable doit indiquer la ville pour activer la météo.'
  return (
    <p className="cap mt" style={{ overflowWrap: 'anywhere' }}>
      {combien}{noms.join(', ')}.{' '}
      {aller
        ? <>{isPt ? 'Adicione a cidade em ' : 'Ajoutez la ville dans '}<LienEcran className="link" vers="chantiers" aller={aller}>{isPt ? 'Obras' : 'Chantiers'}</LienEcran>{isPt ? ' para ativar a meteorologia.' : ' pour activer la météo.'}</>
        : aPrevenir}
    </p>
  )
}
