import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Heart, CalendarCheck, ExternalLink, Home, Search, BellPlus, Copy, Check, ClipboardPaste, ListChecks, LogIn } from 'lucide-react'
import { supabase } from '../../lib/supabase'
import { useAuth } from '../../context/AuthContext'
import { useChat } from '../../context/ChatContext'
import { attachPosterContacts } from '../../lib/posterContacts'
import { setLiked } from '../../lib/swipes'
import { createSavedSearch } from '../../lib/savedSearches'
import { EMPTY_FILTERS, normalizeFilters, describeFilters } from '../../lib/search'
import { logAiAction } from '../../lib/aiActions'
import VerifiedBadge from '../VerifiedBadge'
import { WEB_LABEL, WEB_WARNING, stashSearch } from '../../lib/chat'
import RequestTour from '../RequestTour'
import MessageButton from '../MessageButton'

// The cards Ask Cuna shows inside a chat. Every card is built by the server
// from Cuna's own rows (or, for web finds, from a link that came back in
// that message's search results); the model's words never fill one in.
//
// Nothing here acts on its own. Saving a listing, saving a search and
// sending a tour request each wait for the person's tap on a confirmation
// card, and a tour request then goes through the one Request a tour form.

const money = (n) => '$' + Math.round(Number(n)).toLocaleString('en-US')
const beds = (n) => (Number(n) === 0 ? 'Studio' : `${n} bed`)

function useSignIn() {
  const navigate = useNavigate()
  const location = useLocation()
  const { panelOpen } = useChat()
  return () => {
    // The chat is kept in this tab and carried into the account on sign-in.
    try { if (panelOpen) sessionStorage.setItem('cuna_chat_panel', '1') } catch { /* private mode */ }
    navigate('/login?next=' + encodeURIComponent(location.pathname + location.search))
  }
}

function searchSummary(filters, neighborhoods = [], lines = []) {
  const names = lines.length ? [] : neighborhoods.map(n => n.name)
  const text = describeFilters(normalizeFilters({ ...EMPTY_FILTERS, ...filters }), names, false)
  return lines.length ? `${text} · near the ${lines.join(', ')}` : text
}

// ---------------------------------------------------------------- listings
function ListingCards({ card }) {
  const { role, addLocalCard } = useChat()
  const canAct = role !== 'poster'
  return (
    <div>
      <div className="ck-row" role="list" aria-label="Listings on Cuna">
        {card.items.map(l => (
          <article key={l.id} className="ck-listing" role="listitem">
            <Link to={`/listing/${l.id}`} className="ck-listing-photo" aria-label={`Open ${l.address}`}>
              {l.photo ? <img src={l.photo} alt="" loading="lazy" /> : <Home size={28} aria-hidden="true" />}
              <span className="ck-badge">On Cuna</span>
            </Link>
            <div className="ck-listing-body">
              <div className="ck-price">{money(l.price)}{l.listing_type === 'sale' ? '' : <span>/mo</span>}</div>
              <div className="ck-meta">{beds(l.bedrooms)} · {l.bathrooms} bath{l.sqft ? ` · ${Number(l.sqft).toLocaleString()} sq ft` : ''}</div>
              <div className="ck-meta ck-clip">{l.neighborhood || l.address}</div>
              <VerifiedBadge listingId={l.id} size="sm" style={{ marginTop: '4px', alignSelf: 'flex-start' }} />
              {l.net_effective_price && <div className="ck-fine">{money(l.net_effective_price)}/mo net effective</div>}
              <div className="ck-actions">
                {canAct && (
                  <>
                    <button type="button" className="ck-chip" onClick={() => addLocalCard({ type: 'action', action: 'save_listing', listing: l })}><Heart size={14} aria-hidden="true" /> Save</button>
                    <button type="button" className="ck-chip ck-chip-strong" onClick={() => addLocalCard({ type: 'action', action: 'tour_request', listing: l, message: '' })}><CalendarCheck size={14} aria-hidden="true" /> Request a tour</button>
                    <MessageButton listing={l} className="ck-chip" iconSize={14} />
                  </>
                )}
                <Link to={`/listing/${l.id}`} className="ck-chip">Open listing</Link>
              </div>
            </div>
          </article>
        ))}
      </div>
      {card.total > card.items.length && <p className="ck-fine" style={{ marginTop: '8px' }}>{card.total} listings on Cuna match. Showing the newest {card.items.length}.</p>}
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
              {n.lines.length > 0 && (
                <div className="ck-lines" aria-label={`Subway lines: ${n.lines.join(', ')}`}>
                  {n.lines.map(l => <span key={l} className="ck-line" aria-hidden="true">{l}</span>)}
                </div>
              )}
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
            ) : <p className="ck-fine" style={{ margin: '8px 0 0' }}>Cuna does not hold a price figure for this neighborhood.</p>}
            {(n.district || n.hospitals) && (
              <p className="ck-fine" style={{ margin: '8px 0 0' }}>
                {n.district ? `School District ${n.district}, ${n.schools} public schools inside the boundary (NYC Department of Education). ` : ''}
                {n.hospitals ? (n.hospitals.length ? `Hospitals: ${n.hospitals.join('; ')} (NYS Department of Health).` : 'No hospital inside the boundary.') : ''}
              </p>
            )}
            <div className="ck-actions">
              {role !== 'poster' && <button type="button" className="ck-chip ck-chip-strong" onClick={() => seeListings(n)}><Search size={14} aria-hidden="true" /> See listings{n.listed ? ` (${n.listed})` : ''}</button>}
              <Link to={`/neighborhoods/${n.slug}`} className="ck-chip" onClick={closePanel}>About {n.name}</Link>
            </div>
          </article>
        ))}
      </div>
      {card.note && <p className="ck-fine" style={{ marginTop: '8px' }}>{card.note}</p>}
    </div>
  )
}

