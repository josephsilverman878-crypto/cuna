import {
  Sparkles, PenSquare, Search, Map, Heart, MessageCircle, Bell, User, LayoutDashboard, Building2,
  PlusCircle, Inbox, Users, TrendingUp, Upload, Shield, HelpCircle, Info,
} from 'lucide-react'

// The picture for each `icon` key in src/lib/nav.js.
const ICONS = {
  ask: Sparkles, newChat: PenSquare, browse: Search, map: Map, saved: Heart, messages: MessageCircle,
  alerts: Bell, profile: User, dashboard: LayoutDashboard, listings: Building2, post: PlusCircle,
  leads: Inbox, team: Users, demand: TrendingUp, bulk: Upload, admin: Shield, help: HelpCircle, info: Info,
}

export default function NavIcon({ name, size = 20, ...rest }) {
  const Icon = ICONS[name] || HelpCircle
  return <Icon size={size} aria-hidden="true" {...rest} />
}
