import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { BarChart3, Menu, MessageSquare, Send, Users, X, Zap } from 'lucide-react'
import { DEMO } from '../lib/api'
import { QUICK, STANDARD } from '../lib/motion'
import { refreshPendingReplies, usePendingReplies } from '../lib/pendingReplies'

const navItems = [
  { to: '/', icon: Zap, label: 'Live map' },
  { to: '/campaigns', icon: BarChart3, label: 'Campaigns' },
  { to: '/campaigns/new', icon: Send, label: 'Plan' },
  { to: '/customers', icon: Users, label: 'Customers' },
  { to: '/replies', icon: MessageSquare, label: 'Replies' },
]

// A campaign's own page (/campaigns/:id) belongs to "Campaigns"
function activePath(pathname) {
  if (pathname === '/campaigns/new') return pathname
  return navItems.find(i => i.to !== '/' && pathname.startsWith(i.to))?.to ?? '/'
}

export default function TopBar() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => {
    setOpen(false)
    refreshPendingReplies()
  }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <header className="relative z-40 flex-shrink-0 bg-roast-900 border-b border-roast-700">
      <div className="flex items-center justify-between gap-6 px-4 md:px-8 h-14">
        <Brand />
        <NavLinks pathname={pathname} markerId="nav-desktop" className="hidden md:flex gap-1 mr-auto" />
        {DEMO && <p className="text-sm text-latte text-right leading-tight ml-auto"><span className="md:hidden">Sample data</span><span className="hidden md:inline">Preview with sample data.<br className="lg:hidden" /> Nothing is sent.</span></p>}
        <button
          onClick={() => setOpen(o => !o)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? 'Close menu' : 'Open menu'}
          className="md:hidden p-2.5 -mr-2 rounded-lg text-cream"
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      <AnimatePresence>
        {open && (
          <motion.div
            id="mobile-nav"
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={QUICK}
            className="md:hidden absolute inset-x-0 top-full bg-roast-900 border-b border-roast-700 shadow-2xl shadow-black/60"
          >
            <NavLinks pathname={pathname} markerId="nav-mobile" className="p-3 space-y-1" onNavigate={() => setOpen(false)} />
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/brew-icon.svg" alt="" className="w-8 h-8" />
      <p className="leading-none">
        <span className="font-display text-cream text-xl">ShopPulse</span>
        <span className="hidden sm:block text-mocha text-xs mt-0.5">for Brew & Co.</span>
      </p>
    </div>
  )
}

function NavLinks({ pathname, markerId, className, onNavigate }) {
  const active = activePath(pathname)
  const pending = usePendingReplies()
  return (
    <nav aria-label="Main" className={className}>
      {navItems.map(({ to, icon: Icon, label }) => {
        const isActive = to === active
        return (
          <Link
            key={to}
            to={to}
            onClick={onNavigate}
            aria-current={isActive ? 'page' : undefined}
            className={`nav-item ${isActive ? '!text-cream' : ''}`}
          >
            {isActive && (
              <motion.span
                layoutId={markerId}
                transition={STANDARD}
                className="absolute inset-0 rounded-lg bg-roast-700"
              />
            )}
            <Icon size={16} className="relative" />
            <span className="relative">{label}</span>
            {to === '/replies' && pending > 0 && (
              <span className="relative -ml-1 min-w-5 px-1.5 rounded-full bg-cream text-roast-900 text-xs font-bold text-center leading-5">
                {pending}<span className="sr-only"> waiting</span>
              </span>
            )}
          </Link>
        )
      })}
    </nav>
  )
}
