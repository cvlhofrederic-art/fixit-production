'use client'

import { useState } from 'react'
import { useSaisieDesReglages } from '@/hooks/dashboard/useSaisieDesReglages'
import { useBTPSettings, type BTPSettings } from '@/lib/hooks/use-btp-data'
import { useLocale } from '@/lib/i18n/context'
import { EcranFinal, EnLecture, EnTeteEcran, type EntreeEcran } from '../commun/EcranFinal'
import { Onglets } from '../commun/Onglets'
import { useEnvois } from '../commun/useEnvois'
import type { EntreeFacturation } from '../commun/useFacturation'
import ChargesFixes, { CHARGE_VIDE, type SaisieCharge } from './ChargesFixes'
import CoutsDeLEquipe from './CoutsDeLEquipe'
import { nomDeLEcran } from './mots'
import ProfilFiscal from './ProfilFiscal'
import TableauDeBord from './TableauDeBord'
import { useContabilidade } from './useContabilidade'

type Onglet = 'tableau' | 'fiscal' | 'equipe' | 'charges'

/** Vidés, donc « non réglés » ; le type des réglages ne dit pas qu'une colonne peut être vide. */
const A_REGLER = { salaire_patron_mensuel: null, amortissements_mensuels: null, objectif_marge_pct: null } as unknown as Partial<BTPSettings>

/** Écran Comptabilité intelligente du design final : ce que rapporte la société, son impôt estimé, et ce qu'elle paie chaque mois. */
export default function ContabilidadeIaFinal(entree: Readonly<EntreeEcran & EntreeFacturation>) {
  const { artisan, droits, rubrique, aller } = entree
  const isPt = useLocale() === 'pt'
  const reglages = useBTPSettings(artisan)
  const donnees = useContabilidade({ ...entree, reglages })
  // Le premier enregistrement crée la ligne : la base y mettrait ses propres montants et un objectif que personne n'a choisis.
  const enregistrer = async (changements: Partial<BTPSettings>): Promise<boolean> => {
    const faits = await reglages.save(changements, A_REGLER)
    // Le serveur compte les factures de fournisseurs avec ou sans leur taxe selon ce régime.
    if (faits && changements.regime_tva !== undefined) void donnees.relireLesDepenses()
    return faits
  }
  // Un réglage jamais enregistré se montre vide, pas avec la valeur de l'application.
  const saisie = useSaisieDesReglages({ reglages: reglages.enregistres ? reglages.settings : {}, enregistrer })
  const [onglet, setOnglet] = useState<Onglet>('tableau')
  const [charge, setCharge] = useState<SaisieCharge>(CHARGE_VIDE)
  const envois = useEnvois()
  const choix: { id: Onglet; libelle: string }[] = [
    { id: 'tableau', libelle: isPt ? 'Painel' : 'Tableau de bord' },
    { id: 'fiscal', libelle: isPt ? 'Perfil fiscal' : 'Profil fiscal' },
    { id: 'equipe', libelle: isPt ? 'Custos da equipa' : "Coûts de l'équipe" },
    { id: 'charges', libelle: isPt ? 'Encargos fixos' : 'Charges fixes' },
  ]
  return (
    <EcranFinal pret={donnees.pret}>
      <EnTeteEcran titre={nomDeLEcran(isPt)} rubrique={rubrique} aller={aller} lectureSeule={!droits.modifie('settings') && !droits.modifie('comptabilite')} />
      <Onglets genre="ecran" libelle={isPt ? 'Separadores' : 'Onglets'} choix={choix} actif={onglet} onChoisir={setOnglet} />
      {!donnees.pret && <EnLecture />}
      {donnees.pret && onglet === 'tableau' && <TableauDeBord donnees={donnees} aller={aller} />}
      {donnees.pret && onglet === 'fiscal' && <ProfilFiscal donnees={donnees} artisan={artisan} reglages={reglages} saisie={saisie} />}
      {donnees.pret && onglet === 'equipe' && <CoutsDeLEquipe donnees={donnees} />}
      {donnees.pret && onglet === 'charges' && <ChargesFixes donnees={donnees} saisie={charge} setSaisie={setCharge} envois={envois} />}
    </EcranFinal>
  )
}
