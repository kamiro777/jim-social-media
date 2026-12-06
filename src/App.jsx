import { BrowserRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom'
import { useState } from 'react'
import WeekPlan from './pages/WeekPlan'
import Events from './pages/Events'
import Instagram from './pages/Instagram'
import YouTube from './pages/YouTube'
import Podcast from './pages/Podcast'
import Todos from './pages/Todos'
import Meeting from './pages/Meeting'
import QuickAdd from './components/QuickAdd'
import './App.css'

const NAV = [
  { to: '/', label: 'Plan', icon: '◈' },
  { to: '/events', label: 'Termine', icon: '★' },
  { to: '/instagram', label: 'Instagram', icon: '◉' },
  { to: '/youtube', label: 'YouTube', icon: '▶' },
  { to: '/podcast', label: 'Podcast', icon: '◎' },
  { to: '/todos', label: 'To-Dos', icon: '◻' },
  { to: '/meeting', label: 'Meeting', icon: '◆' },
]

const MONTH_NAMES = ['Jan','Feb','März','April','Mai','Juni','Juli','Aug','Sep','Okt','Nov','Dez']

function currentMonthKey() {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

// Rollierendes Fenster: 3 Monate zurück bis 9 Monate voraus, damit die Auswahl nie ausläuft.
function buildMonthRange(monthsBack = 3, monthsForward = 9) {
  const now = new Date()
  const months = []
  for (let i = -monthsBack; i <= monthsForward; i++) {
    const d = new Date(now.getFullYear(), now.getMonth() + i, 1)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
    months.push([key, `${MONTH_NAMES[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`])
  }
  return months
}

const MONTH_ENTRIES = buildMonthRange()
const MONTHS = MONTH_ENTRIES.map(([key]) => key)
const MONTH_LABELS = Object.fromEntries(MONTH_ENTRIES)

function BottomNav() {
  return (
    <nav className="bottom-nav">
      {NAV.filter(n => n.to !== '/meeting').map(({ to, label, icon }) => (
        <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}>
          <span className="bottom-nav-icon">{icon}</span>
          <span className="bottom-nav-label">{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

function Sidebar({ month, setMonth }) {
  return (
    <aside className="sidebar">
      <div className="sidebar-brand">
        <span className="brand-mark">JIM</span>
        <span className="brand-sub">Social Media</span>
      </div>
      <div className="month-selector">
        <label>MONAT</label>
        <select value={month} onChange={e => setMonth(e.target.value)}>
          {MONTHS.map(m => <option key={m} value={m}>{MONTH_LABELS[m]}</option>)}
        </select>
      </div>
      <nav className="sidebar-nav">
        {NAV.map(({ to, label, icon }) => (
          <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
            <span className="nav-icon">{icon}</span>
            <span className="nav-label">{label}</span>
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-footer">
        <div className="routine-card">
          <div className="routine-title">WOCHEN-ROUTINE</div>
          <div className="routine-item"><span className="day">Mo</span><span>Sonntagsimpuls → @jim_icg</span></div>
          <div className="routine-item"><span className="day">Mi</span><span>Community → @Ketawa</span></div>
          <div className="routine-item"><span className="day">Fr</span><span>Menschen/Podcast → @jim_icg</span></div>
          <div className="routine-item"><span className="day">So</span><span>Livestream → YouTube</span></div>
        </div>
      </div>
    </aside>
  )
}

function AppShell() {
  const [month, setMonth] = useState(currentMonthKey())
  const [menuOpen, setMenuOpen] = useState(false)
  const location = useLocation()
  const titles = { '/': 'Wochenplan', '/events': 'Termine', '/instagram': 'Instagram', '/youtube': 'YouTube', '/podcast': 'Podcast', '/todos': 'Team To-Dos', '/meeting': 'Meeting' }

  return (
    <div className="app-shell">
      <Sidebar month={month} setMonth={setMonth} />

      {/* Mobile drawer */}
      {menuOpen && (
        <div className="mobile-drawer-overlay" onClick={() => setMenuOpen(false)}>
          <div className="mobile-drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-brand">
              <span className="brand-mark">JIM</span>
              <button className="drawer-close" onClick={() => setMenuOpen(false)}>×</button>
            </div>
            <nav className="sidebar-nav" style={{padding:'0 0 12px'}}>
              {NAV.map(({ to, label, icon }) => (
                <NavLink key={to} to={to} end={to === '/'} onClick={() => setMenuOpen(false)} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}>
                  <span className="nav-icon">{icon}</span><span className="nav-label">{label}</span>
                </NavLink>
              ))}
            </nav>
            <div className="month-selector" style={{margin:'0 16px 12px'}}>
              <label>MONAT</label>
              <select value={month} onChange={e => { setMonth(e.target.value); setMenuOpen(false) }}>
                {MONTHS.map(m => <option key={m} value={m}>{MONTH_LABELS[m]}</option>)}
              </select>
            </div>
            <div className="routine-card" style={{margin:'0 16px'}}>
              <div className="routine-title">WOCHEN-ROUTINE</div>
              <div className="routine-item"><span className="day">Mo</span><span>Sonntagsimpuls → @jim_icg</span></div>
              <div className="routine-item"><span className="day">Mi</span><span>Community → @Ketawa</span></div>
              <div className="routine-item"><span className="day">Fr</span><span>Menschen/Podcast → @jim_icg</span></div>
              <div className="routine-item"><span className="day">So</span><span>Livestream → YouTube</span></div>
            </div>
          </div>
        </div>
      )}

      <main className="main-content">
        <header className="page-header">
          <button className="menu-btn" onClick={() => setMenuOpen(true)}>☰</button>
          <h1>{titles[location.pathname] || 'JIM'}</h1>
          <div className="header-meta">
            {!['/', '/events'].includes(location.pathname) && <span className="month-badge">{MONTH_LABELS[month]?.toUpperCase()}</span>}
            <QuickAdd />
          </div>
        </header>
        <div className="page-body">
          <Routes>
            <Route path="/" element={<WeekPlan />} />
            <Route path="/events" element={<Events />} />
            <Route path="/instagram" element={<Instagram month={month} />} />
            <Route path="/youtube" element={<YouTube month={month} />} />
            <Route path="/podcast" element={<Podcast />} />
            <Route path="/todos" element={<Todos month={month} />} />
            <Route path="/meeting" element={<Meeting month={month} />} />
          </Routes>
        </div>
      </main>

      <BottomNav />
    </div>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  )
}
