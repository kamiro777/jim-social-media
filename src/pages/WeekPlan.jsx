import { useState, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase, CHANNELS, TEAM } from '../lib/supabase'
import './WeekPlan.css'

// ── Datums-Helfer (immer lokale Kalendertage, keine Zeitzonen-Verschiebung) ──
const DAY_SHORT = ['MO', 'DI', 'MI', 'DO', 'FR', 'SA', 'SO']
const MONTH_SHORT = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.']

function toKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
function fromKey(key) {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}
function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}
function mondayOf(d) {
  const day = d.getDay() // 0 = Sonntag
  return addDays(d, day === 0 ? -6 : 1 - day)
}
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const dayNum = t.getUTCDay() || 7
  t.setUTCDate(t.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(t.getUTCFullYear(), 0, 1))
  return Math.ceil(((t - yearStart) / 86400000 + 1) / 7)
}
function rangeLabel(start, end) {
  if (start.getMonth() === end.getMonth()) {
    return `${start.getDate()}.–${end.getDate()}. ${MONTH_SHORT[end.getMonth()]}`
  }
  return `${start.getDate()}. ${MONTH_SHORT[start.getMonth()]} – ${end.getDate()}. ${MONTH_SHORT[end.getMonth()]}`
}

function useIsMobile() {
  const query = '(max-width: 1024px)'
  const [mobile, setMobile] = useState(() => window.matchMedia(query).matches)
  useEffect(() => {
    const mq = window.matchMedia(query)
    const onChange = () => setMobile(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])
  return mobile
}

// ── Kanäle & Plattformen ──
const CHANNEL_BY_ID = Object.fromEntries(CHANNELS.map(c => [c.id, c]))
const PLATFORMS = ['Alle', 'Instagram', 'YouTube', 'Podcast']
const IG_ACCOUNTS = [
  { id: 'alle', label: 'Alle' },
  { id: 'jim_icg', label: '@jim_icg' },
  { id: 'ketawa', label: 'Ketawa' },
  { id: 'worship', label: 'Worship' },
]
const CHANNEL_SHORT = { jim_icg: '@jim_icg', ketawa: 'Ketawa', worship: 'Worship', youtube: 'YouTube', podcast: 'Podcast' }

function platformOf(channelId) {
  return CHANNEL_BY_ID[channelId]?.platform || 'Team'
}

const PLACEHOLDER_TOPIC = /^\s*(tbd|tba|offen|noch offen|\?+|-+)?\s*$/i

function targetFor(item) {
  if (item.type === 'todo') return { path: '/todos', openId: item.rawId }
  if (item.type === 'episode') return { path: '/podcast', openId: item.rawId }
  if (item.channel_id === 'youtube') return { path: '/youtube', openId: item.rawId }
  if (['jim_icg', 'ketawa', 'worship'].includes(item.channel_id)) return { path: '/instagram', openId: item.rawId }
  return null
}

// ── Icons ──
function FormatIcon({ item }) {
  const f = (item.format || '').toLowerCase()
  const common = { width: 12, height: 12, viewBox: '0 0 12 12', 'aria-hidden': true }
  if (item.type === 'todo') {
    return <svg {...common}><rect x="1.5" y="1.5" width="9" height="9" rx="2" stroke="var(--text-muted)" strokeWidth="1.5" fill="none" /><path d="M3.8 6.2l1.5 1.5 3-3.2" stroke="var(--text-muted)" strokeWidth="1.4" fill="none" strokeLinecap="round" /></svg>
  }
  if (item.type === 'episode' || f.includes('audio') || f.includes('podcast')) {
    return <svg {...common}><path d="M2 5v2M4.5 3v6M7 4v4M9.5 2.5v7" stroke="var(--purple-text)" strokeWidth="1.5" strokeLinecap="round" /></svg>
  }
  if (f.includes('story')) {
    return <svg {...common}><circle cx="6" cy="6" r="4.5" stroke="var(--red-text)" strokeWidth="1.5" fill="none" /></svg>
  }
  if (f.includes('reel') || f.includes('video') || f.includes('live')) {
    return <svg {...common}><rect x="1.5" y="1.5" width="9" height="9" rx="2" stroke="var(--green-text)" strokeWidth="1.5" fill="none" /><path d="M5 4.2v3.6L8 6z" fill="var(--green-text)" /></svg>
  }
  return <svg {...common}><rect x="1.5" y="1.5" width="9" height="9" rx="2" stroke="var(--blue-text)" strokeWidth="1.5" fill="none" /></svg>
}

function CheckButton({ item, onToggle, small }) {
  if (!item.toggleable) return <span className={small ? 'wp-check-spacer-sm' : 'wp-check-spacer'} />
  return (
    <button
      type="button"
      className={`wp-check ${small ? 'wp-check-sm' : ''} ${item.done ? 'is-done' : ''}`}
      aria-label={item.done ? 'Als offen markieren' : 'Als erledigt markieren'}
      aria-pressed={item.done}
      onClick={e => { e.stopPropagation(); onToggle(item) }}
    >
      <span className="wp-check-circle">
        {item.done && <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6.2l2.3 2.3 4.7-5" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" /></svg>}
      </span>
    </button>
  )
}

function metaLine(item) {
  const parts = []
  if (item.type === 'todo') parts.push('To-Do')
  else if (item.type === 'episode') parts.push(item.format || 'Episode')
  else if (item.format) parts.push(item.format)
  if (CHANNEL_SHORT[item.channel_id]) parts.push(CHANNEL_SHORT[item.channel_id])
  if (item.responsible && item.responsible !== 'Team' && item.responsible !== 'Alle') parts.push(item.responsible)
  return parts.join(' · ')
}

// ── Handy: Zeile in der Wochenliste ──
function ListRow({ item, onOpen, onToggle, todayKey }) {
  const d = fromKey(item.date)
  const weekdayIdx = (d.getDay() + 6) % 7
  const late = !item.done && item.date < todayKey
  return (
    <div
      className={`wp-row ${item.missingTopic ? 'is-missing' : ''} ${item.done ? 'is-done' : ''}`}
      onClick={() => onOpen(item)}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') onOpen(item) }}
    >
      <div className={`wp-date ${item.date === todayKey ? 'is-today' : ''} ${late ? 'is-late' : ''}`}>
        <span className="wp-date-day">{DAY_SHORT[weekdayIdx]}</span>
        <span className="wp-date-num">{d.getDate()}</span>
      </div>
      <div className="wp-row-main">
        <div className="wp-row-title">{item.missingTopic ? 'Thema fehlt noch' : item.title}</div>
        <div className="wp-row-meta"><FormatIcon item={item} />{metaLine(item)}</div>
      </div>
      <CheckButton item={item} onToggle={onToggle} />
    </div>
  )
}

// ── Desktop: Karte in der Kalenderzelle ──
function CalCard({ item, onOpen, onToggle }) {
  return (
    <div
      className={`wp-card wp-accent-${item.channel_id || 'team'} ${item.missingTopic ? 'is-missing' : ''} ${item.done ? 'is-done' : ''}`}
      onClick={() => onOpen(item)}
      role="button"
      tabIndex={0}
      onKeyDown={e => { if (e.key === 'Enter') onOpen(item) }}
    >
      <div className="wp-card-top">
        <div className="wp-card-title">{item.missingTopic ? 'Thema fehlt' : item.title}</div>
        <CheckButton item={item} onToggle={onToggle} small />
      </div>
      <div className="wp-card-meta"><FormatIcon item={item} />{metaLine(item)}</div>
    </div>
  )
}

function Segmented({ options, value, onChange, label }) {
  return (
    <div className="wp-seg" role="group" aria-label={label}>
      {options.map(o => (
        <button key={o.id} type="button" className={value === o.id ? 'is-active' : ''} aria-pressed={value === o.id} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export default function WeekPlan() {
  const navigate = useNavigate()
  const isMobile = useIsMobile()
  const [posts, setPosts] = useState([])
  const [todos, setTodos] = useState([])
  const [episodes, setEpisodes] = useState([])
  const [events, setEvents] = useState([])
  const [showProposals, setShowProposals] = useState(false)
  const [loading, setLoading] = useState(true)
  const [offset, setOffset] = useState(0)
  const [platform, setPlatform] = useState('Alle')
  const [account, setAccount] = useState('alle')
  const [person, setPerson] = useState('Alle')
  const [showOverdue, setShowOverdue] = useState(false)
  const [showUndated, setShowUndated] = useState(false)

  useEffect(() => {
    async function load() {
      const [p, t, e, ev] = await Promise.all([
        supabase.from('posts').select('*'),
        supabase.from('todos').select('*'),
        supabase.from('podcast_episodes').select('*'),
        supabase.from('events').select('*').neq('status', 'verworfen'),
      ])
      setPosts(p.data || [])
      setTodos(t.data || [])
      setEpisodes(e.data || [])
      setEvents(ev.data || [])
      setLoading(false)
    }
    load()
    window.addEventListener('jim:refresh', load)
    return () => window.removeEventListener('jim:refresh', load)
  }, [])

  const today = new Date()
  const todayKey = toKey(today)
  // Sonntags ist die laufende Woche praktisch vorbei – dann beginnt der Plan mit der kommenden Woche.
  const baseMonday = today.getDay() === 0 ? addDays(today, 1) : mondayOf(today)

  // Zwei Wochen ab der gewählten Woche
  const weeks = [0, 1].map(i => {
    const start = addDays(baseMonday, (offset + i) * 7)
    const end = addDays(start, 6)
    const rel = offset + i
    const title = rel === 0 ? 'Diese Woche' : rel === 1 ? 'Nächste Woche' : rel === -1 ? 'Letzte Woche' : `KW ${isoWeek(start)}`
    return { start, end, startKey: toKey(start), endKey: toKey(end), kw: isoWeek(start), title, days: Array.from({ length: 7 }, (_, d) => toKey(addDays(start, d))) }
  })

  const allItems = useMemo(() => [
    ...posts.map(p => ({
      id: `post-${p.id}`, rawId: p.id, type: 'post', date: p.post_date, title: p.topic || '',
      channel_id: p.channel_id, responsible: p.responsible, format: p.format,
      done: p.status === 'Gepostet', toggleable: p.status !== 'Vorschlag',
      proposal: p.status === 'Vorschlag', eventId: p.event_id,
      missingTopic: PLACEHOLDER_TOPIC.test(p.topic || ''),
    })),
    ...todos.map(t => ({
      id: `todo-${t.id}`, rawId: t.id, type: 'todo', date: t.due_date, title: t.task,
      channel_id: t.channel_id, responsible: t.responsible, format: null,
      done: !!t.done, toggleable: !t.suggested, missingTopic: false,
      proposal: !!t.suggested, eventId: t.event_id,
    })),
    ...episodes.map(e => ({
      id: `ep-${e.id}`, rawId: e.id, type: 'episode', date: e.publish_date || e.record_date,
      title: `Ep ${e.episode_number || '—'} · ${e.guest}`,
      channel_id: 'podcast', responsible: e.responsible, format: e.publish_date ? 'Episode' : 'Aufnahme',
      done: e.status === 'Gepostet', toggleable: false, missingTopic: false, proposal: false,
    })),
  ], [posts, todos, episodes])

  const matchesFilter = (item) => {
    if (platform !== 'Alle') {
      if (platformOf(item.channel_id) !== platform) return false
      if (platform === 'Instagram' && account !== 'alle' && item.channel_id !== account) return false
    }
    if (person !== 'Alle' && item.responsible !== person) return false
    return true
  }

  const filtered = allItems.filter(matchesFilter)
  const inWeeks = filtered
    .filter(i => i.date && i.date >= weeks[0].startKey && i.date <= weeks[1].endKey)
    .sort((a, b) => a.date.localeCompare(b.date) || a.type.localeCompare(b.type))
  const windowStartKey = toKey(baseMonday)
  const overdue = filtered
    .filter(i => !i.done && i.date && i.date < todayKey && i.date < windowStartKey)
    .sort((a, b) => b.date.localeCompare(a.date))
  // Heute liegt vor dem angezeigten Zeitraum (sonntags): eigene Rubrik, damit nichts verschwindet
  const todayItems = offset === 0 && todayKey < weeks[0].startKey
    ? filtered.filter(i => i.date === todayKey)
    : []
  const undated = filtered.filter(i => !i.done && !i.date)

  const proposals = filtered
    .filter(i => i.proposal && (!i.date || i.date >= todayKey))
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''))
  const eventTitle = Object.fromEntries(events.map(ev => [ev.id, ev.title]))
  // Termine aus dem Jahresplan pro Tag (mehrtägige an jedem Tag)
  const eventsByDay = {}
  for (const ev of events) {
    let d = fromKey(ev.event_date)
    const last = fromKey(ev.end_date || ev.event_date)
    while (d <= last) { (eventsByDay[toKey(d)] ||= []).push(ev); d = addDays(d, 1) }
  }

  const stats = {
    planned: inWeeks.filter(i => !i.proposal).length,
    done: inWeeks.filter(i => i.done).length,
    missing: inWeeks.filter(i => i.missingTopic && !i.done && !i.proposal).length,
  }

  const openItem = (item) => {
    const target = targetFor(item)
    if (target) navigate(target.path, { state: { openId: target.openId } })
  }

  const toggleItem = async (item) => {
    const nextDone = !item.done
    if (item.type === 'post') {
      const status = nextDone ? 'Gepostet' : 'Offen'
      setPosts(ps => ps.map(p => p.id === item.rawId ? { ...p, status } : p))
      const { error } = await supabase.from('posts').update({ status }).eq('id', item.rawId)
      if (error) setPosts(ps => ps.map(p => p.id === item.rawId ? { ...p, status: item.done ? 'Gepostet' : 'Offen' } : p))
    } else if (item.type === 'todo') {
      setTodos(ts => ts.map(t => t.id === item.rawId ? { ...t, done: nextDone } : t))
      const { error } = await supabase.from('todos').update({ done: nextDone }).eq('id', item.rawId)
      if (error) setTodos(ts => ts.map(t => t.id === item.rawId ? { ...t, done: item.done } : t))
    }
  }

  const acceptItem = async (item) => {
    if (item.type === 'post') {
      setPosts(ps => ps.map(p => p.id === item.rawId ? { ...p, status: 'Offen' } : p))
      await supabase.from('posts').update({ status: 'Offen' }).eq('id', item.rawId)
    } else if (item.type === 'todo') {
      setTodos(ts => ts.map(t => t.id === item.rawId ? { ...t, suggested: false } : t))
      await supabase.from('todos').update({ suggested: false }).eq('id', item.rawId)
    }
    if (item.eventId) await supabase.from('events').update({ status: 'bestätigt' }).eq('id', item.eventId)
  }
  const discardItem = async (item) => {
    if (!window.confirm(`„${item.title}“ verwerfen?`)) return
    if (item.type === 'post') {
      setPosts(ps => ps.filter(p => p.id !== item.rawId))
      await supabase.from('posts').delete().eq('id', item.rawId)
    } else if (item.type === 'todo') {
      setTodos(ts => ts.filter(t => t.id !== item.rawId))
      await supabase.from('todos').delete().eq('id', item.rawId)
    }
  }
  const acceptAll = async () => {
    for (const item of proposals) await acceptItem(item)
  }

  if (loading) return <div className="empty-state"><div className="empty-icon">◈</div>Laden...</div>

  const weekNav = (
    <div className="wp-weeknav">
      <button type="button" className="wp-icon-btn" aria-label="Eine Woche zurück" onClick={() => setOffset(o => o - 1)}>‹</button>
      <span className="wp-weeknav-label">{rangeLabel(weeks[0].start, weeks[1].end)} · KW {weeks[0].kw}–{weeks[1].kw}</span>
      <button type="button" className="wp-icon-btn" aria-label="Eine Woche vor" onClick={() => setOffset(o => o + 1)}>›</button>
      {offset !== 0 && <button type="button" className="wp-pill" onClick={() => setOffset(0)}>Heute</button>}
    </div>
  )

  const filters = (
    <div className="wp-filters">
      <Segmented
        label="Plattform"
        options={PLATFORMS.map(p => ({ id: p, label: p }))}
        value={platform}
        onChange={p => { setPlatform(p); setAccount('alle') }}
      />
      {platform === 'Instagram' && (
        <div className="wp-chips" role="group" aria-label="Instagram-Konto">
          {IG_ACCOUNTS.map(a => (
            <button key={a.id} type="button" className={`wp-chip ${account === a.id ? 'is-active' : ''}`} aria-pressed={account === a.id} onClick={() => setAccount(a.id)}>
              {a.label}
            </button>
          ))}
        </div>
      )}
      <label className="wp-person">
        <span className="wp-sr">Verantwortlich</span>
        <select value={person} onChange={e => setPerson(e.target.value)}>
          <option value="Alle">Wer: Alle</option>
          <option value="Team">Team</option>
          {TEAM.map(t => <option key={t} value={t}>{t}</option>)}
        </select>
      </label>
    </div>
  )

  const summary = (
    <div className="wp-summary">
      <span><b>{stats.planned}</b> geplant</span>
      <span><b>{stats.done}</b> erledigt</span>
      <span className={stats.missing ? 'is-warn' : ''}><b>{stats.missing}</b> ohne Thema</span>
    </div>
  )

  const drawers = (
    <div className="wp-drawers">
      {offset === 0 && overdue.length > 0 && (
        <div className="wp-drawer">
          <button type="button" className="wp-drawer-head" aria-expanded={showOverdue} onClick={() => setShowOverdue(s => !s)}>
            <span>Überfällig · <b className="wp-red">{overdue.length}</b> ältere Einträge</span>
            <span className="wp-muted">{showOverdue ? 'Zuklappen' : 'Anzeigen ›'}</span>
          </button>
          {showOverdue && (
            <div className="wp-list">
              {overdue.map(item => <ListRow key={item.id} item={item} onOpen={openItem} onToggle={toggleItem} todayKey={todayKey} />)}
            </div>
          )}
        </div>
      )}
      {undated.length > 0 && (
        <div className="wp-drawer">
          <button type="button" className="wp-drawer-head" aria-expanded={showUndated} onClick={() => setShowUndated(s => !s)}>
            <span>Ohne Datum · <b>{undated.length}</b></span>
            <span className="wp-muted">{showUndated ? 'Zuklappen' : 'Anzeigen ›'}</span>
          </button>
          {showUndated && (
            <div className="wp-list">
              {undated.map(item => (
                <div key={item.id} className={`wp-row ${item.done ? 'is-done' : ''}`} onClick={() => openItem(item)} role="button" tabIndex={0}>
                  <div className="wp-date"><span className="wp-date-day">—</span></div>
                  <div className="wp-row-main">
                    <div className="wp-row-title">{item.title}</div>
                    <div className="wp-row-meta"><FormatIcon item={item} />{metaLine(item)}</div>
                  </div>
                  <CheckButton item={item} onToggle={toggleItem} />
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )

  const proposalBanner = proposals.length > 0 && (
    <div className="wp-proposals">
      <div className="wp-proposals-head">
        <div>
          <b>{proposals.length} {proposals.length === 1 ? 'Vorschlag' : 'Vorschläge'} aus dem Jahresplan</b>
          <span>{[...new Set(proposals.map(p => eventTitle[p.eventId]).filter(Boolean))].join(' · ')}</span>
        </div>
        <div className="wp-proposals-actions">
          <button type="button" className="wp-pill" aria-expanded={showProposals} onClick={() => setShowProposals(s => !s)}>{showProposals ? 'Zuklappen' : 'Ansehen'}</button>
          <button type="button" className="wp-btn-dark" onClick={acceptAll}>Alle übernehmen</button>
        </div>
      </div>
      {showProposals && (
        <div className="wp-list">
          {proposals.map(item => (
            <div key={item.id} className="wp-row is-proposal" onClick={() => openItem(item)} role="button" tabIndex={0}>
              <div className="wp-date">
                {item.date ? <><span className="wp-date-day">{DAY_SHORT[(fromKey(item.date).getDay() + 6) % 7]}</span><span className="wp-date-num">{fromKey(item.date).getDate()}.{fromKey(item.date).getMonth() + 1}.</span></> : <span className="wp-date-day">—</span>}
              </div>
              <div className="wp-row-main">
                <div className="wp-row-title">{item.title}</div>
                <div className="wp-row-meta"><FormatIcon item={item} />{metaLine(item)}</div>
              </div>
              <div className="wp-proposal-btns" onClick={e => e.stopPropagation()}>
                <button type="button" className="wp-mini" aria-label="Übernehmen" onClick={() => acceptItem(item)}><span className="wp-hide-sm">Übernehmen</span><span className="wp-show-sm" aria-hidden="true">✓</span></button>
                <button type="button" className="wp-mini wp-mini-ghost" aria-label="Verwerfen" onClick={() => discardItem(item)}>✕</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )

  const EventMarks = ({ dayKey }) => (eventsByDay[dayKey] || []).map(ev => (
    <button type="button" key={ev.id} className="wp-event" onClick={(e) => { e.stopPropagation(); navigate('/events', { state: { eventId: ev.id } }) }}><svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1l1.4 3.2L11 4.6 8.3 7l.8 3.5L6 8.7 2.9 10.5 3.7 7 1 4.6l3.6-.4z" fill="currentColor" /></svg>{ev.title}</button>
  ))

  const todaySection = todayItems.length > 0 && (
    <section className="wp-week">
      <div className="wp-week-head"><h2>Heute</h2><span>{DAY_SHORT[(today.getDay() + 6) % 7]} {today.getDate()}. {MONTH_SHORT[today.getMonth()]}</span></div>
      <div className="wp-list">{todayItems.map(item => <ListRow key={item.id} item={item} onOpen={openItem} onToggle={toggleItem} todayKey={todayKey} />)}</div>
    </section>
  )

  if (isMobile) {
    return (
      <div className="wp">
        {filters}
        {summary}
        {proposalBanner}
        {todaySection}
        {weeks.map(w => {
          const items = inWeeks.filter(i => !i.proposal && i.date >= w.startKey && i.date <= w.endKey)
          const eventDays = w.days.filter(k => eventsByDay[k])
          return (
            <section key={w.startKey} className="wp-week">
              <div className="wp-week-head">
                <h2>{w.title}</h2>
                <span>KW {w.kw} · {rangeLabel(w.start, w.end)}</span>
              </div>
              {items.length === 0 && eventDays.length === 0
                ? <div className="wp-empty">Nichts geplant</div>
                : <div className="wp-list">{w.days.map(dayKey => (
                    <div key={dayKey} className="wp-daygroup">
                      {eventsByDay[dayKey] && <div className="wp-event-line"><EventMarks dayKey={dayKey} /><span>{DAY_SHORT[(fromKey(dayKey).getDay() + 6) % 7]} {fromKey(dayKey).getDate()}.{fromKey(dayKey).getMonth() + 1}.</span></div>}
                      {items.filter(i => i.date === dayKey).map(item => <ListRow key={item.id} item={item} onOpen={openItem} onToggle={toggleItem} todayKey={todayKey} />)}
                    </div>
                  ))}</div>}
            </section>
          )
        })}
        {weekNav}
        {drawers}
      </div>
    )
  }

  return (
    <div className="wp">
      <div className="wp-toolbar">
        {weekNav}
        {filters}
      </div>
      {summary}
      {proposalBanner}
      {todaySection}
      <div className="wp-cal-scroll">
        <div className="wp-cal">
          <div className="wp-cal-row wp-cal-head">
            <span />
            {DAY_SHORT.map(d => <span key={d}>{d}</span>)}
          </div>
          {weeks.map(w => (
            <div key={w.startKey} className="wp-cal-row">
              <div className="wp-cal-kw">KW {w.kw}</div>
              {w.days.map(dayKey => {
                const items = inWeeks.filter(i => i.date === dayKey && !i.proposal)
                const d = fromKey(dayKey)
                return (
                  <div key={dayKey} className={`wp-cell ${dayKey === todayKey ? 'is-today' : ''} ${dayKey < todayKey ? 'is-past' : ''} ${eventsByDay[dayKey] ? 'has-event' : ''}`}>
                    <span className="wp-cell-date">{d.getDate()}{d.getDate() === 1 ? `. ${MONTH_SHORT[d.getMonth()]}` : ''}</span>
                    <EventMarks dayKey={dayKey} />
                    {items.map(item => <CalCard key={item.id} item={item} onOpen={openItem} onToggle={toggleItem} />)}
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="wp-legend">
        <span><i className="wp-sw wp-sw-jim_icg" />@jim_icg</span>
        <span><i className="wp-sw wp-sw-ketawa" />Ketawa</span>
        <span><i className="wp-sw wp-sw-worship" />Worship</span>
        <span><i className="wp-sw wp-sw-youtube" />YouTube</span>
        <span><i className="wp-sw wp-sw-podcast" />Podcast</span>
        <span><i className="wp-sw wp-sw-event" />Termin aus dem Jahresplan</span>
      </div>
      {drawers}
    </div>
  )
}
