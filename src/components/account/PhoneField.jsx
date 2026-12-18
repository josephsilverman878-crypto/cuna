import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { supabase } from '../../lib/supabase'
import { readOptionalPhone, PHONE_MAX_LENGTH } from '../../lib/optionalPhone'
import { Field } from '../ui'
import SaveRow from './SaveRow'
import '../../styles/pages/account.css'

// "Phone (optional)" on the Account card. Sign-up does not ask for a phone, so
// this is the one place a person adds, changes or removes it. It writes only
// profiles.phone, for the signed-in person's own row (the owner's UPDATE grant
// covers that column). Empty saves NULL (allowed since 56-signup-no-phone.sql).
//
// Self-contained on purpose: phone verification replaces this with a verified
// phone card. To remove it, delete this file, its one use in
// src/pages/Profile.jsx and src/lib/optionalPhone.js.
export default function PhoneField({ user, profile, fetchProfile }) {
  const saved = profile?.phone || ''
  const [value, setValue] = useState(saved)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  // Follow the saved value (first load, after a save) but never overwrite
  // what the person is in the middle of typing.
  const dirty = useRef(false)
  useEffect(() => { if (!dirty.current) setValue(saved) }, [saved])

  async function save() {
    const read = readOptionalPhone(value)
    if (!read.ok) { setError(read.message); return }
    setBusy(true)
    setError('')
    try {
      // .select() so a write that changed no row is an error, not a silent
      // "Saved".
      const { data, error: saveError } = await supabase.from('profiles')
        .update({ phone: read.value }).eq('id', user.id).select('id')
      if (saveError) throw saveError
      if (!data || data.length === 0) throw new Error('Nothing was saved')
      dirty.current = false
      setValue(read.value || '')
      await fetchProfile(user.id)
      setDone(true)
      toast.success(read.value ? 'Phone saved' : 'Phone removed')
    } catch (err) {
      console.error('Phone save error:', err)
      setError("Couldn't save your phone. Try again.")
    } finally {
      setBusy(false)
    }
  }

  const changed = value.trim() !== saved
  return (
    <div className="ac-fields">
      <Field
        label="Phone" optional id="profile-phone" type="tel" autoComplete="tel" maxLength={PHONE_MAX_LENGTH}
        value={value} onChange={e => { dirty.current = true; setDone(false); setError(''); setValue(e.target.value) }}
        error={error}
        hint={profile?.role === 'renter'
          ? 'An agent sees it only if you turn on "Share my phone number".'
          : "Cuna doesn't show it on your listings or your agent page. Clear the box and save to remove it."}
      />
      <SaveRow label="Save phone" busy={busy} dirty={changed} saved={done && !changed} disabled={!changed} onSave={save} />
    </div>
  )
}
