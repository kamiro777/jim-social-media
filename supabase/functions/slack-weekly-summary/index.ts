// Wöchentliche Slack-Übersicht für das JIM Social-Media-Team.
// Wird montags 8:00 (Europe/Berlin) per pg_cron aufgerufen und postet die
// Einträge der laufenden Woche in #social-media-content-creation.
// Verantwortliche werden per Slack-Mention markiert.
//
// Aufruf (POST, JSON):
//   { "mode": "cron" }    – postet nur, wenn es in Berlin Montag 8 Uhr ist
//   { "mode": "send" }    – postet sofort
//   { "mode": "preview" } – gibt die Nachricht nur zurück, ohne zu posten
// Header "x-summary-key" muss dem Wert in public.app_secrets (summary_key, nur für den Service-Role-Schlüssel lesbar) entsprechen.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const APP_URL = 'https://jim-social-media.vercel.app'
const TZ = 'Europe/Berlin'

// Namen aus der App → Slack-User-IDs
const SLACK_IDS: Record<string, string> = {
  'Karlo': 'U02KVLVJY6N',
  'Bryan': 'U08TKHQJ9J5',
  'Arella': 'U07PJFKRWJH',
  'Kati': 'U02MALY6X36',
  'Yola': 'U04J03GT0BU',
  'Joshua Jantz': 'U07ECN8VBPG',
  'Josua Ua': 'U02MPV3URU2',
}

const CHANNEL_LABEL: Record<string, string> = {
  jim_icg: '@jim_icg', ketawa: '@JIM Ketawa', worship: 'JIM Worship', youtube: 'YouTube', podcast: 'Podcast',
}
const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const PLACEHOLDER_TOPIC = /^\s*(tbd|tba|offen|noch offen|\?+|-+)?\s*$/i

function berlinParts(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23', weekday: 'short',
    }).formatToParts(date).map(p => [p.type, p.value]),
  )
  return { y: +parts.year, m: +parts.month, d: +parts.day, hour: +parts.hour, weekday: parts.weekday as string }
}
// Reine Kalendertage als UTC-Datum, damit Rechnen ohne Zeitzonen-Effekte klappt
const day = (y: number, m: number, d: number) => new Date(Date.UTC(y, m - 1, d))
const addDays = (dt: Date, n: number) => new Date(dt.getTime() + n * 86400000)
const keyOf = (dt: Date) => dt.toISOString().slice(0, 10)
const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return day(y, m, d) }
const weekdayIdx = (dt: Date) => (dt.getUTCDay() + 6) % 7
const label = (dt: Date) => `${DAY_NAMES[weekdayIdx(dt)]}, ${MONTHS[dt.getUTCMonth()]} ${dt.getUTCDate()}`
function isoWeek(dt: Date) {
  const t = new Date(dt.getTime())
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7))
  const yearStart = Date.UTC(t.getUTCFullYear(), 0, 1)
  return Math.ceil(((t.getTime() - yearStart) / 86400000 + 1) / 7)
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function who(responsible: string | null) {
  if (!responsible || responsible === 'Team') return { text: '_not assigned_', assigned: false }
  if (responsible === 'Alle') return { text: 'everyone', assigned: true }
  const id = SLACK_IDS[responsible]
  return { text: id ? `<@${id}>` : esc(responsible), assigned: true }
}

type Item = { date: string; title: string; meta: string; responsible: string | null; missing: boolean; icon: string }

