'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { Calculator, Sparkles, TriangleAlert } from 'lucide-react'
import { toast } from 'sonner'
import { useEstimationMateriaux, type EstimationMateriaux } from '@/hooks/dashboard/useEstimationMateriaux'
import type { ProjectItem, Trade } from '@/lib/btp/estimation-materiaux'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { phraseDuRefus } from '@/lib/btp/phrases-estimation'
import type { Geometry, Recipe } from '@/lib/estimation-materiaux'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Statut } from '../commun/Etiquettes'
import { Fenetre } from '../commun/Fenetre'
import { rendreLeFocus } from '../commun/focus'
import { accorder, compte, nombre } from '../commun/formats'
import { Onglets } from '../commun/Onglets'
import { Suppression } from '../commun/Suppression'
import { alertesDuCalcul, lireLeCalcul, listeACopier, type CalculLu, type Recettes } from './calcul'
import { ChoixOuvrage } from './ChoixOuvrage'
import { defilerVers } from './defiler'
import { besoinDePlus, DescriptionLibre, exempleDeDescription } from './DescriptionLibre'
import { FicheDimensions } from './FicheDimensions'
import { IndicateursEstimativa } from './IndicateursEstimativa'
import { metiersAvecOuvrages, metiersPourLAnalyse } from './metiers'
import { ParametresAvances } from './ParametresAvances'
import { ResultatEstimation } from './ResultatEstimation'
import { dire, MATERIAUX, NOM_DE_L_ECRAN, OUVRAGES, RECOMMENCER } from './textes'
import { TravauxDuChantier, type GestesDOuvrage } from './TravauxDuChantier'

type Mode = 'formulaire' | 'description'
type Demande = 'recommencer' | 'remplacer'

/** La plus courte description que la route accepte. */
const LONGUEUR_MINIMALE = 5

