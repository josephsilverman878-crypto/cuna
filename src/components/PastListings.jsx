import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { History } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { priceText } from '../lib/listingTypes'
import { statusLabel, formatShortDate } from '../lib/listingStatus'
import '../styles/pages/listing.css'

// Sold and Rented Cuna listings at the same building (same BBL, or the same
// address when there is no BBL), through the past_listings_at function,
// which returns public fields only.
export default function PastListings({ bbl, address, excludeId }) {
  const [rows, setRows] = useState(null)

  useEffect(() => {
    if (!bbl && !address) return
    let cancelled = false
    supabase.rpc('past_listings_at', { p_bbl: bbl || null, p_address: bbl ? null : address, p_exclude: excludeId || null })
      .then(({ data, error }) => {
        if (cancelled) return
        if (error) console.error('Past listings failed:', error)
        setRows(data || [])
      })
    return () => { cancelled = true }
  }, [bbl, address, excludeId])

  if (!rows || rows.length === 0) return null

  return (
    <div className="ld-block">
      <h3 className="ld-h3"><History size={15} aria-hidden="true" /> Past listings on Cuna</h3>
      <ul className="ld-table">
        {rows.map(r => (
          <li key={r.id}>
            <Link to={'/listing/' + r.id} className="ld-table-row ld-table-link">
              <span className="ld-table-main ld-clip">
                {r.address} · {Number(r.bedrooms) === 0 ? 'Studio' : `${r.bedrooms} bed`}
              </span>
              <span className="ld-table-end">
                <strong>{priceText(r)}</strong> · {statusLabel(r.status)} {formatShortDate(r.status_changed_at)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
