import { useId, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import '../../../styles/pages/listing.css'

// A section of the listing page that starts closed: the heading is a button
// (aria-expanded) and the section under it is drawn only once it has been
// opened, so nothing inside asks the network for anything before then.
// Once opened it stays mounted, so closing and opening again keeps what was
// loaded. Used for the building, the price history and getting around;
// photos, price, facts, fees, the description and the agent stay open.
//   <Fold title="The building"><BuildingSection bare ... /></Fold>
export default function Fold({ title, children, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  const [seen, setSeen] = useState(defaultOpen)
  const id = useId()
  const toggle = () => { setOpen(o => !o); setSeen(true) }
  return (
    <div className={'ld-fold' + (open ? ' is-open' : '')}>
      <h2 className="heading ld-h ld-fold-h">
        <button type="button" className="ld-fold-btn" aria-expanded={open ? 'true' : 'false'} aria-controls={id} onClick={toggle}>
          <span>{title}</span>
          <ChevronDown size={20} aria-hidden="true" />
        </button>
      </h2>
      <div id={id} className="ld-fold-body" hidden={!open}>
        {seen && children}
      </div>
    </div>
  )
}
