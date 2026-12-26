'use client'

import NextImage from 'next/image'
import { ClipboardList } from 'lucide-react'
import { useLocale } from '@/lib/i18n/context'
import { Champ } from '../../commun/Champ'
import { COUPER } from '../../commun/classes'
import { Statut, type TonStatut } from '../../commun/Etiquettes'
import { compteInsecable, jourMoisAnnee, POINT } from '../../commun/formats'
import { useCadre } from '../cadre'
import { Section } from '../Section'

/** Fiche de rapport, telle que l'onglet Rapports l'enregistre dans le navigateur : rien n'y est garanti. */
type Rapport = Readonly<Record<string, unknown>>
const texte = (rapport: Rapport, champ: string): string => {
  const valeur = rapport[champ]
  return typeof valeur === 'string' || typeof valeur === 'number' ? String(valeur) : ''
}

/** « 05/06/2030 » pour « 2030-06-05 » ; une date écrite autrement reste telle quelle. */
const dateLue = (date: string): string => (/^\d{4}-\d{2}-\d{2}$/.test(date) ? date.split('-').reverse().join('/') : date)

const ETATS_DU_RAPPORT: Readonly<Record<string, readonly [ton: TonStatut, pt: string, fr: string]>> = {
  termine: ['ok', 'Concluído', 'Terminé'],
  en_cours: ['yel', 'Em curso', 'En cours'],
  a_reprendre: ['warn', 'A retomar', 'À reprendre'],
}

/** Une phrase entre deux blocs ne les touche pas. */
const ESPACE = { margin: '10px 0' }

/** Rapport d'intervention et photos, ajoutés au PDF que l'on fait maintenant. */
export function Joints() {
  const isPt = useLocale() === 'pt'
  const { ed, lecture } = useCadre()
  const { availableRapports: rapports, attachedRapportId, setAttachedRapportId, selectedPhotoIds } = ed
  // Un document enregistré ne garde ni rapport ni photo : en lecture, il n'y a jamais rien à montrer.
  if (lecture) return null
  const rapport = rapports.find(({ id }) => id === attachedRapportId)
  const choisis = [
    rapport && texte(rapport, 'rapportNumber'),
    selectedPhotoIds.size > 0 && compteInsecable(selectedPhotoIds.size, isPt ? 'foto' : 'photo', isPt ? 'fotos' : 'photos', isPt),
  ].filter(Boolean)
  const invite = isPt ? 'Juntar um relatório ou fotos da obra' : 'Joindre un rapport ou des photos du chantier'
  const sansDate = isPt ? 'sem data' : 'sans date'
  return (
    <Section cle="joints" titre={isPt ? 'RELATÓRIO E FOTOS A ANEXAR' : 'RAPPORT ET PHOTOS À JOINDRE'} resume={<span>{choisis.length > 0 ? choisis.join(POINT) : invite}</span>}>
      <Champ
        genre="liste" icone={ClipboardList} couleur="a" libelle={isPt ? 'Relatório' : 'Rapport'} value={attachedRapportId ?? ''} disabled={rapports.length === 0}
        onChange={(e) => setAttachedRapportId(e.target.value || null)}
        aide={rapports.length === 0 ? aucunRapport(isPt) : undefined}
      >
        <option value="">{isPt ? 'Nenhum' : 'Aucun'}</option>
        {rapports.map((fiche) => (
          <option key={texte(fiche, 'id')} value={texte(fiche, 'id')}>
            {[texte(fiche, 'rapportNumber'), texte(fiche, 'motif').slice(0, 50), dateLue(texte(fiche, 'interventionDate')) || sansDate].filter(Boolean).join(' · ')}
          </option>
        ))}
      </Champ>
      {rapport && <RapportChoisi rapport={rapport} />}
      <Photos />
      <p className="cap" style={ESPACE}>
        {isPt
          ? 'O relatório e as fotos só entram no PDF feito agora: não ficam guardados com o documento. Ao reabri-lo, escolha-os de novo.'
          : "Le rapport et les photos n'entrent que dans le PDF fait maintenant : ils ne sont pas enregistrés avec le document. À sa réouverture, choisissez-les de nouveau."}
      </p>
    </Section>
  )
}

