import { useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Heart, CalendarCheck, ExternalLink, Search, BellPlus, Bookmark, Copy, Check, ClipboardPaste, ListChecks, Globe, FileText, LayoutList, MapPinned } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { attachPosterContacts } from '../../lib/posterContacts'
import { setLiked } from '../../lib/swipes'
import { createSavedSearch } from '../../lib/savedSearches'
import { EMPTY_FILTERS, normalizeFilters, describeFilters, saveSearchPrefs } from '../../lib/search'
import { prefsFromSearch, prefsLine } from '../../lib/searchPrefs'
import { logAiAction } from '../../lib/aiActions'
import { markFirst } from '../../lib/firsts'
import { useListingExtras } from '../../lib/listingExtras'
import { WEB_LABEL, WEB_WARNING, stashSearch } from '../../lib/chat'
import { FOUND_ELSEWHERE_OFF, STREETEASY_LABEL, WEB_AVAILABILITY } from '../../lib/chatNotes'
import { OUTSIDE_ON } from '../../lib/outside'
import { streetEasySearch } from '../../lib/streetEasyLink'
import { isTypedUrl, safeHref, typedLines, webBrokerLine, webDateLine, webDateShown, webFacts, webFeeLines, webFeesNote, webPriceLine, webSourceLabel } from '../../lib/webCards'
import { Badge, Button, Celebration, IconButton } from '../ui'
import ListingCard from '../listing/ListingCard'
import { SubwayRoutes } from '../listing/ListingChips'
import RequestTour from '../RequestTour'
import AgentContact from './AgentContact'
import { useWebCardExtras, WebCardFacts, WebCardMap } from './WebCardExtras'
import { useSignIn } from './useSignIn'
import { savedSearchError } from '../../lib/friendlyError'
import { ROUTES } from '../../lib/nav'

// The cards Ask Cuna shows inside a chat. Every card is built by the server
// from Cuna's own rows (or, for web finds, from a link that came back in
// that message's search results); the model's words never fill one in.
//
// Nothing here acts on its own. Saving a listing, saving a search and
// sending a tour request each wait for the person's tap on a confirmation
// card, and a tour request then goes through the one Request a tour form.

const money = (n) => '$' + Math.round(Number(n)).toLocaleString('en-US')

// The way to an account, and back to this chat: the hook is in its own
// small file (./useSignIn.js) so the sidebar's chat list can use it without
// downloading the cards. Still exported from here.
export { useSignIn }

function searchSummary(filters, neighborhoods = [], lines = []) {
  const names = lines.length ? [] : neighborhoods.map(n => n.name)
  const text = describeFilters(normalizeFilters({ ...EMPTY_FILTERS, ...filters }), names, false)
  return lines.length ? `${text} · near the ${lines.join(', ')}` : text
}

// A small titled panel: confirmations, the search card and the poster cards.
// `pending` marks a confirmation that still waits for the person's tap, so
// the chat can scroll to it when they come back from signing up.
function Panel({ icon: Icon, title, right, label, pending = false, children }) {
  return (
    <div className="ck-confirm" role="group" aria-label={label || title} data-ck-pending={pending ? '' : undefined}>
      <div className="ck-confirm-title">
        {Icon && <Icon size={17} aria-hidden="true" />}
        <span className="ck-confirm-name">{title}</span>
        {right}
      </div>
      {children}
    </div>
  )
}

// ---------------------------------------------------------------- listings
// Cuna's own homes, drawn with the ONE listing card (compact). The row
// scrolls sideways, so the photos move with arrows and dots only: a swipe
// carousel inside it would fight the row. A chat saved before the card
// carried `photos` has a single `photo`; the card takes either.
//
// Only "Verified" is asked for here, the same listings_verified() question
// the old chat card asked. Save and Request a tour do not act: each adds
// the confirmation card below, exactly as before.
const VERIFIED_ONLY = { openHouses: false, subway: false, verified: true }
const LOOK_ONLY = { save: false, hide: false, tour: false }

