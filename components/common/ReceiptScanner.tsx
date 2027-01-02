'use client'

import { useState, useRef, useCallback } from 'react'
import { Camera, Upload, X, Check, Loader2, ReceiptText, Percent } from 'lucide-react'
import { fetchAuthentifie } from '@/lib/fetch-authentifie'
import { useLocale } from '@/lib/i18n/context'
import { prixDuTicketHorsTaxes, type ArticleDuTicket } from '@/lib/ticket-scanne'

// ── Types ──

export interface ScannedLine {
  name: string
  qty: number
  unit: string
  unitPrice: number
  totalPrice: number
  selected: boolean
}

interface ReceiptScanResult {
  store: string
  date: string
  lines: Array<{
    name: string
    qty: number
    unit: string
    unitPrice: number
    totalPrice: number
  }>
  totalHT?: number
  totalTTC: number
  confidence: 'haute' | 'moyenne' | 'basse'
}

// ── Exported line for devis injection ──

// La fenêtre suit la langue de l'écran. Le serveur refuse en français, ou en anglais (session, trop de
// demandes) : `refus` le redit, selon le code de sa réponse ; `echec` pour tout le reste (réseau coupé).
const TEXTES = {
  fr: {
    titre: 'Scanner ticket de caisse', fermer: 'Fermer', ticket: 'Ticket',
    consigne: 'Prenez en photo votre ticket de caisse ou importez une image/PDF',
    photo: 'Photo', importer: 'Importer', analyse: 'Analyse du ticket en cours...',
    magasinInconnu: 'Magasin inconnu', unites: {} as Record<string, string>,
    aucunArticle: 'Aucun article trouvé sur le ticket. Essayez avec une photo plus nette.',
    confiance: { haute: 'Confiance haute', moyenne: 'Confiance moyenne', basse: 'Confiance basse' } as Record<string, string>,
    prixTicket: 'Prix du ticket', boutonTtc: 'TTC', boutonHorsTaxes: 'Hors taxes', ttc: 'TTC', horsTaxe: 'HT',
    tvaEnlevee: (taux: number) => `La TVA de ${taux}\u00a0% est enlevée avant la marge.`,
    tvaAjoutee: (taux: number) => `La TVA de ${taux}\u00a0% est ajoutée avant la marge : en franchise, vous ne la récupérez pas.`,
    prixGardes: 'Les prix du ticket sont gardés tels quels.',
    marge: 'Marge de revente', toutCocher: 'Tout sélectionner', toutDecocher: 'Tout désélectionner', articles: 'articles',
    prixAchat: 'Prix achat', prixRevente: 'Prix revente', margeBrute: 'Marge brute', totalTicket: 'Total ticket :',
    injecter: (nombre: number) => `Injecter ${nombre} article${nombre > 1 ? 's' : ''} dans le devis`,
    refus: {
      400: 'Image trop grande (5 Mo maximum)',
      401: 'Votre session a expiré. Reconnectez-vous.',
      429: 'Trop de demandes. Patientez une minute, puis réessayez.',
      503: 'Analyse indisponible pour le moment. Réessayez plus tard.',
    } as Record<number, string>,
    echec: 'Lecture du ticket impossible. Vérifiez votre connexion, puis réessayez.',
  },
  pt: {
    titre: 'Digitalizar talão de compra', fermer: 'Fechar', ticket: 'Talão',
    consigne: 'Tire uma fotografia ao talão de compra ou importe uma imagem ou um PDF',
    photo: 'Fotografia', importer: 'Importar', analyse: 'A analisar o talão...',
    magasinInconnu: 'Loja desconhecida', unites: { u: 'un', lot: 'lote', sac: 'saco' } as Record<string, string>,
    aucunArticle: 'Nenhum artigo encontrado no talão. Tente com uma fotografia mais nítida.',
    confiance: { haute: 'Fiabilidade alta', moyenne: 'Fiabilidade média', basse: 'Fiabilidade baixa' } as Record<string, string>,
    prixTicket: 'Preços do talão', boutonTtc: 'Com IVA', boutonHorsTaxes: 'Sem IVA', ttc: 'c/\u00a0IVA', horsTaxe: 's/\u00a0IVA',
    tvaEnlevee: (taux: number) => `O IVA de ${taux}\u00a0% é retirado antes da margem.`,
    tvaAjoutee: (taux: number) => `O IVA de ${taux}\u00a0% é somado antes da margem: em regime de isenção, não o pode deduzir.`,
    prixGardes: 'Os preços do talão são mantidos tal como estão.',
    marge: 'Margem de revenda', toutCocher: 'Selecionar tudo', toutDecocher: 'Desmarcar tudo', articles: 'artigos',
    prixAchat: 'Preço de compra', prixRevente: 'Preço de revenda', margeBrute: 'Margem bruta', totalTicket: 'Total do talão:',
    injecter: (nombre: number) => `Adicionar ${nombre} ${nombre > 1 ? 'artigos' : 'artigo'} ao orçamento`,
    refus: {
      400: 'Imagem demasiado grande (5 MB no máximo)',
      401: 'A sua sessão expirou. Inicie sessão novamente.',
      429: 'Demasiados pedidos. Aguarde um minuto e tente novamente.',
      503: 'Análise indisponível de momento. Tente novamente mais tarde.',
    } as Record<number, string>,
    echec: 'Não foi possível ler o talão. Verifique a ligação e tente novamente.',
  },
}

