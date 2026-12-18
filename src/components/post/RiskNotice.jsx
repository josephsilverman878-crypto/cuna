import { Notice } from './FormBits'

// What the listing risk check found (src/lib/listingRisk.js), drawn under
// the description as the poster types, and in the "Before this goes live"
// question. It only shows things: the page decides what happens.
//   high    "Change this before posting": the listing is not saved as it is.
//   medium  "Cuna will look at this": it can be saved; the words say whether
//           Cuna looks (68 applied) or not.
export function RiskList({ reasons }) {
  if (!reasons?.length) return null
  return (
    <ul className="pl-risk-list">
      {reasons.map(r => (
        <li key={r.id}>
          <strong>{r.title}</strong>
          {r.match && <> <span className="pl-risk-match">("{r.match}")</span></>}
          <span className="pl-risk-fix">{r.fix}</span>
        </li>
      ))}
    </ul>
  )
}

// editing: true on Edit listing ("before saving"), false on Post listing.
export default function RiskNotice({ risk, reviewed = false, editing = false }) {
  if (!risk || risk.level === 'ok') return null
  if (risk.level === 'high') {
    return (
      <Notice tone="danger" role="alert" title={editing ? 'Change this before saving' : 'Change this before posting'} className="pl-risk">
        Cuna can't post this wording as it is.
        <RiskList reasons={risk.high} />
      </Notice>
    )
  }
  return (
    <Notice tone="warning" role="status" title={reviewed ? 'Cuna will look at this' : 'Worth a second look'} className="pl-risk">
      {reviewed
        ? 'You can post it as it is. Cuna checks it first, and a listing from a new account waits for that check before it goes live.'
        : 'You can post it as it is, or change it first.'}
      <RiskList reasons={risk.medium} />
    </Notice>
  )
}
