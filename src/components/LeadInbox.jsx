import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Mail, Phone, ExternalLink, RefreshCw, Inbox, AlertTriangle, MessageCircle, Home as HomeIcon, CalendarDays, PawPrint,
  Gauge, Clock, FileText, SlidersHorizontal,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '../lib/supabase'
import { MESSAGING_ON, myConversations } from '../lib/messaging'
import { fetchLeads, setLeadStatus, LEAD_STATUSES, leadStatusLabel, mailtoFor } from '../lib/leads'
import { listingsByIds } from '../lib/bigReads'
import { cutNote } from '../lib/readAll'
import { documentUrl, documentLabel } from '../lib/applications'
import { leadWords } from '../lib/leadWords'
import { DEST } from '../lib/nav'
import { Button, Badge, Card, Chip, Field, EmptyState, ListingListSkeleton } from './ui'
import '../styles/pages/poster.css'

// Date-only strings ("2026-12-01") must not go through new Date(str), which
// reads them as UTC midnight and shows the previous day in New York.
function dateOnly(d) {
  if (!d) return ''
  const [y, m, day] = String(d).slice(0, 10).split('-').map(Number)
  return new Date(y, m - 1, day).toLocaleDateString()
}

// "Today, 3:40 PM", "Yesterday, 9:05 AM", or "Dec 2, 9:05 AM".
function whenText(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime()
  const days = Math.round((startOf(new Date()) - startOf(d)) / 86400000)
  if (days === 0) return `Today, ${time}`
  if (days === 1) return `Yesterday, ${time}`
  const sameYear = d.getFullYear() === new Date().getFullYear()
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: sameYear ? undefined : 'numeric' })}, ${time}`
}

// Every tour request and question on the poster's listings, in one list,
// with a status the poster sets, filters, and a link back into the email
// thread. Renter fields are the inquiry's own shared_* snapshot (what the
// renter chose to share when they sent it), never a live profile read.

const STATUS_TONE = { new: 'brand', replied: 'success', toured: 'warning', closed: 'neutral' }

const KINDS = [
  { id: 'all', label: 'Tours and questions' },
  { id: 'tour', label: 'Tour requests' },
  { id: 'question', label: 'Questions' },
]

export default function LeadInbox({ compact = false }) {
  const navigate = useNavigate()
  const [leads, setLeads] = useState(null)
  const [cut, setCut] = useState('')   // 'Showing the newest 5,000 of 6,200 leads.' or ''
  const [addresses, setAddresses] = useState({})
  // Listing ids that are homes for sale: the person asking is a buyer.
  const [forSale, setForSale] = useState({})
  const [failed, setFailed] = useState(false)
  const [status, setStatus] = useState('open')
  const [kind, setKind] = useState('all')
  const [listingFilter, setListingFilter] = useState('all')
  const [busy, setBusy] = useState(null)
  // Conversations on the poster's listings (messaging). A lead links to the
  // conversation with the same person about the same listing, when there is one.
  const [conversations, setConversations] = useState([])

  useEffect(() => { load() }, [])
  useEffect(() => {
    if (!MESSAGING_ON) return
    myConversations().then(({ data, error }) => {
      if (error) { console.error('Conversations failed:', error); return }
      setConversations(Array.isArray(data) ? data : [])
    })
  }, [])

  function conversationFor(lead) {
    const name = (lead.renter_name || '').trim().toLowerCase()
    if (!name) return null
    const hits = conversations.filter(c => c.listing_id === lead.listing_id && (c.other_name || '').trim().toLowerCase() === name)
    return hits.length === 1 ? hits[0] : null
  }
  const unreadConversations = conversations.filter(c => c.unread).length

  async function load() {
    setFailed(false)
    setLeads(null)
    const { data, error, truncated, count } = await fetchLeads()
    if (error) { console.error('Leads failed:', error); setFailed(true); setLeads([]); return }
    const rows = data || []
    setLeads(rows)
    setCut(truncated ? cutNote({ shown: rows.length, total: count, noun: 'leads' }) : '')
    const ids = [...new Set(rows.map(r => r.listing_id))]
    if (ids.length) {
      // Asked 100 ids at a time: one long id list does not fit in a request.
      const { data: ls } = await listingsByIds(supabase, ids, 'id, address, listing_type')
      const map = {}, sale = {}
      ;(ls || []).forEach(l => { map[l.id] = l.address; if (l.listing_type === 'sale') sale[l.id] = true })
      setAddresses(map)
      setForSale(sale)
    }
  }

  async function changeStatus(lead, next) {
    if (next === lead.status) return
    setBusy(lead.inquiry_id)
    const { data, error } = await setLeadStatus(lead.inquiry_id, next)
    setBusy(null)
    if (error || !data) { toast.error(error?.message || 'Could not update the status'); return }
    setLeads(prev => prev.map(l => l.inquiry_id === lead.inquiry_id ? { ...l, status: data.status, status_changed_at: data.status_changed_at } : l))
    toast.success(`Marked ${leadStatusLabel(next).toLowerCase()}`)
  }

  async function openDocument(path) {
    try { window.open(await documentUrl(path), '_blank', 'noopener') } catch (err) { toast.error(err.message || 'Could not open the file') }
  }

  function clearFilters() {
    setStatus('all')
    setKind('all')
    setListingFilter('all')
  }

  const visible = useMemo(() => (leads || []).filter(l =>
    (status === 'all' || (status === 'open' ? l.status !== 'closed' : l.status === status)) &&
    (kind === 'all' || l.kind === kind) &&
    (listingFilter === 'all' || l.listing_id === listingFilter)
  ), [leads, status, kind, listingFilter])

  const counts = useMemo(() => {
    const c = { all: 0, open: 0 }
    LEAD_STATUSES.forEach(s => { c[s.id] = 0 })
    ;(leads || []).forEach(l => { c.all++; c[l.status] = (c[l.status] || 0) + 1; if (l.status !== 'closed') c.open++ })
    return c
  }, [leads])

  if (leads === null) return <ListingListSkeleton count={compact ? 2 : 3} photo={false} />

  if (failed) {
    return (
      <EmptyState icon={AlertTriangle} tone="alert" title="We could not load your leads" text="This is a loading problem, not an empty inbox. Your leads are safe." padding="44px 0">
        <Button variant="secondary" icon={RefreshCw} onClick={load}>Try again</Button>
      </EmptyState>
    )
  }

  const shown = visible.slice(0, compact ? 5 : undefined)

  return (
    <div className="pd-stack">
      {MESSAGING_ON && conversations.length > 0 && (
        <Card as="button" padding="sm" interactive className="pd-link-card" onClick={() => navigate(DEST.messages.path)}>
          <MessageCircle size={18} aria-hidden="true" />
          <span className="pd-link-card-text">
            <strong>{conversations.length === 1 ? '1 conversation' : `${conversations.length} conversations`}</strong>
            {unreadConversations > 0 ? ` · ${unreadConversations} with a new message` : ''}
          </span>
          <Badge tone="brand">Open {DEST.messages.label}</Badge>
        </Card>
      )}

      {counts.all > 0 && (
        <div className="pd-filters">
          <div className="pd-filter-group" role="group" aria-label="Filter by status">
            <Chip selected={status === 'open'} onClick={() => setStatus('open')}>Open ({counts.open})</Chip>
            {LEAD_STATUSES.map(s => (
              <Chip key={s.id} selected={status === s.id} onClick={() => setStatus(s.id)}>{s.label} ({counts[s.id] || 0})</Chip>
            ))}
            <Chip selected={status === 'all'} onClick={() => setStatus('all')}>All ({counts.all})</Chip>
          </div>
          <div className="pd-filter-group" role="group" aria-label="Filter by kind">
            {KINDS.map(k => (
              <Chip key={k.id} selected={kind === k.id} onClick={() => setKind(k.id)}>{k.label}</Chip>
            ))}
          </div>
          {Object.keys(addresses).length > 1 && (
            <Field as="select" label="Listing" className="pd-filter-listing" value={listingFilter} onChange={e => setListingFilter(e.target.value)}>
              <option value="all">All listings</option>
              {Object.entries(addresses).map(([id, address]) => <option key={id} value={id}>{address}</option>)}
            </Field>
          )}
        </div>
      )}

      {cut && <p className="pd-note">{cut}</p>}

      {visible.length === 0 ? (
        counts.all === 0 ? (
          <EmptyState
            icon={Inbox} title="No leads yet" padding="44px 0"
            text="When someone taps Request a tour or asks a question on one of your listings, it lands here and in your email, with the details they chose to share. Only active listings can be found, so keep yours up to date."
          >
            <Button variant="secondary" icon={HomeIcon} onClick={() => navigate(DEST.listings.path)}>See your listings</Button>
          </EmptyState>
        ) : (
          <EmptyState icon={SlidersHorizontal} tone="quiet" title="Nothing matches these filters" text="Try a different status, or show everything." padding="44px 0">
            <Button variant="secondary" onClick={clearFilters}>Show all leads</Button>
          </EmptyState>
        )
      ) : (
        <ul className={'pd-leads' + (compact ? '' : ' pd-leads-grid')}>
          {shown.map(lead => {
            const address = addresses[lead.listing_id]
            const mailto = mailtoFor(lead, address)
            const conversation = conversationFor(lead)
            const words = leadWords(forSale[lead.listing_id] ? 'sale' : 'rent')
            const who = lead.renter_name || words.who
            const hasShared = lead.shared_move_in_date || typeof lead.shared_has_pets === 'boolean' || lead.shared_credit_score_range
            const times = lead.preferred_times || []
            const app = lead.shared_application
            return (
              <Card as="li" key={lead.inquiry_id} padding="sm" className="pd-lead">
                <div className="pd-lead-head">
                  <div className="pd-lead-who">
                    <h2 className="pd-lead-name">{who}</h2>
                    <Link to={'/listing/' + lead.listing_id} className="pd-lead-listing">
                      <HomeIcon size={13} aria-hidden="true" /> {address || 'Listing'}
                    </Link>
                    <div className="pd-lead-when">
                      <Clock size={11} aria-hidden="true" /> Received {whenText(lead.created_at)}
                      {lead.status_changed_at ? ` · ${leadStatusLabel(lead.status)} ${new Date(lead.status_changed_at).toLocaleDateString()}` : ''}
                    </div>
                  </div>
                  <div className="pd-badges">
                    <Badge>{lead.kind === 'question' ? 'Question' : lead.tour_type === 'video' ? 'Video tour' : 'In-person tour'}</Badge>
                    <Badge tone={STATUS_TONE[lead.status] || 'brand'}>{leadStatusLabel(lead.status)}</Badge>
                  </div>
                </div>

                {(lead.renter_email || lead.shared_phone) && (
                  <div className="pd-contact">
                    {lead.renter_email && <a href={mailto}><Mail size={14} aria-hidden="true" /> {lead.renter_email}</a>}
                    {lead.shared_phone && <a href={'tel:' + lead.shared_phone}><Phone size={14} aria-hidden="true" /> {lead.shared_phone}</a>}
                  </div>
                )}

                {hasShared && (
                  <div>
                    <div className="pd-block-label">What they shared</div>
                    <div className="pd-badges">
                      {lead.shared_move_in_date && <Badge icon={CalendarDays}>Move in {dateOnly(lead.shared_move_in_date)}</Badge>}
                      {lead.shared_has_pets === true && <Badge icon={PawPrint}>Has pets{lead.shared_pet_details ? `: ${lead.shared_pet_details}` : ''}</Badge>}
                      {lead.shared_has_pets === false && <Badge icon={PawPrint}>No pets</Badge>}
                      {lead.shared_credit_score_range && <Badge icon={Gauge}>Credit: {lead.shared_credit_score_range.replace('_', '-')}</Badge>}
                    </div>
                  </div>
                )}

                {times.length > 0 && (
                  <div>
                    <div className="pd-block-label">Times that work for a tour</div>
                    <div className="pd-badges">
                      {times.map((t, i) => <Badge key={i} tone="brand">{t}</Badge>)}
                    </div>
                  </div>
                )}

                {lead.message && (
                  <div>
                    <div className="pd-block-label">Their message</div>
                    <p className="pd-quote">{lead.message}</p>
                  </div>
                )}

                {app && (
                  <div className="pd-app">
                    <div className="pd-app-title">{words.application}</div>
                    {app.employer && <div>Work: {app.job_title ? `${app.job_title}, ` : ''}{app.employer}</div>}
                    {app.annual_income != null && <div>Annual income: ${Number(app.annual_income).toLocaleString()}</div>}
                    {app.move_in_date && <div>Move-in: {dateOnly(app.move_in_date)}</div>}
                    {app.current_address && <div>Current address: {app.current_address}</div>}
                    {(app.references || []).length > 0 && (
                      <div>References: {app.references.map(r => [r.name, r.relationship, r.contact].filter(Boolean).join(' · ')).join('; ')}</div>
                    )}
                    {app.notes && <div>Notes: {app.notes}</div>}
                    {(lead.shared_documents || []).length > 0 && (
                      <div className="pd-app-docs">
                        {lead.shared_documents.map(p => (
                          <Button key={p} variant="secondary" size="sm" icon={FileText} onClick={() => openDocument(p)}>{documentLabel(p)}</Button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="pd-lead-foot">
                  <label className="pd-select-label">
                    Status
                    <select
                      className="field-input pd-select" value={lead.status} disabled={busy === lead.inquiry_id}
                      onChange={e => changeStatus(lead, e.target.value)} aria-label={`Status for ${who}`}
                    >
                      {LEAD_STATUSES.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
                    </select>
                  </label>
                  <div className="pd-actions">
                    {conversation && (
                      <Button variant="text" size="sm" icon={MessageCircle} onClick={() => navigate('/inbox/' + conversation.id)}>Open conversation</Button>
                    )}
                    {mailto && (
                      <a href={mailto} className="btn-secondary btn-sm">Reply by email <ExternalLink size={14} aria-hidden="true" /></a>
                    )}
                  </div>
                </div>
              </Card>
            )
          })}
        </ul>
      )}
      {compact && visible.length > 5 && (
        <div className="pd-center">
          <Button variant="secondary" onClick={() => navigate(DEST.leads.path)}>Open the full inbox ({visible.length})</Button>
        </div>
      )}
    </div>
  )
}
