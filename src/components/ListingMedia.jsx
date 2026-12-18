import '../styles/pages/listing.css'

// Floor plans (images), a video tour (YouTube/Vimeo) and a 3D tour
// (Matterport). Nothing is hosted here: videos and 3D tours are embedded
// from their links.
//
// The listing page shows these as tabs in its full-screen gallery
// (src/components/listing/detail/Gallery.jsx), which reuses embedUrl(),
// mediaKinds() and EmbedFrame from this file. The post and edit forms use
// embedUrl() to check a link before it is saved.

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