interface ReceiptScannerProps {
  onInject: (lines: ArticleDuTicket[], storeName?: string) => void
  onClose: () => void
  mode?: 'modal' | 'inline'
  /** Taux de TVA (%) du document qui reçoit les articles. */
  tauxTva: number
  /** Document avec TVA : il prend des prix hors taxes. Sans TVA (artisan en franchise) : ce que paie le client. */
  avecTva: boolean
}

export default function ReceiptScanner({ onInject, onClose, mode = 'modal', tauxTva, avecTva }: ReceiptScannerProps) {
  const [step, setStep] = useState<'upload' | 'scanning' | 'review'>('upload')
  const [scannedLines, setScannedLines] = useState<ScannedLine[]>([])
  const [storeName, setStoreName] = useState('')
  const [storeDate, setStoreDate] = useState('')
  const [totalTTC, setTotalTTC] = useState(0)
  const [confidence, setConfidence] = useState<string>('')
  const [margin, setMargin] = useState(15)
  const [prixTtc, setPrixTtc] = useState(true)
  const [error, setError] = useState('')
  const [previewUrl, setPreviewUrl] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const locale = useLocale()
  const textes = TEXTES[locale === 'pt' ? 'pt' : 'fr']

  const handleFile = useCallback(async (file: File) => {
    if (!file) return
    setError('')
    setStep('scanning')

    // Preview
    const reader = new FileReader()
    reader.onload = async (e) => {
      const base64 = e.target?.result as string
      setPreviewUrl(base64)
      let refus = textes.echec

      try {
        // La route exige le jeton de la session (getAuthUser ne lit que l'en-tête Authorization).
        const res = await fetchAuthentifie('/api/receipt-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_base64: base64,
            mime_type: file.type || 'image/jpeg',
          }),
        })

        if (!res.ok) {
          refus = textes.refus[res.status] ?? textes.echec
          throw new Error(`Erreur ${res.status}`)
        }

        const data = await res.json()
        const result: ReceiptScanResult = data.result

        if (!result || result.lines.length === 0) {
          // Lecture en panne : le serveur rend un ticket vide avec une erreur ; une autre photo n'y changerait rien.
          setError(data.error ? textes.refus[503] : textes.aucunArticle)
          setStep('upload')
          return
        }

        setStoreName(result.store || textes.magasinInconnu)
        setStoreDate(result.date || '')
        setTotalTTC(result.totalTTC || 0)
        setConfidence(result.confidence)
        setPrixTtc(!prixDuTicketHorsTaxes(result))
        setScannedLines(result.lines.map(l => ({
          ...l,
          selected: true,
        })))
        setStep('review')
      } catch (err: unknown) {
        console.warn('[ReceiptScanner] Lecture du ticket refusée :', err)
        setError(refus)
        setStep('upload')
      }
    }
    reader.readAsDataURL(file)
  }, [textes])

  const toggleLine = (idx: number) => {
    setScannedLines(prev => prev.map((l, i) => i === idx ? { ...l, selected: !l.selected } : l))
  }

  const toggleAll = () => {
    const allSelected = scannedLines.every(l => l.selected)
    setScannedLines(prev => prev.map(l => ({ ...l, selected: !allSelected })))
  }

  const selectedLines = scannedLines.filter(l => l.selected)

  // Un devis avec TVA prend des prix hors taxes. Sans TVA (franchise), l'artisan ne récupère pas celle de ses achats : elle
  // reste dans son prix, ou s'y ajoute si le ticket est hors taxes.
  const partTva = 1 + tauxTva / 100
  const prixDuDevis = (prix: number) => {
    if (avecTva !== prixTtc) return prix
    return avecTva ? prix / partTva : prix * partTva
  }
  const effetSurLesPrix = () => {
    if (avecTva !== prixTtc) return textes.prixGardes
    return avecTva ? textes.tvaEnlevee(tauxTva) : textes.tvaAjoutee(tauxTva)
  }

  const getResellingPrice = (unitPrice: number) => {
    return Math.round(prixDuDevis(unitPrice) * (1 + margin / 100) * 100) / 100
  }

  // Quantités et montants dans la langue de l'écran ; « HT » précisé quand le devis a la TVA.
  const langue = locale === 'pt' ? 'pt-PT' : 'fr-FR'
  const horsTaxe = avecTva ? ` ${textes.horsTaxe}` : ''
  const montant = (valeur: number) =>
    (Math.round(valeur * 100) / 100 + 0).toLocaleString(langue, { style: 'currency', currency: 'EUR' }) // + 0 : jamais « -0,00 € »

  const handleInject = () => {
    onInject(selectedLines.map(l => ({ description: l.name, qty: l.qty, unit: l.unit, priceHT: getResellingPrice(l.unitPrice) })), storeName)
  }

  const totalAchat = prixDuDevis(selectedLines.reduce((s, l) => s + l.totalPrice, 0))
  const totalRevente = selectedLines.reduce((s, l) => s + getResellingPrice(l.unitPrice) * l.qty, 0)
  const totalMarge = totalRevente - totalAchat
  // Marge à 0 % : l'arrondi du prix de chaque article peut la rendre négative de quelques centimes.
  const signeMarge = totalMarge < 0 ? '' : '+'

  const containerClass = mode === 'modal'
    ? 'fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4'
    : ''

  return (
    <div className={containerClass}>
      <div className={`bg-white rounded-2xl shadow-2xl overflow-hidden ${mode === 'modal' ? 'w-full max-w-lg max-h-[90vh] flex flex-col' : 'w-full'}`}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 bg-gradient-to-r from-amber-500 to-yellow-400">
          <div className="flex items-center gap-2 text-white">
            <ReceiptText className="w-5 h-5" />
            <span className="font-semibold text-sm">{textes.titre}</span>
          </div>
          <button onClick={onClose} className="text-white/80 hover:text-white" aria-label={textes.fermer}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="overflow-y-auto flex-1 p-5">
          {/* STEP 1: Upload */}
          {step === 'upload' && (
            <div className="space-y-4">
              {error && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-sm text-red-700">
                  {error}
                </div>
              )}
              <p className="text-sm text-gray-600 text-center">
                {textes.consigne}
              </p>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={() => cameraInputRef.current?.click()}
                  className="flex flex-col items-center gap-2 p-6 border-2 border-dashed border-amber-300 rounded-xl hover:bg-amber-50 transition"
                >
                  <Camera className="w-8 h-8 text-amber-600" />
                  <span className="text-sm font-medium text-gray-700">{textes.photo}</span>
                </button>
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="flex flex-col items-center gap-2 p-6 border-2 border-dashed border-gray-300 rounded-xl hover:bg-gray-50 transition"
                >
                  <Upload className="w-8 h-8 text-gray-500" />
                  <span className="text-sm font-medium text-gray-700">{textes.importer}</span>
                </button>
              </div>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
              />
            </div>
          )}

          {/* STEP 2: Scanning */}
          {step === 'scanning' && (
            <div className="flex flex-col items-center gap-4 py-8">
              <Loader2 className="w-10 h-10 text-amber-500 animate-spin" />
              <p className="text-sm text-gray-600 font-medium">{textes.analyse}</p>
              {previewUrl && (
                <img src={previewUrl} alt={textes.ticket} className="w-32 h-auto rounded-lg border shadow-sm" />
              )}
            </div>
          )}

          {/* STEP 3: Review */}
          {step === 'review' && (
            <div className="space-y-4">
              {/* Store info */}
              <div className="flex items-center justify-between bg-gray-50 rounded-xl p-3">
                <div>
                  <p className="font-semibold text-sm">{storeName}</p>
                  {storeDate && <p className="text-xs text-gray-500">{storeDate}</p>}
                </div>
                <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                  confidence === 'haute' ? 'bg-green-100 text-green-700' :
                  confidence === 'moyenne' ? 'bg-amber-100 text-amber-700' :
                  'bg-red-100 text-red-700'
                }`}>
                  {textes.confiance[confidence] ?? textes.confiance.basse}
                </span>
              </div>

              <fieldset aria-label={textes.prixTicket} className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-amber-800">{textes.prixTicket}</span>
                  <div className="flex gap-1 bg-white border border-amber-300 rounded-lg p-0.5">
                    {[true, false].map(ttc => (
                      <button
                        key={String(ttc)}
                        type="button"
                        aria-pressed={prixTtc === ttc}
                        onClick={() => setPrixTtc(ttc)}
                        className={`px-3 py-1 rounded-md text-xs font-semibold transition ${prixTtc === ttc ? 'bg-amber-200 text-amber-900' : 'text-gray-600'}`}
                      >
                        {ttc ? textes.boutonTtc : textes.boutonHorsTaxes}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="mt-2 text-xs text-amber-800">{effetSurLesPrix()}</p>
              </fieldset>

              {/* Margin control */}
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-2">
                  <Percent className="w-4 h-4 text-amber-600" />
                  <span className="text-sm font-semibold text-amber-800">{textes.marge}</span>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min="0"
                    max="100"
                    value={margin}
                    onChange={(e) => setMargin(Number(e.target.value))}
                    className="flex-1 accent-amber-500"
                  />
                  <div className="flex items-center gap-1 bg-white border border-amber-300 rounded-lg px-2 py-1 dn-cadre-champ">
                    <input
                      type="number"
                      min="0"
                      max="200"
                      value={margin}
                      onChange={(e) => setMargin(Math.max(0, Math.min(200, Number(e.target.value))))}
                      className="w-12 text-center text-sm font-bold text-amber-700 outline-none"
                    />
                    <span className="text-amber-600 text-sm">%</span>
                  </div>
                </div>
              </div>

              {/* Lines list */}
              <div className="border rounded-xl overflow-hidden">
                <div className="flex items-center justify-between bg-gray-50 px-3 py-2 border-b">
                  <button
                    onClick={toggleAll}
                    className="text-xs text-amber-600 hover:text-amber-700 font-medium"
                  >
                    {scannedLines.every(l => l.selected) ? textes.toutDecocher : textes.toutCocher}
                  </button>
                  <span className="text-xs text-gray-500">{selectedLines.length}/{scannedLines.length} {textes.articles}</span>
                </div>
                <div className="max-h-64 overflow-y-auto">
                  {scannedLines.map((line, idx) => (
                    <div
                      key={idx}
                      onClick={() => toggleLine(idx)}
                      className={`flex items-start gap-3 px-3 py-2.5 border-b last:border-0 cursor-pointer transition ${
                        line.selected ? 'bg-amber-50/50' : 'bg-white opacity-50'
                      }`}
                    >
                      <div className={`w-5 h-5 rounded border-2 flex items-center justify-center flex-shrink-0 mt-0.5 ${
                        line.selected ? 'bg-amber-500 border-amber-500 text-white' : 'border-gray-300'
                      }`}>
                        {line.selected && <Check className="w-3 h-3" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-800 truncate">{line.name}</p>
                        <p className="text-xs text-gray-500">
                          {line.qty.toLocaleString(langue)} {textes.unites[line.unit] ?? line.unit} x {montant(line.unitPrice)}{` ${prixTtc ? textes.ttc : textes.horsTaxe}`}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="text-xs text-gray-400 line-through">{montant(prixDuDevis(line.totalPrice))}</p>
                        <p className="text-sm font-bold text-amber-700">
                          {montant(getResellingPrice(line.unitPrice) * line.qty)}{horsTaxe}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Totals */}
              <div className="bg-gray-50 rounded-xl p-3 space-y-1.5">
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">{textes.prixAchat}{horsTaxe}</span>
                  <span className="font-medium">{montant(totalAchat)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-gray-500">{textes.prixRevente}{horsTaxe} (+{margin}%)</span>
                  <span className="font-medium text-amber-700">{montant(totalRevente)}</span>
                </div>
                <div className="flex justify-between text-sm border-t pt-1.5">
                  <span className="text-green-700 font-medium">{textes.margeBrute}</span>
                  <span className="font-bold text-green-700">{signeMarge}{montant(totalMarge)}</span>
                </div>
                {totalTTC > 0 && totalTTC !== totalAchat && (
                  <p className="text-[10px] text-gray-400 text-right">{textes.totalTicket} {montant(totalTTC)}{` ${textes.ttc}`}</p>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer actions */}
        {step === 'review' && selectedLines.length > 0 && (
          <div className="px-5 py-4 border-t bg-white">
            <button
              onClick={handleInject}
              className="w-full py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-semibold text-sm transition flex items-center justify-center gap-2"
            >
              <ReceiptText className="w-4 h-4" />
              {textes.injecter(selectedLines.length)}
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