/** Écran Estimation des matériaux du design final. Quantités seulement : le logiciel ne connaît aucun prix. */
export default function EstimativaFinal({ artisan, droits, rubrique, aller, isAdminOverride = false }: Readonly<EntreeEcran & { isAdminOverride?: boolean }>) {
  const isPt = useLocale() === 'pt'
  const estimation = useEstimationMateriaux({ artisan, isAdminOverride, pays: paysDeLaSociete(artisan, isPt) })
  const { country, countryRecipes, availableTrades, projectName, items, result, aJour, iaAnalyzing, vider } = estimation
  const [mode, setMode] = useState<Mode>('formulaire')
  const [demande, setDemande] = useState<Demande>()
  const recettes = useMemo<Recettes>(() => new Map(countryRecipes.map((recette) => [recette.id, recette])), [countryRecipes])
  const metiers = useMemo(() => metiersAvecOuvrages(availableTrades, countryRecipes), [availableTrades, countryRecipes])
  // Un résultat qui ne correspond plus aux ouvrages ou aux réglages affichés n'est pas montré.
  const resultat = aJour ? result : null
  const calcul = useMemo(() => (resultat?.aggregated.length ? lireLeCalcul(resultat, recettes, isPt) : null), [resultat, recettes, isPt])
  const alertes = useMemo(() => (resultat ? alertesDuCalcul(resultat, isPt) : []), [resultat, isPt])
  const ouvrages = useGestesDOuvrage(estimation)
  const analyse = useAnalyse(estimation, metiers, () => setDemande('remplacer'))

  const changerDeMode = (suivant: Mode) => {
    estimation.closeParam()
    setMode(suivant)
  }
  const recommencer = () => {
    vider()
    analyse.oublier()
    toast.success(isPt ? 'Estimativa vazia' : 'Estimation vide')
    return Promise.resolve(true)
  }
  const fiche = <Fiche estimation={estimation} enregistrer={ouvrages.enregistrer} fermer={ouvrages.fermer} />
  const calculer = <BoutonCalculer estimation={estimation} />
  const ecran = dire(NOM_DE_L_ECRAN, isPt)
  // Dans la description, le calcul est déjà fait : ces blocs reviennent quand un ouvrage a été changé.
  const analysee = (analyse.trouves ?? 0) > 0
  const aRecalculer = analysee && items.length > 0 && !iaAnalyzing && (!calcul || estimation.editingItem !== null)
  return (
    <EcranFinal>
      <EnTeteEcran titre={ecran} sousTitre={sousTitre(country === 'PT' ? 'NP / LNEC' : 'DTU / NF', isPt)} rubrique={rubrique} aller={aller} lectureSeule={!droits.modifie('estimation_materiaux')} />
      <NomDuProjet estimation={estimation} />
      <IndicateursEstimativa ouvrages={items} calcul={calcul} />
      <div className="es-top">
        <Onglets
          genre="affichage" libelle={isPt ? 'Modo' : 'Mode'} actif={mode} onChoisir={changerDeMode}
          choix={[{ id: 'formulaire', libelle: isPt ? 'Formulário' : 'Formulaire' }, { id: 'description', libelle: isPt ? 'Descrição livre' : 'Description libre' }]}
        />
      </div>
      {mode === 'formulaire' && (
        <div className="es-g">
          <div className="es-col"><ChoixOuvrage estimation={estimation} metiers={metiers} choisir={ouvrages.choisir} />{fiche}</div>
          <div className="es-col">
            <TravauxDuChantier ouvrages={items} recettes={recettes} total={calcul ? nombre(calcul.aCommander) : aCalculer(isPt)} recommencer={() => setDemande('recommencer')} {...ouvrages.gestes} />
            <ParametresAvances profil={estimation.profil} changer={estimation.changerProfil} />
            {calculer}
          </div>
        </div>
      )}
      {mode === 'description' && (
        <>
          <DescriptionLibre estimation={estimation} metiers={metiers} recettes={recettes} trouves={analyse.trouves} sansRien={analyse.trouves === 0} analyser={analyse.demander} exemple={analyse.exemple} {...ouvrages.gestes} />
          <Echec estimation={estimation} action="analyse" />
          {aRecalculer && <div className="es-g es-hp">{fiche}<div className="es-col">{calculer}</div></div>}
        </>
      )}
      <div id="es-res">
        {/* L'onglet de la description ne montre que le calcul de sa propre analyse. */}
        {resultat && (mode === 'formulaire' || analysee) && <ResultatEstimation calcul={calcul} alertes={alertes} hypotheses={resultat.hypothesesACommuniquer} copier={(lu) => void copier(listeACopier(lu, projectName, isPt), isPt)} />}
      </div>
      <p className="ax-sr" role="status">{calcul && annonce(calcul, isPt)}</p>
      {demande === 'recommencer' && (
        <Suppression ecran={ecran} titre={`${dire(RECOMMENCER, isPt)}${isPt ? '?' : ' ?'}`} action={dire(RECOMMENCER, isPt)} supprimer={recommencer} fermer={() => setDemande(undefined)}>
          {isPt ? 'Os trabalhos da obra e o cálculo serão retirados. O nome do projeto mantém-se.' : 'Les travaux du chantier et le calcul seront retirés. Le nom du projet reste.'}
        </Suppression>
      )}
      {demande === 'remplacer' && (
        <Fenetre
          icone={Sparkles} couleur="a" ecran={ecran} titre={isPt ? 'Substituir os trabalhos da obra?' : 'Remplacer les travaux du chantier ?'} action={isPt ? 'Analisar e substituir' : 'Analyser et remplacer'} avecAnnuler
          fermer={() => setDemande(undefined)} valider={() => { setDemande(undefined); void analyse.lancer() }}
        >
          <p className="dlg-p">{remplacement(items.length, isPt)}</p>
        </Fenetre>
      )}
    </EcranFinal>
  )
}

function NomDuProjet({ estimation: { isPt, projectName, setProjectName } }: Readonly<{ estimation: EstimationMateriaux }>) {
  return (
    <article className="card es-proj">
      <input
        id="es-nome" type="text" maxLength={200} aria-label={isPt ? 'Nome do projeto' : 'Nom du projet'} placeholder={isPt ? 'Nomear o projeto…' : 'Nommer le projet…'}
        value={projectName} onChange={(e) => setProjectName(e.target.value)}
      />
      <Statut ton="mute" titre={isPt ? 'Esta estimativa apaga-se ao sair do ecrã. Copie a lista para a guardar.' : "Cette estimation s'efface en quittant l'écran. Copiez la liste pour la garder."}>{isPt ? 'Não guardado' : 'Non enregistré'}</Statut>
    </article>
  )
}

