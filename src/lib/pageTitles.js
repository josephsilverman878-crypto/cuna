// The tab title of an agent's page and of a building's page. Pure: no
// React, no database, so it runs under plain Node (the tests).
//
// A title is set only once the page has something real to name. While a
// page is loading, failed or not there, these answer '' and the tab keeps
// the site's own title (AppShell puts it back on every move).

const SUFFIX = ' | Cuna'
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim()

// "Dana Reyes | Cuna": the same words api/_share.js gives a search engine
// for the same page (agentPreview), so the two never disagree.
export function agentPageTitle(agent) {
  const name = clean(agent?.name)
  return name ? name + SUFFIX : ''
}

// "342 9th Street, Brooklyn | Cuna". `facts` is what buildingFacts() gives
// (the city's record). Without an address there is nothing to name.
export function buildingPageTitle(facts) {
  const address = clean(facts?.address)
  if (!address) return ''
  const borough = clean(facts?.borough)
  return address + (borough ? ', ' + borough : '') + SUFFIX
}