function ListingCards({ card }) {
  const { role, addLocalCard } = useChat()
  const canAct = role !== 'poster'
  const extras = useListingExtras(card.items, VERIFIED_ONLY)
  const save = useCallback((l) => addLocalCard({ type: 'action', action: 'save_listing', listing: l }), [addLocalCard])
  const tour = useCallback((l) => addLocalCard({ type: 'action', action: 'tour_request', listing: l, message: '' }), [addLocalCard])
  return (
    <div>
      <div className="ls-row ck-row" role="group" aria-label="Cunas">
        {card.items.map(l => (
          <ListingCard
            key={l.id} listing={l} size="compact" photoMode="static" headingLevel={3}
            extras={extras[l.id]}
            onToggleSave={canAct ? save : undefined}
            onRequestTour={canAct ? tour : undefined}
            showActions={canAct ? undefined : LOOK_ONLY}
            footer={l.net_effective_price ? <span className="ls-net">{money(l.net_effective_price)}/mo net effective</span> : undefined}
          />
        ))}
      </div>
      {card.total > card.items.length && <p className="ck-fine ck-after">{card.total} Cunas match. Showing the newest {card.items.length}.</p>}
    </div>
  )
}

// ---------------------------------------------------------------- neighborhoods
function NeighborhoodCards({ card }) {
  const navigate = useNavigate()
  const { role, closePanel } = useChat()
  const seeListings = (n) => {
    stashSearch({ filters: { listing_type: card.mode === 'buy' ? 'sale' : 'rent' }, neighborhoodIds: [n.id] })
    closePanel()
    navigate('/feed?view=browse&apply=' + Date.now())
  }
  return (
    <div>
      <div className="ck-stack">
        {card.items.map(n => (
          <article key={n.id} className="ck-hood">
            <div className="ck-hood-head">
              <div>
                <h3>{n.name}</h3>
                <div className="ck-fine">{n.borough}{n.miles != null && n.dest ? ` · ${n.miles} mi in a straight line to ${n.dest}` : ''}</div>
              </div>
              {n.lines.length > 0 && <div className="ck-lines"><SubwayRoutes routes={n.lines} max={10} /></div>}
            </div>
            {n.figures.length > 0 ? (
              <dl className="ck-figures">
                {n.figures.map(f => (
                  <div key={f.label}>
                    <dt>{f.label}</dt>
                    <dd>{f.value}<small>Source: {f.source}, {f.as_of}</small></dd>
                  </div>
                ))}
              </dl>
            ) : <p className="ck-fine ck-after">Cuna does not hold a price figure for this neighborhood.</p>}
            {(n.district || n.hospitals) && (
              <p className="ck-fine ck-after">
                {n.district ? `School District ${n.district}, ${n.schools} public schools inside the boundary (NYC Department of Education). ` : ''}
                {n.hospitals ? (n.hospitals.length ? `Hospitals: ${n.hospitals.join('; ')} (NYS Department of Health).` : 'No hospital inside the boundary.') : ''}
              </p>
            )}
            <div className="ck-actions">
              {role !== 'poster' && <Button variant="secondary" size="sm" icon={Search} onClick={() => seeListings(n)}>See Cunas{n.listed ? ` (${n.listed})` : ''}</Button>}
              <Link to={`/neighborhoods/${n.slug}`} className="btn-text btn-sm" onClick={closePanel}>About {n.name}</Link>
            </div>
          </article>
        ))}
      </div>
      {card.note && <p className="ck-fine ck-after">{card.note}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- web finds
// A link to ONE home on another site, and nothing more. It looks different
// from a Cuna home on purpose (dashed edge, no photo, "Found on the web"), and
// it NEVER gets the Verified badge or Request a tour: Cuna has not checked
// it. Where a photo would be there is a map, when the card has a full street
// address the city's lookup matched (WebCardExtras.jsx): never the other
// site's photo or description. The server only makes one of these from a
// page that is a single home, with details that are on that same page
// (api/_chat-check.js).
//
// Each card says what its source states about dates, or "Date not shown"
// (with how long ago, when the server could read the date as a day:
// webDateLine in src/lib/webCards.js), and the line under the group says
// Cuna cannot confirm any of them is still available.
//
// One card. It is its own component because what Cuna adds for the address
// (useWebCardExtras) is worked out per card, when it comes near the screen.
function WebCard({ w }) {
  // A confirmed price ("$4,200/mo as listed on StreetEasy"), or "See the
  // price on [site]" in its place. Under it, the fees the page's passages
  // state and a note that the site has all of them, then the size, the
  // address, the listing broker and the dates. All of it was read by the
  // server from the page's cited passages.
  const price = webPriceLine(w)
  const fees = webFeeLines(w)
  const feesNote = webFeesNote(w)
  const broker = webBrokerLine(w)
  // Cuna's own and public facts for the address (a map, the neighborhood,
  // the subway, city records), only for a full street address the city's
  // lookup matched with confidence. Read in the browser; never saved.
  const extras = useWebCardExtras(w)
  return (
    <article ref={extras.ref} className="ck-web">
      <WebCardMap extras={extras} />
      <Badge icon={Globe} className="ck-web-badge">Found on the web</Badge>
      <h3 className="ck-web-site">{w.source}</h3>
      {price && (price.onSite
        ? <div className="ck-web-onsite">{price.text}</div>
        : <div className="ck-web-price">{price.text} <span className="ck-web-asof">as listed on {price.listedOn}</span></div>)}
      {fees.length > 0 && (
        <ul className="ck-web-fees" aria-label="Fees">
          {fees.map(f => <li key={f}>{f}</li>)}
        </ul>
      )}
      {feesNote && <div className="ck-web-feenote">{feesNote}</div>}
      <div className="ck-meta">{webFacts(w)}</div>
      {broker && <div className="ck-meta ck-web-broker">{broker}</div>}
      <div className={'ck-web-date' + (webDateShown(w) ? '' : ' ck-web-nodate')}>{webDateLine(w)}</div>
      <WebCardFacts extras={extras} />
      {/* The one link to the source. The photos and the description stay
          on the other site. */}
      <a className="btn-secondary btn-sm ck-web-link" href={safeHref(w.url)} target="_blank" rel="noopener noreferrer nofollow">
        {webSourceLabel(w)} <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
      </a>
      {/* "Ask if it's still available" for a home found on the web
          (the person can write their own message instead on the
          confirmation card): one flow, one way to send. It renders
          nothing unless outside messaging is on, the card carries the
          server's token and the person is not a poster; the empty
          footer then takes no room (.ck-web-foot:empty in
          src/styles/chat.css). */}
      <div className="ck-web-foot"><AgentContact web={w} /></div>
    </article>
  )
}

function WebCards({ card }) {
  const items = (card.items || []).filter(w => safeHref(w.url))
  if (items.length === 0) return null
  return (
    <div>
      <div className="ls-row ck-row" role="group" aria-label="Homes found on the web">
        {items.map(w => <WebCard key={w.url} w={w} />)}
      </div>
      {/* One quiet line under every group of web cards (a chat saved before
          the server sent the first sentence included): the three fixed
          sentences, word for word, in this order. */}
      <p className="ck-web-note">{(typeof card.note === 'string' && card.note.trim()) || WEB_AVAILABILITY} {WEB_LABEL} {WEB_WARNING}</p>
    </div>
  )
}

// A page of MANY homes on another site (a search or a neighborhood page).
// Never a home: no price, no address, no "Message agent". Just a labelled
// way out, with the label written by the server.
function BrowseCards({ card }) {
  const items = (card.items || []).filter(b => safeHref(b.url) && b.label)
  if (items.length === 0) return null
  return (
    <div className="ck-browse" role="group" aria-label="Pages of homes on other sites">
      <p className="ck-fine">More to look through on other sites. Cuna has not checked these pages.</p>
      <ul className="ck-browse-list">
        {items.map(b => (
          <li key={b.url}>
            <a className="ck-browse-link" href={safeHref(b.url)} target="_blank" rel="noopener noreferrer nofollow">
              <LayoutList size={16} aria-hidden="true" />
              <span className="ck-browse-label">{b.label}</span>
              <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  )
}

// ---------------------------------------------------------------- one quiet line
// The one line the server adds when a request mixed something Cuna cannot
// advise on with something it can search for. Fixed words from
// src/lib/chatNotes.js, shown as they are, after the results. Plain text:
// not an error, not a warning.
function NoteLine({ card }) {
  const text = typeof card.text === 'string' ? card.text.trim() : ''
  return text ? <p className="ck-note">{text}</p> : null
}

// ---------------------------------------------------------------- found elsewhere
// A home the person found on another site and told Cuna about. The card
// shows what they typed and one button, which runs the same flow as
// "Message agent": look for the agent's public contact, show the
// confirmation card, send only on their tap. `has_link: false` means the
// item's address is a stand-in, not a page, so no link is drawn.
function FoundHomeCard({ card }) {
  const { role } = useChat()
  const item = card.item
  // With outside messaging off (or no token on the card) there is nothing
  // this card could do, so it is not drawn: the page never promises it.
  if (!item || role === 'poster' || !item.msg) return null
  // The server made the card but this build cannot act on it (the browser's
  // switch is off): say so in one line, so Cuna's words do not point at a
  // button that is not there.
  if (!OUTSIDE_ON) return <p className="ck-note">{FOUND_ELSEWHERE_OFF}</p>
  const lines = typedLines(item.typed)
  const pageUrl = card.has_link === true && !isTypedUrl(item.url) ? safeHref(item.url) : ''
  return (
    <Panel icon={MapPinned} title="A home you found somewhere else">
      {lines.length > 0 && (
        <dl className="ck-fill">
          {lines.map(l => <div key={l.label}><dt>{l.label}</dt><dd>{l.value}</dd></div>)}
        </dl>
      )}
      <p className="ck-fine ck-after">This is what you told Cuna. Cuna has not opened the other site or checked the home. Nothing is sent until you see the message and tap Send.</p>
      <div className="ck-actions">
        <AgentContact web={item} typed linked={Boolean(pageUrl)} />
        {pageUrl && (
          <a className="btn-text btn-sm" href={pageUrl} target="_blank" rel="noopener noreferrer nofollow">
            View on {item.source || 'the other site'} <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
          </a>
        )}
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------- StreetEasy
// The last resort, when there were few or no single homes to show. It is a
// link and nothing else: it opens StreetEasy in the person's own browser
// with their criteria in the address (src/lib/streetEasyLink.js). Cuna
// fetches nothing from StreetEasy.
function StreetEasyCard({ card }) {
  const { role } = useChat()
  if (role === 'poster') return null
  const search = streetEasySearch(card.criteria)
  return (
    <Panel icon={Search} title="Want to look further?">
      <p>Run the same search on StreetEasy: {search.summary}.{search.widened ? ' StreetEasy searches one area at a time, so this link covers the wider area.' : ''}</p>
      <div className="ck-actions">
        <a className="btn-secondary btn-sm" href={search.url} target="_blank" rel="noopener noreferrer">
          {STREETEASY_LABEL} <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
      <p className="ck-fine ck-after">It opens StreetEasy in your browser. Cuna does not read or copy anything from StreetEasy.</p>
    </Panel>
  )
}

// ---------------------------------------------------------------- set search
function SearchCard({ card }) {
  const navigate = useNavigate()
  const { closePanel } = useChat()
  const apply = () => {
    stashSearch({ filters: card.filters, neighborhoodIds: card.neighborhoods.map(n => n.id), sort: card.sort })
    closePanel()
    navigate('/feed?view=browse&apply=' + Date.now())
  }
  return (
    <Panel icon={Search} title="Your search, ready to browse">
      <p>{searchSummary(card.filters, card.neighborhoods, card.lines)}</p>
      <div className="ck-actions"><Button size="sm" onClick={apply}>Show these Cunas</Button></div>
    </Panel>
  )
}

// ---------------------------------------------------------------- confirmations
function ActionCard({ card, onChange }) {
  const { user, profile, loading, profileChecked, profileError } = useAuth()
  const { role, closePanel } = useChat()
  const join = useSignIn()
  const signIn = useSignIn('login')
  const [working, setWorking] = useState(false)
  const [tour, setTour] = useState(null)
  const [fresh, setFresh] = useState(false)   // confirmed just now: the tick pops once
  const [party, setParty] = useState(false)
  const l = card.listing
  const summary = card.search ? searchSummary(card.search.filters, card.search.neighborhoods) : ''
  if (role === 'poster') return null

  if (card.done) {
    return (
      <div className="ck-confirm ck-done" role="status">
        <span className={'ck-done-tick' + (fresh ? ' pop' : '')}><Check size={15} aria-hidden="true" /></span> {card.done}
        <Celebration active={party} onDone={() => setParty(false)} />
      </div>
    )
  }
  if (card.dismissed) return null

  async function confirm() {
    if (working) return
    setWorking(true)
    if (card.action === 'save_listing') {
      // Only `liked` is written; a hide on the same listing is left alone.
      const { error } = await setLiked(user.id, l.id, true)
      setWorking(false)
      if (error) { console.error('Chat save failed:', error); toast.error('Could not save that Cuna. Please try again.'); return }
      await logAiAction({ kind: 'save_listing', listingId: l.id, summary: `Saved ${l.address} to Saved.` })
      setFresh(true)
      if (markFirst(user.id, 'first_save')) setParty(true)
      onChange({ done: `Saved ${l.address}. Find it under Saved.` })
    } else if (card.action === 'save_search') {
      const name = (summary || 'Ask Cuna search').slice(0, 80)
      const { data, error } = await createSavedSearch(user.id, {
        name, filters: normalizeFilters({ ...EMPTY_FILTERS, ...card.search.filters }), neighborhoodIds: card.search.neighborhoods.map(n => n.id),
      })
      setWorking(false)
      if (error) { console.error('Chat save search failed:', error); toast.error(savedSearchError(error)); return }
      await logAiAction({ kind: 'save_search', savedSearchId: data?.id || null, summary: `Saved the search "${name}".` })
      setFresh(true)
      onChange({ done: 'Alert on for new matches on Cuna.' })
    } else {
      // The tour form needs the full row and the agent's contact, read with
      // this person's own session.
      const { data, error } = await supabase.from('listings').select('*').eq('id', l.id).eq('status', 'active').maybeSingle()
      setWorking(false)
      if (error || !data) { toast.error('No longer available.'); return }
      const [row] = await attachPosterContacts([data])
      setTour(row)
    }
  }

  const title = card.action === 'save_listing' ? 'Save this Cuna?' : card.action === 'save_search' ? 'Get an alert' : 'Request a tour?'
  const Icon = card.action === 'save_listing' ? Heart : card.action === 'save_search' ? BellPlus : CalendarCheck
  return (
    <Panel icon={Icon} title={title} pending>
      {card.action === 'save_listing' && (
        <p>{l.address} goes into Saved. Saves are private.</p>
      )}
      {card.action === 'save_search' && (
        <p>You hear when a Cuna like this is posted: {summary}. It does not cover other sites. Agents do not see it.</p>
      )}
      {card.action === 'tour_request' && (
        <p>The Request a tour form opens for {l.address} ({money(l.price)}{l.listing_type === 'sale' ? '' : '/mo'}). You pick times and see what the agent gets. Nothing is sent until you tap Send.{card.message ? <><br /><strong>Your note:</strong> {card.message}</> : null}</p>
      )}
      <div className="ck-actions">
        {!user ? (
          <>
            <Button size="sm" onClick={join}>Sign up</Button>
            <Button variant="text" size="sm" onClick={signIn}>Sign in</Button>
          </>
        ) : !profile ? (
          loading || !profileChecked || profileError ? null : <Link className="btn-secondary btn-sm" to={ROUTES.profile} onClick={closePanel}>Finish your profile</Link>
        ) : profile.role !== 'renter' ? (
          <span className="ck-fine">Only renter accounts can do this.</span>
        ) : (
          <Button size="sm" loading={working} onClick={confirm}>
            {card.action === 'tour_request' ? 'Review and send' : 'Confirm'}
          </Button>
        )}
        <Button variant="text" size="sm" onClick={() => onChange({ dismissed: true })}>Cancel</Button>
      </div>
      {!user && <p className="ck-fine ck-after">This chat will still be here.</p>}
      {tour && (
        <RequestTour
          listing={tour}
          initialMessage={card.message || ''}
          onClose={() => setTour(null)}
          onSent={(sent) => {
            logAiAction({ kind: 'tour_request', listingId: sent.id, summary: `Sent a tour request for ${sent.address}.` })
            setFresh(true)
            onChange({ done: `Tour request sent for ${sent.address}.` })
          }}
        />
      )}
    </Panel>
  )
}

// ---------------------------------------------------------------- save to profile
// "Save this to your profile?": the search Ask Cuna just ran, offered as the
// person's starting point. The card is built by the server from its own
// reading of the search (never from the model's words), and NOTHING is
// written until Save is tapped: then one column of the person's own row,
// through saveSearchPrefs() in src/lib/search.js, the same one Browse
// writes. A row is never created from here.
//
// Signed out it is ONE optional line, "Sign up to save this search.", and
// nothing else. Who is signed in is read live (useAuth), not from the card,
// so the same card offers Save once the person has an account.
function PrefsCard({ card, onChange }) {
  const { user, profile, loading, profileChecked, profileError } = useAuth()
  const chat = useChat()
  const join = useSignIn()
  const [working, setWorking] = useState(false)
  const [noRow, setNoRow] = useState(false)
  const [fresh, setFresh] = useState(false)   // saved just now: the tick pops once
  const line = prefsLine(prefsFromSearch(card.search), { lead: false })
  if (!line || chat.role === 'poster') return null

  if (card.done) {
    return (
      <div className="ck-confirm ck-done" role="status">
        <span className={'ck-done-tick' + (fresh ? ' pop' : '')}><Check size={15} aria-hidden="true" /></span> {card.done}
      </div>
    )
  }
  if (card.dismissed) return null
  if (!user) {
    return (
      <div className="ck-save-hint">
        <Button variant="text" size="sm" onClick={join}>Sign up to save this search.</Button>
      </div>
    )
  }
  if (profile && profile.role !== 'renter') return null

  async function save() {
    if (working) return
    setWorking(true)
    const res = await saveSearchPrefs(user.id, card.search)
    setWorking(false)
    if (res.error) {
      console.error('Chat save to profile failed:', res.error.code || res.error.message || 'error')
      toast.error('That did not save. Please try again.')
      return
    }
    // No row was changed, so nothing was saved: say so, never "Saved".
    if (res.noRow) { setNoRow(true); return }
    // Browse, if it is open under the chat, takes the saved search at once
    // (Feed.jsx listens), and the line at the top of the chat is asked again.
    try { window.dispatchEvent(new CustomEvent('cuna:search-saved', { detail: { state: res.state } })) } catch { /* no window events here */ }
    chat.loadPrefs?.(true)
    setFresh(true)
    onChange({ done: res.replacedArea ? 'Saved to your profile. These neighborhoods replace the area you drew on the map.' : 'Saved to your profile.' })
  }

  const summary = line.charAt(0).toUpperCase() + line.slice(1)
  const finish = <Link className="btn-secondary btn-sm" to={ROUTES.profile} onClick={chat.closePanel}>Finish your profile</Link>
  return (
    <Panel icon={Bookmark} title="Save this to your profile?" pending>
      <p>
        {summary}. {chat.profileOn
          ? 'Browse and Ask Cuna start from it next time. Agents and owners never see it.'
          : 'Browse starts from it next time. Agents and owners never see it.'}
      </p>
      {noRow && <p>Your profile is not set up yet.</p>}
      <div className="ck-actions">
        {!profile ? (
          loading || !profileChecked || profileError ? null : finish
        ) : noRow ? finish : (
          <Button size="sm" loading={working} onClick={save}>Save</Button>
        )}
        <Button variant="text" size="sm" onClick={() => onChange({ dismissed: true })}>Not now</Button>
      </div>
    </Panel>
  )
}

// ---------------------------------------------------------------- posters
const FIELD_NAMES = {
  listing_type: 'Rent or sale', property_type: 'Property type', street_address: 'Address', unit: 'Unit', city: 'City', zip_code: 'ZIP',
  price: 'Price', bedrooms: 'Bedrooms', bathrooms: 'Bathrooms', sqft: 'Square feet', available_date: 'Available',
  security_deposit: 'Security deposit', application_fee: 'Application fee', move_in_fee: 'Move-in fee', lease_term_months: 'Lease (months)',
  months_free: 'Free months', pets_policy: 'Pets', common_charges: 'Common charges', maintenance: 'Maintenance', monthly_taxes: 'Taxes',
  tax_deductible_pct: 'Tax deductible %', financing_allowed_pct: 'Financing allowed %',
}

function FillCard({ card }) {
  const navigate = useNavigate()
  const { closePanel } = useChat()
  return (
    <Panel icon={ClipboardPaste} title="From your notes">
      <dl className="ck-fill">
        {card.fields.map(f => <div key={f.field}><dt>{FIELD_NAMES[f.field] || f.field}</dt><dd>{String(f.value).replace('_', ' ')}</dd></div>)}
        {card.amenities.length > 0 && <div><dt>Amenities</dt><dd>{card.amenities.map(a => a.key.replace(/_/g, ' ')).join(', ')}</dd></div>}
        {card.other_fees.map(f => <div key={f.description}><dt>Other fee</dt><dd>{f.description}: {money(f.amount)}</dd></div>)}
      </dl>
      {card.remarks.map(r => <p key={r} className="ck-fine">{r}</p>)}
      <p className="ck-fine">Nothing is posted or saved. The form opens with these filled in for you to check. Your notes are not stored.</p>
      <div className="ck-actions">
        <Button size="sm" onClick={() => { closePanel(); navigate('/post-listing', { state: { fill: { fields: card.fields, amenities: card.amenities, other_fees: card.other_fees } } }) }}>Open the form</Button>
      </div>
    </Panel>
  )
}

export function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600) }
    catch { toast.error('Could not copy. Select the text instead.') }
  }
  return (
    <>
      <IconButton size="sm" label={copied ? 'Copied' : label} icon={copied ? Check : Copy} className={copied ? 'ck-copied' : ''} onClick={copy} />
      <span className="sr-only" role="status">{copied ? 'Copied' : ''}</span>
    </>
  )
}

function DraftCard({ card }) {
  return (
    <Panel icon={FileText} title="Draft description" right={<CopyButton text={card.text} label="Copy the draft" />}>
      <p className="ck-pre">{card.text}</p>
      <p className="ck-fine">Paste it into Description on the posting form. The fair housing check runs there.</p>
    </Panel>
  )
}

function CheckupCard({ card }) {
  const { closePanel } = useChat()
  return (
    <Panel icon={ListChecks} title={`Checkup: ${card.listing.address}`}>
      {card.items.length === 0 ? <p>Nothing missing.</p> : (
        <ul className="ck-checkup">
          {card.items.map(i => <li key={i.title}><Badge tone={i.level === 'must' ? 'danger' : 'neutral'}>{i.level === 'must' ? 'Needed' : 'Suggested'}</Badge> <strong>{i.title}.</strong> {i.detail}</li>)}
        </ul>
      )}
      <div className="ck-actions"><Link className="btn-secondary btn-sm" to={`/edit-listing/${card.listing.id}`} onClick={closePanel}>Open the Cuna</Link></div>
    </Panel>
  )
}

export function Sources({ items }) {
  if (!items?.length) return null
  return (
    <div className="ck-sources">
      <span>From the web: </span>
      {items.map((s, i) => (
        <span key={s.url}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}<span className="sr-only"> (opens in a new tab)</span></a></span>
      ))}
      <div>Check the source before relying on it.</div>
    </div>
  )
}

export default function ChatCard({ card, onChange }) {
  if (card.type === 'listings') return <ListingCards card={card} />
  if (card.type === 'neighborhoods') return <NeighborhoodCards card={card} />
  if (card.type === 'web') return <WebCards card={card} />
  if (card.type === 'web_browse') return <BrowseCards card={card} />
  if (card.type === 'note') return <NoteLine card={card} />
  if (card.type === 'found_home') return <FoundHomeCard card={card} />
  if (card.type === 'streeteasy') return <StreetEasyCard card={card} />
  if (card.type === 'search') return <SearchCard card={card} />
  if (card.type === 'action') return <ActionCard card={card} onChange={onChange} />
  if (card.type === 'prefs') return <PrefsCard card={card} onChange={onChange} />
  if (card.type === 'fill') return <FillCard card={card} />
  if (card.type === 'draft') return <DraftCard card={card} />
  if (card.type === 'checkup') return <CheckupCard card={card} />
  return null
}
