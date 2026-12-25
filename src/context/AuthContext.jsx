import { safeNextPath } from '../lib/safeNext'
import { NEXT_KEY } from '../lib/confirmFlow'
import { browserStorage, forgetPlace, markHasAccount } from '../lib/keepPlace'
import { forgetClaim } from '../lib/claim'
import { createContext, useContext, useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { devPreview } from '../lib/devRole'
import { clearAllDrafts } from '../lib/listingDraft'
import { browserPhotoStore, clearAllPhotoDrafts } from '../lib/listingDraftPhotos'
import { forgetInvite } from '../lib/inviteToken'

const AuthContext = createContext({})

// DEV ONLY: ?as=renter|poster|admin shows the site as a fake person without
// signing in (src/lib/devRole.js). import.meta.env.DEV is `false` in a
// production build, so this is always null there and the code is removed.
const preview = import.meta.env.DEV ? devPreview() : null

export function AuthProvider({ children }) {
  const [user, setUser] = useState(import.meta.env.DEV && preview ? preview.user : null)
  const [profile, setProfile] = useState(import.meta.env.DEV && preview ? preview.profile : null)
  const [loading, setLoading] = useState(!(import.meta.env.DEV && preview))
  // The id of the person whose profile read has come back (found, not found
  // or failed). Until it matches the signed-in person, "no profile" is not
  // known yet, so main.jsx waits and does not draw the role screen.
  const [checkedFor, setCheckedFor] = useState(import.meta.env.DEV && preview ? preview.user.id : null)
  // The last profile read failed (database waking up, no connection). That
  // is not "no profile": main.jsx offers Try again, never the role screen.
  const [profileError, setProfileError] = useState(false)

  useEffect(() => {
    if (import.meta.env.DEV && preview) return
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null)
      if (session?.user) { markHasAccount(browserStorage()); fetchProfile(session.user.id) }
      else setLoading(false)
    })

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      setUser(session?.user ?? null)
      // A tap remembered before signing in must not act for the next person.
      // The same goes for an "Add your photos" link kept for sign-up.
      if (event === 'SIGNED_OUT') { forgetPlace(browserStorage()); forgetClaim(browserStorage()) }
      // Remembered so a later signed-out tap opens sign-in, not sign-up
      // (src/lib/keepPlace.js). A flag only: no id, no address.
      if (session?.user) { markHasAccount(browserStorage()); fetchProfile(session.user.id) }
      else { setProfile(null); setProfileError(false); setCheckedFor(null); setLoading(false) }
    })

    return () => subscription.unsubscribe()
  }, [])

  async function fetchProfile(userId) {
    if (import.meta.env.DEV && preview) return
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .maybeSingle()
    // A failed read keeps the profile already on screen. Only a read that
    // came back with no row means there is no profile.
    if (error) {
      console.error('Profile read failed:', error.message)
      setProfileError(true)
    } else {
      setProfile(data)
      setProfileError(false)
    }
    setCheckedFor(userId)
    setLoading(false)
  }

  async function signUp({ email, password, name, role, accepted_terms_at, license_name, license_number, license_type, brokerage_name, next }) {
    // Where to send the person once their email is confirmed. Kept in this
    // browser, and in the metadata so the confirmation email can carry it to
    // another device. /auth/confirm validates it as a same-site path.
    const signupNext = safeNextPath(next, '')
    try {
      if (signupNext && signupNext !== '/') localStorage.setItem(NEXT_KEY, signupNext)
      else localStorage.removeItem(NEXT_KEY)
    } catch { /* private mode */ }
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        // This lands in auth.users.raw_user_meta_data and is the ONLY input to
        // handle_new_user(), the trigger on auth.users that now writes the
        // profiles row. Change a key name here and the trigger stops seeing
        // that field: without a name it declines to create the row at all,
        // sending the user to CompleteProfile instead.
        //
        // No `phone` here. Sign-up asks only for name, email and password; a
        // phone is optional and is added later in Profile. The trigger used
        // to require a phone as well; 56-signup-no-phone.sql (applied
        // 2026-12-13) removed that condition and lets profiles.phone be NULL.
        //
        // Attacker-controlled by definition -- anyone can call signUp with any
        // options.data. is_admin and verified are deliberately absent, and the
        // trigger never reads them from here even if a caller adds them.
        //
        // GoTrue also injects email, email_verified, phone_verified and sub
        // into the same object, so the trigger takes the email and the id from
        // auth.users itself, not from here.
        //
        // This also lands in the user's own JWT as user_metadata, so it holds
        // only what they typed about themselves.
        data: {
          role,
          name,
          accepted_terms_at: accepted_terms_at || new Date().toISOString(),
          license_name: license_name || null,
          license_number: license_number || null,
          license_type: license_type || null,
          brokerage_name: brokerage_name || null,
          ...(signupNext && signupNext !== '/' ? { signup_next: signupNext } : {}),
        },
      },
    })
    if (error) throw error

    // No profiles write here. handle_new_user() on auth.users creates the row
    // -- and renter_profiles for renters -- inside the signup transaction,
    // from the metadata above, so it already exists by the time signUp
    // resolves. Verified on production 2026-10-13: the trigger-written row's
    // created_at matched the auth.users row to within 2ms, where the previous
    // client-written one lagged by 931ms.
    //
    // The write was removed rather than kept as a harmless upsert: with the
    // trigger owning the row, an upsert is an UPDATE, and sending a `role`
    // that differs from the one the trigger derived is rejected by
    // guard_profile_privileges ("role cannot be changed once set"). Deleting
    // the second writer removes the failure mode instead of coordinating it.
    //
    // If the row is somehow absent, `user && !profile` routes to
    // CompleteProfile (src/main.jsx:41) -- the same safety net as before.
    if (data.user) await fetchProfile(data.user.id)
    return data
  }

  async function signIn({ email, password }) {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw error
    return data
  }

  async function signOut() {
    if (import.meta.env.DEV && preview) { preview.off(); window.location.assign('/'); return }
    await supabase.auth.signOut()
    // A half-filled Post listing form kept on this device goes with the sign-out.
    clearAllDrafts(browserStorage())
    clearAllPhotoDrafts(browserPhotoStore())
    // A brokerage invitation link opened on this device is not carried to the next person.
    forgetInvite(browserStorage())
    setProfile(null)
    // The next sign-in in this tab waits for its own profile read.
    setCheckedFor(null)
  }

  return (
    <AuthContext.Provider value={{ user, profile, loading, profileChecked: Boolean(user) && checkedFor === user.id, profileError, signUp, signIn, signOut, fetchProfile }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)
