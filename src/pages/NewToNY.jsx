import { useState, useEffect, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft } from 'lucide-react'
import { useAuth } from '../context/AuthContext'
import { useShell } from '../components/shell'
import { Button } from '../components/ui'
import PublicPage from '../components/public/PublicPage'
import { plain } from '../components/public/plain'
import { supabase } from '../lib/supabase'
import {
  getVisibleQuestions,
  getOptions,
  getHelper,
  isAnswered,
  pruneAnswers,
} from '../lib/quizQuestions'
import {
  quizOwnerId,
  loadQuizDraft,
  saveQuizDraft,
  clearQuizDraft,
} from '../lib/quizStorage'

const INTRO = -1

export default function NewToNY() {
  const navigate = useNavigate()
  const { user, profile, loading } = useAuth()
  const [step, setStep] = useState(INTRO)
  const [answers, setAnswers] = useState({})
  const [saved, setSaved] = useState(null)
  const [savedToAccount, setSavedToAccount] = useState(null)
  const advanceTimer = useRef(null)
  // Inside the app shell the PageHeader holds the page's one <h1>, so the
  // opening line is an <h2> there and the <h1> for a signed-out visitor.
  const { chrome } = useShell()
  const IntroHeading = chrome ? 'h2' : 'h1'
  // Each new question takes keyboard focus, so a keyboard or screen-reader
  // user is not left on a button that has gone (single answers move on by
  // themselves). Not on the first draw: only when the step changes.
  const promptRef = useRef(null)
  const lastStep = useRef(INTRO)
  useEffect(() => {
    if (step !== lastStep.current && step !== INTRO) promptRef.current?.focus({ preventScroll: false })
    lastStep.current = step
  }, [step])

  // Which user's saved answers have already been loaded, and whether this
  // visitor has started answering. Refs, not state: both are read inside an
  // async callback and must reflect the value at call time.
  const loadedSavedForUser = useRef(null)
  const answersDirty = useRef(false)

  // Who any draft read or written below belongs to. Waits for auth to resolve:
  // during AuthContext's initial load `user` is null even for a signed-in
  // visitor, and reading as 'anon' then would hide their own draft from them.
  const ownerId = quizOwnerId(user)

  useEffect(() => {
    if (loading) return
    const found = loadQuizDraft(ownerId)
    if (found && Object.keys(found.answers || {}).length > 0) setSaved(found)
  }, [loading, ownerId])

  // Auto-advance runs on a timer so the tapped option is visibly selected first.
  useEffect(() => () => clearTimeout(advanceTimer.current), [])

  // Load the renter's saved answers exactly ONCE per user. This effect calls
  // setSavedToAccount(), and AuthContext hands down a NEW profile object on
  // every auth event (a token refresh included), so without the identity guard
  // it would re-run and could offer stale answers over ones already in progress.
  // The deps array is not the guard; the refs are.
  useEffect(() => {
    if (!user?.id || profile?.role !== 'renter') return
    if (loadedSavedForUser.current === user.id) return
    if (answersDirty.current) return
    loadedSavedForUser.current = user.id

    let cancelled = false
    async function loadSavedAnswers() {
      const { data, error } = await supabase
        .from('renter_profiles')
        .select('quiz_answers')
        .eq('id', user.id)
        .maybeSingle()
      if (error) {
        console.error('Saved answers fetch failed:', error)
        return
      }
      // Never overwrite answers the visitor has started since the fetch began.
      if (cancelled || answersDirty.current) return
      const stored = data?.quiz_answers
      if (stored && typeof stored === 'object' && Object.keys(stored).length > 0) {
        setSavedToAccount(pruneAnswers(stored))
      }
    }
    loadSavedAnswers()
    return () => {
      cancelled = true
      // Release the one-shot guard on teardown. React StrictMode mounts, tears
      // down and remounts in development: without this the first run would claim
      // the guard, the cleanup would cancel its fetch, and the real mount would
      // short-circuit, so the saved answers never arrived. Cleanup otherwise
      // only fires when user or role genuinely changed, where refetching is right.
      if (loadedSavedForUser.current === user.id) loadedSavedForUser.current = null
    }
  }, [user?.id, profile?.role])

  const visible = getVisibleQuestions(answers)
  const question = step >= 0 ? visible[step] : null

  function applyAnswer(questionId, value) {
    answersDirty.current = true
    let next = { ...answers, [questionId]: value }
    // Budget options are generated from tenure, so a changed tenure invalidates
    // whatever budget band was picked under the old one.
    if (questionId === 'tenure' && answers.tenure && answers.tenure !== value) {
      delete next.budget
    }
    next = pruneAnswers(next)
    setAnswers(next)
    saveQuizDraft(ownerId, next, step)
    return next
  }

  function advance(nextAnswers) {
    const nextVisible = getVisibleQuestions(nextAnswers)
    if (step >= nextVisible.length - 1) {
      saveQuizDraft(ownerId, nextAnswers, nextVisible.length)
      navigate('/new-to-ny/results')
    } else {
      setStep(step + 1)
    }
  }

  function handleSingle(q, option) {
    const value = option.value ? { id: option.id, ...option.value } : option.id
    const next = applyAnswer(q.id, value)
    clearTimeout(advanceTimer.current)
    advanceTimer.current = setTimeout(() => advance(next), 160)
  }

  function toggleMulti(q, option) {
    const current = Array.isArray(answers[q.id]) ? answers[q.id] : []
    const options = getOptions(q, answers)
    let next
    if (current.includes(option.id)) {
      next = current.filter(id => id !== option.id)
    } else if (option.exclusive) {
      next = [option.id]
    } else {
      // Picking a real option clears any "not sure" / "no preference" choice.
      const exclusiveIds = options.filter(o => o.exclusive).map(o => o.id)
      next = [...current.filter(id => !exclusiveIds.includes(id)), option.id]
    }
    applyAnswer(q.id, next)
  }

  function setMatrixRow(q, rowId, optionId) {
    const current = answers[q.id] && typeof answers[q.id] === 'object' ? answers[q.id] : {}
    applyAnswer(q.id, { ...current, [rowId]: optionId })
  }

  function goBack() {
    clearTimeout(advanceTimer.current)
    setStep(s => (s <= 0 ? INTRO : s - 1))
  }

  function startFresh() {
    clearQuizDraft()
    setSaved(null)
    setSavedToAccount(null)
    setAnswers({})
    setStep(0)
  }

  // Reopen the answers stored on the account, landing on the first gap.
  function useAccountAnswers() {
    const restored = pruneAnswers(savedToAccount || {})
    const restoredVisible = getVisibleQuestions(restored)
    const firstGap = restoredVisible.findIndex(q => !isAnswered(q, restored))
    setAnswers(restored)
    saveQuizDraft(ownerId, restored, firstGap === -1 ? restoredVisible.length : firstGap)
    setStep(firstGap === -1 ? restoredVisible.length - 1 : firstGap)
    setSavedToAccount(null)
  }

  function resume() {
    const restored = pruneAnswers(saved.answers || {})
    const restoredVisible = getVisibleQuestions(restored)
    // Land on the first unanswered question, or the last one if all are done.
    const firstGap = restoredVisible.findIndex(q => !isAnswered(q, restored))
    setAnswers(restored)
    setStep(firstGap === -1 ? restoredVisible.length - 1 : firstGap)
    setSaved(null)
  }

  const selected = question ? answers[question.id] : undefined
  const canContinue = question ? isAnswered(question, answers) : false

  const helper = question ? getHelper(question, answers) : null

  return (
    <PublicPage title="Find your neighborhood" heading={false} foot={false} className="pp-quiz" mainClassName="pp-quiz-main">
      {step === INTRO ? (
        <div className="pp-quiz-intro">
          <IntroHeading className="pp-quiz-title">
            Looking in New York?<br />Find your neighborhood.
          </IntroHeading>
          <p className="pp-sub">
            Rent or buy, new to the city or not. Tell us how you want to live and we'll show you the neighborhoods that fit.
          </p>

          <div className="pp-quiz-actions">
            {saved ? (
              <>
                <Button onClick={resume}>Continue where you left off</Button>
                <Button variant="text" onClick={startFresh}>Start over</Button>
              </>
            ) : savedToAccount ? (
              <>
                <Button onClick={useAccountAnswers}>Use your saved answers</Button>
                <Button variant="text" onClick={startFresh}>Start over</Button>
              </>
            ) : (
              <Button onClick={() => setStep(0)}>Start</Button>
            )}
          </div>
        </div>
      ) : (
        <>
          {!chrome && <h1 className="sr-only">Find your neighborhood</h1>}
          <div className="pp-quiz-meta">
            <progress className="pp-progress" value={step + 1} max={visible.length} aria-label="How far along you are" />
          </div>
          <div className="pp-quiz-meta" aria-live="polite">
            <span>{answers.tenure ? `Question ${step + 1} of ${visible.length}` : `Question ${step + 1}`}</span>
            {question.type === 'multi' && <span>Pick any that fit</span>}
          </div>

          <div className="pp-quiz-q">
            <h2 className="pp-quiz-prompt" id="quiz-prompt" tabIndex={-1} ref={promptRef}>{plain(question.prompt)}</h2>
            {helper && <p className="pp-quiz-helper" id="quiz-helper">{plain(helper)}</p>}

            {question.type === 'matrix' ? (
              <div className="pp-matrix">
                {question.rows.map(row => (
                  <div key={row.id} className="pp-matrix-row" role="group" aria-labelledby={'quiz-row-' + row.id}>
                    <div className="pp-matrix-label" id={'quiz-row-' + row.id}>{plain(row.label)}</div>
                    <div className="pp-matrix-opts">
                      {question.options.map(option => {
                        const on = (answers[question.id] || {})[row.id] === option.id
                        return (
                          <button
                            key={option.id} type="button" className="pp-matrix-opt"
                            aria-pressed={on}
                            onClick={() => setMatrixRow(question, row.id, option.id)}
                          >
                            {plain(option.label)}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="pp-options" role="group" aria-labelledby="quiz-prompt" aria-describedby={helper ? 'quiz-helper' : undefined}>
                {getOptions(question, answers).map(option => {
                  const on = question.type === 'multi'
                    ? Array.isArray(selected) && selected.includes(option.id)
                    : (selected && typeof selected === 'object' ? selected.id : selected) === option.id
                  return (
                    <button
                      key={option.id} type="button" className="pp-option"
                      aria-pressed={on}
                      onClick={() =>
                        question.type === 'multi'
                          ? toggleMulti(question, option)
                          : handleSingle(question, option)
                      }
                    >
                      <span className="pp-option-label">{plain(option.label)}</span>
                      {option.helper && <span className="pp-option-helper">{plain(option.helper)}</span>}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="pp-quiz-nav">
            <Button variant="text" icon={ChevronLeft} onClick={goBack}>Back</Button>
            {question.type !== 'single' && (
              <Button onClick={() => advance(answers)} disabled={!canContinue}>
                {step === visible.length - 1 ? 'See neighborhoods' : 'Next'}
              </Button>
            )}
          </div>
        </>
      )}
    </PublicPage>
  )
}
