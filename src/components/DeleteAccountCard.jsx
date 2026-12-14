import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { MESSAGING_ON } from '../lib/messaging'
import { CONFIRM_WORD, DELETE_MESSAGES, cancelMessageEmails, confirmWordOk, deleteAccount } from '../lib/deleteAccount'

// Profile → Delete my account. The card opens a dialog that says plainly what
// is removed and what stays, and asks for the word DELETE. The work is in
// src/lib/deleteAccount.js: the database is asked first (no file is touched
// unless it says this account may go), then the person's files, then the
// database function delete_my_account() (58-delete-account.sql), then a
// local sign-out and the landing page. An admin account sees why it cannot
// be deleted here; `isAdmin` below only decides what the card shows, the
// database decides what happens.

const small = { fontSize: '13px', color: 'var(--charcoal-soft)', lineHeight: 1.55 }
const listStyle = { ...small, margin: '6px 0 0', paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }
const dangerButton = { background: 'var(--pass-red)', boxShadow: 'none' }

function removedLines(role) {
  const lines = ['Your profile, your sign-in and your phone number']
  if (role === 'poster') {
    lines.push('Your listings come off Cuna. Your name, contact details, descriptions, photos, floor plans and upcoming open houses are removed from them')
    lines.push('A listing that nobody saved, asked about, wrote to you about, reported or flagged is removed completely')
    lines.push('Your public agent page and your team, if you own one')
    lines.push('Your notifications')
  } else {
    lines.push('Your saved and hidden homes, saved searches, quiz answers and notifications')
    lines.push('Tour requests and questions you sent')
    lines.push('Your rental application and its documents')
  }
  lines.push('Your chats with Cuna')
  lines.push('Contact details you shared in a conversation')
  return lines
}

function staysLines(role) {
  const lines = ['Messages you sent stay visible to the other person, shown as from Deleted user. The conversation is closed.']
  if (role === 'poster') {
    lines.push('Any other listing stays at its own link, off the market (De-listed if it was still live), with its address and history and nothing about you.')
    lines.push('Tour requests and questions renters sent you stay stored for those renters, no longer linked to you.')
  }
  lines.push('Emails Cuna already sent stay in the inboxes they went to. An email about a message you sent in the last few minutes may still arrive.')
  lines.push('Reports you sent stay as a count, without your name or your note.')
  return lines
}

export default function DeleteAccountCard() {
  const { user, profile } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return
    inputRef.current?.focus()
    const onKey = e => { if (e.key === 'Escape' && !busy) close() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy])

  if (!user) return null
  const isAdmin = !!profile?.is_admin
  const ready = confirmWordOk(typed)

  function close() {
    if (busy) return
    setOpen(false); setTyped(''); setProblem('')
  }

  async function confirm() {
    if (!ready || busy) return
    setBusy(true); setProblem('')
    const out = await deleteAccount({
      supabase, userId: user.id, typed, isAdmin,
      cancelEmails: MESSAGING_ON ? () => cancelMessageEmails({ supabase, fetchImpl: (...a) => fetch(...a) }) : null,
      local: window.localStorage, session: window.sessionStorage,
    })
    if (!out.ok) { setBusy(false); setProblem(out.message); return }
    toast.success(DELETE_MESSAGES.goodbye, { duration: 8000 })
    // Signed out in this browser: the landing page is what "/" shows now. If
    // the sign-out could not finish, a full reload drops the session from memory.
    if (out.signedOut) navigate('/', { replace: true })
    else window.location.replace('/')
  }

  return (
    <div className="card" id="delete-account">
      <h2 style={{ fontFamily: 'var(--font-display)', fontSize: '20px', marginBottom: '4px' }}>Delete my account</h2>
      {isAdmin ? (
        <p style={{ ...small, margin: 0 }}>
          This is an admin account, so it cannot be deleted in the app. Write to <strong>hello@hellocuna.com</strong> and we will help.
        </p>
      ) : (
        <>
          <p style={{ fontSize: '12px', color: 'var(--warm-gray)', marginBottom: '14px', lineHeight: 1.5 }}>
            This removes your account and your personal information from Cuna for good. You will see exactly what goes and what stays before anything happens.
          </p>
          <button
            type="button" className="btn-primary" onClick={() => setOpen(true)}
            style={{ ...dangerButton, display: 'flex', alignItems: 'center', gap: '8px', padding: '12px 22px', fontSize: '14px' }}
          >
            <Trash2 size={16} aria-hidden="true" /> Delete my account
          </button>
        </>
      )}

      {open && (
        <div
          onClick={close}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', display: 'flex',
            alignItems: 'center', justifyContent: 'center', zIndex: 300, padding: '24px',
          }}
        >
          <div
            role="dialog" aria-modal="true" aria-labelledby="delete-account-title" aria-describedby="delete-account-warning"
            onClick={e => e.stopPropagation()}
            style={{
              background: 'var(--white)', borderRadius: '24px', width: '100%', maxWidth: '460px',
              maxHeight: '85dvh', overflowY: 'auto', padding: '24px',
            }}
          >
            <h2 id="delete-account-title" style={{ fontFamily: 'var(--font-display)', fontSize: '22px', fontWeight: 600, margin: '0 0 8px' }}>
              Delete your Cuna account?
            </h2>
            <p id="delete-account-warning" style={{ ...small, margin: '0 0 14px', color: 'var(--pass-red)', fontWeight: 600 }}>
              This cannot be undone. We cannot bring an account back once it is deleted.
            </p>

            <div className="label" style={{ marginBottom: 0 }}>What is removed</div>
            <ul style={listStyle}>
              {removedLines(profile?.role).map(line => <li key={line}>{line}</li>)}
            </ul>

            <div className="label" style={{ margin: '16px 0 0' }}>What stays</div>
            <ul style={listStyle}>
              {staysLines(profile?.role).map(line => <li key={line}>{line}</li>)}
            </ul>

            <label htmlFor="delete-account-word" className="label" style={{ margin: '18px 0 6px' }}>
              Type {CONFIRM_WORD} to confirm
            </label>
            <input
              id="delete-account-word" ref={inputRef} type="text" value={typed} disabled={busy}
              onChange={e => { setTyped(e.target.value); setProblem('') }}
              onKeyDown={e => { if (e.key === 'Enter') confirm() }}
              autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false}
              placeholder={CONFIRM_WORD}
            />

            {problem && (
              <p role="alert" style={{ ...small, color: 'var(--pass-red)', margin: '10px 0 0' }}>{problem}</p>
            )}
            {busy && (
              <p role="status" style={{ ...small, margin: '10px 0 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span className="spinner" style={{ width: '16px', height: '16px', flexShrink: 0 }} aria-hidden="true" />
                Deleting your account. Please keep this page open.
              </p>
            )}

            <div style={{ display: 'flex', gap: '10px', marginTop: '18px', flexWrap: 'wrap' }}>
              <button type="button" className="btn-secondary" onClick={close} disabled={busy} style={{ flex: '1 1 160px', padding: '12px 18px', fontSize: '14px' }}>
                Keep my account
              </button>
              <button
                type="button" className="btn-primary" onClick={confirm} disabled={!ready || busy}
                style={{ ...dangerButton, flex: '1 1 160px', padding: '12px 18px', fontSize: '14px' }}
              >
                {busy ? 'Deleting...' : 'Delete my account'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