const aucunRapport = (isPt: boolean): string => (isPt
  ? 'Nenhum relatório disponível. Crie primeiro um relatório no separador Relatórios.'
  : "Aucun rapport disponible. Créez d'abord un rapport dans l'onglet Rapports.")

/** L'essentiel du rapport choisi, pour vérifier que c'est le bon. */
function RapportChoisi({ rapport }: Readonly<{ rapport: Rapport }>) {
  const isPt = useLocale() === 'pt'
  const lire = (champ: string) => texte(rapport, champ)
  const etat = ETATS_DU_RAPPORT[lire('status')]
  const debut = lire('startTime') && (isPt ? `das ${lire('startTime')}` : `de ${lire('startTime')}`)
  const fin = lire('endTime') && (isPt ? `às ${lire('endTime')}` : `à ${lire('endTime')}`)
  const travaux = Array.isArray(rapport.travaux) ? rapport.travaux.length : 0
  const lignes = [
    lire('motif'),
    [dateLue(lire('interventionDate')), debut, fin].filter(Boolean).join(' '),
    lire('siteAddress'),
    travaux > 0 && compteInsecable(travaux, isPt ? 'trabalho realizado' : 'travail réalisé', isPt ? 'trabalhos realizados' : 'travaux réalisés', isPt),
  ].filter(Boolean)
  return (
    <p className="cap" style={COUPER}>
      <b>{lire('rapportNumber')}</b>{' '}
      {etat && <Statut ton={etat[0]}>{isPt ? etat[1] : etat[2]}</Statut>}{' '}
      {lignes.join(' · ')}
    </p>
  )
}

/** Photos de chantier de l'application mobile, à cocher. */
function Photos() {
  const isPt = useLocale() === 'pt'
  const { ed } = useCadre()
  const { availablePhotos: photos, photosLoading, selectedPhotoIds: choisies, setSelectedPhotoIds, togglePhotoSelection } = ed
  if (photosLoading) return <p className="cap" role="status">{isPt ? 'A carregar as fotos…' : 'Chargement des photos…'}</p>
  if (photos.length === 0) {
    return (
      <p className="cap">
        {isPt
          ? 'Nenhuma foto disponível. Tire fotos na aplicação móvel (separador Documentos → Fotos de obra).'
          : "Aucune photo disponible. Prenez des photos depuis l'application mobile (onglet Documents → Photos Chantier)."}
      </p>
    )
  }
  const nombre = choisies.size
  const jointes = isPt
    ? `${compteInsecable(nombre, 'foto selecionada', 'fotos selecionadas', isPt)}, em anexo ao PDF`
    : `${compteInsecable(nombre, 'photo sélectionnée', 'photos sélectionnées', isPt)}, en annexe du PDF`
  const aide = isPt
    ? 'Fotos geolocalizadas e com data e hora, tiradas na aplicação móvel. São acrescentadas em anexo ao PDF.'
    : "Photos géolocalisées et horodatées prises depuis l'application mobile. Elles sont ajoutées en annexe du PDF."
  return (
    <>
      <p className="cap" role="status" style={ESPACE}>{nombre > 0 ? jointes : aide}</p>
      <div className="oc-pre">
        <button type="button" className="chip" onClick={() => setSelectedPhotoIds(new Set(photos.map(({ id }) => id)))}>{isPt ? 'Selecionar tudo' : 'Tout sélectionner'}</button>
        {nombre > 0 && <button type="button" className="chip" onClick={() => setSelectedPhotoIds(new Set())}>{isPt ? 'Desselecionar tudo' : 'Tout désélectionner'}</button>}
      </div>
      <div className="oc-fotos" style={{ maxHeight: 460, overflowY: 'auto' }}>
        {photos.map(({ id, url, label, taken_at: prise }) => (
          <label key={id} className="oc-foto">
            <input type="checkbox" checked={choisies.has(id)} onChange={() => togglePhotoSelection(id)} />
            <span className="fo-img"><NextImage src={url} alt="" width={240} height={180} unoptimized /></span>
            <small style={COUPER}>{[label || (isPt ? 'Foto de obra' : 'Photo chantier'), prise && jourMoisAnnee(new Date(prise))].filter(Boolean).join(' · ')}</small>
          </label>
        ))}
      </div>
    </>
  )
}