export async function buildMessage(supabase: ReturnType<typeof createClient>) {
  const now = berlinParts()
  const today = day(now.y, now.m, now.d)
  // Laufende Woche (Mo–So); sonntags schon die kommende Woche, wie in der App
  const start = weekdayIdx(today) === 6 ? addDays(today, 1) : addDays(today, -weekdayIdx(today))
  const end = addDays(start, 6)
  const startKey = keyOf(start), endKey = keyOf(end), todayKey = keyOf(today)

  const [p, t, e, ev] = await Promise.all([
    supabase.from('posts').select('*').neq('status', 'Gepostet'),
    supabase.from('todos').select('*').eq('done', false),
    supabase.from('podcast_episodes').select('*').neq('status', 'Gepostet'),
    supabase.from('events').select('*').neq('status', 'verworfen'),
  ])
  if (p.error || t.error || e.error || ev.error) throw new Error(JSON.stringify(p.error || t.error || e.error || ev.error))

  // Vorschläge aus dem Jahresplan erscheinen erst, wenn sie im Dashboard übernommen wurden
  const proposals = (p.data ?? []).filter(x => x.status === 'Vorschlag').length + (t.data ?? []).filter(x => x.suggested).length
  const weekEvents = (ev.data ?? []).filter(x => x.event_date <= endKey && (x.end_date || x.event_date) >= startKey)
    .sort((a, b) => a.event_date.localeCompare(b.event_date))

  const items: Item[] = []
  let overdue = 0
  for (const post of (p.data ?? []).filter(x => x.status !== 'Vorschlag')) {
    if (!post.post_date) continue
    if (post.post_date < todayKey && post.post_date < startKey) { overdue++; continue }
    if (post.post_date < startKey || post.post_date > endKey) continue
    const missing = PLACEHOLDER_TOPIC.test(post.topic || '')
    items.push({
      date: post.post_date, title: missing ? '*Topic missing*' : esc(post.topic),
      meta: [post.format, CHANNEL_LABEL[post.channel_id] || post.channel_id].filter(Boolean).join(' · '),
      responsible: post.responsible, missing, icon: '•',
    })
  }
  for (const todo of (t.data ?? []).filter(x => !x.suggested)) {
    if (!todo.due_date) continue
    if (todo.due_date < todayKey && todo.due_date < startKey) { overdue++; continue }
    if (todo.due_date < startKey || todo.due_date > endKey) continue
    items.push({ date: todo.due_date, title: esc(todo.task), meta: 'To-Do', responsible: todo.responsible, missing: false, icon: '☑️' })
  }
  for (const ep of e.data ?? []) {
    const d = ep.publish_date
    if (!d || d < startKey || d > endKey) continue
    items.push({ date: d, title: esc(`Ep ${ep.episode_number ?? '—'} · ${ep.guest}`), meta: 'Podcast release', responsible: ep.responsible, missing: false, icon: '🎙' })
  }
  items.sort((a, b) => a.date.localeCompare(b.date))

  const lines: string[] = []
  lines.push(`*📅 Social Media · Week ${isoWeek(start)} (${MONTHS[start.getUTCMonth()]} ${start.getUTCDate()} – ${MONTHS[end.getUTCMonth()]} ${end.getUTCDate()})*`)

  if (weekEvents.length) {
    lines.push(`🗓 *Church events:* ${weekEvents.map(x => `${esc(x.title)} (${label(fromKey(x.event_date))})`).join(' · ')}`)
  }

  if (items.length === 0) {
    lines.push('', 'Nothing planned for this week yet.')
  } else {
    let current = ''
    for (const it of items) {
      if (it.date !== current) {
        current = it.date
        lines.push('', `*${label(fromKey(it.date))}*`)
      }
      lines.push(`${it.icon} ${it.title} — ${esc(it.meta)} · ${who(it.responsible).text}`)
    }
  }

  const counts: Record<string, number> = {}
  for (const it of items) {
    const w = who(it.responsible)
    if (w.assigned && it.responsible !== 'Alle') counts[w.text] = (counts[w.text] || 0) + 1
  }
  const missing = items.filter(i => i.missing)
  const unassigned = items.filter(i => !who(i.responsible).assigned)

  const notes: string[] = []
  if (Object.keys(counts).length) notes.push(`👥 *This week:* ${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(' · ')}`)
  if (missing.length) notes.push(`✏️ *Topic still missing:* ${missing.map(i => label(fromKey(i.date))).join(', ')}`)
  if (unassigned.length) notes.push(`🙋 *Not assigned yet:* ${unassigned.length} ${unassigned.length === 1 ? 'entry' : 'entries'} – who takes them?`)
  if (proposals) notes.push(`✨ *From the church calendar:* ${proposals} ${proposals === 1 ? 'suggestion is' : 'suggestions are'} waiting in the app – please review`)
  if (overdue) notes.push(`⏰ *Overdue:* ${overdue} older ${overdue === 1 ? 'entry is' : 'entries are'} still open`)
  if (notes.length) lines.push('', ...notes)
  lines.push('', `<${APP_URL}|Open the plan →>`)

  return { text: lines.join('\n'), week: isoWeek(start), items: items.length, berlin: now }
}

Deno.serve(async (req) => {
  try {
    const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

    const { data: secret } = await supabase.from('app_secrets').select('value').eq('name', 'summary_key').single()
    if (!secret?.value || req.headers.get('x-summary-key') !== secret.value) {
      return new Response(JSON.stringify({ ok: false, error: 'unauthorized' }), { status: 401 })
    }

    const body = await req.json().catch(() => ({}))
    const mode = body.mode || 'cron'
    const now = berlinParts()
    if (mode === 'cron' && !(now.weekday === 'Mon' && now.hour === 8)) {
      return new Response(JSON.stringify({ ok: true, skipped: 'not Monday 8:00 in Berlin', berlin: now }))
    }

    const msg = await buildMessage(supabase)
    if (mode === 'preview') return new Response(JSON.stringify({ ok: true, ...msg }))

    const webhook = Deno.env.get('SLACK_WEBHOOK_URL')
    if (!webhook) throw new Error('SLACK_WEBHOOK_URL is not set')
    const res = await fetch(webhook, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: msg.text, unfurl_links: false }),
    })
    if (!res.ok) throw new Error(`Slack error ${res.status}: ${await res.text()}`)
    return new Response(JSON.stringify({ ok: true, posted: true, week: msg.week, items: msg.items }))
  } catch (err) {
    return new Response(JSON.stringify({ ok: false, error: String(err?.message || err) }), { status: 500 })
  }
})
