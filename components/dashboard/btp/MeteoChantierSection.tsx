'use client'

import { useState, useEffect } from 'react'
import { toast } from 'sonner'
import { useMeteoObras } from '@/hooks/dashboard/useMeteoObras'
import { useBTPData } from '@/lib/hooks/use-btp-data'
import type { Pays } from '@/lib/btp/geocodage'
import { supabase } from '@/lib/supabase'
import { SEUILS_ALERTE_METEO, type JourPrevu as DayForecast } from '@/lib/btp/alerte-meteo'
import type { DevisChoix } from '@/lib/btp/meteo-lieux'
import { villeProbable, type LieuDeMeteo } from '@/lib/btp/meteo-positions'
import type { CarteMeteo, EchecMeteo } from '@/lib/btp/meteo-previsions'
import { PREFIXE_CARTE_DEVIS, libelleChoixDevis } from '@/lib/btp/lieu-devis'

type AlertLevel = 'ok' | 'vigilance' | 'rouge'

interface DayAlert {
  dayIndex: number
  level: AlertLevel
  reasons: string[]
}

interface ChantierMeteo {
  chantier: LieuDeMeteo
  forecast: DayForecast[]
  alert: AlertLevel
  alertReasons: string[]
  dayAlerts: DayAlert[]
  mainAlertDay: DayAlert | null
}

const WEATHER_ICONS: Record<number, string> = {
  0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️',
  45: '🌫️', 48: '🌫️',
  51: '🌦️', 53: '🌦️', 55: '🌧️',
  61: '🌧️', 63: '🌧️', 65: '🌧️',
  71: '🌨️', 73: '🌨️', 75: '🌨️',
  80: '🌧️', 81: '🌧️', 82: '🌧️',
  95: '⛈️', 96: '⛈️', 99: '⛈️',
}

function getWeatherIcon(code: number): string {
  return WEATHER_ICONS[code] || '🌤️'
}

// Libellés portugais, à l'affichage seulement, des statuts de chantier enregistrés en français (mêmes libellés que la
// liste des obras) et du message d'erreur renvoyé par useBTPData (lib/hooks/use-btp-data.ts).
const STATUTS_PT: Record<string, string> = { 'En attente': 'Pendente', 'En cours': 'Em curso', 'Terminé': 'Concluída', 'Annulé': 'Anulada' }
const ERREURS_CHARGEMENT_PT: Record<string, string> = { 'Erreur de chargement': 'erro de carregamento' }

function classifyAlert(forecast: DayForecast[]): {
  alert: AlertLevel
  reasons: string[]
  dayAlerts: DayAlert[]
  mainAlertDay: DayAlert | null
} {
  let level: AlertLevel = 'ok'
  const allReasons: string[] = []
  const dayAlerts: DayAlert[] = []
  let mainAlertDay: DayAlert | null = null

  for (let i = 0; i < Math.min(forecast.length, 5); i++) {
    const day = forecast[i]
    const dayReasons: string[] = []
    let dayLevel: AlertLevel = 'ok'

    if (day.windMax > SEUILS_ALERTE_METEO.ventKmh) {
      dayLevel = 'rouge'
      dayReasons.push(`Vent ${Math.round(day.windMax)} km/h`)
    }
    if (day.tempMin < SEUILS_ALERTE_METEO.gelC) {
      dayLevel = dayLevel === 'rouge' ? 'rouge' : 'vigilance'
      dayReasons.push(`Gel ${Math.round(day.tempMin)}°C`)
    }
    if (day.rain > SEUILS_ALERTE_METEO.pluieMm) {
      dayLevel = dayLevel === 'rouge' ? 'rouge' : 'vigilance'
      dayReasons.push(`Pluie ${day.rain}mm`)
    }
    if (day.tempMax > SEUILS_ALERTE_METEO.chaleurC) {
      dayLevel = dayLevel === 'rouge' ? 'rouge' : 'vigilance'
      dayReasons.push(`Chaleur ${Math.round(day.tempMax)}°C`)
    }

    if (dayLevel !== 'ok') {
      const alert: DayAlert = { dayIndex: i, level: dayLevel, reasons: dayReasons }
      dayAlerts.push(alert)
      if (!mainAlertDay || dayLevel === 'rouge') mainAlertDay = alert
      allReasons.push(...dayReasons.map(r => `${r} le ${day.date}`))
    }

    if (dayLevel === 'rouge') level = 'rouge'
    else if (dayLevel === 'vigilance' && level !== 'rouge') level = 'vigilance'
  }

  return { alert: level, reasons: [...new Set(allReasons)], dayAlerts, mainAlertDay }
}

