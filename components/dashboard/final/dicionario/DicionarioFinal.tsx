'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import { BookOpen } from 'lucide-react'
import {
  useAnalyseDuDictionnaire, useDictionnaireMateriaux, useRechercheDictionnaire, type Fiche, type Mode,
} from '@/hooks/dashboard/useDictionnaireMateriaux'
import { paysDeLaSociete } from '@/lib/btp/pays-societe'
import { dictionnaireDisponible, type Dictionnaire } from '@/lib/dictionnaire-materiaux'
import { dateLisible } from '@/lib/dictionnaire-materiaux/affichage'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { EtatVide } from '../commun/EtatVide'
import { apostropheDroite } from '../commun/formats'
import { Onglets } from '../commun/Onglets'
import { BarreDeRecherche } from './BarreDeRecherche'
import { bilanDuDictionnaire } from './bilan'
import { ContexteDicionario, useDicionario, type Contexte } from './contexte'
import { DescriptionALIA } from './DescriptionALIA'
import { FicheDeMateriau } from './FicheDeMateriau'
import { FicheDeSituation } from './FicheDeSituation'
import { IndicateursDuDicionario } from './IndicateursDuDicionario'
import { Parcours } from './Parcours'
import { Resultats } from './Resultats'
import { useFichesOuvertes } from './useFichesOuvertes'

type Navigation = Omit<ReturnType<typeof useDictionnaireMateriaux>, 'dico'>

/** Écran Dictionnaire des matériaux du design final : dans telle situation, quels matériaux utiliser ? */
export default function DicionarioFinal({ artisan, rubrique, aller }: Readonly<EntreeEcran>) {
  const isPt = useLocale() === 'pt'
  const pays = paysDeLaSociete(artisan, isPt)
  const { dico, ...navigation } = useDictionnaireMateriaux(pays)
  const enTete = { titre: isPt ? 'Dicionário de materiais' : 'Dictionnaire des matériaux', rubrique, aller }
  if (dico) return <DictionnaireOuvert key={dico.pays} dico={dico} navigation={navigation} enTete={enTete} />
  // Son contenu n'existe que dans la langue de son pays : une société portugaise le trouve en portugais.
  const autreLangue = dictionnaireDisponible(pays)
  return (
    <EcranFinal>
      <EnTeteEcran {...enTete} />
      <EtatVide
        carte icone={BookOpen} titre={isPt ? 'Dicionário ainda não disponível' : 'Dictionnaire pas encore disponible'}
        phrase={autreLangue ? "Son contenu n'existe qu'en portugais. Ouvrez votre espace en portugais pour le consulter." : apostropheDroite(navigation.libelles.indisponible)}
      />
    </EcranFinal>
  )
}

interface DictionnaireOuvertProps {
  dico: Dictionnaire
  navigation: Navigation
  enTete: Pick<EntreeEcran, 'rubrique' | 'aller'> & { titre: string }
}

/** La recherche et la conversation vivent ici : changer d'onglet ou ouvrir une fiche ne les perd pas. */
function DictionnaireOuvert({ dico, navigation, enTete }: Readonly<DictionnaireOuvertProps>) {
  const isPt = useLocale() === 'pt'
  const { libelles, mode, setMode, pile } = navigation
  const onglets = useRef<HTMLDivElement>(null)
  const recherche = useRechercheDictionnaire(dico, libelles, { toutes: true })
  const conversation = useAnalyseDuDictionnaire(dico, libelles)
  const bilan = useMemo(() => bilanDuDictionnaire(dico), [dico])
  const fiches = useFichesOuvertes(navigation, onglets)
  const [depliees, setDepliees] = useState<ReadonlySet<string>>(new Set())
  const basculer = useCallback((liste: string) => setDepliees((avant) => {
    const suivantes = new Set(avant)
    if (!suivantes.delete(liste)) suivantes.add(liste)
    return suivantes
  }), [])
  const { ouvrir } = fiches
  const contexte = useMemo((): Contexte => ({
    isPt, libelles, dico, materiauxParId: new Map(dico.materiaux.map((materiau) => [materiau.id, materiau])), ouvrir,
    estDepliee: (liste) => depliees.has(liste), basculer,
  }), [isPt, libelles, dico, ouvrir, depliees, basculer])

  const ouverte = pile[pile.length - 1]
  // Une fiche ouverte depuis une réponse de l'IA se lit dans la recherche ; « Voltar » ramène à la conversation.
  const montre: Mode = ouverte ? 'manuel' : mode
  const changerDOnglet = (choisi: Mode) => {
    if (choisi === montre) return
    fiches.toutFermer()
    setMode(choisi)
  }
  const chercher = (saisie: string) => {
    fiches.toutFermer()
    setMode('manuel')
    recherche.setSaisie(saisie)
  }
  const date = dateLisible(dico.verifieLe)
  return (
    <ContexteDicionario value={contexte}>
      <EcranFinal vue={ouverte ? `${pile.length}:${ouverte.type}:${ouverte.id}` : mode}>
        <EnTeteEcran {...enTete} sousTitre={libelles.sousTitre(dico.enseignes.map(({ nom }) => nom).join(', '))} />
        <div className="es-top" ref={onglets}>
          <Onglets
            genre="affichage" libelle={isPt ? 'Modo' : 'Mode'} actif={montre} onChoisir={changerDOnglet}
            choix={[{ id: 'manuel', libelle: libelles.modeManuel }, { id: 'ia', libelle: libelles.modeIA }]}
          />
        </div>
        {montre === 'ia' && <DescriptionALIA conversation={conversation} />}
        {montre === 'manuel' && !ouverte && !recherche.requete && <IndicateursDuDicionario bilan={bilan} />}
        {montre === 'manuel' && <BarreDeRecherche saisie={recherche.saisie} onChercher={chercher} />}
        {ouverte && <FicheOuverte key={`${pile.length}:${ouverte.id}`} fiche={ouverte} fiches={fiches} />}
        {montre === 'manuel' && !ouverte && (recherche.requete ? <Resultats {...recherche} /> : <Parcours bilan={bilan} />)}
        <output className="ax-sr">{montre === 'manuel' && !ouverte ? recherche.annonce : ''}</output>
        <p className="cap dm-disp">{isPt ? `Disponibilidade nas lojas verificada em ${date}` : `Disponibilité en magasin vérifiée le ${date}`}</p>
      </EcranFinal>
    </ContexteDicionario>
  )
}

/** La fiche du dessus de la pile. */
function FicheOuverte({ fiche, fiches }: Readonly<{ fiche: Fiche; fiches: ReturnType<typeof useFichesOuvertes> }>) {
  const { dico, materiauxParId } = useDicionario()
  if (fiche.type === 'materiau') {
    const materiau = materiauxParId.get(fiche.id)
    return materiau && <FicheDeMateriau materiau={materiau} retour={fiches.revenir} />
  }
  const situation = dico.situations.find(({ id }) => id === fiche.id)
  return situation && (
    <FicheDeSituation situation={situation} retour={fiches.revenir} verifies={fiches.verifiesDe(fiche.id)} onVerifier={(rangs) => fiches.verifier(fiche.id, rangs)} />
  )
}
