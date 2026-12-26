import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { AnimatePresence, motion } from 'motion/react'
import { BarChart3, Menu, MessageSquare, Send, Users, X, Zap } from 'lucide-react'
import { QUICK, STANDARD } from '../lib/motion'

const navItems = [
  { to: '/', icon: Zap, label: 'Opportunities' },
  { to: '/campaigns', icon: BarChart3, label: 'Campaigns' },
  { to: '/campaigns/new', icon: Send, label: 'New campaign' },
  { to: '/customers', icon: Users, label: 'Customers' },
  { to: '/replies', icon: MessageSquare, label: 'Replies' },
]

// A campaign's own page (/campaigns/:id) belongs to "Campaigns"
function activePath(pathname) {
  if (pathname === '/campaigns/new') return pathname
  return navItems.find(i => i.to !== '/' && pathname.startsWith(i.to))?.to ?? '/'
}

export default function Sidebar() {
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)

  useEffect(() => { setOpen(false) }, [pathname])

  useEffect(() => {
    if (!open) return
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  return (
    <>
      <aside className="hidden md:flex w-56 flex-shrink-0 border-r border-roast-700 flex-col">
        <div className="px-5 py-6"><Brand /></div>
        <NavLinks pathname={pathname} markerId="nav-desktop" className="px-3" />
      </aside>

      <header className="md:hidden relative z-40 flex-shrink-0 bg-roast-900 border-b border-roast-700">
        <div className="flex items-center justify-between px-4 py-3">
          <Brand />
          <button
            onClick={() => setOpen(o => !o)}
            aria-expanded={open}
            aria-controls="mobile-nav"
            aria-label={open ? 'Close menu' : 'Open menu'}
            className="p-2.5 -mr-2 rounded-lg text-cream"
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
              className="absolute inset-x-0 top-full bg-roast-900 border-b border-roast-700 shadow-2xl shadow-black/60"
            >
              <NavLinks
                pathname={pathname}
                markerId="nav-mobile"
                className="p-3"
                onNavigate={() => setOpen(false)}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </header>
    </>
  )
}

function Brand() {
  return (
    <div className="flex items-center gap-2.5">
      <img src="/brew-icon.svg" alt="" className="w-8 h-8" />
      <div>
        <p className="font-display font-semibold text-cream text-sm leading-tight">ShopPulse</p>
        <p className="text-mocha text-xs">by Brew & Co.</p>
      </div>
    </div>
  )
}

function NavLinks({ pathname, markerId, className, onNavigate }) {
  const active = activePath(pathname)
  return (
    <nav aria-label="Main" className={`space-y-1 ${className}`}>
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
              >
                <span className="absolute left-0 inset-y-2 w-[3px] rounded-full bg-gilt" />
              </motion.span>
            )}
            <Icon size={16} className="relative" />
            <span className="relative">{label}</span>
          </Link>
        )
      })}
    </nav>
  )
}
