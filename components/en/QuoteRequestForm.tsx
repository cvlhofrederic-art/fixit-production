'use client'

import { useState, useRef, useEffect, type FormEvent } from 'react'
import { PHONE_PT } from '@/lib/constants'

interface QuoteRequestFormProps {
  serviceType: string
  serviceName: string
  isEmergency?: boolean
}

function safeBlobUrl(url: string): string {
  return url.startsWith('blob:') || url.startsWith('https:') ? url : ''
}

/** encodeURIComponent lève une erreur sur une moitié d'emoji (texte collé, coupé par une autre application) : on la retire. */
const encode = (text: string) => encodeURIComponent(text.replace(/\p{Cs}/gu, ''))

export default function QuoteRequestForm({ serviceType, serviceName, isEmergency = false }: QuoteRequestFormProps) {
  const [step, setStep] = useState(1)
  const [form, setForm] = useState({
    description: '',
    name: '',
    email: '',
    phone: '',
    address: '',
  })
  const [photos, setPhotos] = useState<File[]>([])
  const [photoPreviewUrls, setPhotoPreviewUrls] = useState<string[]>([])
  const [submitted, setSubmitted] = useState(false)
  const stepChangedAt = useRef(0)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const finalTitleRef = useRef<HTMLHeadingElement>(null)

  // Texte déjà dans le champ quand la page devient active (remis par « Précédent », ou saisi pendant le chargement) : sans
  // cette lecture, le visiteur le voit mais le bouton « Next » reste grisé.
  useEffect(() => {
    const description = descriptionRef.current?.value
    if (description) setForm(f => ({ ...f, description }))
  }, [])

  // L'écran final demande encore une action : le titre prend le focus, pour qu'un lecteur d'écran l'annonce, et défile à
  // l'écran (scroll-mt-24 : sous l'en-tête fixe des pages de service).
  useEffect(() => {
    if (submitted) finalTitleRef.current?.focus()
  }, [submitted])

  // Deuxième clic d'un double clic sur « Next » ou « Back » : il tombe sur ce qui vient de s'afficher au même endroit (autre
  // étape, choix des photos, envoi), on l'ignore. Jugé à la durée : en tactile, WebKit peut compter deux clics simples
  // (e.detail à 1). Quand le navigateur en compte un double (2 et plus), on attend plus longtemps. Au clavier, e.detail vaut 0.
  const goTo = (e: React.MouseEvent, next: number) => {
    stepChangedAt.current = e.timeStamp
    setStep(next)
  }
  const ignoreSecondClick = (e: React.MouseEvent) => {
    if (e.detail > 0 && e.timeStamp - stepChangedAt.current < (e.detail > 1 ? 1000 : 500)) {
      e.preventDefault()
      e.stopPropagation()
    }
  }

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    const newPhotos = [...photos, ...files].slice(0, 5) // max 5 photos
    setPhotos(newPhotos)
    // Create preview URLs
    const urls = newPhotos.map(f => URL.createObjectURL(f))
    setPhotoPreviewUrls(urls)
    e.target.value = '' // sinon le navigateur ne signale pas une photo retirée puis choisie à nouveau
  }

  const removePhoto = (index: number) => {
    const newPhotos = photos.filter((_, i) => i !== index)
    setPhotos(newPhotos)
    setPhotoPreviewUrls(newPhotos.map(f => URL.createObjectURL(f)))
  }

  // Le site n'envoie pas la demande : il la prépare, et le visiteur l'envoie de sa messagerie ou de WhatsApp. Les photos
  // ne peuvent pas y être jointes : la demande le rappelle, car la messagerie s'ouvre avant que l'écran final soit lu.
  const request =
    `Service: ${serviceName}\n` +
    `Name: ${form.name}\n` +
    `Email: ${form.email}\n` +
    `Phone: ${form.phone}\n` +
    `Address: ${form.address}\n\n` +
    `Description:\n${form.description}` +
    (photos.length > 0 ? '\n\nPhotos: please attach your photos to this message before sending.' : '')
  const subject = encode(`${isEmergency ? 'URGENT: ' : ''}Quote Request - ${serviceName} in Porto`)
  const body = encode(`${request}\n\n---\nSent from VITFIX EN landing page`)
  const emailUrl = `mailto:contact@vitfix.io?subject=${subject}&body=${body}`
  const message = encode(`Hi VITFIX, I need help in Porto. ${request}`)
  const whatsappUrl = `https://wa.me/${PHONE_PT.replace('+', '')}?text=${message}`

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    window.location.href = emailUrl
    setSubmitted(true)
  }

  if (submitted) {
    return (
      <div className="bg-white rounded-2xl shadow-sm p-8 text-center border border-border/50">
        <div className="text-5xl mb-4">{'\u2709\ufe0f'}</div>
        <h3 ref={finalTitleRef} tabIndex={-1} className="text-xl font-display font-bold text-dark mb-2 outline-none scroll-mt-24">One last step: send your request</h3>
        <p className="text-text-muted">Your email app should have opened with your request. Press Send there, and we will get back to you {isEmergency ? 'as soon as we can' : 'within 24 hours'}.</p>
        {photos.length > 0 && (
          <p className="text-text-muted mt-2">Your photos are not attached: please add them to your email or WhatsApp message.</p>
        )}
        <p className="text-sm text-text-muted mt-4">
          No email app opened?{' '}
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="text-[#25D366] font-semibold hover:underline">
            Send your request on WhatsApp
          </a>
          {' '}or write to{' '}
          <a href={emailUrl} className="font-semibold hover:underline">contact@vitfix.io</a>.
        </p>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-border/50 overflow-hidden">
      {/* Progress bar */}
      <div className="flex border-b border-border/30">
        {[1, 2, 3].map(s => (
          <button
            key={s}
            onClick={() => s < step && setStep(s)}
            className={`flex-1 py-3 text-sm font-semibold text-center transition-colors ${
              s === step ? 'bg-yellow/10 text-dark border-b-2 border-yellow' :
              s < step ? 'text-yellow cursor-pointer hover:bg-yellow/5' :
              'text-text-muted'
            }`}
          >
            <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold mr-1.5 ${
              s < step ? 'bg-yellow text-dark' : s === step ? 'bg-yellow/20 text-dark' : 'bg-border/30 text-text-muted'
            }`}>{s < step ? '\u2713' : s}</span>
            {s === 1 ? 'Describe' : s === 2 ? 'Photos' : 'Contact'}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} onClickCapture={ignoreSecondClick} className="p-6 md:p-8">
        {/* Step 1: Describe the issue */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-dark/70 mb-1">What do you need help with?</label>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-yellow/10 border border-yellow/25 text-sm font-semibold text-dark mb-3">
                {serviceType}
              </div>
            </div>
            <div>
              <label htmlFor="quote-description" className="block text-sm font-medium text-dark/70 mb-1">Describe the issue or work needed</label>
              <textarea
                id="quote-description"
                ref={descriptionRef}
                required
                rows={4}
                value={form.description}
                onChange={e => setForm({ ...form, description: e.target.value })}
                className="w-full px-4 py-3 border-2 border-border rounded-lg focus:border-yellow focus:outline-none resize-none"
                placeholder="E.g., I have a leaking pipe under the kitchen sink. It started dripping yesterday and is getting worse..."
              />
            </div>
            <button
              type="button"
              onClick={e => goTo(e, 2)}
              disabled={!form.description.trim()}
              className="w-full bg-yellow hover:bg-yellow-light text-dark font-display font-bold rounded-full px-6 py-3.5 transition-all hover:-translate-y-0.5 shadow-[0_6px_20px_rgba(255,214,0,0.3)] disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
            >
              Next: Add Photos (Optional)
            </button>
          </div>
        )}

        {/* Step 2: Photos */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-dark/70 mb-1">Add photos of the issue (optional, max 5)</label>
              <p className="text-xs text-text-muted mb-3">Photos help our professionals give you a more accurate quote. You will attach them yourself when you send your request.</p>

              {/* Photo previews */}
              {photoPreviewUrls.length > 0 && (
                <div className="flex flex-wrap gap-3 mb-4">
                  {photoPreviewUrls.map((url, i) => {
                    const src = safeBlobUrl(url)
                    return (
                    <div key={i} className="relative w-20 h-20 rounded-lg overflow-hidden border border-border">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={src} alt={`Photo ${i + 1}`} className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => removePhoto(i)}
                        className="absolute top-0.5 right-0.5 w-5 h-5 bg-red-500 text-white rounded-full text-xs flex items-center justify-center hover:bg-red-600"
                      >
                        {'\u00d7'}
                      </button>
                    </div>
                  )})}
                </div>
              )}

              {photos.length < 5 && (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-border rounded-lg py-8 text-center hover:border-yellow transition-colors cursor-pointer"
                >
                  <span className="text-3xl block mb-2">{'\ud83d\udcf7'}</span>
                  <span className="text-sm text-text-muted">Click to add photos</span>
                </button>
              )}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                onChange={handlePhotoChange}
                className="hidden"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={e => goTo(e, 1)}
                className="flex-1 border-2 border-border text-dark font-semibold rounded-full px-6 py-3 transition-all hover:bg-border/10"
              >
                Back
              </button>
              <button
                type="button"
                onClick={e => goTo(e, 3)}
                className="flex-1 bg-yellow hover:bg-yellow-light text-dark font-display font-bold rounded-full px-6 py-3 transition-all hover:-translate-y-0.5 shadow-[0_6px_20px_rgba(255,214,0,0.3)]"
              >
                Next: Your Details
              </button>
            </div>
          </div>
        )}

        {/* Step 3: Contact details */}
        {step === 3 && (
          <div className="space-y-4">
            <div>
              <label htmlFor="quote-name" className="block text-sm font-medium text-dark/70 mb-1">Full name *</label>
              <input
                id="quote-name"
                type="text"
                required
                value={form.name}
                onChange={e => setForm({ ...form, name: e.target.value })}
                className="w-full px-4 py-3 border-2 border-border rounded-lg focus:border-yellow focus:outline-none"
                placeholder="John Smith"
              />
            </div>
            <div>
              <label htmlFor="quote-phone" className="block text-sm font-medium text-dark/70 mb-1">Phone number *</label>
              <input
                id="quote-phone"
                type="tel"
                required
                value={form.phone}
                onChange={e => setForm({ ...form, phone: e.target.value })}
                className="w-full px-4 py-3 border-2 border-border rounded-lg focus:border-yellow focus:outline-none"
                placeholder="+351 912 345 678"
              />
            </div>
            <div>
              <label htmlFor="quote-email" className="block text-sm font-medium text-dark/70 mb-1">Email</label>
              <input
                id="quote-email"
                type="email"
                value={form.email}
                onChange={e => setForm({ ...form, email: e.target.value })}
                className="w-full px-4 py-3 border-2 border-border rounded-lg focus:border-yellow focus:outline-none"
                placeholder="john@example.com"
              />
            </div>
            <div>
              <label htmlFor="quote-address" className="block text-sm font-medium text-dark/70 mb-1">Address / Area in Porto</label>
              <input
                id="quote-address"
                type="text"
                value={form.address}
                onChange={e => setForm({ ...form, address: e.target.value })}
                className="w-full px-4 py-3 border-2 border-border rounded-lg focus:border-yellow focus:outline-none"
                placeholder="E.g., Foz do Douro, Porto"
              />
            </div>

            <div className="flex gap-3">
              <button
                type="button"
                onClick={e => goTo(e, 2)}
                className="flex-1 border-2 border-border text-dark font-semibold rounded-full px-6 py-3 transition-all hover:bg-border/10"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={!form.name.trim() || !form.phone.trim()}
                className="flex-1 bg-yellow hover:bg-yellow-light text-dark font-display font-bold rounded-full px-6 py-3 transition-all hover:-translate-y-0.5 shadow-[0_6px_20px_rgba(255,214,0,0.3)] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isEmergency ? 'Send Urgent Request' : 'Get Free Quote'}
              </button>
            </div>

            <p className="text-xs text-text-muted text-center mt-2">
              {'\ud83d\udd12'} Your information is private and only shared with the assigned professional.
            </p>
          </div>
        )}
      </form>
    </div>
  )
}
