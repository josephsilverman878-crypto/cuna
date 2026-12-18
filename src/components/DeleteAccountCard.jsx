import { useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { Trash2 } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../context/AuthContext'
import { MESSAGING_ON } from '../lib/messaging'
import { Button, Card, Field, Sheet } from './ui'
import { browserPhotoStore, clearAllPhotoDrafts } from '../lib/listingDraftPhotos'
import { CONFIRM_WORD, DELETE_MESSAGES, cancelMessageEmails, confirmWordOk, deleteAccount } from '../lib/deleteAccount'

// Profile → Delete my account. The card opens a dialog that says plainly what
// is removed and what stays, and asks for the word DELETE. The work is in
// src/lib/deleteAccount.js: the database is asked first (no file is touched
// unless it says this account may go), then the person's files, then the
// database function delete_my_account() (58-delete-account.sql), then a
// local sign-out and the landing page. An admin account sees why it cannot
// be deleted here; `isAdmin` below only decides what the card shows, the
// database decides what happens.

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
    // The account is gone: the photos of a draft listing kept in this browser
    // (IndexedDB, which the library's local clean-up does not reach) go too.
    await clearAllPhotoDrafts(browserPhotoStore())
    toast.success(DELETE_MESSAGES.goodbye, { duration: 8000 })
    // Signed out in this browser: the landing page is what "/" shows now. If
    // the sign-out could not finish, a full reload drops the session from memory.
    if (out.signedOut) navigate('/', { replace: true })
    else window.location.replace('/')
  }

  return (
    <Card className="ac-card ac-delete" id="delete-account">
      <div>
        <h2 className="ac-h">Delete my account</h2>
        {isAdmin ? (
          <p className="ac-sub">
            This is an admin account, so it cannot be deleted in the app. Write to <strong>hello@hellocuna.com</strong> and we will help.
          </p>
        ) : (
          <p className="ac-sub">
            This removes your account and your personal information from Cuna for good. You will see exactly what goes and what stays before anything happens.
          </p>
        )}
      </div>
      {!isAdmin && (
        <div className="ac-foot">
          <Button variant="danger" quiet icon={Trash2} onClick={() => setOpen(true)}>Delete my account</Button>
        </div>
      )}

      {/* ui/Sheet keeps the keyboard inside, closes on Escape (not while the
          deletion is running) and hands focus back to the button above. */}
      <Sheet
        open={open} onClose={close} title="Delete your Cuna account?" role="alertdialog"
        dismissable={!busy} initialFocusRef={inputRef} describedById="delete-account-warning"
        footer={(
          <>
            <Button variant="secondary" onClick={close} disabled={busy}>Keep my account</Button>
            <Button variant="danger" onClick={confirm} disabled={!ready && !busy} loading={busy}>
              {busy ? 'Deleting...' : 'Delete my account'}
            </Button>
          </>
        )}
      >
        <p id="delete-account-warning" className="ac-delete-warning">
          This cannot be undone. We cannot bring an account back once it is deleted.
        </p>

        <h3 className="ac-delete-h">What is removed</h3>
        <ul className="ac-delete-list">
          {removedLines(profile?.role).map(line => <li key={line}>{line}</li>)}
        </ul>

        <h3 className="ac-delete-h">What stays</h3>
        <ul className="ac-delete-list">
          {staysLines(profile?.role).map(line => <li key={line}>{line}</li>)}
        </ul>

        <Field
          ref={inputRef} id="delete-account-word" className="ac-delete-word"
          label={`Type ${CONFIRM_WORD} to confirm`} type="text" value={typed} disabled={busy}
          onChange={e => { setTyped(e.target.value); setProblem('') }}
          onKeyDown={e => { if (e.key === 'Enter') confirm() }}
          autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false}
          placeholder={CONFIRM_WORD} error={problem || undefined}
        />
        {busy && <p role="status" className="ac-sub">Deleting your account. Please keep this page open.</p>}
      </Sheet>
    </Card>
  )
}
