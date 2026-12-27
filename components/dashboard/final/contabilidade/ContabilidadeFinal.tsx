'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import type { Facture } from '@/lib/btp/factures'
import { dansLaPeriode } from '@/lib/btp/depenses-par-obra'
import { idFicheDocuments } from '@/lib/documents/identite-documents'
import { useLocale, useTranslation } from '@/lib/i18n/context'
import { apercuSavedDevis } from '@/lib/pdf/download-saved-devis'
import type { Artisan } from '@/lib/types'
import { EcranFinal, EnLecture, EnTeteEcran } from '../commun/EcranFinal'
import { suivreLOnglet } from '../commun/focus'
import { estManque } from '../commun/manque'
import { Onglets } from '../commun/Onglets'
import { useUnParUn } from '../commun/Telechargements'
import { useUneFoisVrai } from '../commun/useUneFoisVrai'
import { Declaration } from './Declaration'
import { Depenses } from './Depenses'
import { FenetreDepense, saisieVide } from './FenetreDepense'
import { Lea } from './Lea'
import { dire, type Mots } from './mots'
import { Periode } from './Periode'
import { periodeCompta, periodeEnCours, periodeEnMots, type PeriodeChoisie } from './periode'
import { Recettes } from './Recettes'
import { TableauDeBord } from './TableauDeBord'
import { useContabilidade, type Contabilidade, type EntreeContabilidade } from './useContabilidade'
import { useLea } from './useLea'

type Onglet = 'tableau' | 'recettes' | 'depenses' | 'declaration' | 'assistant'
const ONGLETS: readonly (Mots & { id: Onglet })[] = [
  { id: 'tableau', pt: 'Painel', fr: 'Tableau de bord' },
  { id: 'recettes', pt: 'Receitas', fr: 'Recettes' },
  { id: 'depenses', pt: 'Despesas', fr: 'Dépenses' },
  { id: 'declaration', pt: 'Declaração', fr: 'Déclaration' },
  { id: 'assistant', pt: 'Assistente IA', fr: 'Assistant IA' },
]

/** Écran Comptabilité & Fiscalité du design final : ventes, dépenses, TVA et impôt estimé d'une société, et Léa. */
export default function ContabilidadeFinal(entree: Readonly<EntreeContabilidade>) {
  const { droits, rubrique, aller } = entree
  const isPt = useLocale() === 'pt'
  const donnees = useContabilidade(entree)
  const pret = useUneFoisVrai(donnees.pret)
  const [onglet, setOnglet] = useState<Onglet>('tableau')
  return (
    <EcranFinal pret={pret} vue={onglet}>
      <EnTeteEcran
        titre={isPt ? 'Contabilidade & Fiscalidade' : 'Comptabilité & Fiscalité'} rubrique={rubrique} aller={aller} lectureSeule={!droits.modifie('comptabilite')}
      />
      {pret ? <Contenu entree={entree} donnees={donnees} onglet={onglet} setOnglet={setOnglet} /> : <EnLecture />}
    </EcranFinal>
  )
}

/** Ouvre le PDF d'une facture dans un nouvel onglet. */
function useOuvrirFacture(artisan: Artisan) {
  const { t, locale } = useTranslation()
  const uneFois = useUnParUn()
  const { company_name, logo_url, rm, rc_pro } = artisan as Artisan & { rm?: string | null; rc_pro?: string | null }
  const ouvrir = async (facture: Facture) => {
    try {
      await apercuSavedDevis(facture as Parameters<typeof apercuSavedDevis>[0], { locale, t, artisan: { id: idFicheDocuments(artisan), company_name, logo_url, rm, rc_pro }, useBtpDesign: true })
    } catch (erreur) {
      console.error('[contabilidade] facture non ouverte :', erreur)
      toast.error(t('proDash.factures.erreurPDF'))
    }
  }
  return (facture: Facture) => uneFois(facture, ouvrir)
}

interface ContenuProps {
  entree: EntreeContabilidade
  donnees: Contabilidade
  onglet: Onglet
  setOnglet: (onglet: Onglet) => void
}

/** Jours de tout ce que l'écran connaît : leurs années sont proposées. */
const joursDe = ({ ventes, interventions, depensesLues }: Contabilidade): (string | null)[] =>
  [estManque(ventes) ? [] : ventes, estManque(interventions) ? [] : interventions, depensesLues].flatMap((lignes) => lignes.map(({ jour }) => jour))

/** La période, la dépense commencée et la conversation avec Léa valent pour les cinq onglets. */
function Contenu({ entree, donnees, onglet, setOnglet }: Readonly<ContenuProps>) {
  const { artisan, droits, aller, ouvrirChantier, nouvelleFacture, pays } = entree
  const isPt = useLocale() === 'pt'
  const [periode, setPeriode] = useState<PeriodeChoisie>(() => periodeEnCours(donnees.aujourdhui))
  const [saisie, setSaisie] = useState(() => saisieVide(donnees.aujourdhui))
  const [enSaisie, setEnSaisie] = useState(false)
  const lea = useLea(donnees, artisan)
  const ouvrirFacture = useOuvrirFacture(artisan)
  const lectureSeule = !droits.modifie('comptabilite')

  const ajoutee = (jour: string) => {
    setSaisie(saisieVide(donnees.aujourdhui))
    if (dansLaPeriode(jour, periodeCompta(periode))) return
    toast.info(isPt ? `Está fora do período mostrado (${periodeEnMots(periode, isPt)}).` : `Elle est hors de la période affichée (${periodeEnMots(periode, isPt)}).`)
  }
  const ouvrirDeclaration = () => {
    setOnglet('declaration')
    suivreLOnglet()
  }
  return (
    <>
      <Periode periode={periode} choisir={setPeriode} jours={joursDe(donnees)} aujourdhui={donnees.aujourdhui} />
      <Onglets
        libelle={isPt ? 'Separadores' : 'Onglets'} genre="ecran" actif={onglet} onChoisir={setOnglet} choix={ONGLETS.map(({ id, ...mots }) => ({ id, libelle: dire(mots, isPt) }))}
      />
      {onglet === 'tableau' && (
        <TableauDeBord
          donnees={donnees} periode={periode} artisan={artisan} choisirMois={(mois) => setPeriode({ ...periode, genre: 'mois', mois })}
          ouvrirDeclaration={ouvrirDeclaration} ouvrirFacture={ouvrirFacture}
        />
      )}
      {onglet === 'recettes' && <Recettes donnees={donnees} periode={periode} nouvelleFacture={lectureSeule || !droits.modifie('factures') ? undefined : nouvelleFacture} />}
      {onglet === 'depenses' && (
        <Depenses
          donnees={donnees} periode={periode} ajouter={lectureSeule ? undefined : () => setEnSaisie(true)}
          ouvrirChantier={ouvrirChantier} ouvrirChantiers={droits.ouvre('chantiers') ? () => aller('chantiers') : undefined}
        />
      )}
      {onglet === 'declaration' && <Declaration donnees={donnees} periode={periode} />}
      {onglet === 'assistant' && <Lea conversation={lea} donnees={donnees} periode={periode} lectureSeule={lectureSeule} />}
      {enSaisie && (
        <FenetreDepense saisie={saisie} setSaisie={setSaisie} pays={pays} aujourdhui={donnees.aujourdhui} ajouter={donnees.navigateur.ajouter} ajoutee={ajoutee} fermer={() => setEnSaisie(false)} />
      )}
    </>
  )
}
