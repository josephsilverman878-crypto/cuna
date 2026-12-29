import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlertCircle, Home, MessageCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'
import { PageHeader, usePageTitle } from '../components/shell'
import { Badge, Button, EmptyState, RowListSkeleton, Segmented } from '../components/ui'
import UpdatesList, { MarkAllRead, useUpdates } from '../components/inbox/UpdatesList'
import Thread, { ThreadSkeleton, nameOf } from '../components/inbox/Thread'
import { DEST, ROUTES, INBOX_SECTION_LABELS, inboxOpensOn, inboxSections } from '../lib/nav'
import { MESSAGING_ON, myConversations, timeLabel } from '../lib/messaging'
import { OUTSIDE_ON, myOutsideConversations } from '../lib/outside'
import OutsideThread, { OutsideRowTag, mergeConversations } from '../components/OutsideThread'
import CardPhoto from '../components/listing/CardPhoto'
import LeadInbox from '../components/LeadInbox'
import RequestsSection from '../components/inbox/RequestsSection'
import '../messaging.css'

// /inbox and /inbox/:id.
//
// A renter's Inbox holds two sections under ONE unread number (the rule is
// inboxSections() and inboxCount() in src/lib/nav.js): "Messages", their
// conversations with agents, and "Updates", the rows of `notifications`
// (what the bell used to show), with the tour requests and questions the
// renter sent listed above them (RequestsSection: read-only, hidden when
// empty). With messaging off the page is Updates
// alone, with no switch and no word about messages. /inbox?tab=updates
// opens Updates, which is where /alerts sends a renter.
//
// A poster's Inbox (the same name) holds "Requests", the tour requests and
// questions on their listings (src/components/LeadInbox.jsx), and
// "Messages", their conversations; with messaging off it is Requests alone.
// It opens on Requests when any is new, or on Messages when only a
// conversation is unread (inboxOpensOn; LeadInbox reports its counts, and
// the number of new requests shows on the switch). /inbox?tab=requests and ?tab=messages open one directly;
// /leads and /messages redirect here. A poster's alerts keep their own page.
//
// Messages: the conversation list and one thread. On a phone they are two
// screens (the shell hides the tab bar inside a conversation); when the page
// is wide enough they sit side by side. Only the two people in a
// conversation can read it (RLS on the tables; the list comes from
// my_conversations(), which is pinned to the caller). One conversation is
// src/components/inbox/Thread.jsx, with its two sheets ShareContact.jsx and
// ReportConversation.jsx beside it.
export default function Inbox() {
  usePageTitle('Inbox | Cuna')
  const { id } = useParams()
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [picked, setPicked] = useState(null)   // the section chosen on this visit
  // A poster's requests by status, from LeadInbox once it has loaded (null until then).
  const [leadCounts, setLeadCounts] = useState(null)

  const poster = profile?.role === 'poster'
  const sections = inboxSections({ role: profile?.role, messaging: MESSAGING_ON })
  const hasMessages = sections.includes('messages')
  const hasUpdates = sections.includes('updates')
  const hasRequests = sections.includes('requests')
  const both = sections.length > 1
  const updates = useUpdates(hasUpdates ? user?.id : null)

  const load = useCallback(async () => {
    // Messaging is off: there are no conversations to ask for.
    if (!hasMessages) { setRows([]); return }
    // Conversations with agents who are not on Cuna (homes found on the web)
    // join the list only when outside messaging is on. With it off nothing
    // extra is asked for and the list is exactly Cuna's own conversations.
    const [{ data, error }, outside] = await Promise.all([
      myConversations(),
      OUTSIDE_ON ? myOutsideConversations() : null,
    ])
    if (error) { console.error('Inbox failed:', error); setFailed(true); setRows(prev => prev || []); return }
    const mine = Array.isArray(data) ? data : []
    // The web conversations did not load: keep the ones already on screen
    // and say so, instead of letting them drop out of the list unnoticed.
    if (outside?.error) {
      console.error('Outside conversations failed:', outside.error)
      setFailed(true)
      setRows(prev => mergeConversations(mine, (prev || []).filter(r => r.outside)))
      return
    }
    setFailed(false)
    setRows(outside ? mergeConversations(mine, outside.data) : mine)
  }, [hasMessages])

  const retry = useCallback(async () => {
    setRetrying(true)
    await load()
    setRetrying(false)
  }, [load])

  // The floating Ask Cuna button would sit on top of the composer. A poster
  // keeps it on the Inbox lists: the button is their only way to Ask Cuna,
  // and inside one conversation the shell hides it anyway (fabHiddenOn).
  const chat = useChat()
  const showInline = chat?.showInline, hideInline = chat?.hideInline
  useEffect(() => {
    if (poster || !showInline || !hideInline) return
    showInline(); return hideInline
  }, [poster, showInline, hideInline])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) load() }, 30000)
    return () => clearInterval(timer)
  }, [load])

  // Which section shows. Inside a conversation it is Messages. Otherwise
  // the one named in the address, then the one picked on this visit, then
  // (once both lists have loaded) Messages, or Updates when only updates
  // are unread or there is no conversation yet. Until that is known the page shows its loading rows.
  const unreadMessages = rows ? rows.filter(r => r.unread).length : 0
  const unreadUpdates = Math.max(updates.unread, (updates.items || []).filter(n => !n.read_at).length)
  const asked = params.get('tab') || ''
  const newRequests = leadCounts?.new || 0
  const known = rows !== null && (!hasUpdates || updates.items !== null) && (!hasRequests || leadCounts !== null)
  // A read that failed is not "no conversation": the count is left out, so
  // the page opens on Messages, where the failure and Try again are shown.
  useEffect(() => {
    if (!both || picked || !known) return
    setPicked(inboxOpensOn({ sections, unreadMessages, unreadUpdates, newRequests, conversations: failed ? undefined : rows.length }))
  }, [both, picked, known]) // eslint-disable-line react-hooks/exhaustive-deps
  const tab = id && hasMessages ? 'messages' : both ? (sections.includes(asked) ? asked : picked) : sections[0]
  const choose = (next) => {
    setPicked(next)
    if (id || asked) navigate(ROUTES.inbox, { replace: !id })
  }

  if (id && !hasMessages) return <Navigate to={ROUTES.inbox} replace />

  const current = id && rows ? rows.find(r => r.id === id) : null
  const none = rows !== null && rows.length === 0
  const pageClass = ['ms-page', id && 'ms-has-thread', none && !id && 'ms-none'].filter(Boolean).join(' ')
  const counted = (label, n) => <>{label}<Badge count={n} label="unread" /></>

  return (
    <div className={pageClass}>
      <PageHeader
        className="ms-top"
        title={DEST.inbox.label}
        subtitle={tab === 'requests' ? 'Tour requests and questions'
          : poster ? 'About your Cunas'
            : tab === 'updates' ? 'Saved Cunas and new matches'
              : 'Agents and owners'}
        back={false}
        sticky={false}
        right={tab === 'updates' ? <MarkAllRead updates={updates} /> : undefined}
      />

      {both && (
        <div className="ms-tabs">
          <Segmented
            label="Inbox sections" value={tab || sections[0]} onChange={choose}
            options={sections.map(key => ({
              value: key,
              label: key === 'messages' ? counted(INBOX_SECTION_LABELS.messages, unreadMessages)
                : key === 'updates' ? counted(INBOX_SECTION_LABELS.updates, unreadUpdates)
                  : <>{INBOX_SECTION_LABELS[key]}<Badge count={newRequests} label="new" /></>,
            }))}
          />
        </div>
      )}

      {/* A poster's requests stay mounted (hidden under Messages), so the
          count of new ones is known before the page picks a section. */}
      {hasRequests && (
        <div className="ms-updates" hidden={tab !== 'requests'}><div className="pd-body pd-body-wide"><LeadInbox onCounts={setLeadCounts} /></div></div>
      )}

      {tab === 'requests' ? null : !tab ? (
        <div className="ms-updates"><div className="page-body"><RowListSkeleton count={5} /></div></div>
      ) : tab === 'updates' ? (
        <div className="ms-updates">
          <div className="page-body">
            {/* What the renter sent: tour requests and questions, then their updates. */}
            <RequestsSection userId={user.id} title="Tour requests and questions" />
            <UpdatesList updates={updates} renter />
          </div>
        </div>
      ) : (
      <div className="ms-cols">
        <nav className="ms-list" aria-label="Conversations">
          {rows === null ? (
            <RowListSkeleton count={6} />
          ) : failed && none ? (
            <div className="ms-empty">
              <EmptyState icon={AlertCircle} tone="alert" title="Messages didn't load" text="Nothing was lost.">
                <Button variant="secondary" onClick={retry} loading={retrying}>Try again</Button>
              </EmptyState>
            </div>
          ) : none ? (
            <div className="ms-empty">
              {poster ? (
                <EmptyState
                  icon={MessageCircle}
                  title="No messages yet"
                  text="Messages about your live Cunas show here and in your email."
                >
                  <Button variant="secondary" onClick={() => navigate(ROUTES.listings)}>See your Cunas</Button>
                </EmptyState>
              ) : (
                <EmptyState
                  title="No messages yet"
                  text="Message an agent from any Cuna."
                >
                  {/* Message is a button on a home, so the way on is Browse. */}
                  <Button onClick={() => navigate(ROUTES.browse)}>Browse Cunas</Button>
                </EmptyState>
              )}
            </div>
          ) : (
            <>
              {failed && (
                <div className="ms-stale" role="status">
                  <span>Could not check for new messages.</span>
                  <Button variant="text" size="sm" onClick={retry} loading={retrying}>Try again</Button>
                </div>
              )}

              <ul className="ms-rows">
                {rows.map(c => (
                  <li key={c.id}>
                    <Link to={'/inbox/' + c.id} className={'ms-row' + (c.id === id ? ' ms-row-on' : '')} aria-current={c.id === id ? 'page' : undefined}>
                      <span className="ms-thumb">
                        <CardPhoto src={c.photo} fallback={<Home size={18} aria-hidden="true" />} />
                      </span>
                      <span className="ms-row-main">
                        <span className="ms-row-top">
                          <span className={'ms-name' + (c.unread ? ' ms-strong' : '')}>{nameOf(c)}</span>
                          <span className="ms-time">{timeLabel(c.last_message_at)}</span>
                        </span>
                        <span className="ms-addr">{c.address}</span>
                        {c.outside && <OutsideRowTag />}
                        <span className="ms-row-bottom">
                          <span className={'ms-preview' + (c.unread ? ' ms-strong' : '')}>
                            {c.last_from_me ? 'You: ' : ''}{c.preview || ''}
                          </span>
                          {c.unread && <Badge tone="brand">New</Badge>}
                          {c.closed && <Badge>{c.blocked_by_me ? 'Blocked' : 'Closed'}</Badge>}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </nav>

        <section className="ms-thread" aria-label="Conversation">
          {!id ? (
            <div className="ms-pick">
              <EmptyState icon={MessageCircle} tone="quiet" title="Pick a conversation" text="Choose one from the list." />
            </div>
          ) : rows === null ? (
            <ThreadSkeleton />
          ) : !current ? (
            <div className="ms-pick">
              {failed ? (
                <EmptyState icon={AlertCircle} tone="alert" title="Conversation didn't load" text="Nothing was lost.">
                  <Button variant="secondary" onClick={retry} loading={retrying}>Try again</Button>
                </EmptyState>
              ) : (
                <EmptyState icon={MessageCircle} tone="quiet" title="Conversation not found" text="It may belong to another account.">
                  <Button variant="secondary" onClick={() => navigate('/inbox')}>All messages</Button>
                </EmptyState>
              )}
            </div>
          ) : (
            current.outside
              ? <OutsideThread key={current.id} conv={current} onChanged={load} />
              : <Thread key={current.id} conv={current} userId={user.id} onChanged={load} />
          )}
        </section>
      </div>
      )}
    </div>
  )
}