function formatDayShort(dateStr: string, isPt?: boolean): string {
  const d = new Date(dateStr + 'T12:00:00')
  const weekday = d.toLocaleDateString(isPt ? 'pt-PT' : 'fr-FR', { weekday: 'short' })
  const day = d.getDate()
  return `${weekday.charAt(0).toUpperCase() + weekday.slice(1)} ${day}`
}

// Seuils et consignes issus de la pratique française (elle cite le Code du travail et la réglementation) : au Portugal,
// les consignes de vent et de chaleur restent des conseils, sans interdiction ni texte de loi portugais qui n'ont pas été
// vérifiés (limites du fabricant de la grue, plan de segurança e saúde de l'obra). Le pays décide de la consigne, la
// langue de ses mots.
const CONSIGNES_VENT: Record<Pays, Record<'pt' | 'fr', string>> = {
  PT: {
    pt: 'Trabalhos em andaimes e com grua desaconselhados: respeite os limites do fabricante e o plano de segurança e saúde. Prever trabalhos interiores.',
    fr: 'travaux sur échafaudage et à la grue déconseillés : respectez les limites du fabricant et le plan de sécurité et de santé. Prévoir des travaux intérieurs.',
  },
  FR: {
    pt: 'PROIBIDO trabalhar em andaimes e com grua (regulamentação francesa). Só são autorizados trabalhos interiores.',
    fr: 'INTERDICTION échafaudage et grue (réglementation). Seuls les lots intérieurs autorisés.',
  },
}

const CONSIGNES_CHALEUR: Record<Pays, Record<'pt' | 'fr', string>> = {
  PT: { pt: 'Prever horários de trabalho adaptados.', fr: 'prévoir des horaires de travail adaptés.' },
  FR: { pt: 'Horários de trabalho adaptados obrigatórios (Code du travail francês).', fr: 'horaires aménagés obligatoires (Code du travail).' },
}

const SEUILS_BTP: Record<Pays, Record<'pt' | 'fr', string>> = {
  PT: {
    pt: 'Limiares de obra: 🌧️ Chuva > 5 mm = sem rebocos/betonagem • 💨 Vento > 60 km/h = grua/andaimes desaconselhados • ❄️ Gelo = sem alvenaria • 🌡️ > 33 °C = horários adaptados',
    fr: 'Seuils BTP : 🌧️ Pluie > 5mm = pas de ravalement/béton • 💨 Vent > 60 km/h = grue/échafaudage déconseillés • ❄️ Gel = pas de maçonnerie • 🌡️ > 33°C = horaires adaptés',
  },
  FR: {
    pt: 'Limiares de obra: 🌧️ Chuva > 5 mm = sem rebocos/betonagem • 💨 Vento > 60 km/h = paragem da grua e dos andaimes • ❄️ Gelo = sem alvenaria • 🌡️ > 33 °C = horários adaptados obrigatórios',
    fr: 'Seuils BTP : 🌧️ Pluie > 5mm = pas de ravalement/béton • 💨 Vent > 60 km/h = arrêt grue/échafaudage • ❄️ Gel = pas de maçonnerie • 🌡️ > 33°C = horaires aménagés obligatoires',
  },
}

function getBTPImpactMessage(day: DayForecast, pays: Pays, isPt?: boolean): string | null {
  if (day.windMax > 60) {
    const vent = Math.round(day.windMax)
    return isPt ? `Vento ${vent} km/h. ${CONSIGNES_VENT[pays].pt}` : `Vent ${vent} km/h — ${CONSIGNES_VENT[pays].fr}`
  }
  if (day.rain > 5) {
    return isPt
      ? `Chuva de ${day.rain} mm prevista. Rebocos de fachada desaconselhados. Prever trabalhos interiores ou adiar.`
      : `Pluie ${day.rain}mm prévue — ravalement façade déconseillé. Prévoir travaux intérieurs ou report.`
  }
  if (day.tempMin < 0) {
    return isPt
      ? `Gelo ${Math.round(day.tempMin)} °C. Sem alvenaria nem betonagem. Risco de fissuração.`
      : `Gel ${Math.round(day.tempMin)}°C — pas de maçonnerie ni béton. Risque de fissuration.`
  }
  if (day.tempMax > 33) {
    const chaleur = Math.round(day.tempMax)
    return isPt ? `Calor ${chaleur} °C. ${CONSIGNES_CHALEUR[pays].pt}` : `Chaleur ${chaleur}°C — ${CONSIGNES_CHALEUR[pays].fr}`
  }
  return null
}