// ---------------------------------------------------------------- web finds
function WebCards({ card }) {
  return (
    <div>
      <div className="ck-row" role="list" aria-label="Homes found on the web">
        {card.items.map(w => (
          <article key={w.url} className="ck-web" role="listitem">
            <div className="ck-web-tag">{WEB_LABEL}</div>
            <div className="ck-price">{w.price}</div>
            <div className="ck-meta">{[w.beds, w.area].filter(Boolean).join(' · ') || (w.kind === 'sale' ? 'For sale' : 'For rent')}</div>
            <div className="ck-fine">Listed on {w.source}</div>
            <a className="ck-chip ck-chip-strong" href={w.url} target="_blank" rel="noopener noreferrer nofollow">View on {w.source} <ExternalLink size={13} aria-hidden="true" /></a>
          </article>
        ))}
      </div>
      <p className="ck-warning">{WEB_WARNING}</p>
    </div>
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
    <div className="ck-confirm">
      <div className="ck-confirm-title"><Search size={16} aria-hidden="true" /> Search for the feed</div>
      <p>{searchSummary(card.filters, card.neighborhoods, card.lines)}</p>
      <div className="ck-actions"><button type="button" className="ck-chip ck-chip-strong" onClick={apply}>Show these listings</button></div>
    </div>
  )
}

