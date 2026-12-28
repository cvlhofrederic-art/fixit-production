'use client'

import { useId, useRef } from 'react'
import { CalendarClock, Euro, FileText, Globe, Layers, Pencil, Sparkles } from 'lucide-react'
import { toast } from 'sonner'
import type { AnalysesDce } from '@/hooks/dashboard/useAnalyseDce'
import {
  DESCRIPTION_MAXIMALE, dossierNet, dossierVide, fauteDuDossier, libelleTypeProjet, raisonDeLErreur, TYPES_PROJET, type AnalyseDce, type SaisieDossier,
} from '@/lib/btp/analyse-dce'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../commun/Champ'
import { useSaisie } from '../commun/useSaisie'
import { nomDuPays } from './statuts'

interface FormulaireAnalyseProps extends Pick<AnalysesDce, 'saisie' | 'setSaisie' | 'enCours' | 'lancer'> {
  /** L'analyse est enregistrée, la réponse se fait attendre. */
  creee: (id: string) => void
  recue: (analyse: AnalyseDce) => void
}

/** « Nouvelle analyse d'appel d'offres ». La saisie n'est vidée qu'une fois la réponse reçue. */
export function FormulaireAnalyse({ saisie, setSaisie, enCours, lancer, creee, recue }: Readonly<FormulaireAnalyseProps>) {
  const isPt = useLocale() === 'pt'
  const titre = useId()
  const partie = useRef(false)
  const { formulaire, champ, illisible, refuser } = useSaisie<SaisieDossier>(saisie, setSaisie)

  const annoncer = ({ titre: nom, status, result }: AnalyseDce) => {
    if (status === 'done') toast.success(isPt ? `Análise concluída: ${nom}` : `Analyse terminée : ${nom}`)
    else toast.error(raisonDeLErreur(result, isPt))
  }
  const envoyer = async () => {
    // Un double clic, ou un retour sur l'onglet pendant l'analyse, n'en lance pas une seconde.
    if (partie.current || enCours) return
    const aCorriger = illisible('budget') ? { champ: 'budget' as const, message: isPt ? 'Verifique o orçamento estimado' : 'Vérifiez le budget estimé' } : fauteDuDossier(saisie, isPt)
    if (aCorriger) {
      refuser(aCorriger)
      return
    }
    partie.current = true
    const analyse = await lancer({ dossier: dossierNet(saisie), creee: ({ id }) => creee(id) })
    partie.current = false
    // Rien n'est parti : la raison est déjà affichée, la saisie reste.
    if (!analyse) return
    recue(analyse)
    annoncer(analyse)
    // Le dossier suivant a pu être commencé pendant l'attente : il reste.
    if (analyse.status === 'done') setSaisie((enSaisie) => (enSaisie === saisie ? dossierVide(saisie.country) : enSaisie))
  }

  return (
    <form
      ref={formulaire} className="card se-form" aria-labelledby={titre} noValidate autoComplete="off"
      onSubmit={(e) => {
        e.preventDefault()
        void envoyer()
      }}
    >
      <h2 className="oc-h" id={titre}>{isPt ? 'Nova análise de concurso' : "Nouvelle analyse d'appel d'offres"}</h2>
      <div className="oc-g2">
        <Champ {...champ('titre')} libelle={isPt ? 'Título do concurso' : "Titre de l'appel d'offres"} icone={Pencil} couleur="a" type="text" required />
        <Champ {...champ('country')} genre="liste" libelle={isPt ? 'País' : 'Pays'} icone={Globe} couleur="b">
          <option value="PT">{nomDuPays('PT', isPt)}</option>
          <option value="FR">{nomDuPays('FR', isPt)}</option>
        </Champ>
        <Champ {...champ('projectType')} genre="liste" libelle={isPt ? 'Tipo de projeto' : 'Type de projet'} icone={Layers} couleur="v" required>
          <option value="">{isPt ? 'Escolher…' : 'Choisir…'}</option>
          {TYPES_PROJET.map((type) => <option key={type} value={type}>{libelleTypeProjet(type, isPt)}</option>)}
        </Champ>
        <Champ {...champ('budget')} libelle={isPt ? 'Orçamento estimado (€)' : 'Budget estimé (€)'} icone={Euro} couleur="g" type="number" min="0" step="any" required />
        <Champ {...champ('deadline')} libelle={isPt ? 'Data limite de entrega' : 'Date limite de remise'} icone={CalendarClock} couleur="a" type="date" required />
      </div>
      <Champ
        {...champ('description')} genre="texte" libelle={isPt ? 'Descrição do projeto' : 'Description du projet'} icone={FileText} couleur="a" rows={4}
        maxLength={DESCRIPTION_MAXIMALE} required
      />
      <Champ
        {...champ('lots')} genre="texte" libelle={isPt ? 'Lotes (1 por linha)' : 'Lots (1 par ligne)'} icone={Layers} couleur="v" rows={4} required
        placeholder={isPt ? 'Ex.:\nAndaimes\nIsolamento térmico ETICS\nPintura' : 'Ex. :\nÉchafaudages\nIsolation thermique par l\'extérieur\nPeinture'}
      />
      <div className="actions">
        <button type="submit" className="btn btn-y" aria-busy={enCours}><Sparkles className="i" aria-hidden="true" />{isPt ? 'Iniciar análise com IA' : "Lancer l'analyse IA"}</button>
      </div>
    </form>
  )
}
