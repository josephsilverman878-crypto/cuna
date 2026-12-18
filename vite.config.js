import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// How the build is cut into files (first-load speed):
// - React and the router, and the Supabase client, each get a file of their
//   own. They change only when a package is updated, so a returning visitor
//   keeps them across deploys (hashed files are cached for a year, see
//   vercel.json) and downloads only Cuna's own code again.
// - Pages outside the first download are grouped in src/routes/.
// - Very small shared pieces are folded into a neighbour instead of becoming
//   files of their own: the service worker keeps at most 40 saved files
//   (ASSET_LIMIT in public/sw.js), so the build must stay well under that.
function vendorChunk(id) {
  if (!id.includes('/node_modules/')) return undefined
  if (/\/node_modules\/(react|react-dom|scheduler|react-router|react-router-dom|@remix-run)\//.test(id)) return 'react'
  if (/\/node_modules\/(@supabase|iceberg-js)\//.test(id)) return 'supabase'
  return undefined
}

export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: vendorChunk,
        experimentalMinChunkSize: 8000,
      },
    },
  },
})
