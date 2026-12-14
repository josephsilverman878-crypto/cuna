import { Shield } from 'lucide-react'
import '../styles/pages/post.css'

// The fair housing line shown on listings and in the posting forms. The
// wording is the law's own list; change the look here, not the list.
export default function FairHousingNotice({ compact = false }) {
  return (
    <div className={'fhn' + (compact ? ' fhn-compact' : '')}>
      <Shield size={compact ? 15 : 17} strokeWidth={2} aria-hidden="true" />
      <p>
        <strong>Fair Housing in NYC:</strong> It is illegal to discriminate in housing based on
        race, color, religion, national origin, sex, disability, familial status, age, lawful
        source of income (including vouchers), or other protected characteristics.{' '}
        <a href="https://www.nyc.gov/site/cchr/law/fair-housing.page" target="_blank" rel="noopener noreferrer">
          Know your rights<span className="sr-only"> (opens in a new tab)</span>
        </a>
      </p>
    </div>
  )
}
