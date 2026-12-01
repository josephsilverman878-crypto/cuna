import BottomNav from './BottomNav'

// Soft placeholders shown while a page loads, in the shape of what is coming,
// so the page settles in instead of popping in after a spinner. The shimmer
// is the .skeleton class in src/index.css.

export function Bone({ width = '100%', height = 14, radius = 8, style }) {
  return <div className="skeleton" aria-hidden="true" style={{ width, height, borderRadius: radius, ...style }} />
}

// The shape of a listing card: a photo, a price, two lines.
export function ListingCardSkeleton({ photo = true }) {
  return (
    <div aria-hidden="true" style={{ background: 'var(--white)', borderRadius: 'var(--radius)', boxShadow: 'var(--shadow-sm)', overflow: 'hidden' }}>
      {photo && <Bone height={0} radius={0} style={{ paddingBottom: '62%' }} />}
      <div style={{ padding: '18px 20px 20px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <Bone width="38%" height={24} />
        <Bone width="72%" />
        <Bone width="52%" />
      </div>
    </div>
  )
}

export function ListingListSkeleton({ count = 3, photo = true }) {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {Array.from({ length: count }, (_, i) => <ListingCardSkeleton key={i} photo={photo} />)}
    </div>
  )
}

// A whole page while it loads: the header bar, then cards.
export function PageSkeleton({ nav = false, photo = false, count = 3, maxWidth }) {
  return (
    <div style={{ minHeight: '100dvh', background: 'var(--sand)', paddingBottom: nav ? '80px' : 0 }}>
      <div aria-hidden="true" style={{ background: 'var(--white)', borderBottom: '1px solid var(--sand-dark)', padding: '22px 24px' }}>
        <Bone width={120} height={26} />
        <Bone width={190} height={12} style={{ marginTop: '10px' }} />
      </div>
      <div style={{ padding: '20px 24px', maxWidth, margin: maxWidth ? '0 auto' : undefined }}>
        <ListingListSkeleton count={count} photo={photo} />
      </div>
      {nav && <BottomNav />}
    </div>
  )
}
