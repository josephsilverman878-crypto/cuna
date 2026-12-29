import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { Badge, Button, Card } from '../../components/ui'
import { PageHeader } from '../../components/shell'
import {
  AmenitiesCard, FloorPlansCard, MediaCard, PetsCard, PhotosCard, RentCostsCards, ReviewCard, UnitCard,
} from '../../components/post/ListingSections'
import SaleFinancialsFields from '../../components/SaleFinancialsFields'
import { totalDueAtSigning } from '../../components/post/formHelpers'
import { usePreviewForm } from '../../components/preview/post/usePreviewForm'
import { PART_FIELDS, partList, partProblems, partSummary, shownErrors } from '../../components/preview/post/previewRules'
import {
  CardLook, DraftNote, FairHousingOrDraft, LocationStandIn, PreviewBar, PreviewNote, TypeCard, WordsStandIn, runFinal,
} from '../../components/preview/post/PreviewParts'
import '../../styles/preview/post.css'

// LAYOUT PREVIEW, option B of "Post your Cuna": one page, parts closed.
//
// Today the real page (src/pages/PostListing.jsx) shows all five parts open
// at once, with a list of parts on the side. Here the page is four closed
// rows, each saying in one line what it holds and whether it is ready, and
// only one is open at a time. Beside them (under them on a phone) a short
// summary stays in view: the card as people will see it, what is left to
// do and the total due at signing. The fair housing box comes last.
//
// Same fields, same rules: the cards are the real ones wherever they can be
// used, and every check is the real helper (see previewRules.js). This page
// saves nothing and publishes nothing. There is no way from here to a saved
// Cuna: the final button runs the checks and says so.
export default function PostOptionB() {
  const p = usePreviewForm()
  const { form } = p
  const parts = partList(p.isSale)
  // Every part starts closed: the page opens as four lines and a summary.
  const [open, setOpen] = useState(null)
  // Parts the person closed with "Done": only those show what is missing.
  const [tried, setTried] = useState({})
  const [triedAll, setTriedAll] = useState(false)
  const [result, setResult] = useState(null)
  const jumped = useRef(null)

  const ctx = { form, facts: p, videoOk: p.videoOk, tourOk: p.tourOk }
  const todo = Object.fromEntries(parts.map(part => [part.id, partProblems(part.id, ctx)]))
  const left = parts.filter(part => todo[part.id].length > 0)
  const errorsFor = (id) => (triedAll || tried[id] ? shownErrors(p.errors, PART_FIELDS[id] || []) : {})

  // What the final button said is about the form as it was.
  useEffect(() => { setResult(null) }, [form, p.fhAck, p.verified, p.photoCount])
  // A part opened from somewhere else on the page: bring it into view.
  useEffect(() => {
    if (!jumped.current) return
    const id = jumped.current
    jumped.current = null
    document.getElementById(`pvp-part-${id}`)?.scrollIntoView({ block: 'start' })
    document.getElementById(`pvp-part-${id}-btn`)?.focus({ preventScroll: true })
  }, [open])

  function toggle(id) { setOpen(o => (o === id ? null : id)) }
  function jump(id) {
    jumped.current = id
    if (open === id) {
      document.getElementById(`pvp-part-${id}`)?.scrollIntoView({ block: 'start' })
      document.getElementById(`pvp-part-${id}-btn`)?.focus({ preventScroll: true })
      jumped.current = null
    } else setOpen(id)
  }
  // "Done": mark the part as tried, then open the next one that needs something.
  function done(id) {
    setTried(t => ({ ...t, [id]: true }))
    if (todo[id].length > 0) return
    const after = parts.slice(parts.findIndex(x => x.id === id) + 1)
    const nextPart = after.find(x => todo[x.id].length > 0) || after[0]
    if (nextPart) jump(nextPart.id)
    else setOpen(null)
  }
  function finish() {
    const r = runFinal(p)
    setResult(r)
    if (!r.problem) return
    setTriedAll(true)
    const part = parts.find(x => x.tab === r.problem.tab)
    if (part) jump(part.id)
  }

  const count = left.reduce((n, part) => n + todo[part.id].length, 0)
  const barText = !p.verified
    ? <><strong>Draft.</strong> {left.length > 0 ? `Next: ${left[0].label}.` : 'Post it once you are verified.'}</>
    : count > 0
      ? <><strong>{count} {count === 1 ? 'thing' : 'things'} left.</strong> Next: {left[0].label}.</>
      : p.fhAck
        ? <><strong>Ready to post.</strong> {p.isSale ? 'Buyers' : 'Renters'} can see it as soon as you do.</>
        : <><strong>Almost there.</strong> Tick the fair housing box to post.</>

  return (
    <div className="pl-page pvp-page">
      <PageHeader title="Post your Cuna" subtitle="One part at a time, with a summary" fallback="/preview" bell={false} />
      <div className="pvp-b">
        <div className="pvp-b-main">
          <PreviewNote option="B" p={p} idea="This one keeps everything on one page, closed up, with a short summary beside it on a desktop and under it on a phone." />
          {!p.verified && <DraftNote />}

          <ol className="pvp-acc">
            {parts.map((part, i) => {
              const isOpen = open === part.id
              const n = todo[part.id].length
              const errors = errorsFor(part.id)
              const showTodo = (triedAll || tried[part.id]) && n > 0
              return (
                <li key={part.id} id={`pvp-part-${part.id}`} className={'pvp-acc-item' + (isOpen ? ' is-open' : '') + (n === 0 ? ' is-done' : '')}>
                  <h2 className="pvp-acc-h">
                    <button type="button" id={`pvp-part-${part.id}-btn`} className="pvp-acc-btn"
                      aria-expanded={isOpen ? 'true' : 'false'} aria-controls={`pvp-part-${part.id}-body`} onClick={() => toggle(part.id)}>
                      <span className="pvp-mark" aria-hidden="true">{n === 0 ? <Check size={15} /> : i + 1}</span>
                      <span className="pvp-acc-text">
                        <span className="pvp-acc-title">{part.label}</span>
                        <span className="pvp-acc-sum">{partSummary(part.id, { form, photoCount: p.photoCount, planCount: p.planCount })}</span>
                      </span>
                      <Badge tone={n === 0 ? 'success' : showTodo ? 'warning' : 'neutral'}>{n === 0 ? 'Ready' : `${n} to do`}</Badge>
                      <ChevronDown size={18} aria-hidden="true" className="pvp-acc-chev" />
                    </button>
                  </h2>
                  {isOpen && (
                    <div id={`pvp-part-${part.id}-body`} role="region" aria-labelledby={`pvp-part-${part.id}-btn`} className="pvp-acc-body">
                      {part.id === 'details' && (
                        <>
                          <TypeCard p={p} errors={errors} />
                          <LocationStandIn p={p} errors={errors} />
                          <UnitCard form={form} update={p.setField} errors={errors} />
                          <WordsStandIn p={p} />
                        </>
                      )}
                      {part.id === 'costs' && (p.isSale
                        ? <SaleFinancialsFields form={form} update={p.setField} errors={errors} showType={false} />
                        : <RentCostsCards form={form} update={p.setField} errors={errors} fees={p.fees} netPreview={p.netPreview} />)}
                      {part.id === 'amenities' && (
                        <>
                          <PetsCard form={form} update={p.setField} errors={errors} />
                          <AmenitiesCard form={form} onToggle={p.toggleAmenity} />
                        </>
                      )}
                      {part.id === 'photos' && (
                        <>
                          <PhotosCard items={p.photoItems} onFiles={p.addPhotos} error={errors.photos} />
                          <FloorPlansCard items={p.planItems} onFiles={p.addPlans} />
                          <MediaCard form={form} update={p.setField} videoOk={p.videoOk} tourOk={p.tourOk} />
                        </>
                      )}
                      <div className="pvp-acc-foot">
                        <Button variant="secondary" onClick={() => done(part.id)}>Done with this part</Button>
                      </div>
                    </div>
                  )}
                </li>
              )
            })}
          </ol>
        </div>

        <aside className="pvp-rail" aria-labelledby="pvp-rail-title">
          <Card className="pvp-rail-card">
            <h2 id="pvp-rail-title" className="pvp-rail-title">Your Cuna so far</h2>
            <CardLook form={form} />

            <div className="pvp-rail-block">
              <h3 className="pvp-rail-h">{left.length > 0 ? 'Still to do' : 'Nothing left to fill in'}</h3>
              {left.length > 0 && (
                <ul className="pvp-todo">
                  {left.map(part => (
                    <li key={part.id}>
                      <button type="button" className="pvp-todo-btn" onClick={() => jump(part.id)}>
                        <span className="pvp-todo-name">{part.label}</span>
                        <span className="pvp-todo-what">{todo[part.id][0]}{todo[part.id].length > 1 ? ` Plus ${todo[part.id].length - 1} more.` : ''}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {!p.isSale && (
              <div className="pvp-rail-block">
                <div className="pvp-total">
                  <span>Total due at signing</span>
                  <strong>${totalDueAtSigning(form).toLocaleString('en-US')}</strong>
                </div>
                <p className="pl-small">FARE Act: every fee a renter pays is shown. The renter is never charged a broker fee.</p>
              </div>
            )}

            <details className="pvp-more">
              <summary>See every detail</summary>
              <ReviewCard title="Your Cuna at a glance" rows={p.rows} />
            </details>
          </Card>
        </aside>

        {/* Last on a phone, under the parts on a desktop: the one thing left before posting. */}
        <div className="pvp-b-last">
          <FairHousingOrDraft p={p} onEdit={() => jump('details')} />
        </div>
      </div>

      <PreviewBar p={p} text={barText} result={result} onFinal={finish}>
        {left.length > 0 && <Button variant="text" onClick={() => jump(left[0].id)}>Go to {left[0].label}</Button>}
      </PreviewBar>
    </div>
  )
}
