// Soft placeholders shown while a page loads, in the shape of what is coming,
// so the page settles in instead of popping in after a spinner. The shimmer
// is the .skeleton class in src/index.css; the shapes are the .sk- classes
// in src/styles/components.css (the listing card's own are the .ls-sk- classes
// in src/listings.css).
import '../listings.css'

export function Bone({ width = '100%', height = 14, radius = 8, style }) {
  return <div className="skeleton" aria-hidden="true" style={{ width, height, borderRadius: radius, ...style }} />
}

// The shape of the listing card (src/components/listing/ListingCard.jsx):
// the photo, the price, the facts line, the address, the chips, the buttons.
// size="compact" is the small card of rows and tight grids. Without a photo
// it is the plain three-line card other lists use while they load.
export function ListingCardSkeleton({ photo = true, size = 'full' }) {
  const compact = size === 'compact'
  return (
    <div aria-hidden="true" className="sk-card">
      {photo && <div className={'skeleton ls-sk-photo' + (compact ? ' is-compact' : '')} />}
      <div className="sk-card-body">
        <Bone width="38%" height={compact ? 20 : 24} />
        <Bone width="56%" />
        <Bone width="72%" />
        {photo && !compact && <div className="ls-sk-chips"><Bone width={54} height={20} radius={999} /><Bone width={96} height={20} radius={999} /><Bone width={72} height={20} radius={999} /></div>}
        {photo && <div className="ls-sk-actions"><Bone height={36} radius={12} /><Bone height={36} radius={12} /></div>}
      </div>
    </div>
  )
}

// A list of card skeletons. layout: 'list' (one column, the default),
// 'grid' (as many columns as fit) or 'row' (a sideways row of compact cards).
export function ListingListSkeleton({ count = 3, photo = true, size = 'full', layout = 'list' }) {
  const cls = layout === 'grid' ? 'ls-grid' : layout === 'row' ? 'ls-row' : 'sk-list'
  return (
    <div role="status" aria-label="Loading" className={cls}>
      {Array.from({ length: count }, (_, i) => <ListingCardSkeleton key={i} photo={photo} size={size} />)}
    </div>
  )
}

// One row of a list: a round picture, a name, a line (an inbox or dashboard row).
export function RowSkeleton({ avatar = true }) {
  return (
    <div aria-hidden="true" className="sk-row">
      {avatar && <Bone width={40} height={40} radius="50%" style={{ flexShrink: 0 }} />}
      <div className="sk-row-lines">
        <Bone width="46%" />
        <Bone width="78%" height={12} />
      </div>
    </div>
  )
}

export function RowListSkeleton({ count = 5, avatar = true }) {
  return (
    <div role="status" aria-label="Loading" className="sk-rows">
      {Array.from({ length: count }, (_, i) => <RowSkeleton key={i} avatar={avatar} />)}
    </div>
  )
}

// A grid of small tiles (neighborhoods).
export function TileGridSkeleton({ count = 8 }) {
  return (
    <div role="status" aria-label="Loading" className="sk-tiles">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} aria-hidden="true" className="sk-tile"><Bone width="64%" height={18} /><Bone width="40%" height={11} /></div>
      ))}
    </div>
  )
}

// A whole page while it loads: the header bar, then cards. `nav` is accepted
// and ignored: the tab bar now comes from the app shell on every page.
// eslint-disable-next-line no-unused-vars
export function PageSkeleton({ nav = false, photo = false, count = 3, maxWidth }) {
  return (
    <div className="sk-page">
      <div aria-hidden="true" className="sk-page-head">
        <Bone width={120} height={26} />
        <Bone width={190} height={12} style={{ marginTop: '10px' }} />
      </div>
      <div className="sk-page-body" style={{ maxWidth, margin: maxWidth ? '0 auto' : undefined }}>
        <ListingListSkeleton count={count} photo={photo} />
      </div>
    </div>
  )
}
