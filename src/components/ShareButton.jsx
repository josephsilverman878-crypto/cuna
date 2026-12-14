import { Share2 } from 'lucide-react'
import toast from 'react-hot-toast'
import { IconButton } from './ui'

// Native share sheet where the browser has one (phones); copies the link
// everywhere else and says so.
export default function ShareButton({ title, text, url, label = 'Share', className }) {
  async function share() {
    const shareUrl = url || window.location.href
    if (navigator.share) {
      try {
        await navigator.share({ title, text, url: shareUrl })
        return
      } catch (err) {
        if (err?.name === 'AbortError') return   // the user closed the sheet
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl)
      toast.success('Link copied')
    } catch {
      window.prompt('Copy this link', shareUrl)
    }
  }
  return <IconButton label={label} icon={Share2} onClick={share} className={className} />
}
