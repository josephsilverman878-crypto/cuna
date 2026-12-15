// The welcome tour's drawings: small flat pictures in Cuna's colours, drawn
// here as SVG so there is nothing to download. Decoration only: the words
// beside them say everything, so each one is hidden from screen readers.
// Colours come from the ob-art-* classes in src/styles/onboarding.css.

function Frame({ children }) {
  return (
    <svg viewBox="0 0 320 180" role="presentation" aria-hidden="true" focusable="false">
      {children}
    </svg>
  )
}

// A question in a chat bubble and Cuna's answer under it.
function Ask() {
  return (
    <Frame>
      <rect className="ob-art-main" x="112" y="30" width="168" height="44" rx="16" />
      <path className="ob-art-line-white" d="M130 46h132M130 60h84" />
      <circle className="ob-art-tint" cx="56" cy="118" r="18" />
      <text className="ob-art-main" x="56" y="125" textAnchor="middle" fontSize="20" fontWeight="700" fontFamily="var(--font-display)">c</text>
      <rect className="ob-art-card" x="84" y="94" width="176" height="58" rx="16" />
      <path className="ob-art-line-soft" d="M102 112h140M102 126h140M102 140h70" />
    </Frame>
  )
}

function House({ x = 0, y = 0 }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="ob-art-main" d="M0 34 44 0l44 34v6H0z" />
      <rect className="ob-art-light" x="8" y="40" width="72" height="44" />
      <rect className="ob-art-white" x="36" y="56" width="16" height="28" rx="2" />
      <rect className="ob-art-white" x="14" y="50" width="14" height="14" rx="2" />
      <rect className="ob-art-white" x="60" y="50" width="14" height="14" rx="2" />
    </g>
  )
}

// A plain welcome: one house.
function Home() {
  return (
    <Frame>
      <rect className="ob-art-soft" x="40" y="138" width="240" height="8" rx="4" />
      <House x="116" y="50" />
    </Frame>
  )
}

function Heart({ cx, cy, s = 1, cls = 'ob-art-green' }) {
  return (
    <path className={cls} transform={`translate(${cx} ${cy}) scale(${s})`}
      d="M0 12C-14 2-16-6-11-11c4-4 9-3 11 1 2-4 7-5 11-1 5 5 3 13-11 23z" />
  )
}

// Two listing cards, one of them saved.
function Save() {
  return (
    <Frame>
      <rect className="ob-art-card" x="36" y="26" width="116" height="128" rx="12" />
      <rect className="ob-art-tint" x="44" y="34" width="100" height="62" rx="8" />
      <path className="ob-art-line-soft" d="M48 112h70M48 128h44" />
      <rect className="ob-art-card" x="168" y="26" width="116" height="128" rx="12" />
      <rect className="ob-art-light" x="176" y="34" width="100" height="62" rx="8" />
      <path className="ob-art-line-soft" d="M180 112h70M180 128h44" />
      <circle className="ob-art-white" cx="258" cy="130" r="16" />
      <Heart cx={258} cy={127} s={0.8} />
    </Frame>
  )
}

// A calendar with a day picked, and a message bubble.
function Tour() {
  return (
    <Frame>
      <rect className="ob-art-card" x="52" y="34" width="132" height="116" rx="12" />
      <rect className="ob-art-main" x="52" y="34" width="132" height="28" rx="12" />
      <rect className="ob-art-main" x="52" y="50" width="132" height="12" />
      <g className="ob-art-soft">
        <rect x="68" y="76" width="20" height="18" rx="4" /><rect x="96" y="76" width="20" height="18" rx="4" />
        <rect x="152" y="76" width="20" height="18" rx="4" /><rect x="68" y="104" width="20" height="18" rx="4" />
        <rect x="96" y="104" width="20" height="18" rx="4" /><rect x="124" y="104" width="20" height="18" rx="4" />
        <rect x="152" y="104" width="20" height="18" rx="4" />
      </g>
      <rect className="ob-art-green" x="124" y="76" width="20" height="18" rx="4" />
      <path className="ob-art-line-white" d="m129 85 4 4 7-8" strokeWidth="2.5" />
      <path className="ob-art-light" d="M206 70h62a12 12 0 0 1 12 12v26a12 12 0 0 1-12 12h-34l-16 14v-14h-12a12 12 0 0 1-12-12V82a12 12 0 0 1 12-12z" transform="translate(-6 0)" />
      <path className="ob-art-line-white" d="M212 88h52M212 102h32" />
    </Frame>
  )
}

// A bell with a new-match dot.
function Alerts() {
  return (
    <Frame>
      <circle className="ob-art-tint" cx="160" cy="90" r="64" />
      <path className="ob-art-main" d="M160 46c-18 0-30 13-30 32v18l-10 16h80l-10-16V78c0-19-12-32-30-32z" />
      <path className="ob-art-main" d="M148 120a12 12 0 0 0 24 0z" />
      <circle className="ob-art-green" cx="190" cy="54" r="12" />
      <rect className="ob-art-card" x="204" y="104" width="88" height="40" rx="10" />
      <path className="ob-art-line-soft" d="M216 118h64M216 131h36" />
    </Frame>
  )
}

// A listing with a price tag.
function Post() {
  return (
    <Frame>
      <rect className="ob-art-card" x="46" y="26" width="150" height="128" rx="12" />
      <House x="77" y="36" />
      <path className="ob-art-line-soft" d="M62 136h82" />
      <path className="ob-art-green" d="M214 62h56a8 8 0 0 1 8 8v28a8 8 0 0 1-8 8h-56l-18-22z" />
      <circle className="ob-art-white" cx="214" cy="84" r="5" />
      <path className="ob-art-line-white" d="M230 78h34M230 91h22" />
    </Frame>
  )
}

// A shield with a tick.
function Verify() {
  return (
    <Frame>
      <circle className="ob-art-tint" cx="160" cy="90" r="64" />
      <path className="ob-art-main" d="M160 38l44 16v32c0 28-18 46-44 58-26-12-44-30-44-58V54z" />
      <path className="ob-art-line-white" d="m140 90 14 14 28-30" strokeWidth="6" />
    </Frame>
  )
}

// An inbox with requests coming in.
function Leads() {
  return (
    <Frame>
      <rect className="ob-art-card" x="60" y="22" width="200" height="38" rx="10" />
      <circle className="ob-art-light" cx="82" cy="41" r="10" />
      <path className="ob-art-line-soft" d="M102 35h110M102 48h70" />
      <circle className="ob-art-green" cx="240" cy="41" r="6" />
      <rect className="ob-art-card" x="60" y="70" width="200" height="38" rx="10" />
      <circle className="ob-art-main" cx="82" cy="89" r="10" />
      <path className="ob-art-line-soft" d="M102 83h110M102 96h70" />
      <circle className="ob-art-green" cx="240" cy="89" r="6" />
      <rect className="ob-art-card" x="60" y="118" width="200" height="38" rx="10" />
      <circle className="ob-art-soft" cx="82" cy="137" r="10" />
      <path className="ob-art-line-soft" d="M102 131h110M102 144h70" />
    </Frame>
  )
}

const ART = { ask: Ask, home: Home, save: Save, tour: Tour, alerts: Alerts, post: Post, verify: Verify, leads: Leads }
export const ART_KEYS = Object.keys(ART)

export default function TourArt({ name }) {
  const Picture = ART[name] || Home
  return <Picture />
}
