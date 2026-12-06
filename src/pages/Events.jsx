import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { supabase, WEEKDAYS, deriveMonth } from '../lib/supabase'
import './WeekPlan.css'

// Termine aus dem Gemeindejahr-Planer mit allen zugehörigen Posts und To-Dos.
// Die Termine selbst kommen per wöchentlicher Synchronisation aus dem Planer;
// hier werden nur die Social-Media-Einträge dazu verwaltet.

const PLANNER_URL = 'https://claude.ai/artifact/BMh8YvepDpEUYJqN6siiGR'
const CATEGORY = {
  sonstiges: { name: 'Events', color: '#8C6A4C' },
  kurse: { name: 'Kurse', color: '#C08A2E' },
  'family-gathering': { name: 'Community', color: '#8B5FBF' },
  netzwerk: { name: 'Netzwerk', color: '#3E7C7B' },
  monatlich: { name: 'Services', color: '#4C5B8C' },
  themenwochen: { name: 'Themenwochen', color: '#B3576B' },
}
const DAY_SHORT = ['SO', 'MO', 'DI', 'MI', 'DO', 'FR', 'SA']
const MONTHS = ['Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.']
const IG = [{ id: 'jim_icg', label: '@jim_icg' }, { id: 'ketawa', label: 'Ketawa' }, { id: 'worship', label: 'Worship' }, { id: 'youtube', label: 'YouTube' }]

const fromKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d) }
const toKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const shortDate = (k) => { const d = fromKey(k); return `${DAY_SHORT[d.getDay()].charAt(0)}${DAY_SHORT[d.getDay()].slice(1).toLowerCase()} ${d.getDate()}. ${MONTHS[d.getMonth()]}` }
function isoWeek(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7))
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7)
}
function relative(k, todayKey) {
  const days = Math.round((fromKey(k) - fromKey(todayKey)) / 86400000)
  if (days === 0) return 'heute'
  if (days === 1) return 'morgen'
  if (days > 1) return `in ${days} Tagen`
  if (days === -1) return 'gestern'
  return `vor ${-days} Tagen`
}

function ItemRow({ item, onAccept, onDiscard, onOpen }) {
  const proposal = item.proposal
  const statusCls = item.done ? 'ev-st ok' : proposal ? 'ev-st plan' : 'ev-st'
  return (
    <div className={`ev-item ${proposal ? 'is-proposal' : ''} ${item.done ? 'is-done' : ''}`}>
      <button type="button" className="ev-item-main" onClick={() => onOpen(item)}>
        <span className="ev-item-date">{item.date ? shortDate(item.date) : 'ohne Datum'}</span>
        <span className="ev-item-title">{item.title}</span>
        <span className="ev-item-meta">{item.meta}</span>
      </button>
      {proposal ? (
        <span className="wp-proposal-btns">
          <button type="button" className="wp-mini" aria-label="Übernehmen" onClick={() => onAccept(item)}><span className="wp-hide-sm">Übernehmen</span><span className="wp-show-sm" aria-hidden="true">✓</span></button>
          <button type="button" className="wp-mini wp-mini-ghost" aria-label="Verwerfen" onClick={() => onDiscard(item)}>✕</button>
        </span>
      ) : <span className={statusCls}>{item.status}</span>}
    </div>
  )
}