function getAlertBadgeLabel(m: ChantierMeteo, isPt?: boolean): { label: string; className: string } {
  if (m.alert === 'rouge' && m.mainAlertDay) {
    const day = m.forecast[m.mainAlertDay.dayIndex]
    const dayName = formatDayShort(day.date, isPt)
    if (day.windMax > 60) return { label: `🔴 ${isPt ? 'Vento forte' : 'Vent fort'} ${dayName.split(' ')[0].toLowerCase()}`, className: 'v5-badge v5-badge-red' }
    return { label: `🔴 ${isPt ? 'Alerta' : 'Alerte'} ${dayName.split(' ')[0].toLowerCase()}`, className: 'v5-badge v5-badge-red' }
  }
  if (m.alert === 'vigilance' && m.mainAlertDay) {
    const day = m.forecast[m.mainAlertDay.dayIndex]
    const dayName = formatDayShort(day.date, isPt)
    if (day.rain > 5) return { label: `⚠️ ${isPt ? 'Chuva' : 'Pluie'} ${dayName.split(' ')[0].toLowerCase()}`, className: 'v5-badge v5-badge-orange' }
    if (day.tempMin < 0) return { label: `❄️ ${isPt ? 'Gelo' : 'Gel'} ${dayName.split(' ')[0].toLowerCase()}`, className: 'v5-badge v5-badge-orange' }
    if (day.tempMax > 33) return { label: `🌡️ ${isPt ? 'Calor' : 'Chaleur'} ${dayName.split(' ')[0].toLowerCase()}`, className: 'v5-badge v5-badge-orange' }
    return { label: `⚠️ ${isPt ? 'Aviso' : 'Vigilance'} ${dayName.split(' ')[0].toLowerCase()}`, className: 'v5-badge v5-badge-orange' }
  }
  return { label: isPt ? '✅ Sem alertas' : `✅ RAS`, className: 'v5-badge v5-badge-green' }
}

function meteoDeLaCarte({ chantier, previsions }: CarteMeteo): ChantierMeteo {
  const { alert, reasons, dayAlerts, mainAlertDay } = classifyAlert(previsions)
  return { chantier, forecast: previsions, alert, alertReasons: reasons, dayAlerts, mainAlertDay }
}

/** Un chantier sans prévisions, et pourquoi. */
function nomDeLEchec({ chantier, raison, statut }: EchecMeteo, isPt?: boolean): string {
  const raisons: Record<EchecMeteo['raison'], string> = {
    'adresse introuvable': chantier.ville || chantier.adresse,
    'position invalide': isPt ? 'coordenadas inválidas' : 'coordonnées invalides',
    service: `${isPt ? 'erro da API' : 'API erreur'} ${statut}`,
    'réponse vide': isPt ? 'dados vazios' : 'données vides',
    inattendu: isPt ? 'erro inesperado' : 'exception',
  }
  return `${chantier.titre} (${raisons[raison]})`
}

/** Textes qui renvoient vers l'écran des chantiers : le salarié qui le consulte seulement ne peut rien y créer. */
const TEXTES_CHANTIERS = {
  gestion: {
    aucun: { fr: 'Créez des chantiers dans la section Chantiers pour voir les prévisions météo.', pt: 'Crie obras na secção Obras para ver as previsões meteorológicas.' },
    sansVille: { fr: 'Ajoutez la ville dans la section Chantiers pour activer la météo.', pt: 'Adicione a cidade na secção Obras para ativar a meteorologia.' },
  },
  consultation: {
    aucun: { fr: 'Aucun chantier en cours ne vous est affecté : les prévisions de vos chantiers s’afficheront ici.', pt: 'Não lhe está atribuída nenhuma obra em curso: as previsões das suas obras aparecerão aqui.' },
    sansVille: { fr: 'Votre responsable doit y indiquer la ville pour activer la météo.', pt: 'O seu responsável tem de indicar a cidade para ativar a meteorologia.' },
  },
} as const

/**
 * `importDevis` : le compte lit-il les devis ? Sinon (salarié de terrain, 25/11/2026 : il ne reçoit que la météo de
 * ses chantiers), ni bouton « Importer une adresse depuis un devis », ni lieux de devis suivis : sa liste de devis
 * serait vide, et des lieux gardés sur un appareil partagé ne le concernent pas.
 * `gestionChantiers` : peut-il créer et modifier les chantiers ? Sinon, les messages ne l'invitent pas à le faire.
 * `pays` : celui de la fiche d'une société BTP (recherche des adresses, consignes) ; absent pour l'artisan, qui suit la langue.
 */