const sousTitre = (normes: string, isPt: boolean): string => (isPt
  ? `Quantidades de materiais por trabalho, com perdas e referências normativas (${normes}).`
  : `Quantités de matériaux par ouvrage, avec pertes et références normatives (${normes}).`)

const aCalculer = (isPt: boolean): string => (isPt ? 'por calcular' : 'à calculer')

const annonce = ({ aCommander }: CalculLu, isPt: boolean): string => {
  const [un, plusieurs] = MATERIAUX[isPt ? 'pt' : 'fr']
  return `${compte(aCommander, un, plusieurs, isPt)} ${isPt ? 'a encomendar' : 'à commander'}`
}

const remplacement = (nombreDOuvrages: number, isPt: boolean): string => {
  const [un, plusieurs] = OUVRAGES[isPt ? 'pt' : 'fr']
  const ouvrages = compte(nombreDOuvrages, un, plusieurs, isPt)
  return isPt
    ? `A obra já tem ${ouvrages}. Os trabalhos encontrados na descrição ocuparão o seu lugar.`
    : `Le chantier a déjà ${ouvrages}. Les ouvrages trouvés dans la description ${accorder(nombreDOuvrages, 'prendront sa place', 'prendront leur place', isPt)}.`
}

async function copier(liste: string, isPt: boolean): Promise<void> {
  try {
    await navigator.clipboard.writeText(liste)
    toast.success(isPt ? 'Lista copiada' : 'Liste copiée')
  } catch (raison) {
    console.error('[estimation] copie de la liste :', raison)
    toast.error(isPt ? 'Não foi possível copiar' : 'Impossible de copier')
  }
}

function Fiche({ estimation, enregistrer, fermer }: Readonly<{ estimation: EstimationMateriaux; enregistrer: (geometrie: Geometry, etiquette?: string) => void; fermer: () => void }>) {
  const { selectedRecipe, editingItem } = estimation
  return selectedRecipe && <FicheDimensions key={editingItem?.uid ?? selectedRecipe.id} recette={selectedRecipe} aModifier={editingItem} enregistrer={enregistrer} annuler={fermer} />
}

function BoutonCalculer({ estimation: { isPt, items, computing, compute }, estimation }: Readonly<{ estimation: EstimationMateriaux }>) {
  const calculer = async () => {
    if (computing || !(await compute())) return
    // Le résultat est loin sous le bouton. S'il est déjà périmé, il n'y a rien à montrer.
    requestAnimationFrame(() => defilerVers(document.querySelector('.vfx-main #es-res:not(:empty)')))
  }
  const [action, enCours] = isPt ? ['Calcular os materiais', 'A calcular…'] : ['Calculer les matériaux', 'Calcul en cours…']
  return (
    <>
      <button type="button" className="btn btn-y es-calc" disabled={items.length === 0} aria-disabled={computing} onClick={() => void calculer()}>
        <Calculator className="i" aria-hidden="true" />{computing ? enCours : action}
      </button>
      <Echec estimation={estimation} action="calcul" />
    </>
  )
}

/** Raison d'un échec. Sous la description, `es-hp` lui donne l'écart des autres blocs ; ailleurs, la colonne le fait. */
function Echec({ estimation: { isPt, echec }, action }: Readonly<{ estimation: EstimationMateriaux; action: 'calcul' | 'analyse' }>) {
  if (echec?.action !== action) return null
  const [calcul, analyse] = isPt ? ['Cálculo por fazer', 'Análise por fazer'] : ['Calcul non fait', 'Analyse non faite']
  return (
    <section className={action === 'analyse' ? 'dm-bx tom-a es-hp' : 'dm-bx tom-a'} role="alert">
      <h4 aria-level={2}><TriangleAlert className="i" aria-hidden="true" /><span>{action === 'calcul' ? calcul : analyse}</span></h4>
      <ul><li><span>{phraseDuRefus(echec, isPt)}</span></li></ul>
    </section>
  )
}

