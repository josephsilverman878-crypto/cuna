import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapPin } from 'lucide-react'
import { SubwayRoutes } from '../listing/ListingChips'
import { MAPBOX_TOKEN, MAP_COLORS } from '../../lib/mapbox'
import { geocodeAddress, neighborhoodForPoint } from '../../lib/geocode'
import { nearbyStations } from '../../lib/subway'
import { pickRoutes } from '../../lib/listingChips.js'
import { buildingFacts } from '../../lib/building'
import { cardStreetAddress } from '../../lib/webCardAddress.js'
import { staticMapUrl, webCardExtras } from '../../lib/webCardEnrich.js'
import { CITY_FACTS_HEADING } from '../../lib/webCards'

// What Cuna adds to a card for a home found on another site, when that card
// carries a full street address: a map where a photo would be, the
// neighborhood, the nearest subway lines, and the building's city records
// with a link to Cuna's building page.
//
// None of it comes from the other site. The address is matched with the
// city's own lookup (src/lib/geocode.js) and used only when the match is
// confidently that building (src/lib/webCardAddress.js). It is worked out in
// the browser when the card comes near the screen, remembered for the
// session only (src/lib/webCardEnrich.js), and never saved or sent anywhere.
//
// What is drawn, by state:
//   none     no full street address: nothing
//   wait     not asked yet, or asking: both boxes, empty, at their full size
//   failed   the lookup did not answer: the same empty boxes, no sentence;
//            the card asks again the next time it comes near the screen
//   found    the map picture and the facts, in those same boxes
//   nomatch  a confirmed "not that building": both boxes go, and the card
//            is the plain web card it was before
// The map is ONE still picture (Mapbox Static Images, the same public token
// as the live maps), never a live map per card, so it takes no touches and
// a sideways swipe belongs to the row.

const DEPS = { geocodeAddress, neighborhoodForPoint, nearbyStations, pickRoutes, buildingFacts }
const NEAR = '300px'

export function useWebCardExtras(card) {
  const ref = useRef(null)
  const parts = useMemo(() => cardStreetAddress(card), [card?.address, card?.area]) // eslint-disable-line react-hooks/exhaustive-deps
  const key = parts?.key || ''
  const [asked, setAsked] = useState(false)
  // The answer belongs to one address: another key reads as waiting again.
  const [answer, setAnswer] = useState({ key: '', state: 'wait', data: null })
  const gone = answer.key === key && answer.state === 'nomatch'

  // Asked when the card comes near the screen. After a lookup that failed,
  // `asked` is put back, so the next time it comes near asks again.
  useEffect(() => {
    if (!key || !ref.current) return
    if (typeof IntersectionObserver === 'undefined') { setAsked(true); return }
    const io = new IntersectionObserver((entries) => {
      if (entries.some(e => e.isIntersecting)) setAsked(true)
    }, { rootMargin: NEAR })
    io.observe(ref.current)
    return () => io.disconnect()
  }, [key])

  useEffect(() => {
    if (!key || !asked) return
    let alive = true
    webCardExtras(card, DEPS)
      .then(data => { if (alive) setAnswer({ key, state: data ? 'found' : 'nomatch', data }) })
      .catch(() => { if (alive) { setAnswer({ key, state: 'failed', data: null }); setAsked(false) } })
    return () => { alive = false }
  }, [key, asked]) // eslint-disable-line react-hooks/exhaustive-deps

  const mine = answer.key === key
  return { ref, state: !key ? 'none' : gone ? 'nomatch' : mine ? answer.state : 'wait', data: key && mine ? answer.data : null, line: parts?.line || '' }
}

// The map, where a photo would be: a still picture with a pin on the
// matched point. With no picture to show yet (or no map token, or the
// picture did not load) the same box is a quiet placeholder, never an error.
export function WebCardMap({ extras }) {
  const { state, data, line } = extras
  const [broken, setBroken] = useState('')
  if (state === 'none' || state === 'nomatch') return null
  const src = state === 'found' ? staticMapUrl({ lat: data.lat, lng: data.lng, token: MAPBOX_TOKEN, color: MAP_COLORS.terracotta }) : ''
  return (
    <div className="ck-web-map">
      {src && broken !== src
        ? <img className="ck-web-mapimg" src={src} loading="lazy" decoding="async" draggable="false" alt={`Map of the area around ${line || 'this address'}`} onError={() => setBroken(src)} />
        : <div className="ck-web-mapwait" aria-hidden="true"><MapPin size={20} /></div>}
    </div>
  )
}

// The public facts, under their own heading, apart from what the other site
// states. Facts about the place and the building only. The box has its full
// height before the answer arrives, so nothing under it moves.
export function WebCardFacts({ extras }) {
  const { state, data } = extras
  if (state === 'none' || state === 'nomatch') return null
  if (state !== 'found') return <div className="ck-web-city" aria-hidden="true" />
  const building = data.building
  return (
    <div className="ck-web-city">
      <h4 className="ck-web-cityhead">{CITY_FACTS_HEADING}</h4>
      {(data.neighborhood || data.routes.length > 0) && (
        <div className="ck-web-cityline">
          {data.neighborhood && <span className="ck-web-cityname">{data.neighborhood}</span>}
          <SubwayRoutes routes={data.routes} max={4} />
        </div>
      )}
      {building?.line && <div className="ck-web-cityline ck-web-cityfacts" title={building.line}>{building.line}</div>}
      {building?.bbl && <Link className="ck-web-citylink" to={`/building/${building.bbl}`}>See the building on Cuna</Link>}
    </div>
  )
}
