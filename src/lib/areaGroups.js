// Neighborhoods in groups, for the "Select your neighborhood" window and
// the /neighborhoods page: borough tabs, and inside a borough the city's own
// planning districts as headings. Pure, no imports, so it runs under plain
// Node (tests/listings-search-model.test.mjs).
//
// The district of a neighborhood is the first four characters of the area
// code the city's 2020 file gave it ('BK0601' -> 'BK06'), read separately
// by listAreaCodes() in areas.js. Cuna's own street-drawn areas carry no
// city code and are placed by hand below. When the codes cannot be read, or
// cover fewer than half of a borough, that borough is ONE list, A to Z.
//
// Smaller areas under a parent area are not built: the data has no parents.

// The tabs, in this order. (BOROUGHS in areas.js keeps its own, older order.)
export const BOROUGH_TABS = ['Manhattan', 'Bronx', 'Brooklyn', 'Queens', 'Staten Island']

// 'Staten Island' -> 'staten-island', as the address writes a borough.
export function boroughSlug(name) {
  return String(name || '').trim().toLowerCase().replace(/\s+/g, '-')
}

// 'staten-island' -> 'Staten Island'; null for anything that is not one of the five.
export function boroughFromSlug(slug) {
  return BOROUGH_TABS.find(b => boroughSlug(b) === slug) || null
}

// The two letters a district code starts with, per borough.
const BOROUGH_LETTERS = { Manhattan: 'MN', Bronx: 'BX', Brooklyn: 'BK', Queens: 'QN', 'Staten Island': 'SI' }

// The city's own names for its 59 districts (2020 Community District
// Tabulation Areas), from its public file.
export const DISTRICT_NAMES = {
  MN01: 'Financial District-Tribeca',
  MN02: 'Greenwich Village-SoHo',
  MN03: 'Lower East Side-Chinatown',
  MN04: "Chelsea-Hell's Kitchen",
  MN05: 'Midtown-Flatiron-Union Square',
  MN06: 'East Midtown-Murray Hill',
  MN07: 'Upper West Side',
  MN08: 'Upper East Side-Roosevelt Island',
  MN09: 'Morningside Heights-Hamilton Heights',
  MN10: 'Harlem',
  MN11: 'East Harlem',
  MN12: 'Washington Heights-Inwood',
  BX01: 'Melrose-Mott Haven-Port Morris',
  BX02: 'Longwood-Hunts Point',
  BX03: 'Morrisania-Crotona Park East',
  BX04: 'Highbridge-Concourse',
  BX05: 'Morris Heights-Mount Hope',
  BX06: 'Tremont-Belmont-West Farms',
  BX07: 'Fordham-Bedford Park-Norwood',
  BX08: 'Riverdale-Kingsbridge-Marble Hill',
  BX09: 'Soundview-Parkchester',
  BX10: 'Co-op City-Throgs Neck',
  BX11: 'Pelham Parkway-Morris Park',
  BX12: 'Wakefield-Williamsbridge-Eastchester',
  BK01: 'Williamsburg-Greenpoint',
  BK02: 'Downtown Brooklyn-Fort Greene',
  BK03: 'Bedford-Stuyvesant',
  BK04: 'Bushwick',
  BK05: 'East New York-Cypress Hills',
  BK06: 'Park Slope-Carroll Gardens',
  BK07: 'Sunset Park-Windsor Terrace',
  BK08: 'Crown Heights (North)',
  BK09: 'Crown Heights (South)',
  BK10: 'Bay Ridge-Dyker Heights',
  BK11: 'Bensonhurst-Bath Beach',
  BK12: 'Borough Park-Kensington',
  BK13: 'Coney Island-Brighton Beach',
  BK14: 'Flatbush-Midwood',
  BK15: 'Sheepshead Bay-Gravesend (East)',
  BK16: 'Ocean Hill-Brownsville',
  BK17: 'East Flatbush',
  BK18: 'Canarsie-Flatlands',
  QN01: 'Astoria-Queensbridge',
  QN02: 'Long Island City-Sunnyside-Woodside',
  QN03: 'Jackson Heights-East Elmhurst',
  QN04: 'Elmhurst-Corona',
  QN05: 'Ridgewood-Maspeth-Middle Village',
  QN06: 'Forest Hills-Rego Park',
  QN07: 'Flushing-Murray Hill-Whitestone',
  QN08: 'Fresh Meadows-Hillcrest-Briarwood',
  QN09: 'Kew Gardens-Richmond Hill-Woodhaven',
  QN10: 'South Ozone Park-Howard Beach',
  QN11: 'Auburndale-Bayside-Douglaston',
  QN12: 'Jamaica-St. Albans-Hollis',
  QN13: 'Queens Village-Bellerose-Rosedale',
  QN14: 'The Rockaways',
  SI01: 'North Shore',
  SI02: 'Mid-Island',
  SI03: 'South Shore',
}

// Cuna's own 14 areas, by slug, each placed in a district by hand. A
// judgement, listed for the owner to look over.
export const CUSTOM_DISTRICTS = {
  'carroll-gardens': 'BK06',
  'cobble-hill': 'BK06',
  gowanus: 'BK06',
  dumbo: 'BK02',
  'downtown-brooklyn': 'BK02',
  'flatbush-ditmas-park': 'BK14',
  williamsburg: 'BK01',
  'long-island-city': 'QN02',
  astoria: 'QN01',
  chelsea: 'MN04',
  'murray-hill': 'MN06',
  'financial-district': 'MN01',
  'upper-east-side': 'MN08',
  harlem: 'MN10',
}

