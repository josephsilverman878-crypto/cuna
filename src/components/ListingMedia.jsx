import { useState } from 'react'
import { Play, Box, LayoutTemplate } from 'lucide-react'
import { Sheet } from './ui'
import '../styles/pages/listing.css'

// Floor plans (images), a video tour (YouTube/Vimeo) and a 3D tour
// (Matterport). Nothing is hosted here: videos and 3D tours are embedded
// from their links.
//
// The listing page shows these as tabs in its full-screen gallery
// (src/components/listing/detail/Gallery.jsx), which reuses embedUrl(),
// mediaKinds() and EmbedFrame from this file. The default export is the
// same media as a plain block for a page without a gallery: the embed there
// loads only after a tap, so the page stays light.

export function embedUrl(kind, url) {
  if (!url) return null
  try {
    const u = new URL(url)
    const host = u.hostname.replace(/^www\.|^m\./, '')
    if (kind === 'video') {
      if (host === 'youtu.be') return `https://www.youtube-nocookie.com/embed/${u.pathname.slice(1).split('/')[0]}`
      if (host === 'youtube.com') {
        const id = u.searchParams.get('v') || (u.pathname.startsWith('/shorts/') || u.pathname.startsWith('/embed/') ? u.pathname.split('/')[2] : null)
        return id ? `https://www.youtube-nocookie.com/embed/${id}` : null
      }
      if (host === 'vimeo.com' || host === 'player.vimeo.com') {
        const id = u.pathname.split('/').filter(Boolean).pop()
        return /^\d+$/.test(id) ? `https://player.vimeo.com/video/${id}` : null
      }
      return null
    }
    if (kind === 'tour') {
      if (host === 'matterport.com' || host === 'my.matterport.com') {
        const m = u.searchParams.get('m')
        return m ? `https://my.matterport.com/show/?m=${encodeURIComponent(m)}&play=1` : null
      }
      return null
    }
  } catch { return null }
  return null
}

// What a listing has besides photos: { plans: [url], video: bool, tour: bool }.
export function mediaKinds({ floorPlans, videoUrl, tour3dUrl } = {}) {
  const plans = Array.isArray(floorPlans) ? floorPlans.filter(p => typeof p === 'string' && p.trim()) : []
  return { plans, video: Boolean(embedUrl('video', videoUrl)), tour: Boolean(embedUrl('tour', tour3dUrl)) }
}

// The player itself, in a 16:9 box. Renders nothing for a link Cuna does
// not embed.
export function EmbedFrame({ kind, url, label }) {
  const src = embedUrl(kind, url)
  if (!src) return null
  return (
    <div className="ld-embed">
      <iframe
        src={src}
        title={label}
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; xr-spatial-tracking; fullscreen"
        allowFullScreen
        loading="lazy"
      />
    </div>
  )
}

function Embed({ kind, url, label, icon: Icon }) {
  const [open, setOpen] = useState(false)
  if (!embedUrl(kind, url)) return null
  if (open) return <EmbedFrame kind={kind} url={url} label={label} />
  return (
    <button type="button" className="ld-embed-load" onClick={() => setOpen(true)}>
      <span className="ld-embed-icon" aria-hidden="true"><Icon size={16} /></span>
      <span>{label}<span className="ld-embed-hint">Tap to load the player on this page</span></span>
    </button>
  )
}

export default function ListingMedia({ floorPlans = [], videoUrl, tour3dUrl }) {
  const { plans, video, tour } = mediaKinds({ floorPlans, videoUrl, tour3dUrl })
  const [plan, setPlan] = useState(null)
  if (!plans.length && !video && !tour) return null

  return (
    <div className="ld-block ld-media">
      {plans.length > 0 && (
        <div>
          <h3 className="ld-h3"><LayoutTemplate size={15} aria-hidden="true" /> Floor plan{plans.length > 1 ? 's' : ''}</h3>
          <div className={'ld-plans' + (plans.length > 1 ? ' is-two' : '')}>
            {plans.map((url, i) => (
              <button key={url} type="button" className="ld-plan" onClick={() => setPlan(url)} aria-label={`Open floor plan ${i + 1}`}>
                <img src={url} alt={`Floor plan ${i + 1}`} loading="lazy" />
              </button>
            ))}
          </div>
        </div>
      )}
      <Embed kind="video" url={videoUrl} label="Video tour" icon={Play} />
      <Embed kind="tour" url={tour3dUrl} label="3D walkthrough" icon={Box} />

      <Sheet open={Boolean(plan)} onClose={() => setPlan(null)} title="Floor plan" size="lg">
        {plan && <img className="ld-plan-full" src={plan} alt="Floor plan" />}
      </Sheet>
    </div>
  )
}