// ---------------------------------------------------------------- confirmations
function ActionCard({ card, onChange }) {
  const { user, profile } = useAuth()
  const { role } = useChat()
  const signIn = useSignIn()
  const [working, setWorking] = useState(false)
  const [tour, setTour] = useState(null)
  const l = card.listing
  const summary = card.search ? searchSummary(card.search.filters, card.search.neighborhoods) : ''
  if (role === 'poster') return null

  if (card.done) {
    return <div className="ck-confirm ck-done"><Check size={16} aria-hidden="true" /> {card.done}</div>
  }
  if (card.dismissed) return null

  async function confirm() {
    if (working) return
    setWorking(true)
    if (card.action === 'save_listing') {
      // Only `liked` is written; a hide on the same listing is left alone.
      const { error } = await setLiked(user.id, l.id, true)
      setWorking(false)
      if (error) { console.error('Chat save failed:', error); toast.error('Could not save that listing'); return }
      await logAiAction({ kind: 'save_listing', listingId: l.id, summary: `Saved ${l.address} to your saved listings.` })
      onChange({ done: `Saved ${l.address} to your listings.` })
    } else if (card.action === 'save_search') {
      const name = (summary || 'Ask Cuna search').slice(0, 80)
      const { data, error } = await createSavedSearch(user.id, {
        name, filters: normalizeFilters({ ...EMPTY_FILTERS, ...card.search.filters }), neighborhoodIds: card.search.neighborhoods.map(n => n.id),
      })
      setWorking(false)
      if (error) { console.error('Chat save search failed:', error); toast.error(/20/.test(error.message || '') ? 'You already have 20 saved searches. Remove one in Profile first.' : 'Could not save the search'); return }
      await logAiAction({ kind: 'save_search', savedSearchId: data?.id || null, summary: `Saved the search "${name}".` })
      onChange({ done: 'Search saved. Cuna will notify you when a matching home is posted.' })
    } else {
      // The tour form needs the full row and the agent's contact, read with
      // this person's own session.
      const { data, error } = await supabase.from('listings').select('*').eq('id', l.id).eq('status', 'active').maybeSingle()
      setWorking(false)
      if (error || !data) { toast.error('That listing is no longer available.'); return }
      const [row] = await attachPosterContacts([data])
      setTour(row)
    }
  }

  const title = card.action === 'save_listing' ? 'Save this listing?' : card.action === 'save_search' ? 'Get an alert for this search?' : 'Request a tour?'
  const Icon = card.action === 'save_listing' ? Heart : card.action === 'save_search' ? BellPlus : CalendarCheck
  return (
    <div className="ck-confirm" role="group" aria-label={title}>
      <div className="ck-confirm-title"><Icon size={16} aria-hidden="true" /> {title}</div>
      {card.action === 'save_listing' && (
        <p><strong>What will happen:</strong> {l.address} is added to your saved listings.<br /><strong>What is shared:</strong> nothing. Saves are private; the agent is not told.</p>
      )}
      {card.action === 'save_search' && (
        <p><strong>What will happen:</strong> a saved search is added to your profile: {summary}. Cuna notifies you when a matching home is posted.<br /><strong>What is shared:</strong> nothing. Agents do not see saved searches.</p>
      )}
      {card.action === 'tour_request' && (
        <p><strong>What will happen:</strong> the Request a tour form opens for {l.address} ({money(l.price)}{l.listing_type === 'sale' ? '' : '/mo'}). You pick times and see exactly what the agent will receive.<br /><strong>Nothing is sent</strong> until you tap Send on that form.{card.message ? <><br /><strong>Your note:</strong> {card.message}</> : null}</p>
      )}
      <div className="ck-actions">
        {!user ? (
          <button type="button" className="ck-chip ck-chip-strong" onClick={signIn}><LogIn size={14} aria-hidden="true" /> Sign in to continue</button>
        ) : profile?.role !== 'renter' ? (
          <span className="ck-fine">Only renter accounts can do this.</span>
        ) : (
          <button type="button" className="ck-chip ck-chip-strong" disabled={working} onClick={confirm}>
            {working ? 'One moment…' : card.action === 'tour_request' ? 'Review and send' : 'Confirm'}
          </button>
        )}
        <button type="button" className="ck-chip" onClick={() => onChange({ dismissed: true })}>Not now</button>
      </div>
      {!user && <p className="ck-fine" style={{ marginTop: '8px' }}>This chat stays here while you sign in.</p>}
      {tour && (
        <RequestTour
          listing={tour}
          initialMessage={card.message || ''}
          onClose={() => setTour(null)}
          onSent={(sent) => {
            logAiAction({ kind: 'tour_request', listingId: sent.id, summary: `Sent a tour request for ${sent.address}.` })
            onChange({ done: `Tour request sent for ${sent.address}.` })
          }}
        />
      )}
    </div>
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
    <div className="ck-confirm">
      <div className="ck-confirm-title"><ClipboardPaste size={16} aria-hidden="true" /> From your notes</div>
      <dl className="ck-fill">
        {card.fields.map(f => <div key={f.field}><dt>{FIELD_NAMES[f.field] || f.field}</dt><dd>{String(f.value).replace('_', ' ')}</dd></div>)}
        {card.amenities.length > 0 && <div><dt>Amenities</dt><dd>{card.amenities.map(a => a.key.replace(/_/g, ' ')).join(', ')}</dd></div>}
        {card.other_fees.map(f => <div key={f.description}><dt>Other fee</dt><dd>{f.description}: {money(f.amount)}</dd></div>)}
      </dl>
      {card.remarks.map(r => <p key={r} className="ck-fine">{r}</p>)}
      <p className="ck-fine">Nothing is posted or saved. The form opens with these filled in and outlined, so you can check each one. Your notes are not stored.</p>
      <div className="ck-actions">
        <button type="button" className="ck-chip ck-chip-strong" onClick={() => { closePanel(); navigate('/post-listing', { state: { fill: { fields: card.fields, amenities: card.amenities, other_fees: card.other_fees } } }) }}>Open Post a listing with these</button>
      </div>
    </div>
  )
}