const isNeighborhood = (row) => Boolean(row) && row.id !== undefined && row.id !== null && (!row.kind || row.kind === 'neighborhood')
const byName = (a, b) => String(a.name || '').localeCompare(String(b.name || ''))

// The district of one neighborhood: 'BK06', or null.
//   codes: { [id]: 'BK0601' } from listAreaCodes(), or null.
// A city code gives its first four characters; a row without one is looked
// up in CUSTOM_DISTRICTS by slug. Null when the two letters do not belong
// to the row's borough, or the district has no name above.
export function districtOf(row, codes) {
  if (!row) return null
  const code = codes && typeof codes[row.id] === 'string' ? codes[row.id] : ''
  const district = code.length >= 4 ? code.slice(0, 4) : CUSTOM_DISTRICTS[row.slug] || ''
  if (!district || !DISTRICT_NAMES[district]) return null
  if (BOROUGH_LETTERS[row.borough] !== district.slice(0, 2)) return null
  return district
}

// The whole list, ready to draw:
//   [{ borough, slug, ids, grouped, groups: [{ key, label, ids, areas }] }]
// in BOROUGH_TABS order, boroughs with no neighborhoods dropped, areas A to
// Z. With codes, one group per district (A to Z by its name) and whatever
// has no district last, under 'Other areas'. With `codes` null, or when
// fewer than half of a borough's rows get a district, `grouped` is false
// and that borough is ONE group with `label: null`.
export function groupAreas(list, codes) {
  const rows = (Array.isArray(list) ? list : []).filter(isNeighborhood)
  const out = []
  for (const borough of BOROUGH_TABS) {
    const areas = rows.filter(r => r.borough === borough).sort(byName)
    if (areas.length === 0) continue
    const ids = areas.map(a => a.id)
    const base = { borough, slug: boroughSlug(borough), ids }
    const placed = codes ? areas.map(a => [a, districtOf(a, codes)]) : []
    const found = placed.filter(([, d]) => d).length
    if (!codes || found * 2 < areas.length) {
      out.push({ ...base, grouped: false, groups: [{ key: 'all', label: null, ids, areas }] })
      continue
    }
    const byDistrict = new Map()
    const other = []
    for (const [area, district] of placed) {
      if (!district) { other.push(area); continue }
      if (!byDistrict.has(district)) byDistrict.set(district, [])
      byDistrict.get(district).push(area)
    }
    const groups = [...byDistrict.entries()]
      .map(([key, items]) => ({ key, label: DISTRICT_NAMES[key], ids: items.map(a => a.id), areas: items }))
      .sort((a, b) => a.label.localeCompare(b.label))
    if (other.length) groups.push({ key: 'other', label: 'Other areas', ids: other.map(a => a.id), areas: other })
    out.push({ ...base, grouped: true, groups })
  }
  return out
}

// How much of `targetIds` is picked: 'all' | 'some' | 'none'. For a
// checkbox over a group: ticked, mixed, empty.
export function pickState(ids, targetIds) {
  const picked = new Set(ids || [])
  const targets = targetIds || []
  const n = targets.filter(id => picked.has(id)).length
  if (n === 0) return 'none'
  return n === targets.length ? 'all' : 'some'
}

// Picks (on) or clears (off) every one of `targetIds`. A new array: the
// order of what was already picked is kept, and nothing is repeated.
export function toggleIds(ids, targetIds, on) {
  const now = [...new Set(ids || [])]
  const targets = targetIds || []
  if (!on) return now.filter(id => !targets.includes(id))
  return [...now, ...targets.filter(id => !now.includes(id))]
}

// The picks as chips: [{ key, label, ids }]. A wholly picked borough is ONE
// entry, 'All Brooklyn' (key 'boro:brooklyn'), ahead of the single
// neighborhoods, which keep the order they were picked in (key = the id).
// A borough counts as whole only when the list holds at least two of its
// neighborhoods; an id the list does not know is left out. The entries go
// straight into activeFilterChips() as its `names`.
export function selectionChips(ids, list) {
  const rows = (Array.isArray(list) ? list : []).filter(isNeighborhood)
  const picked = [...new Set(ids || [])]
  const chips = []
  const covered = new Set()
  const boroughs = [...new Set(rows.map(r => r.borough).filter(Boolean))]
  boroughs.sort((a, b) => (BOROUGH_TABS.indexOf(a) + 1 || 99) - (BOROUGH_TABS.indexOf(b) + 1 || 99))
  for (const borough of boroughs) {
    const all = rows.filter(r => r.borough === borough).map(r => r.id)
    if (all.length < 2 || !all.every(id => picked.includes(id))) continue
    for (const id of all) covered.add(id)
    chips.push({ key: 'boro:' + boroughSlug(borough), label: 'All ' + borough, ids: all })
  }
  for (const id of picked) {
    if (covered.has(id)) continue
    const row = rows.find(r => r.id === id)
    if (row) chips.push({ key: id, label: row.name || 'Neighborhood', ids: [id] })
  }
  return chips
}
