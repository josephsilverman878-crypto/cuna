// The options for review, as a list: the index page (/preview) draws one row
// per entry, and src/main.jsx has one route per address (a test keeps the two
// in step). Loaded only with the preview pages. Pure.

// Every option: its address, its name and one line about it. The index page
// (/preview) lists these, and src/main.jsx has one route per row.
export const PREVIEW_INDEX_PATH = '/preview'
export const PREVIEW_OPTIONS = [
  { key: 'homeA', path: '/preview/home-a', title: 'Home page, option A', line: 'Search first, with almost nothing else on the page.' },
  { key: 'homeB', path: '/preview/home-b', title: 'Home page, option B', line: 'Cunas first, led by their pictures. Search comes after them.' },
  { key: 'header', path: '/preview/header', title: 'Header option', line: 'Rent and Buy as the main links, with an Ask Cuna bar at the top.' },
  { key: 'postA', path: '/preview/post-a', title: 'Post your Cuna, option A', line: 'One small step at a time, with a line that shows how far along you are.' },
  { key: 'postB', path: '/preview/post-b', title: 'Post your Cuna, option B', line: 'One page with every part closed, and a short summary beside it on a desktop.' },
]

export const PREVIEW_INDEX_COPY = {
  title: 'Options for review',
  lead: 'These pages are ideas to look at. None of them is on the live site, and nothing on them is saved.',
  open: 'Open',
}
