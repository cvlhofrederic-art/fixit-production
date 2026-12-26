'use client'

import { useState } from 'react'
import { Camera, ChevronDown, ClipboardList, FileText, Lightbulb, Link } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Tuile } from '../commun/Etiquettes'
import { LARGEUR_TELEPHONE } from '../commun/largeurs'

const ETAPES = [
  {
    icone: Camera, teinte: 'y',
    pt: { quoi: 'Adicione as fotos da obra', comment: ' com «+ Adicionar fotos», no computador ou no telemóvel: JPEG, PNG, GIF ou WebP, até 15 MB cada.' },
    fr: { quoi: 'Ajoutez les photos du chantier', comment: " avec «\u00a0+ Ajouter des photos\u00a0», de l'ordinateur ou du téléphone\u00a0: JPEG, PNG, GIF ou WebP, 15 Mo au plus chacune." },
  },
  {
    icone: Link, teinte: 'b',
    pt: { quoi: 'Associe cada foto a uma marcação', comment: ' com o botão «Marcação»; as que ainda não têm ficam em «Não associadas».' },
    fr: { quoi: 'Reliez chaque photo à un rendez-vous', comment: " avec le bouton «\u00a0RDV\u00a0»\u00a0; celles qui n'en ont pas restent dans «\u00a0Non associées\u00a0»." },
  },
  {
    icone: ClipboardList, teinte: 'a',
    pt: { quoi: 'Junte-as a um relatório', comment: ' com o botão «Relatório»: cada foto fica num só relatório, e um relatório reúne várias fotos.' },
    fr: { quoi: 'Joignez-les à un rapport', comment: ' avec le bouton «\u00a0Rapport\u00a0»\u00a0: une photo va dans un seul rapport, et un rapport en réunit plusieurs.' },
  },
  {
    icone: FileText, teinte: 't',
    pt: { quoi: 'Descarregue o PDF do relatório', comment: ' no ecrã Relatórios de obra: as fotos marcadas no relatório aparecem no PDF.' },
    fr: { quoi: 'Téléchargez le PDF du rapport', comment: " dans l'écran Rapports de chantier\u00a0: les photos cochées dans le rapport y figurent." },
  },
] as const

/** Mode d'emploi en quatre étapes, ouvert d'office sauf au téléphone, où il cacherait les photos. */
export default function CommentCaMarche() {
  const langue = useLocale() === 'pt' ? 'pt' : 'fr'
  const [ouvert, setOuvert] = useState(() => window.innerWidth > LARGEUR_TELEPHONE)
  return (
    <details className="card fo-como" open={ouvert} onToggle={(e) => setOuvert(e.currentTarget.open)}>
      <summary><Tuile icone={Lightbulb} teinte="y" />{langue === 'pt' ? 'Como funciona?' : 'Comment ça marche\u00a0?'}<ChevronDown className="i chv" aria-hidden="true" /></summary>
      <ol>
        {ETAPES.map((etape) => (
          <li key={etape.teinte}><Tuile icone={etape.icone} teinte={etape.teinte} /><p><b>{etape[langue].quoi}</b>{etape[langue].comment}</p></li>
        ))}
      </ol>
    </details>
  )
}