/** Choisir, ajouter, modifier et retirer un ouvrage. Le focus revient à l'ouvrage ou au bouton de départ. */
function useGestesDOuvrage({ isPt, selectedRecipe, editingItem, openParam, closeParam, saveItem, removeItem }: EstimationMateriaux) {
  const depart = useRef<Element | null>(null)
  const fermer = () => {
    closeParam()
    rendreLeFocus(depart.current, { preventScroll: true })
  }
  const choisir = (recette: Recipe) => {
    // Un second appui sur le même ouvrage garde ce qui est déjà tapé.
    if (selectedRecipe?.id === recette.id && !editingItem) defilerVers(document.querySelector('.vfx-main .es-dim'))
    depart.current = document.activeElement
    openParam(recette.id)
  }
  const enregistrer = (geometrie: Geometry, etiquette?: string) => {
    if (!selectedRecipe) return
    saveItem(geometrie, etiquette)
    rendreLeFocus(depart.current, { preventScroll: true })
    const [ajoute, modifie] = isPt ? ['adicionado à obra', 'alterado'] : ['ajouté au chantier', 'modifié']
    toast.success(`${selectedRecipe.name} ${editingItem ? modifie : ajoute}`)
  }
  const gestes: GestesDOuvrage = {
    modifier: (ouvrage: ProjectItem) => {
      depart.current = document.activeElement
      openParam(ouvrage.recipeId, ouvrage)
    },
    retirer: ({ uid }: ProjectItem) => {
      // Une fiche ouverte sur cet ouvrage n'a plus rien à modifier.
      if (editingItem?.uid === uid) closeParam()
      removeItem(uid)
      rendreLeFocus(null)
    },
  }
  return { fermer, choisir, enregistrer, gestes }
}

/** Analyse de la description. Des ouvrages saisis ou retouchés à la main ne sont remplacés qu'avec l'accord de l'utilisateur. */
function useAnalyse(estimation: EstimationMateriaux, avecOuvrages: readonly Trade[], confirmer: () => void) {
  const { isPt, iaText, setIaText, iaAnalyzing, items, effectiveTrades, analyzeWithIA } = estimation
  const [trouves, setTrouves] = useState<number>()
  const metiers = metiersPourLAnalyse(effectiveTrades, avecOuvrages)
  const quitte = useRef(false)
  useEffect(() => {
    quitte.current = false
    return () => { quitte.current = true }
  }, [])

  const lancer = async () => {
    const fin = await analyzeWithIA({ metiers, prudente: true, reprendReglages: true })
    // Rien n'est gardé d'un écran quitté : annoncer des ouvrages analysés tromperait.
    if (quitte.current) return
    if (fin.etat === 'liste-changee') toast.warning(isPt ? 'A obra mudou durante a análise. Analise novamente.' : "Le chantier a changé pendant l'analyse. Relancez-la.")
    if (fin.etat !== 'faite') return
    setTrouves(fin.trouves)
    if (fin.trouves === 0) toast.warning(besoinDePlus(isPt))
    else toast.success(isPt ? compte(fin.trouves, 'trabalho analisado', 'trabalhos analisados', isPt) : compte(fin.trouves, 'ouvrage analysé', 'ouvrages analysés', isPt))
  }
  const demander = () => {
    if (iaAnalyzing) return
    const refus = refusDeLAnalyse(iaText, metiers, isPt)
    if (refus) {
      toast.warning(refus)
      document.getElementById('es-txt')?.focus()
    } else if (items.some(({ parAnalyse }) => !parAnalyse)) confirmer()
    else void lancer()
  }
  const exemple = () => {
    if (iaText.trim()) toast.warning(isPt ? 'Apague primeiro a sua descrição: o exemplo ocuparia o seu lugar.' : "Effacez d'abord votre description : l'exemple prendrait sa place.")
    else setIaText(exempleDeDescription(isPt))
    document.getElementById('es-txt')?.focus()
  }
  return { trouves, lancer, demander, exemple, oublier: () => setTrouves(undefined) }
}

function refusDeLAnalyse(texte: string, metiers: readonly string[] | undefined, isPt: boolean): string | undefined {
  if (texte.trim().length < LONGUEUR_MINIMALE) return isPt ? 'Descreva os trabalhos.' : 'Décrivez les travaux.'
  if (metiers?.length !== 0) return undefined
  return isPt ? 'A IA não conhece estas especialidades. Use o formulário.' : "L'IA ne connaît pas ces corps d'état. Utilisez le formulaire."
}
