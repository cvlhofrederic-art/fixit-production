'use client'

import { Pencil, Sparkles } from 'lucide-react'
import { Champ } from '../../commun/Champ'
import { ChampChantier } from '../../commun/ChampChantier'
import { POINT } from '../../commun/formats'
import { useObras } from '../../commun/useObras'
import { useCadre } from '../cadre'
import { dateLue } from '../chiffres'
import { Section } from '../Section'
import { ChampTexte } from './ChampsDuDocument'
import { useTextes } from './textes'

/** Chantier du document. Un choix, « Aucun » compris, est noté comme tel : sans cela, le lien connu de la base ne s'efface pas. */
function ChantierAssocie() {
  const { ed, artisan, droits } = useCadre()
  const { isPt } = useTextes()
  const lus = useObras({ artisan, droits, annoncerEchecs: false })
  return (
    <ChampChantier
      {...lus} valeur={ed.chantierId} sansChoix={isPt ? 'Nenhuma' : 'Aucun'}
      libelle={isPt ? 'Obra associada' : 'Chantier associé'} horsListe={isPt ? 'Obra não apresentada' : 'Chantier non affiché'}
      aide={isPt ? 'Serve para a rentabilidade da obra.' : 'Sert pour la rentabilité du chantier.'}
      onChoisir={(obra) => {
        ed.chantierChoisiRef.current = true
        ed.setChantierId(obra?.id ?? '')
      }}
    />
  )
}

/** Client, lieu et ligne repris d'un rendez-vous confirmé ou terminé. */
function ImportRapide() {
  const { ed } = useCadre()
  const { isPt, tx } = useTextes()
  const plusRecentes = [...ed.importableBookings].sort((a, b) => (b.booking_date ?? '').localeCompare(a.booking_date ?? ''))
  return (
    <Champ
      genre="liste" libelle={isPt ? 'Importação rápida a partir de uma intervenção' : 'Import rapide depuis une intervention'} icone={Sparkles} couleur="v"
      title={tx('Pré-remplit automatiquement vos infos, celles du client et le motif — tout reste modifiable')}
      value={ed.selectedBookingId}
      onChange={({ target: { value } }) => {
        ed.setSelectedBookingId(value)
        if (value) ed.importFromBooking(value)
      }}
    >
      <option value="">{isPt ? 'Escolher uma marcação…' : 'Choisir un rendez-vous…'}</option>
      <optgroup label="Agenda">
        {plusRecentes.map(({ id, booking_date: jour, client_name: client, services }) => (
          <option key={id} value={id}>{[jour && dateLue(jour), services?.name || tx('Intervention'), client || tx('Client')].filter(Boolean).join(POINT)}</option>
        ))}
      </optgroup>
    </Champ>
  )
}

function titreDeLaSection(devis: boolean, isPt: boolean): string {
  if (devis) return isPt ? 'OBJETO DO ORÇAMENTO' : 'OBJET DU DEVIS'
  return isPt ? 'OBJETO DA FATURA' : 'OBJET DE LA FACTURE'
}

/** Objet du document, son chantier, et la reprise d'un rendez-vous. */
export function Objet() {
  const { ed, lecture } = useCadre()
  const { isPt } = useTextes()
  return (
    <Section cle="objet" titre={titreDeLaSection(ed.docType === 'devis', isPt)}>
      <div className="oc-g2">
        <ChampTexte
          libelle={isPt ? 'Título' : 'Titre'} requis icone={Pencil} couleur="a" valeur={ed.docTitle} changer={ed.setDocTitle}
          exemple={isPt ? 'Ex.: Remodelação de casa de banho' : 'Ex.\u00a0: Rénovation de salle de bains'}
        />
        <ChantierAssocie />
      </div>
      {!lecture && <ImportRapide />}
    </Section>
  )
}