export function MeteoChantierSection({ userId, authUserId: authUserIdProp, isPt, importDevis = true, gestionChantiers = true, devisParLeServeur = false, pays }: {
  userId: string; authUserId?: string; isPt?: boolean; importDevis?: boolean; gestionChantiers?: boolean
  /** Compte invité dans une société : ses devis sont ceux de l'entreprise, lus par le serveur. */
  devisParLeServeur?: boolean
  pays?: Pays
}) {
  const textesChantiers = TEXTES_CHANTIERS[gestionChantiers ? 'gestion' : 'consultation']
  // Use auth user ID from prop (matches ChantiersBTPV2 cache key), fallback to resolving
  const [authUserId, setAuthUserId] = useState(authUserIdProp || userId)
  useEffect(() => {
    if (authUserIdProp) { setAuthUserId(authUserIdProp); return }
    supabase.auth.getUser().then(({ data }) => {
      if (data?.user?.id) setAuthUserId(data.user.id)
    })
  }, [authUserIdProp])

  const { items: chantiers, loading: chantiersLoading, error: chantiersError } = useBTPData<LieuDeMeteo>({
    table: 'chantiers',
    artisanId: userId,
    userId: authUserId,
  })
  const {
    paysSociete, actifs: chantiersActifs, sansLieu: chantiersSansLocalisation, lieux: lieuxDevis, cartesLieux, elements: elementsMeteo,
    cartes, echecs, derniersEchecs, erreur, enChargement: meteoLoading, devis: devisChoix, erreurDevis, lireDevis,
    actualiser, reessayer, importer, retirer: retirerLieuDevis,
  } = useMeteoObras({
    chantiers, chantiersEnLecture: chantiersLoading, compte: authUserId, ficheId: userId, pays, isPt: isPt === true, importDevis, devisParLeServeur,
  })
  const meteoData = cartes.map(meteoDeLaCarte)
  const debugInfo = derniersEchecs.length > 0 &&
    `${isPt ? 'Meteorologia indisponível para:' : 'Météo indisponible pour :'} ${derniersEchecs.map(echec => nomDeLEchec(echec, isPt)).join(', ')}`
  const [choixDevisOuvert, setChoixDevisOuvert] = useState(false)

  /** Ouvre la liste des devis (rechargée à chaque ouverture : un devis vient peut-être d'être créé). */
  const ouvrirChoixDevis = () => {
    if (choixDevisOuvert) { setChoixDevisOuvert(false); return }
    setChoixDevisOuvert(true)
    lireDevis()
  }

  const importerLieuDevis = (devis: DevisChoix) => {
    // La liste est désactivée pendant un chargement : pas de course avec « Actualiser ».
    const nouveau = importer(devis)
    setChoixDevisOuvert(false)
    const ref = nouveau.numero || (isPt ? 'rascunho' : 'brouillon')
    toast.success(isPt
      ? `Meteorologia adicionada para o local do orçamento ${ref}.${nouveau.source === 'client' ? ' Sem local de intervenção no orçamento: é a morada do cliente.' : ''}`
      : `Météo ajoutée pour le lieu du devis ${ref}.${nouveau.source === 'client' ? ' Pas de lieu d’intervention sur ce devis : c’est l’adresse du client.' : ''}`)
  }

  // Les indicateurs comptent les chantiers seulement ; les lieux de devis ont leurs cartes à part.
  const meteoChantiers = meteoData.filter(m => !m.chantier.id.startsWith(PREFIXE_CARTE_DEVIS))
  const meteoParCarte = new Map(meteoData.map(m => [m.chantier.id, m]))
  const nbOk = meteoChantiers.filter(m => m.alert === 'ok').length
  const nbVigilance = meteoChantiers.filter(m => m.alert === 'vigilance').length
  const nbRouge = meteoChantiers.filter(m => m.alert === 'rouge').length
  const nbGel = meteoChantiers.reduce((n, m) => n + (m.forecast.slice(0, 7).some(d => d.tempMin < 0) ? 1 : 0), 0)

  if (chantiersLoading) return <div style={{ textAlign: 'center', padding: 48, color: '#999' }}>{isPt ? 'A carregar obras...' : 'Chargement des chantiers...'}</div>

  return (
    <div className="v5-fade">
      <div className="v5-pg-t" style={{ display: 'flex', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div style={{ flex: 1 }}>
          <h1>{isPt ? 'Meteorologia das obras' : 'Météo chantiers'}</h1>
          <p>{isPt ? 'Previsões automáticas por obra · dados Open-Meteo' : 'Prévisions automatiques par chantier — données Open-Meteo'}</p>
        </div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          {/* Désactivé pendant un chargement : sa fin remplacerait les cartes, sans le lieu importé entre-temps. */}
          {importDevis && (
            <button className="v5-btn" onClick={ouvrirChoixDevis} disabled={meteoLoading} aria-expanded={choixDevisOuvert}>
              📄 {isPt ? 'Importar morada de um orçamento' : 'Importer une adresse depuis un devis'}
            </button>
          )}
          {(meteoData.length > 0 || elementsMeteo.length > 0) && (
            <button className="v5-btn v5-btn-p" onClick={() => { setChoixDevisOuvert(false); void actualiser({ viderAvant: true }) }} disabled={meteoLoading}>
              {meteoLoading ? (isPt ? 'A carregar...' : 'Chargement...') : (isPt ? 'Atualizar' : 'Actualiser')}
            </button>
          )}
        </div>
      </div>

      {/* Choix du devis dont le lieu d'intervention reçoit ses prévisions */}
      {importDevis && choixDevisOuvert && (
        <div className="encadre-doux" style={{ background: 'var(--tv-info-bg, #E3F2FD)', borderRadius: 6, padding: 12, border: '1px solid var(--tv-info-bg, #90CAF9)', marginBottom: '.75rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8 }}>
            <label htmlFor="meteo-choix-devis" className="libelle-champ" style={{ fontSize: 11, fontWeight: 600, color: '#1565C0' }}>
              📄 {isPt ? 'Local de intervenção de um orçamento' : 'Lieu d’intervention d’un devis'}
            </label>
            <button className="v5-btn v5-btn-sm" onClick={() => setChoixDevisOuvert(false)} aria-label={isPt ? 'Fechar' : 'Fermer'}>✕</button>
          </div>
          {contenuChoixDevis()}
          <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #666)', marginTop: 6 }}>
            {isPt
              ? 'As previsões deste local aparecem abaixo das obras. O orçamento não é alterado.'
              : 'Les prévisions de ce lieu s’affichent sous les chantiers. Le devis n’est pas modifié.'}
          </div>
        </div>
      )}

      {/* KPIs */}
      <div className="v5-kpi-g">
        <div className="v5-kpi meteo-kpi" style={{ borderLeft: '4px solid #4CAF50' }}>
          <div className="v5-kpi-l">{isPt ? 'Obras OK' : 'Chantiers OK'}</div>
          <div className="v5-kpi-v" style={{ color: '#4CAF50' }}>{meteoLoading ? '...' : nbOk}</div>
          <div className="v5-kpi-s">{isPt ? 'sem alerta' : "pas d'alerte"}</div>
        </div>
        <div className="v5-kpi meteo-kpi" style={{ borderLeft: '4px solid #FFA726' }}>
          <div className="v5-kpi-l">{isPt ? 'Avisos' : 'Vigilance'}</div>
          <div className="v5-kpi-v" style={{ color: '#FFA726' }}>{meteoLoading ? '...' : nbVigilance}</div>
          <div className="v5-kpi-s">{isPt ? 'chuva prevista' : 'pluie prévue'}</div>
        </div>
        <div className="v5-kpi meteo-kpi" style={{ borderLeft: '4px solid #EF5350' }}>
          <div className="v5-kpi-l">{isPt ? 'Alerta vermelho' : 'Alerte rouge'}</div>
          <div className="v5-kpi-v" style={{ color: '#EF5350' }}>{meteoLoading ? '...' : nbRouge}</div>
          <div className="v5-kpi-s">{isPt ? 'vento > 60 km/h' : 'vent > 60 km/h'}</div>
        </div>
        <div className="v5-kpi hl">
          <div className="v5-kpi-l">{isPt ? 'Dia de gelo previsto' : 'Jour de gel prévu'}</div>
          <div className="v5-kpi-v">{meteoLoading ? '...' : nbGel}</div>
          <div className="v5-kpi-s">{isPt ? 'nenhum esta semana' : 'aucun cette semaine'}</div>
        </div>
      </div>

      {/* Debug info — visible en dev pour diagnostic */}
      {chantiersActifs.length === 0 && chantiers.length > 0 && (
        <div className="v5-al info" style={{ marginBottom: '.75rem', fontSize: 11 }}>
          {isPt
            ? `${chantiers.length} obra(s) carregada(s), mas nenhuma ativa (estados: ${chantiers.map(c => STATUTS_PT[c.statut] ?? c.statut).join(', ')}). Apenas são apresentadas as obras "Em curso" ou "Pendente".`
            : `${chantiers.length} chantier(s) chargés, mais aucun actif (statuts: ${chantiers.map(c => c.statut).join(', ')}). Seuls les chantiers "En cours" ou "En attente" sont affichés.`
          }
        </div>
      )}

      {/* Aucun chantier */}
      {chantiersActifs.length === 0 && chantiers.length === 0 && !chantiersError && (
        <div className="v5-card etat-vide" style={{ textAlign: 'center', padding: '3rem 2rem' }}>
          <div className="etat-vide-ic" style={{ fontSize: 48, marginBottom: 16 }}>🏗️</div>
          <h3 className="etat-vide-t" style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>{isPt ? 'Nenhuma obra ativa' : 'Aucun chantier actif'}</h3>
          <p style={{ fontSize: 12, color: '#999' }}>{isPt ? textesChantiers.aucun.pt : textesChantiers.aucun.fr}</p>
        </div>
      )}

      {/* Erreur chargement chantiers */}
      {chantiersError && (
        <div className="v5-al warning" style={{ marginBottom: '.75rem' }}>
          {isPt ? 'Erro ao carregar as obras.' : 'Erreur lors du chargement des chantiers.'}
          <span className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-warn-ink, #666)', marginLeft: 8 }}>({isPt ? ERREURS_CHARGEMENT_PT[chantiersError] ?? chantiersError : chantiersError})</span>
        </div>
      )}

      {/* Chantiers sans adresse */}
      {chantiersSansLocalisation.length > 0 && (
        <div className="v5-al info" style={{ marginBottom: '.75rem' }}>
          <strong>{chantiersSansLocalisation.length} {isPt ? 'obra(s) sem cidade' : 'chantier(s) sans ville'}</strong>{isPt ? '. ' : ' — '}{isPt ? textesChantiers.sansVille.pt : textesChantiers.sansVille.fr}
          <div className="aide-champ" style={{ fontSize: 11, marginTop: 4, color: 'var(--tv-info, #666)' }}>
            {chantiersSansLocalisation.slice(0, 5).map(c => c.titre).join(', ')}{chantiersSansLocalisation.length > 5 ? '...' : ''}
          </div>
        </div>
      )}

      {/* Erreur météo */}
      {erreur && (
        <div className="v5-al warning" style={{ marginBottom: '.75rem' }}>
          {phraseDErreur()}
          <button className="v5-btn v5-btn-p" style={{ marginLeft: 12, fontSize: 11 }} disabled={meteoLoading} onClick={() => { setChoixDevisOuvert(false); void reessayer() }}>{isPt ? 'Tentar novamente' : 'Réessayer'}</button>
        </div>
      )}

      {/* Debug info partiel */}
      {debugInfo && (
        <div className="v5-al info" style={{ marginBottom: '.75rem', fontSize: 11 }}>
          {debugInfo}
        </div>
      )}

      {/* Section title */}
      {meteoChantiers.length > 0 && (
        <div className="v5-st" style={{ marginBottom: '.5rem' }}>
          {isPt ? 'Previsões a 5 dias por obra' : 'Prévisions 5 jours par chantier'}
        </div>
      )}

      {/* Liste des chantiers — layout du mockup HTML v6 */}
      {meteoChantiers.map(m => carteMeteo(m))}

      {/* Lieux de devis suivis : une carte par lieu, même sans prévisions (pour pouvoir le retirer) */}
      {lieuxDevis.length > 0 && (
        <div className="v5-st" style={{ margin: '1rem 0 .5rem' }}>
          {isPt ? 'Locais de intervenção dos orçamentos' : 'Lieux d’intervention des devis'}
        </div>
      )}
      {lieuxDevis.map((lieu, i) => {
        const carte = cartesLieux[i]
        const suivi = { texte: lieu.lieu, retirer: () => retirerLieuDevis(lieu.devisId) }
        const m = meteoParCarte.get(carte.id)
        if (m) return carteMeteo(m, suivi)
        return (
          <div key={carte.id} className="v5-card" style={{ marginBottom: '.65rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: 13 }}>📄 {carte.titre}</span>
                <span className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)', marginLeft: 8 }}>{lieu.lieu}</span>
              </div>
              {boutonRetirer(suivi.retirer)}
            </div>
            <div className="impact-meteo" style={{ fontSize: 11, color: 'var(--tv-text-secondary, #888)', marginTop: '.5rem', padding: '.5rem', background: 'var(--tv-bg, #F5F5F5)', borderRadius: 4 }}>
              {messageSansPrevisions(carte.id)}
            </div>
          </div>
        )
      })}

      {/* Loading indicator for meteo */}
      {meteoLoading && elementsMeteo.length > 0 && (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#999', fontSize: 12 }}>
          {isPt ? 'A carregar previsões meteorológicas...' : 'Chargement des prévisions météo...'}
        </div>
      )}

      {/* Seuils BTP (pratique du pays de la société, voir getBTPImpactMessage) */}
      <div className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)', marginTop: '.75rem' }}>
        {SEUILS_BTP[paysSociete][isPt ? 'pt' : 'fr']}
      </div>
    </div>
  )

  function phraseDErreur() {
    if (erreur?.raison !== 'aucune prévision') return isPt ? 'Erro ao carregar os dados meteorológicos.' : 'Erreur lors du chargement des données météo.'
    return isPt
      ? `A geocodificação falhou para ${erreur.chantiers} obra(s). Verifique as moradas.`
      : `Géocodage échoué pour ${erreur.chantiers} chantier(s). Vérifiez les adresses.`
  }

  /** Liste des devis à importer, ou ce qui en tient lieu (chargement, erreur, aucun devis). */
  function contenuChoixDevis() {
    if (devisChoix === null) {
      return <div style={{ fontSize: 11, color: '#666' }}>{isPt ? 'A carregar os orçamentos...' : 'Chargement des devis...'}</div>
    }
    if (erreurDevis) {
      return <div style={{ fontSize: 11, color: 'var(--tv-red, #C62828)' }}>{isPt ? 'Não foi possível carregar os orçamentos. Tente novamente.' : 'Impossible de charger les devis. Réessayez.'}</div>
    }
    if (devisChoix.length === 0) {
      return <div className="aide-champ" style={{ fontSize: 11, color: 'var(--tv-text-mid, #666)' }}>{isPt ? 'Nenhum orçamento com local de intervenção ou morada do cliente.' : 'Aucun devis avec un lieu d’intervention ou une adresse du client.'}</div>
    }
    const liste = devisChoix
    return (
      // Désactivée pendant un chargement (voir le bouton d'ouverture).
      <select
        id="meteo-choix-devis"
        className="v5-fi"
        style={{ width: '100%', fontSize: 11 }}
        value=""
        disabled={meteoLoading}
        onChange={e => {
          const devis = liste.find(d => d.id === e.target.value)
          if (devis) importerLieuDevis(devis)
        }}
      >
        <option value="">{isPt ? 'Selecionar um orçamento...' : '— Sélectionner un devis —'}</option>
        {liste.map(d => (
          <option key={d.id} value={d.id} title={d.lieu.texte}>{libelleChoixDevis(d, d.lieu, !!isPt)}</option>
        ))}
      </select>
    )
  }

  /** Carte d'un lieu de devis sans prévisions : en cours de chargement, ou dernier essai échoué. */
  function messageSansPrevisions(carteId: string) {
    if (!echecs.has(carteId)) return isPt ? 'A carregar previsões meteorológicas...' : 'Chargement des prévisions météo...'
    // Une adresse introuvable reste en échec une journée (positionsPourMeteo) : la corriger dans le devis et réimporter
    // le devis donne une nouvelle adresse, donc un nouvel essai ; « Actualiser » ne sert que si le service était coupé.
    return isPt
      ? 'Previsões indisponíveis para este local (morada não encontrada ou serviço meteorológico inacessível). Se a morada estiver errada, corrija-a no orçamento e importe-o novamente; caso contrário, tente mais tarde com «Atualizar».'
      : 'Prévisions indisponibles pour ce lieu (adresse introuvable ou service météo injoignable). Si l’adresse est fausse, corrigez-la dans le devis puis réimportez-le ; sinon, réessayez plus tard avec « Actualiser ».'
  }

  function boutonRetirer(retirer: () => void) {
    const libelle = isPt ? 'Retirar este local da meteorologia' : 'Retirer ce lieu de la météo'
    return <button className="v5-btn v5-btn-sm" onClick={retirer} aria-label={libelle} title={libelle}>✕</button>
  }

  /** Carte de prévisions d'un chantier, ou d'un lieu de devis suivi (`suivi` : son texte entier et le bouton Retirer). */
  function carteMeteo(m: ChantierMeteo, suivi?: { texte: string; retirer: () => void }) {
        const badge = getAlertBadgeLabel(m, isPt)
        const cityShort = m.chantier.ville || villeProbable(m.chantier.adresse)
        // Find the worst alert day for the impact message
        const worstDay = m.mainAlertDay ? m.forecast[m.mainAlertDay.dayIndex] : null
        const worstDayLabel = worstDay ? formatDayShort(worstDay.date, isPt) : null
        const impactMsg = worstDay ? getBTPImpactMessage(worstDay, paysSociete, isPt) : null

        // Set of day indices with alerts for highlighting
        const alertDayIndices = new Set(m.dayAlerts.map(a => a.dayIndex))

        return (
          <div key={m.chantier.id} className="v5-card" style={{ marginBottom: '.65rem' }}>
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '.5rem' }}>
              <div>
                <span style={{ fontWeight: 600, fontSize: 13 }}>{suivi ? '📄' : '🏗️'} {m.chantier.titre}</span>
                <span className="aide-champ" style={{ fontSize: 10, color: 'var(--tv-text-mid, #999)', marginLeft: 8 }} title={suivi?.texte}>{cityShort}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '.5rem' }}>
                <span className={badge.className}>{badge.label}</span>
                {suivi && boutonRetirer(suivi.retirer)}
              </div>
            </div>

            {/* 5-day forecast inline */}
            <div style={{ display: 'flex', gap: '1rem', marginTop: '.65rem', flexWrap: 'wrap' }}>
              {m.forecast.slice(0, 5).map((day, i) => {
                const hasAlert = alertDayIndices.has(i)
                const dayAlert = m.dayAlerts.find(a => a.dayIndex === i)
                const isRouge = dayAlert?.level === 'rouge'
                const bgColor = hasAlert ? (isRouge ? 'var(--tv-red-bg, #FFEBEE)' : 'var(--tv-warn-bg, #FFF3E0)') : undefined
                const textColor = hasAlert ? (isRouge ? 'var(--tv-red, #C62828)' : 'var(--tv-warn-ink, #E65100)') : 'var(--tv-text-mid, #999)'

                return (
                  <div key={i} className="mtc-jour" style={{
                    textAlign: 'center', flex: 1, minWidth: 60,
                    ...(bgColor ? { background: bgColor, borderRadius: 6, padding: 4 } : {}),
                  }}>
                    <div className="aide-champ" style={{ fontSize: 10, color: hasAlert ? textColor : 'var(--tv-text-mid, #999)', fontWeight: hasAlert ? 600 : 400 }}>
                      {formatDayShort(day.date, isPt)}
                    </div>
                    <div style={{ fontSize: 20 }}>
                      {day.windMax > 60 ? '💨' : getWeatherIcon(day.weatherCode)}
                    </div>
                    <div style={{ fontSize: 12, fontWeight: 600, color: hasAlert ? textColor : undefined }}>
                      {Math.round(day.tempMax)}°
                    </div>
                    <div className="mtc-detail" style={{ fontSize: 9, color: hasAlert ? textColor : 'var(--tv-text-mid, #999)' }}>
                      {day.rain > 1
                        ? (isPt ? `🌧 ${day.rain} mm` : `🌧 ${day.rain}mm`)
                        : `💨 ${Math.round(day.windMax)} km/h`
                      }
                    </div>
                  </div>
                )
              })}
            </div>

            {/* BTP impact alert message */}
            {impactMsg && worstDayLabel && (
              <div
                className="v5-al impact-meteo"
                style={{
                  marginTop: '.65rem',
                  background: m.alert === 'rouge' ? 'var(--tv-red-bg, #FFEBEE)' : 'var(--tv-warn-bg, #FFF3E0)',
                  color: m.alert === 'rouge' ? 'var(--tv-red, #C62828)' : 'var(--tv-warn-ink, #E65100)',
                  padding: '.5rem .75rem',
                  borderRadius: 4,
                  fontSize: 11,
                  lineHeight: 1.5,
                }}
              >
                {m.alert === 'rouge' ? '🔴' : '⚠️'}{' '}
                <strong>{worstDayLabel}{isPt ? ':' : ' :'}</strong>{' '}
                {impactMsg}
              </div>
            )}

            {/* RAS for OK chantiers */}
            {m.alert === 'ok' && (
              <div className="impact-meteo" style={{ fontSize: 11, color: 'var(--tv-text-secondary, #888)', marginTop: '.5rem', padding: '.5rem', background: 'var(--tv-bg, #F5F5F5)', borderRadius: 4 }}>
                {isPt ? 'Sem impacto meteorológico previsto esta semana.' : 'Pas d\'impact météo prévu cette semaine.'}
              </div>
            )}
          </div>
        )
  }
}