export function CopyButton({ text, label = 'Copy' }) {
  const [copied, setCopied] = useState(false)
  async function copy() {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1600) }
    catch { toast.error('Could not copy') }
  }
  return (
    <button type="button" className="ck-icon-btn" onClick={copy} aria-label={copied ? 'Copied' : label} title={copied ? 'Copied' : label}>
      {copied ? <Check size={15} /> : <Copy size={15} />}
    </button>
  )
}

function DraftCard({ card }) {
  return (
    <div className="ck-confirm">
      <div className="ck-confirm-title" style={{ justifyContent: 'space-between' }}>
        <span>Draft description</span><CopyButton text={card.text} label="Copy the draft" />
      </div>
      <p style={{ whiteSpace: 'pre-wrap' }}>{card.text}</p>
      <p className="ck-fine">Paste it into the Description box on the listing form. The fair housing check runs there before you can post.</p>
    </div>
  )
}

function CheckupCard({ card }) {
  const { closePanel } = useChat()
  return (
    <div className="ck-confirm">
      <div className="ck-confirm-title"><ListChecks size={16} aria-hidden="true" /> Checkup: {card.listing.address}</div>
      {card.items.length === 0 ? <p>Nothing missing or weak was found.</p> : (
        <ul className="ck-checkup">
          {card.items.map(i => <li key={i.title}><span className={i.level === 'must' ? 'ck-must' : 'ck-should'}>{i.level === 'must' ? 'Needed' : 'Suggested'}</span> <strong>{i.title}.</strong> {i.detail}</li>)}
        </ul>
      )}
      <div className="ck-actions"><Link className="ck-chip ck-chip-strong" to={`/edit-listing/${card.listing.id}`} onClick={closePanel}>Open the listing</Link></div>
    </div>
  )
}

export function Sources({ items }) {
  if (!items?.length) return null
  return (
    <div className="ck-sources">
      <span>From the web: </span>
      {items.map((s, i) => (
        <span key={s.url}>{i > 0 && ' · '}<a href={s.url} target="_blank" rel="noopener noreferrer nofollow">{s.title}</a></span>
      ))}
      <div>Check the source before relying on it.</div>
    </div>
  )
}

export default function ChatCard({ card, onChange }) {
  if (card.type === 'listings') return <ListingCards card={card} />
  if (card.type === 'neighborhoods') return <NeighborhoodCards card={card} />
  if (card.type === 'web') return <WebCards card={card} />
  if (card.type === 'search') return <SearchCard card={card} />
  if (card.type === 'action') return <ActionCard card={card} onChange={onChange} />
  if (card.type === 'fill') return <FillCard card={card} />
  if (card.type === 'draft') return <DraftCard card={card} />
  if (card.type === 'checkup') return <CheckupCard card={card} />
  return null
}
