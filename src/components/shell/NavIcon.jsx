import {
  PenSquare, Search, Heart, MessageCircle, Bell, User, LayoutDashboard, Building2,
  PlusCircle, Inbox, Users, TrendingUp, Upload, Shield, HelpCircle, Info, MapPin, BarChart3,
} from 'lucide-react'

// The picture for each `icon` key in src/lib/nav.js.
const ICONS = {
  newChat: PenSquare, browse: Search, saved: Heart, messages: MessageCircle, inbox: Inbox,
  alerts: Bell, profile: User, dashboard: LayoutDashboard, listings: Building2, post: PlusCircle,
  leads: Inbox, team: Users, demand: TrendingUp, bulk: Upload, admin: Shield, help: HelpCircle, info: Info,
  neighborhoods: MapPin, market: BarChart3,
}

// Ask Cuna is Cuna's own round "c" mark, the same one the chat uses, drawn
// at the size of the icons beside it.
export default function NavIcon({ name, size = 20, ...rest }) {
  if (name === 'ask') return <span className="nav-mark" style={{ '--nav-mark': size + 'px' }} aria-hidden="true">c</span>
  const Icon = ICONS[name] || HelpCircle
  return <Icon size={size} aria-hidden="true" {...rest} />
}