function AddPostForm({ event, onDone }) {
  const [form, setForm] = useState({ date: event.event_date, format: 'Story', topic: `${event.title} – `, channel: 'jim_icg' })
  const [saving, setSaving] = useState(false)
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))
  const save = async () => {
    if (!form.topic.trim() || saving) return
    setSaving(true)
    const d = form.date ? fromKey(form.date) : null
    const { error } = await supabase.from('posts').insert({
      channel_id: form.channel, topic: form.topic.trim(), post_date: form.date || null,
      weekday: d ? WEEKDAYS[(d.getDay() + 6) % 7] : null, week: d ? `KW ${isoWeek(d)}` : null,
      month: deriveMonth(form.date, event.event_date.slice(0, 7)), format: form.format,
      status: 'Offen', responsible: 'Team', event_id: event.id,
    })
    setSaving(false)
    if (error) { alert('Fehler beim Speichern: ' + error.message); return }
    onDone()
  }
  return (
    <div className="ev-form">
      <label><span>Datum</span><input type="date" value={form.date} onChange={set('date')} /></label>
      <label><span>Kanal</span><select value={form.channel} onChange={set('channel')}>{IG.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}</select></label>
      <label><span>Format</span><select value={form.format} onChange={set('format')}>{['Story', 'Post', 'Reel', 'Carousel'].map(f => <option key={f}>{f}</option>)}</select></label>
      <label className="ev-form-wide"><span>Thema</span><input value={form.topic} onChange={set('topic')} /></label>
      <div className="ev-form-actions">
        <button type="button" className="wp-pill" onClick={() => onDone(false)}>Abbrechen</button>
        <button type="button" className="wp-btn-dark" onClick={save} disabled={saving}>{saving ? 'Speichert…' : 'Post anlegen'}</button>
      </div>
    </div>
  )
}

