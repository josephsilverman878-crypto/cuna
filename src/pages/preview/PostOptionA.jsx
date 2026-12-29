import { useEffect, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '../../components/ui'
import { PageHeader } from '../../components/shell'
import { FormCard, Notice } from '../../components/post/FormBits'
import {
  AmenitiesCard, FloorPlansCard, MediaCard, PetsCard, PhotosCard, RentCostsCards, ReviewCard, UnitCard,
} from '../../components/post/ListingSections'
import SaleFinancialsFields from '../../components/SaleFinancialsFields'
import { usePreviewForm } from '../../components/preview/post/usePreviewForm'
import { shownErrors, stepForProblem, stepList, stepProblems } from '../../components/preview/post/previewRules'
import {
  CardLook, DraftNote, FairHousingOrDraft, LocationStandIn, PreviewBar, PreviewNote, TypeCard, WordsStandIn, runFinal,
} from '../../components/preview/post/PreviewParts'
import '../../styles/preview/post.css'

// LAYOUT PREVIEW, option A of "Post your Cuna": one small step at a time.
//
// Today the real page (src/pages/PostListing.jsx) puts every field on one
// long page. Here the same fields are dealt out over ten short steps with a
// progress line, Back and Next, and a last step that lists every step and
// what it still needs.
//
// Same fields, same rules: the cards are the real ones wherever they can be
// used, and every check is the real helper (see previewRules.js). This page
// saves nothing and publishes nothing. There is no way from here to a saved
// Cuna: the final button runs the checks and says so.
export default function PostOptionA() {
  const p = usePreviewForm()
  const { form } = p
  const steps = stepList(p.isSale)
  const [at, setAt] = useState(0)
  // Steps the person pressed Next on: only those show what is missing.
  const [tried, setTried] = useState({})
  const [triedAll, setTriedAll] = useState(false)
  const [result, setResult] = useState(null)
  const title = useRef(null)
  const top = useRef(null)
  const moved = useRef(false)

  const step = steps[Math.min(at, steps.length - 1)]
  const last = step.id === 'review'
  const ctx = { form, facts: p, videoOk: p.videoOk, tourOk: p.tourOk }
  const problemsByStep = Object.fromEntries(steps.map(s => [s.id, stepProblems(s, ctx)]))
  const problems = problemsByStep[step.id]
  const showing = triedAll || tried[step.id]
  const errors = showing ? shownErrors(p.errors, step.fields) : {}

  // A new step: back to the top, keyboard on its heading.
  useEffect(() => {
    if (!moved.current) return
    top.current?.scrollIntoView({ block: 'start' })
    title.current?.focus({ preventScroll: true })
  }, [at])
  // What the final button said is about the form as it was.
  useEffect(() => { setResult(null) }, [form, p.fhAck, p.verified, p.photoCount])

  function go(i) {
    moved.current = true
    setResult(null)
    setAt(Math.max(0, Math.min(steps.length - 1, i)))
  }
  function goTo(id) { go(steps.findIndex(s => s.id === id)) }
  function next() {
    if (problems.length > 0 && !tried[step.id]) { setTried(t => ({ ...t, [step.id]: true })); return }
    go(at + 1)
  }
  function finish() {
    const r = runFinal(p)
    if (r.problem) {
      setTriedAll(true)
      if (r.problem.tab !== 4) goTo(stepForProblem(steps, r.problem, problemsByStep))
    }
    // After the move, so the step that opens still says why it opened.
    setResult(r)
  }

  const left = steps.filter(s => s.id !== 'review' && problemsByStep[s.id].length > 0)
  const barText = !last
    ? <><strong>Step {at + 1} of {steps.length}.</strong> Next: {steps[at + 1].short}.</>
    : !p.verified
      ? <><strong>Draft.</strong> {left.length > 0 ? `Next: ${left[0].short}.` : 'Post it once you are verified.'}</>
      : left.length > 0
        ? <><strong>{left.length} {left.length === 1 ? 'step needs' : 'steps need'} a look.</strong> Next: {left[0].short}.</>
        : p.fhAck
          ? <><strong>Ready to post.</strong> {p.isSale ? 'Buyers' : 'Renters'} can see it as soon as you do.</>
          : <><strong>Almost there.</strong> Tick the fair housing box to post.</>

  return (
    <div className="pl-page pvp-page">
      <PageHeader title="Post your Cuna" subtitle="One step at a time" fallback="/preview" bell={false} />
      <div className="pvp-col" ref={top}>
        {/* The long note opens the page; after that the bar's own line says it. */}
        {at === 0 && <PreviewNote option="A" p={p} idea="This one asks for one small thing at a time and shows how far along you are." />}
        {!p.verified && <DraftNote />}

        <div className="pvp-progress">
          <p className="pvp-progress-text"><strong>Step {at + 1} of {steps.length}</strong><span>{step.short}</span></p>
          <progress className="pvp-meter" max={steps.length} value={at + 1} aria-label={`Step ${at + 1} of ${steps.length}`} />
        </div>

        <section className="pvp-step" aria-labelledby="pvp-step-title">
          <div className="pvp-step-head">
            <h2 id="pvp-step-title" className="pvp-step-title" tabIndex={-1} ref={title}>{step.title}</h2>
            {step.optional && <p className="pl-sub">Optional. Skip it if you like.</p>}
          </div>

          {step.id === 'type' && <TypeCard p={p} errors={errors} />}
          {step.id === 'where' && <LocationStandIn p={p} errors={errors} />}
          {step.id === 'basics' && <UnitCard form={form} update={p.setField} errors={errors} />}
          {step.id === 'costs' && (p.isSale
            ? <SaleFinancialsFields form={form} update={p.setField} errors={errors} showType={false} />
            : <RentCostsCards form={form} update={p.setField} errors={errors} fees={p.fees} netPreview={p.netPreview} />)}
          {step.id === 'pets' && <PetsCard form={form} update={p.setField} errors={errors} />}
          {step.id === 'amenities' && <AmenitiesCard form={form} onToggle={p.toggleAmenity} />}
          {step.id === 'words' && <WordsStandIn p={p} />}
          {step.id === 'photos' && <PhotosCard items={p.photoItems} onFiles={p.addPhotos} error={errors.photos} />}
          {step.id === 'extras' && (
            <>
              <FloorPlansCard items={p.planItems} onFiles={p.addPlans} />
              <MediaCard form={form} update={p.setField} videoOk={p.videoOk} tourOk={p.tourOk} />
            </>
          )}

          {step.id === 'review' && (
            <>
              <FormCard title="How it will look">
                <CardLook form={form} />
              </FormCard>
              <FormCard title="Every step" hint={left.length > 0 ? 'Open a step to finish it.' : 'Every step is ready.'}>
                <ol className="pvp-steps">
                  {steps.filter(s => s.id !== 'review').map(s => {
                    const todo = problemsByStep[s.id]
                    return (
                      <li key={s.id} className={'pvp-steps-row' + (todo.length === 0 ? ' is-done' : '')}>
                        <span className="pvp-mark" aria-hidden="true">{todo.length === 0 ? <Check size={15} /> : steps.indexOf(s) + 1}</span>
                        <span className="pvp-steps-text">
                          <span className="pvp-steps-name">{s.short}</span>
                          <span className="pvp-steps-state">{todo.length === 0 ? 'Ready' : todo[0]}</span>
                        </span>
                        <Button variant="text" size="sm" onClick={() => goTo(s.id)} aria-label={`${todo.length === 0 ? 'Change' : 'Finish'} ${s.short}`}>
                          {todo.length === 0 ? 'Change' : 'Finish'}
                        </Button>
                      </li>
                    )
                  })}
                </ol>
              </FormCard>
              {!p.isSale && (
                <Notice tone="brand" title="FARE Act: show every fee">
                  Every fee you entered is shown to renters. The renter is never charged a broker fee, and there is no place to add one.
                </Notice>
              )}
              <details className="pvp-more">
                <summary>See every detail</summary>
                <ReviewCard title="Your Cuna at a glance" rows={p.rows} />
              </details>
              <FairHousingOrDraft p={p} onEdit={() => goTo('words')} />
            </>
          )}

          {!last && showing && problems.length > 0 && (
            <Notice tone="warning" role="status" title="This step is not finished">
              <ul className="pvp-list">{problems.map(m => <li key={m}>{m}</li>)}</ul>
              <div className="pl-note-actions">
                <Button variant="secondary" size="sm" onClick={() => go(at + 1)}>Skip for now</Button>
              </div>
            </Notice>
          )}
        </section>
      </div>

      <PreviewBar p={p} text={barText} result={result} onFinal={finish} final={last}>
        {at > 0 && <Button variant="secondary" icon={ChevronLeft} onClick={() => go(at - 1)}>Back</Button>}
        {!last && <Button iconRight={ChevronRight} onClick={next}>Next</Button>}
      </PreviewBar>
    </div>
  )
}
