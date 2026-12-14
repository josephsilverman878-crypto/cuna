// The old per-page bottom bar. Navigation now comes from the app shell,
// mounted once in src/main.jsx (src/components/shell: TabBar on a phone,
// SideNav on a desktop), so this draws nothing. It is kept, with its default
// export, so the pages that still import and render <BottomNav /> keep
// working and do not show a second bar. Remove the import from a page when
// that page is next edited; delete this file when none are left.
export default function BottomNav() {
  return null
}
