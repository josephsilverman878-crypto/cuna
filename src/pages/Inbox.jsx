import { useCallback, useEffect, useState } from 'react'
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { AlertCircle, Home, MessageCircle } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useChat } from '../context/ChatContext'
import { PageHeader } from '../components/shell'
import { Badge, Button, EmptyState, RowListSkeleton, Segmented } from '../components/ui'
import UpdatesList, { MarkAllRead, useUpdates } from '../components/inbox/UpdatesList'
import Thread, { ThreadSkeleton, nameOf } from '../components/inbox/Thread'
import { DEST, ROUTES, inboxOpensOn, inboxSections } from '../lib/nav'
import { MESSAGING_ON, myConversations, timeLabel } from '../lib/messaging'
import { PHONE_ON } from '../lib/phone'
import { OUTSIDE_ON, myOutsideConversations } from '../lib/outside'
import OutsideThread, { OutsideRowTag, mergeConversations } from '../components/OutsideThread'
import CardPhoto from '../components/listing/CardPhoto'
import '../messaging.css'

// /inbox and /inbox/:id.
//
// A renter's Inbox holds two sections under ONE unread number (the rule is
// inboxSections() and inboxCount() in src/lib/nav.js): "Messages", their
// conversations with agents, and "Updates", the rows of `notifications`
// (what the bell used to show). With messaging off the page is Updates
// alone, with no switch and no word about messages. /inbox?tab=updates
// opens Updates, which is where /alerts sends a renter.
//
// A poster's /inbox is "Messages" only, as before; their alerts keep their
// own page. With messaging off a poster has nothing here and goes to Alerts.
//
// Messages: the conversation list and one thread. On a phone they are two
// screens (the shell hides the tab bar inside a conversation); when the page
// is wide enough they sit side by side. Only the two people in a
// conversation can read it (RLS on the tables; the list comes from
// my_conversations(), which is pinned to the caller). One conversation is
// src/components/inbox/Thread.jsx, with its two sheets ShareContact.jsx and
// ReportConversation.jsx beside it.
export default function Inbox() {
  const { id } = useParams()
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [rows, setRows] = useState(null)
  const [failed, setFailed] = useState(false)
  const [retrying, setRetrying] = useState(false)
  const [picked, setPicked] = useState(null)   // the section chosen on this visit

  const poster = profile?.role === 'poster'
  const sections = inboxSections({ role: profile?.role, messaging: MESSAGING_ON })
  const hasMessages = sections.includes('messages')
  const hasUpdates = sections.includes('updates')
  const both = hasMessages && hasUpdates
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

  // The floating Ask Cuna button would sit on top of the composer.
  const chat = useChat()
  const showInline = chat?.showInline, hideInline = chat?.hideInline
  useEffect(() => {
    if (!showInline || !hideInline) return
    showInline(); return hideInline
  }, [showInline, hideInline])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) load() }, 30000)
    return () => clearInterval(timer)
  }, [load])

  // Which section shows. Inside a conversation it is Messages. Otherwise
  // the one named in the address, then the one picked on this visit, then
  // (once both lists have loaded) Messages, or Updates when only updates
  // are unread. Until that is known the page shows its loading rows.
  const unreadMessages = rows ? rows.filter(r => r.unread).length : 0
  const unreadUpdates = Math.max(updates.unread, (updates.items || []).filter(n => !n.read_at).length)
  const asked = params.get('tab') || ''
  const known = rows !== null && (!hasUpdates || updates.items !== null)
  useEffect(() => {
    if (!both || picked || !known) return
    setPicked(inboxOpensOn({ sections, unreadMessages, unreadUpdates }))
  }, [both, picked, known]) // eslint-disable-line react-hooks/exhaustive-deps
  const tab = id ? 'messages' : both ? (sections.includes(asked) ? asked : picked) : sections[0]
  const choose = (next) => {
    setPicked(next)
    if (id || asked) navigate(ROUTES.inbox, { replace: !id })
  }

  if (sections.length === 0) return <Navigate to={ROUTES.alerts} replace />
  if (id && !hasMessages) return <Navigate to={ROUTES.inbox} replace />

  const current = id && rows ? rows.find(r => r.id === id) : null
  const none = rows !== null && rows.length === 0
  const pageClass = ['ms-page', id && 'ms-has-thread', none && !id && 'ms-none'].filter(Boolean).join(' ')
  const counted = (label, n) => <>{label}<Badge count={n} label="unread" /></>

  return (
    <div className={pageClass}>
      <PageHeader
        className="ms-top"
        title={poster ? 'Messages' : 'Inbox'}
        subtitle={poster ? 'Conversations about your listings'
          : tab === 'updates' ? 'Changes to homes you saved, and new matches'
            : 'Your conversations with agents and owners'}
        back={false}
        sticky={false}
        right={tab === 'updates' ? <MarkAllRead updates={updates} /> : undefined}
      />

      {both && (
        <div className="ms-tabs">
          <Segmented
            label="Messages or updates" value={tab || 'messages'} onChange={choose}
            options={[
              { value: 'messages', label: counted('Messages', unreadMessages) },
              { value: 'updates', label: counted('Updates', unreadUpdates) },
            ]}
          />
        </div>
      )}

      {!tab ? (
        <div className="ms-updates"><div className="page-body"><RowListSkeleton count={5} /></div></div>
      ) : tab === 'updates' ? (
        <div className="ms-updates"><div className="page-body"><UpdatesList updates={updates} renter /></div></div>
      ) : (
      <div className="ms-cols">
        <nav className="ms-list" aria-label="Conversations">
          {rows === null ? (
            <RowListSkeleton count={6} />
          ) : failed && none ? (
            <div className="ms-empty">
              <EmptyState icon={AlertCircle} tone="alert" title="Your messages didn't load" text="Nothing was lost. Try again.">
                <Button variant="secondary" onClick={retry} loading={retrying}>Try again</Button>
              </EmptyState>
            </div>
          ) : none ? (
            <div className="ms-empty">
              {poster ? (
                <EmptyState
                  icon={MessageCircle}
                  title="No messages yet"
                  text="When someone taps Message on one of your live listings, the conversation shows up here and in your email."
                >
                  <Button variant="secondary" onClick={() => navigate(ROUTES.listings)}>See your listings</Button>
                </EmptyState>
              ) : (
                <EmptyState
                  title="No messages yet"
                  text="When you message an agent about a home on Cuna, the conversation shows here. Tour requests go to the agent by email, not here. Yours are listed in Saved."
                >
                  {/* Message is a button on a home, so the way on is Browse. */}
                  <Button onClick={() => navigate(ROUTES.browse)}>Browse homes</Button>
                  <Button variant="secondary" onClick={() => navigate(ROUTES.saved)}>Open {DEST.saved.label}</Button>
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
              <EmptyState icon={MessageCircle} tone="quiet" title="Pick a conversation" text="Choose one from the list to read it and reply." />
            </div>
          ) : rows === null ? (
            <ThreadSkeleton />
          ) : !current ? (
            <div className="ms-pick">
              {failed ? (
                <EmptyState icon={AlertCircle} tone="alert" title="This conversation did not load" text="This is usually a connection hiccup. Nothing was lost.">
                  <Button variant="secondary" onClick={retry} loading={retrying}>Try again</Button>
                </EmptyState>
              ) : (
                <EmptyState icon={MessageCircle} tone="quiet" title="We could not find that conversation" text="It may belong to a different account.">
                  <Button variant="secondary" onClick={() => navigate('/inbox')}>All messages</Button>
                </EmptyState>
              )}
            </div>
          ) : (
            current.outside
              ? <OutsideThread key={current.id} conv={current} onChanged={load} />
              : <Thread key={current.id} conv={current} userId={user.id} onChanged={load} tip={PHONE_ON ? 'inbox-share-contact' : undefined} />
          )}
        </section>
      </div>
      )}
    </div>
  )
}