export default function Events() {
  const navigate = useNavigate()
  const location = useLocation()
  const [events, setEvents] = useState([])
  const [posts, setPosts] = useState([])
  const [todos, setTodos] = useState([])
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(null)
  const [showPast, setShowPast] = useState(false)
  const focusId = location.state?.eventId

  // Neu laden über dasselbe Ereignis, das auch QuickAdd auslöst
  const load = () => window.dispatchEvent(new Event('jim:refresh'))
  useEffect(() => {
    async function fetchAll() {
      const [ev, p, t] = await Promise.all([
        supabase.from('events').select('*').neq('status', 'verworfen').order('event_date'),
        supabase.from('posts').select('*').not('event_id', 'is', null),
        supabase.from('todos').select('*').not('event_id', 'is', null),
      ])
      setEvents(ev.data || []); setPosts(p.data || []); setTodos(t.data || [])
      setLoading(false)
    }
    fetchAll()
    window.addEventListener('jim:refresh', fetchAll)
    return () => window.removeEventListener('jim:refresh', fetchAll)
  }, [])
  useEffect(() => {
    if (!focusId || loading) return
    document.getElementById(`ev-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }, [focusId, loading])

  const now = new Date()
  const todayKey = toKey(now)
  const pastLimit = toKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3))

  const itemsFor = (ev) => [
    ...posts.filter(p => p.event_id === ev.id).map(p => ({
      key: `p-${p.id}`, type: 'post', id: p.id, date: p.post_date, title: p.topic,
      meta: [p.format, IG.find(c => c.id === p.channel_id)?.label || p.channel_id, p.responsible && p.responsible !== 'Team' ? p.responsible : null].filter(Boolean).join(' · '),
      proposal: p.status === 'Vorschlag', done: p.status === 'Gepostet', status: p.status, channel: p.channel_id,
    })),
    ...todos.filter(t => t.event_id === ev.id).map(t => ({
      key: `t-${t.id}`, type: 'todo', id: t.id, date: t.due_date, title: t.task,
      meta: ['To-Do', t.responsible && t.responsible !== 'Team' ? t.responsible : null].filter(Boolean).join(' · '),
      proposal: !!t.suggested, done: !!t.done, status: t.done ? 'Erledigt' : 'Offen',
    })),
  ].sort((a, b) => (a.date || '9').localeCompare(b.date || '9'))

  const accept = async (item, evId) => {
    if (item.type === 'post') await supabase.from('posts').update({ status: 'Offen' }).eq('id', item.id)
    else await supabase.from('todos').update({ suggested: false }).eq('id', item.id)
    await supabase.from('events').update({ status: 'bestätigt' }).eq('id', evId)
    load()
  }
  const discard = async (item) => {
    if (!window.confirm(`„${item.title}“ verwerfen?`)) return
    await supabase.from(item.type === 'post' ? 'posts' : 'todos').delete().eq('id', item.id)
    load()
  }
  const acceptAll = async (ev) => {
    const its = itemsFor(ev).filter(i => i.proposal)
    for (const i of its) {
      if (i.type === 'post') await supabase.from('posts').update({ status: 'Offen' }).eq('id', i.id)
      else await supabase.from('todos').update({ suggested: false }).eq('id', i.id)
    }
    await supabase.from('events').update({ status: 'bestätigt' }).eq('id', ev.id)
    load()
  }
  const open = (item) => {
    if (item.type === 'todo') navigate('/todos', { state: { openId: item.id } })
    else navigate(item.channel === 'youtube' ? '/youtube' : '/instagram', { state: { openId: item.id } })
  }

  if (loading) return <div className="empty-state"><div className="empty-icon">◈</div>Laden...</div>

  const upcoming = events.filter(e => (e.end_date || e.event_date) >= pastLimit)
  const past = events.filter(e => (e.end_date || e.event_date) < pastLimit).reverse()

  const card = (ev) => {
    const items = itemsFor(ev)
    const real = items.filter(i => !i.proposal)
    const done = real.filter(i => i.done).length
    const proposals = items.filter(i => i.proposal).length
    const cat = CATEGORY[ev.category] || { name: ev.category || 'Termin', color: '#8B6FDB' }
    const d = fromKey(ev.event_date)
    return (
      <section key={ev.id} id={`ev-${ev.id}`} className={`ev-card ${focusId === ev.id ? 'is-focus' : ''}`}>
        <div className="ev-head">
          <div className="wp-date"><span className="wp-date-day">{DAY_SHORT[d.getDay()]}</span><span className="wp-date-num">{d.getDate()}</span><span className="ev-month">{MONTHS[d.getMonth()]}</span></div>
          <span className="ev-bar" style={{ background: cat.color }} />
          <div className="ev-head-main">
            <h2>{ev.title}</h2>
            <div className="ev-sub">{cat.name} · {relative(ev.event_date, todayKey)}{ev.end_date && ev.end_date !== ev.event_date ? ` · bis ${shortDate(ev.end_date)}` : ''}{ev.note ? ` · ${ev.note}` : ''}</div>
          </div>
          <div className="ev-progress">
            {real.length > 0 && <><b>{done}/{real.length}</b><span>erledigt</span><i><em style={{ width: `${(done / real.length) * 100}%` }} /></i></>}
            {real.length === 0 && proposals === 0 && <span className="ev-st">Noch nichts geplant</span>}
          </div>
        </div>
        {items.length > 0 && <div className="ev-items">{items.map(i => <ItemRow key={i.key} item={i} onAccept={(it) => accept(it, ev.id)} onDiscard={discard} onOpen={open} />)}</div>}
        {adding === ev.id
          ? <AddPostForm event={ev} onDone={(saved) => { setAdding(null); if (saved !== false) load() }} />
          : (
            <div className="ev-actions">
              {proposals > 0 && <button type="button" className="wp-btn-dark" onClick={() => acceptAll(ev)}>{proposals} {proposals === 1 ? 'Vorschlag' : 'Vorschläge'} übernehmen</button>}
              <button type="button" className="wp-pill" onClick={() => setAdding(ev.id)}>+ Post zu diesem Termin</button>
            </div>
          )}
      </section>
    )
  }

  return (
    <div className="wp">
      <div className="ev-intro">
        <span>Termine aus dem <a href={PLANNER_URL} target="_blank" rel="noreferrer">Gemeindejahr-Planer</a>. Neue Termine und Vorschläge kommen automatisch, Änderungen im Planer werden übernommen.</span>
      </div>
      {upcoming.length === 0 && <div className="wp-empty">Noch keine kommenden Termine aus dem Jahresplan. Sie werden sonntags automatisch übernommen, ca. 3 Wochen vor dem Termin.</div>}
      {upcoming.map(card)}
      {past.length > 0 && (
        <div className="wp-drawer">
          <button type="button" className="wp-drawer-head" aria-expanded={showPast} onClick={() => setShowPast(s => !s)}>
            <span>Vergangene Termine · <b>{past.length}</b></span><span className="wp-muted">{showPast ? 'Zuklappen' : 'Anzeigen ›'}</span>
          </button>
          {showPast && past.map(card)}
        </div>
      )}
    </div>
  )
}
