import { useState, useEffect, useRef, useCallback, useMemo, type MouseEvent as ReactMouseEvent } from 'react'

type ViewMode = 'month' | 'week' | 'day' | 'agenda'
type RecurrenceFreq = 'daily' | 'weekly' | 'monthly' | 'yearly' | null

interface Recurrence {
  freq: RecurrenceFreq
  interval: number
  until: string | null
}

interface AgendaEvent {
  id: string
  title: string
  description: string
  start: string
  end: string
  allDay: boolean
  location: string
  category: string
  recurrence: Recurrence
  reminders: number[]
  createdAt: string
  updatedAt: string
}

interface Category {
  id: string
  name: string
  color: string
}

interface Settings {
  confirmDelete: boolean
  defaultView: ViewMode
  weekStartsOn: 0 | 1
  workingHours: { start: number; end: number }
}

interface AgendaState {
  events: AgendaEvent[]
  categories: Category[]
  settings: Settings
}

interface Toast {
  id: number
  message: string
  type: 'success' | 'error'
}

const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-work', name: 'Travail', color: '#b8c164' },
  { id: 'cat-personal', name: 'Personnel', color: '#7ba7bc' },
  { id: 'cat-health', name: 'Santé', color: '#c98668' },
  { id: 'cat-social', name: 'Social', color: '#a89bc4' },
]

const DEFAULT_SETTINGS: Settings = {
  confirmDelete: true,
  defaultView: 'month',
  weekStartsOn: 1,
  workingHours: { start: 9, end: 18 },
}

const REMINDER_OPTIONS = [
  { value: 5, label: '5 min' },
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 60, label: '1 h' },
  { value: 1_440, label: '1 jour' },
]

const DOW_FR = ['Dim', 'Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam']
const DOW_FULL_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
const MONTHS_FR = [
  'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
  'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre',
]
const MONTHS_SHORT_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function toISODateTime(d: Date): string {
  return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:00`
}

function fromISODate(s: string): Date {
  return new Date(s)
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}

function isToday(d: Date): boolean {
  return isSameDay(d, new Date())
}

function startOfWeek(d: Date, weekStartsOn: 0 | 1): Date {
  const result = new Date(d)
  result.setHours(0, 0, 0, 0)
  const dow = result.getDay()
  const diff = (dow - weekStartsOn + 7) % 7
  result.setDate(result.getDate() - diff)
  return result
}

function addDays(d: Date, n: number): Date {
  const result = new Date(d)
  result.setDate(result.getDate() + n)
  return result
}

function addMonths(d: Date, n: number): Date {
  const result = new Date(d)
  result.setMonth(result.getMonth() + n)
  return result
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

function formatTime(d: Date): string {
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function formatDateFr(d: Date): string {
  return `${DOW_FULL_FR[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]} ${d.getFullYear()}`
}

function formatDateShort(d: Date): string {
  return `${d.getDate()} ${MONTHS_SHORT_FR[d.getMonth()]}`
}

function formatDuration(start: Date, end: Date): string {
  const mins = Math.round((end.getTime() - start.getTime()) / 60_000)
  if (mins <= 0) return ''
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m === 0 ? `${h} h` : `${h} h ${pad(m)}`
}

function expandRecurringEvent(event: AgendaEvent, rangeStart: Date, rangeEnd: Date): AgendaEvent[] {
  if (!event.recurrence.freq) return [event]

  const result: AgendaEvent[] = []
  const eventStart = fromISODate(event.start)
  const eventEnd = fromISODate(event.end)
  const duration = eventEnd.getTime() - eventStart.getTime()
  const until = event.recurrence.until ? fromISODate(event.recurrence.until) : null
  const interval = event.recurrence.interval || 1

  let current = new Date(eventStart)
  let count = 0
  const maxCount = 3_650

  while (current <= rangeEnd && count < maxCount) {
    if (until && current > until) break
    if (current >= rangeStart) {
      result.push({
        ...event,
        id: `${event.id}-occ-${count}`,
        start: toISODateTime(current),
        end: toISODateTime(new Date(current.getTime() + duration)),
      })
    }
    count++
    switch (event.recurrence.freq) {
      case 'daily':
        current = addDays(current, interval)
        break
      case 'weekly':
        current = addDays(current, 7 * interval)
        break
      case 'monthly': {
        const next = addMonths(current, interval)
        if (next.getDate() !== current.getDate()) {
          current = new Date(next.getFullYear(), next.getMonth() + 1, 0, next.getHours(), next.getMinutes())
        } else {
          current = next
        }
        break
      }
      case 'yearly':
        current = new Date(current.getFullYear() + interval, current.getMonth(), current.getDate(), current.getHours(), current.getMinutes())
        break
    }
  }
  return result
}

function getEventsInRange(events: AgendaEvent[], rangeStart: Date, rangeEnd: Date): AgendaEvent[] {
  const result: AgendaEvent[] = []
  for (const event of events) {
    if (event.recurrence.freq) {
      result.push(...expandRecurringEvent(event, rangeStart, rangeEnd))
    } else {
      const start = fromISODate(event.start)
      const end = fromISODate(event.end)
      if (start <= rangeEnd && end >= rangeStart) {
        result.push(event)
      }
    }
  }
  return result.sort((a, b) => a.start.localeCompare(b.start))
}

function findConflicts(events: AgendaEvent[], targetId?: string): Map<string, string[]> {
  const conflicts = new Map<string, string[]>()
  const sorted = [...events].sort((a, b) => a.start.localeCompare(b.start))
  for (let i = 0; i < sorted.length; i++) {
    for (let j = i + 1; j < sorted.length; j++) {
      const a = sorted[i]
      const b = sorted[j]
      if (a.id === targetId || b.id === targetId) continue
      if (a.allDay && b.allDay) {
        if (isSameDay(fromISODate(a.start), fromISODate(b.start))) {
          addConflict(conflicts, a.id, b.id)
          addConflict(conflicts, b.id, a.id)
        }
        continue
      }
      const aStart = fromISODate(a.start).getTime()
      const aEnd = fromISODate(a.end).getTime()
      const bStart = fromISODate(b.start).getTime()
      const bEnd = fromISODate(b.end).getTime()
      if (aStart < bEnd && bStart < aEnd) {
        addConflict(conflicts, a.id, b.id)
        addConflict(conflicts, b.id, a.id)
      }
    }
  }
  return conflicts
}

function addConflict(map: Map<string, string[]>, key: string, value: string): void {
  const list = map.get(key) ?? []
  if (!list.includes(value)) list.push(value)
  map.set(key, list)
}

function generateICS(events: AgendaEvent[]): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Agenda//FR']
  for (const event of events) {
    lines.push('BEGIN:VEVENT')
    lines.push(`UID:${event.id}@agenda`)
    lines.push(`DTSTAMP:${toISODateTime(new Date())}`)
    if (event.allDay) {
      lines.push(`DTSTART;VALUE=DATE=${toISODate(fromISODate(event.start))}`)
      lines.push(`DTEND;VALUE=DATE=${toISODate(fromISODate(event.end))}`)
    } else {
      lines.push(`DTSTART:${toISODateTime(fromISODate(event.start))}`)
      lines.push(`DTEND:${toISODateTime(fromISODate(event.end))}`)
    }
    lines.push(`SUMMARY:${event.title}`)
    if (event.description) lines.push(`DESCRIPTION:${event.description}`)
    if (event.location) lines.push(`LOCATION:${event.location}`)
    if (event.recurrence.freq) {
      const freqMap: Record<string, string> = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' }
      let rrule = `RRULE:FREQ=${freqMap[event.recurrence.freq]}`
      if (event.recurrence.interval > 1) rrule += `;INTERVAL=${event.recurrence.interval}`
      if (event.recurrence.until) rrule += `;UNTIL=${toISODate(fromISODate(event.recurrence.until))}`
      lines.push(rrule)
    }
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

function downloadICS(events: AgendaEvent[]): void {
  const ics = generateICS(events)
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'agenda.ics'
  a.click()
  URL.revokeObjectURL(url)
}

function generateId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function createDefaultState(): AgendaState {
  return {
    events: [],
    categories: DEFAULT_CATEGORIES,
    settings: DEFAULT_SETTINGS,
  }
}

function ToastContainer({ toasts }: { toasts: Toast[] }) {
  return (
    <div className="toast-container">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.type}`}>
          {t.message}
        </div>
      ))}
    </div>
  )
}

function MiniCalendar({
  selectedDate,
  events,
  categories,
  onSelect,
}: {
  selectedDate: Date
  events: AgendaEvent[]
  categories: Category[]
  onSelect: (d: Date) => void
}) {
  const [viewDate, setViewDate] = useState(new Date(selectedDate.getFullYear(), selectedDate.getMonth(), 1))
  const [fade, setFade] = useState(true)

  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const firstDay = new Date(year, month, 1)
  const startDow = (firstDay.getDay() - 1 + 7) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const daysInPrevMonth = new Date(year, month, 0).getDate()

  const cells: { date: Date; otherMonth: boolean }[] = []
  for (let i = startDow - 1; i >= 0; i--) {
    cells.push({ date: new Date(year, month - 1, daysInPrevMonth - i), otherMonth: true })
  }
  for (let i = 1; i <= daysInMonth; i++) {
    cells.push({ date: new Date(year, month, i), otherMonth: false })
  }
  const remaining = 42 - cells.length
  for (let i = 1; i <= remaining; i++) {
    cells.push({ date: new Date(year, month + 1, i), otherMonth: true })
  }

  const getCatColor = (catId: string): string => {
    return categories.find((c) => c.id === catId)?.color ?? '#8a8a84'
  }

  const eventDays = useMemo(() => {
    const map = new Map<string, string[]>()
    for (const e of events) {
      const key = toISODate(fromISODate(e.start))
      const colors = map.get(key) ?? []
      const color = getCatColor(e.category)
      if (!colors.includes(color)) colors.push(color)
      map.set(key, colors)
    }
    return map
  }, [events, categories])

  const navigateMonth = (dir: -1 | 1) => {
    setFade(false)
    setTimeout(() => {
      setViewDate(new Date(year, month + dir, 1))
      setFade(true)
    }, 150)
  }

  return (
    <div className="mini-cal glass">
      <div className="mini-cal header">
        <span className="mini-cal month-label">{MONTHS_FR[month]} {year}</span>
        <div className="mini-cal nav-btns">
          <button className="mini-cal nav-btn" onClick={() => navigateMonth(-1)} aria-label="Mois précédent">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button className="mini-cal nav-btn" onClick={() => navigateMonth(1)} aria-label="Mois suivant">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
      </div>
      <div className="mini-cal grid" style={{ opacity: fade ? 1 : 0, transform: fade ? 'translateY(0)' : 'translateY(4px)', transition: 'opacity 0.15s ease, transform 0.15s ease' }}>
        {DOW_FR.map((d) => (
          <div key={d} className="mini-cal dow">{d}</div>
        ))}
        {cells.map((cell, i) => {
          const today = isToday(cell.date)
          const selected = isSameDay(cell.date, selectedDate)
          const dayKey = toISODate(cell.date)
          const dots = eventDays.get(dayKey)
          return (
            <div
              key={i}
              className={`mini-cal day${cell.otherMonth ? ' other-month' : ''}${today ? ' today' : ''}${selected ? ' selected' : ''}`}
              onClick={() => onSelect(cell.date)}
            >
              <span className="mini-cal day-num">{cell.date.getDate()}</span>
              {dots && dots.length > 0 && (
                <span className="mini-cal dots">
                  {dots.slice(0, 3).map((color, di) => (
                    <span key={di} className="mini-cal dot" style={{ background: color }} />
                  ))}
                  {dots.length > 3 && <span className="mini-cal more">+{dots.length - 3}</span>}
                </span>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function MonthView({
  viewDate,
  events,
  categories,
  weekStartsOn,
  conflicts,
  onSelectEvent,
  onSelectDate,
}: {
  viewDate: Date
  events: AgendaEvent[]
  categories: Category[]
  weekStartsOn: 0 | 1
  conflicts: Map<string, string[]>
  onSelectEvent: (e: AgendaEvent) => void
  onSelectDate: (d: Date) => void
}) {
  const year = viewDate.getFullYear()
  const month = viewDate.getMonth()
  const firstDay = new Date(year, month, 1)
  const startDow = (firstDay.getDay() - weekStartsOn + 7) % 7
  const daysInMonth = new Date(year, month + 1, 0).getDate()
  const daysInPrevMonth = new Date(year, month, 0).getDate()

  const cells: { date: Date; otherMonth: boolean }[] = []
  for (let i = startDow - 1; i >= 0; i--) {
    cells.push({ date: new Date(year, month - 1, daysInPrevMonth - i), otherMonth: true })
  }
  for (let i = 1; i <= daysInMonth; i++) {
    cells.push({ date: new Date(year, month, i), otherMonth: false })
  }
  const remaining = 42 - cells.length
  for (let i = 1; i <= remaining; i++) {
    cells.push({ date: new Date(year, month + 1, i), otherMonth: true })
  }

  const weeks: { date: Date; otherMonth: boolean }[][] = []
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7))
  }

  const getCatColor = (catId: string): string => {
    return categories.find((c) => c.id === catId)?.color ?? '#8a8a84'
  }

  return (
    <div className="month-view">
      <div className="month-grid">
        <div className="month-dow-row">
          {Array.from({ length: 7 }, (_, i) => {
            const dow = (weekStartsOn + i) % 7
            return <div key={i} className="month-dow">{DOW_FR[dow]}</div>
          })}
        </div>
        {weeks.map((week, wi) => (
          <div key={wi} className="month-week-row">
            {week.map((cell, ci) => {
              const dayEvents = getEventsInRange(events, cell.date, addDays(cell.date, 1))
              const today = isToday(cell.date)
              return (
                <div
                  key={ci}
                  className={`month-cell${cell.otherMonth ? ' other-month' : ''}${today ? ' today' : ''}`}
                  onClick={() => onSelectDate(cell.date)}
                >
                  <div className="month-day-num">{cell.date.getDate()}</div>
                  {dayEvents.slice(0, 3).map((e) => {
                    const hasConflict = conflicts.has(e.id)
                    return (
                      <div
                        key={e.id}
                        className={`month-event-chip${e.allDay ? ' all-day' : ''}${hasConflict ? ' conflict' : ''}`}
                        style={{ borderLeftColor: getCatColor(e.category), background: `${getCatColor(e.category)}18` }}
                        onClick={(ev) => {
                          ev.stopPropagation()
                          onSelectEvent(e)
                        }}
                        title={hasConflict ? 'Conflit avec un autre événement' : undefined}
                      >
                        {e.allDay ? '' : `${formatTime(fromISODate(e.start))} `}{e.title}
                        {!e.allDay && (
                          <span className="chip-duration"> · {formatDuration(fromISODate(e.start), fromISODate(e.end))}</span>
                        )}
                      </div>
                    )
                  })}
                  {dayEvents.length > 3 && (
                    <div className="month-more">+{dayEvents.length - 3} autre(s)</div>
                  )}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

function WeekView({
  viewDate,
  events,
  categories,
  weekStartsOn,
  workingHours,
  conflicts,
  onCreateAt,
  onSelectEvent,
}: {
  viewDate: Date
  events: AgendaEvent[]
  categories: Category[]
  weekStartsOn: 0 | 1
  workingHours: { start: number; end: number }
  conflicts: Map<string, string[]>
  onCreateAt: (d: Date) => void
  onSelectEvent: (e: AgendaEvent) => void
}) {
  const weekStart = startOfWeek(viewDate, weekStartsOn)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const hours = Array.from({ length: 24 }, (_, i) => i)
  const startHour = Math.min(workingHours.start, 6)
  const endHour = Math.max(workingHours.end, 23)

  const getCatColor = (catId: string): string => {
    return categories.find((c) => c.id === catId)?.color ?? '#8a8a84'
  }

  const getEventsForDay = (day: Date): AgendaEvent[] => {
    return getEventsInRange(events, day, addDays(day, 1))
  }

  const handleSlotClick = (day: Date) => (e: ReactMouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const y = Math.min(Math.max(e.clientY - rect.top, 0), rect.height - 1)
    const totalMinutes = Math.min(Math.round((y / 48) * 60), 24 * 60 - 1)
    const date = new Date(day)
    date.setHours(Math.floor(totalMinutes / 60), totalMinutes % 60, 0, 0)
    onCreateAt(date)
  }

  const getEventPosition = (e: AgendaEvent): { top: number; height: number } => {
    const start = fromISODate(e.start)
    const end = fromISODate(e.end)
    const dayStart = new Date(start)
    dayStart.setHours(0, 0, 0, 0)
    const top = ((start.getTime() - dayStart.getTime()) / 3_600_000) * 48
    const height = Math.max(((end.getTime() - start.getTime()) / 3_600_000) * 48, 16)
    return { top, height }
  }

  return (
    <div className="week-view">
      <div className="week-header">
        <div />
        {days.map((day, i) => (
          <div key={i} className={`week-header-cell${isToday(day) ? ' today' : ''}`}>
            <div className="week-header-dow">{DOW_FR[day.getDay()]}</div>
            <div className="week-header-day">{day.getDate()}</div>
          </div>
        ))}
      </div>
      <div className="week-body">
        <div className="week-time-col">
          {hours.map((h) => (
            <div key={h} className="week-time-label">{pad(h)}:00</div>
          ))}
        </div>
        {days.map((day, di) => {
          const dayEvents = getEventsForDay(day)
          return (
            <div
              key={di}
              className={`week-day-col${isToday(day) ? ' today' : ''}`}
              onClick={handleSlotClick(day)}
            >
              {dayEvents.map((e) => {
                const { top, height } = getEventPosition(e)
                const hasConflict = conflicts.has(e.id)
                return (
                  <div
                    key={e.id}
                    className={`week-event${e.allDay ? ' all-day' : ''}${hasConflict ? ' conflict' : ''}`}
                    style={{
                      top: `${top}px`,
                      height: `${height}px`,
                      borderLeftColor: getCatColor(e.category),
                      background: `${getCatColor(e.category)}20`,
                    }}
                    onClick={(ev) => {
                      ev.stopPropagation()
                      onSelectEvent(e)
                    }}
                    title={hasConflict ? 'Conflit avec un autre événement' : undefined}
                  >
                    <div className="week-event-title">{e.title}</div>
                    {!e.allDay && (
                      <div className="week-event-time">
                        {formatTime(fromISODate(e.start))} – {formatTime(fromISODate(e.end))} · {formatDuration(fromISODate(e.start), fromISODate(e.end))}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )
        })}
      </div>
    </div>
  )
}

function DayView({
  viewDate,
  events,
  categories,
  conflicts,
  onCreateAt,
  onSelectEvent,
}: {
  viewDate: Date
  events: AgendaEvent[]
  categories: Category[]
  conflicts: Map<string, string[]>
  onCreateAt: (d: Date) => void
  onSelectEvent: (e: AgendaEvent) => void
}) {
  const hours = Array.from({ length: 24 }, (_, i) => i)
  const dayEvents = getEventsInRange(events, viewDate, addDays(viewDate, 1))

  const getCatColor = (catId: string): string => {
    return categories.find((c) => c.id === catId)?.color ?? '#8a8a84'
  }

  const getEventPosition = (e: AgendaEvent): { top: number; height: number } => {
    const start = fromISODate(e.start)
    const end = fromISODate(e.end)
    const dayStart = new Date(start)
    dayStart.setHours(0, 0, 0, 0)
    const top = ((start.getTime() - dayStart.getTime()) / 3_600_000) * 48
    const height = Math.max(((end.getTime() - start.getTime()) / 3_600_000) * 48, 20)
    return { top, height }
  }

  const handleSlotClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const y = Math.min(Math.max(e.clientY - rect.top, 0), rect.height - 1)
    const totalMinutes = Math.min(Math.round((y / 48) * 60), 24 * 60 - 1)
    const date = new Date(viewDate)
    date.setHours(Math.floor(totalMinutes / 60), totalMinutes % 60, 0, 0)
    onCreateAt(date)
  }

  return (
    <div className="day-view">
      <div className="day-header">
        <span className="day-header-date">{viewDate.getDate()} {MONTHS_FR[viewDate.getMonth()]}</span>
        <span className="day-header-dow">{DOW_FULL_FR[viewDate.getDay()]}</span>
      </div>
      <div className="day-body">
        <div className="day-time-col">
          {hours.map((h) => (
            <div key={h} className="day-time-label">{pad(h)}:00</div>
          ))}
        </div>
        <div className="day-grid" onClick={handleSlotClick}>
          {dayEvents.length === 0 && (
            <div className="empty-state">
              <span>Aucun événement ce jour-là</span>
              <span className="empty-state-hint">Cliquez sur un créneau pour ajouter un événement</span>
            </div>
          )}
          {dayEvents.map((e) => {
            const { top, height } = getEventPosition(e)
            const hasConflict = conflicts.has(e.id)
            return (
              <div
                key={e.id}
                className={`day-event${e.allDay ? ' all-day' : ''}${hasConflict ? ' conflict' : ''}`}
                style={{
                  top: `${top}px`,
                  height: `${height}px`,
                  borderLeftColor: getCatColor(e.category),
                  background: `${getCatColor(e.category)}20`,
                }}
                onClick={(ev) => {
                  ev.stopPropagation()
                  onSelectEvent(e)
                }}
                title={hasConflict ? 'Conflit avec un autre événement' : undefined}
              >
                <div className="day-event-title">{e.title}</div>
                {!e.allDay && (
                  <div className="day-event-time">
                    {formatTime(fromISODate(e.start))} – {formatTime(fromISODate(e.end))} · {formatDuration(fromISODate(e.start), fromISODate(e.end))}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function AgendaView({
  viewDate,
  events,
  categories,
  onSelectEvent,
}: {
  viewDate: Date
  events: AgendaEvent[]
  categories: Category[]
  onSelectEvent: (e: AgendaEvent) => void
}) {
  const rangeStart = new Date(viewDate)
  rangeStart.setHours(0, 0, 0, 0)
  const rangeEnd = addDays(rangeStart, 30)
  const rangeEvents = getEventsInRange(events, rangeStart, rangeEnd)

  const getCatColor = (catId: string): string => {
    return categories.find((c) => c.id === catId)?.color ?? '#8a8a84'
  }

  const grouped = new Map<string, AgendaEvent[]>()
  for (const e of rangeEvents) {
    const key = toISODate(fromISODate(e.start))
    const list = grouped.get(key) ?? []
    list.push(e)
    grouped.set(key, list)
  }

  if (grouped.size === 0) {
    return (
      <div className="agenda-view">
        <div className="agenda-empty">Aucun événement à venir</div>
      </div>
    )
  }

  return (
    <div className="agenda-view">
      {Array.from(grouped.entries()).map(([dateKey, dayEvents]) => {
        const date = fromISODate(dateKey)
        const today = isToday(date)
        return (
          <div key={dateKey} className="agenda-day-group">
            <div className={`agenda-day-header${today ? ' today' : ''}`}>
              <span className="agenda-day-date">{date.getDate()} {MONTHS_SHORT_FR[date.getMonth()]}</span>
              <span className="agenda-day-dow">{DOW_FULL_FR[date.getDay()]}</span>
            </div>
            {dayEvents.map((e) => (
              <div key={e.id} className="agenda-event-item" onClick={() => onSelectEvent(e)}>
                <div className={`agenda-event-time${e.allDay ? ' all-day' : ''}`}>
                  {e.allDay ? 'Jour' : formatTime(fromISODate(e.start))}
                </div>
                <div className="agenda-event-body">
                  <div className="agenda-event-title" style={{ color: getCatColor(e.category) }}>
                    {e.title}
                  </div>
                  <div className="agenda-event-meta">
                    {!e.allDay && `${formatTime(fromISODate(e.start))} – ${formatTime(fromISODate(e.end))}`}
                    {e.location && ` · ${e.location}`}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}

function EventForm({
  event,
  events,
  categories,
  onSave,
  onCancel,
}: {
  event: Partial<AgendaEvent>
  events: AgendaEvent[]
  categories: Category[]
  onSave: (e: Partial<AgendaEvent>) => void
  onCancel: () => void
}) {
  const [title, setTitle] = useState(event.title ?? '')
  const [description, setDescription] = useState(event.description ?? '')
  const [date, setDate] = useState(event.start ? toISODate(fromISODate(event.start)) : toISODate(new Date()))
  const [startTime, setStartTime] = useState(event.start && !event.allDay ? formatTime(fromISODate(event.start)) : '09:00')
  const [endTime, setEndTime] = useState(event.end && !event.allDay ? formatTime(fromISODate(event.end)) : '10:00')
  const [allDay, setAllDay] = useState(event.allDay ?? false)
  const [location, setLocation] = useState(event.location ?? '')
  const [category, setCategory] = useState(event.category ?? categories[0]?.id ?? '')
  const [freq, setFreq] = useState<RecurrenceFreq>(event.recurrence?.freq ?? null)
  const [interval, setInterval] = useState(event.recurrence?.interval ?? 1)
  const [until, setUntil] = useState(event.recurrence?.until ?? '')
  const [reminders, setReminders] = useState<number[]>(event.reminders ?? [])
  const [saving, setSaving] = useState(false)

  const toggleReminder = (val: number) => {
    setReminders((prev) => (prev.includes(val) ? prev.filter((r) => r !== val) : [...prev, val]))
  }

  const overlapping = useMemo(() => {
    const s = allDay ? `${date}T00:00:00` : `${date}T${startTime}:00`
    const e = allDay ? `${date}T23:59:00` : `${date}T${endTime}:00`
    const sT = fromISODate(s).getTime()
    const eT = fromISODate(e).getTime()
    return events
      .filter((ev) => {
        if (ev.id === event.id) return false
        const es = fromISODate(ev.start).getTime()
        const ee = fromISODate(ev.end).getTime()
        return sT < ee && es < eT
      })
      .map((ev) => ev.title)
  }, [date, startTime, endTime, allDay, events, event.id])

  const handleSubmit = () => {
    if (!title.trim()) return
    setSaving(true)
    setTimeout(() => {
      const start = allDay ? `${date}T00:00:00` : `${date}T${startTime}:00`
      const end = allDay ? `${date}T23:59:00` : `${date}T${endTime}:00`
      onSave({
        ...event,
        title: title.trim(),
        description,
        start,
        end,
        allDay,
        location,
        category,
        recurrence: { freq, interval, until: until || null },
        reminders,
      })
    }, 300)
  }

  return (
    <div className="panel">
      <div className="panel-section">
        <div className="form-group">
          <label className="form-label">Titre</label>
          <input className="form-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Titre de l'événement" autoFocus />
        </div>
      </div>
      <div className="panel-section">
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Date</label>
            <input type="date" className="form-input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          {!allDay && (
            <>
              <div className="form-group">
                <label className="form-label">Début</label>
                <input type="time" className="form-input" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
              </div>
              <div className="form-group">
                <label className="form-label">Fin</label>
                <input type="time" className="form-input" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
              </div>
            </>
          )}
        </div>
        <label className="form-check">
          <input type="checkbox" checked={allDay} onChange={(e) => setAllDay(e.target.checked)} />
          <span>Toute la journée</span>
        </label>
      </div>
      <div className="panel-section">
        <div className="form-group">
          <label className="form-label">Lieu</label>
          <input className="form-input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Lieu (optionnel)" />
        </div>
      </div>
      <div className="panel-section">
        <div className="form-group">
          <label className="form-label">Catégorie</label>
          <select className="form-input" value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>
      <div className="panel-section">
        <div className="form-group">
          <label className="form-label">Description</label>
          <textarea className="form-input" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Description (optionnel)" />
        </div>
      </div>
      <div className="panel-section">
        <div className="form-group">
          <label className="form-label">Récurrence</label>
          <select className="form-input" value={freq ?? ''} onChange={(e) => setFreq((e.target.value || null) as RecurrenceFreq)}>
            <option value="">Aucune</option>
            <option value="daily">Quotidienne</option>
            <option value="weekly">Hebdomadaire</option>
            <option value="monthly">Mensuelle</option>
            <option value="yearly">Annuelle</option>
          </select>
        </div>
        {freq && (
          <div className="form-row">
            <div className="form-group">
              <label className="form-label">Intervalle</label>
              <input type="number" className="form-input" min={1} value={interval} onChange={(e) => setInterval(Math.max(1, parseInt(e.target.value) || 1))} />
            </div>
            <div className="form-group">
              <label className="form-label">Jusqu'au</label>
              <input type="date" className="form-input" value={until} onChange={(e) => setUntil(e.target.value)} />
            </div>
          </div>
        )}
      </div>
      <div className="panel-section">
        <div className="form-group">
          <label className="form-label">Rappels</label>
          <div className="form-reminders">
            {REMINDER_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                className={`form-reminder-chip${reminders.includes(opt.value) ? ' active' : ''}`}
                onClick={() => toggleReminder(opt.value)}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>
      {overlapping.length > 0 && (
        <div className="conflict-warning">
          <div className="conflict-warning-title">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            Conflit détecté
          </div>
          {overlapping.map((t) => (
            <div key={t} className="conflict-warning-item">Chevauche « {t} »</div>
          ))}
        </div>
      )}
      <div className="panel-btn-row">
        <button className="panel-btn ghost" onClick={onCancel}>Annuler</button>
        <button className="panel-btn primary" onClick={handleSubmit} disabled={saving}>
          {saving ? 'Enregistrement…' : 'Enregistrer'}
        </button>
      </div>
    </div>
  )
}

function EventDetail({
  event,
  categories,
  conflicts,
  onUpdate,
  onEdit,
  onDelete,
  onClose,
}: {
  event: AgendaEvent
  categories: Category[]
  conflicts: string[]
  onUpdate: (updates: Partial<AgendaEvent>) => void
  onEdit: () => void
  onDelete: () => void
  onClose: () => void
}) {
  const cat = categories.find((c) => c.id === event.category)
  const start = fromISODate(event.start)
  const end = fromISODate(event.end)

  const [editingTitle, setEditingTitle] = useState(false)
  const [titleValue, setTitleValue] = useState(event.title)
  const [editingLocation, setEditingLocation] = useState(false)
  const [locationValue, setLocationValue] = useState(event.location)
  const [editingDescription, setEditingDescription] = useState(false)
  const [descriptionValue, setDescriptionValue] = useState(event.description)
  const [editingDate, setEditingDate] = useState(false)
  const [dateValue, setDateValue] = useState(toISODate(start))
  const [editingTime, setEditingTime] = useState(false)
  const [startTimeValue, setStartTimeValue] = useState(formatTime(start))
  const [endTimeValue, setEndTimeValue] = useState(formatTime(end))

  const freqLabels: Record<string, string> = {
    daily: 'Quotidienne',
    weekly: 'Hebdomadaire',
    monthly: 'Mensuelle',
    yearly: 'Annuelle',
  }

  const saveTitle = () => {
    if (titleValue.trim() && titleValue.trim() !== event.title) {
      onUpdate({ title: titleValue.trim() })
    }
    setEditingTitle(false)
  }

  const saveLocation = () => {
    if (locationValue !== event.location) {
      onUpdate({ location: locationValue })
    }
    setEditingLocation(false)
  }

  const saveDescription = () => {
    if (descriptionValue !== event.description) {
      onUpdate({ description: descriptionValue })
    }
    setEditingDescription(false)
  }

  const saveDate = () => {
    if (dateValue && dateValue !== toISODate(start)) {
      const newStart = fromISODate(`${dateValue}T${event.allDay ? '00:00' : formatTime(start)}:00`)
      const newEnd = fromISODate(`${dateValue}T${event.allDay ? '23:59' : formatTime(end)}:00`)
      onUpdate({ start: toISODateTime(newStart), end: toISODateTime(newEnd) })
    }
    setEditingDate(false)
  }

  const saveTime = () => {
    if (!event.allDay) {
      const newStart = fromISODate(`${toISODate(start)}T${startTimeValue}:00`)
      const newEnd = fromISODate(`${toISODate(start)}T${endTimeValue}:00`)
      onUpdate({ start: toISODateTime(newStart), end: toISODateTime(newEnd) })
    }
    setEditingTime(false)
  }

  return (
    <div className="panel glass-panel">
      <div className="detail-header">
        <div className="detail-title-row">
          {editingTitle ? (
            <div className="inline-edit">
              <input
                className="form-input"
                value={titleValue}
                onChange={(e) => setTitleValue(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') saveTitle(); if (e.key === 'Escape') setEditingTitle(false) }}
                autoFocus
              />
              <div className="inline-edit-actions">
                <button className="inline-save" onClick={saveTitle}>✓</button>
                <button className="inline-cancel" onClick={() => setEditingTitle(false)}>×</button>
              </div>
            </div>
          ) : (
            <h2 className="detail-title shimmer-text" onClick={() => { setTitleValue(event.title); setEditingTitle(true) }} title="Cliquer pour modifier">
              {event.title}
            </h2>
          )}
          <button className="detail-close" onClick={onClose} aria-label="Fermer">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        {cat && (
          <div className="detail-category">
            <span className="cat-dot" style={{ background: cat.color }} />
            <span style={{ color: cat.color }}>{cat.name}</span>
          </div>
        )}
      </div>

      <div className="detail-section">
        <div className="detail-section-label">Date</div>
        <div className="detail-rows">
          {editingDate ? (
            <div className="inline-edit">
              <input type="date" className="form-input" value={dateValue} onChange={(e) => setDateValue(e.target.value)} autoFocus />
              <div className="inline-edit-actions">
                <button className="inline-save" onClick={saveDate}>✓</button>
                <button className="inline-cancel" onClick={() => setEditingDate(false)}>×</button>
              </div>
            </div>
          ) : (
            <div className="detail-row editable" onClick={() => { setDateValue(toISODate(start)); setEditingDate(true) }}>
              <svg className="detail-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
              <span>{formatDateFr(start)}</span>
            </div>
          )}
          {!event.allDay && (
            <>
              {editingTime ? (
                <div className="inline-edit">
                  <div className="form-row">
                    <input type="time" className="form-input" value={startTimeValue} onChange={(e) => setStartTimeValue(e.target.value)} autoFocus />
                    <input type="time" className="form-input" value={endTimeValue} onChange={(e) => setEndTimeValue(e.target.value)} />
                  </div>
                  <div className="inline-edit-actions">
                    <button className="inline-save" onClick={saveTime}>✓</button>
                    <button className="inline-cancel" onClick={() => setEditingTime(false)}>×</button>
                  </div>
                </div>
              ) : (
                <div className="detail-row editable" onClick={() => { setStartTimeValue(formatTime(start)); setEndTimeValue(formatTime(end)); setEditingTime(true) }}>
                  <svg className="detail-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                  <span>{formatTime(start)} – {formatTime(end)}</span>
                </div>
              )}
            </>
          )}
          {event.allDay && (
            <div className="detail-row">
              <svg className="detail-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
              <span>Toute la journée</span>
            </div>
          )}
        </div>
      </div>

      <div className="detail-section">
        <div className="detail-section-label">Lieu</div>
        {editingLocation ? (
          <div className="inline-edit">
            <input
              className="form-input"
              value={locationValue}
              onChange={(e) => setLocationValue(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') saveLocation(); if (e.key === 'Escape') setEditingLocation(false) }}
              placeholder="Lieu (optionnel)"
              autoFocus
            />
            <div className="inline-edit-actions">
              <button className="inline-save" onClick={saveLocation}>✓</button>
              <button className="inline-cancel" onClick={() => setEditingLocation(false)}>×</button>
            </div>
          </div>
        ) : (
          <div className="detail-row editable" onClick={() => { setLocationValue(event.location); setEditingLocation(true) }}>
            <svg className="detail-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
            <span>{event.location || 'Ajouter un lieu…'}</span>
          </div>
        )}
      </div>

      <div className="detail-section">
        <div className="detail-section-label">Catégorie</div>
        <div className="detail-row">
          <svg className="detail-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20.59 13.41l-7.17 7.17a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"/><line x1="7" y1="7" x2="7.01" y2="7"/></svg>
          <select
            className="form-input detail-cat-select"
            value={event.category}
            onChange={(e) => onUpdate({ category: e.target.value })}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="detail-section">
        <div className="detail-section-label">Description</div>
        {editingDescription ? (
          <div className="inline-edit">
            <textarea
              className="form-input"
              rows={3}
              value={descriptionValue}
              onChange={(e) => setDescriptionValue(e.target.value)}
              placeholder="Description (optionnel)"
              autoFocus
            />
            <div className="inline-edit-actions">
              <button className="inline-save" onClick={saveDescription}>✓</button>
              <button className="inline-cancel" onClick={() => setEditingDescription(false)}>×</button>
            </div>
          </div>
        ) : (
          <div className="detail-desc editable" onClick={() => { setDescriptionValue(event.description); setEditingDescription(true) }}>
            {event.description || 'Ajouter une description…'}
          </div>
        )}
      </div>

      {event.recurrence.freq && (
        <div className="detail-section">
          <div className="detail-section-label">Récurrence</div>
          <div className="detail-recurrence">
            <svg className="detail-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
            <span>{freqLabels[event.recurrence.freq]}
              {event.recurrence.interval > 1 && ` · tous les ${event.recurrence.interval}`}
              {event.recurrence.until && ` · jusqu'au ${formatDateShort(fromISODate(event.recurrence.until))}`}
            </span>
          </div>
        </div>
      )}

      {event.reminders.length > 0 && (
        <div className="detail-section">
          <div className="detail-section-label">Rappels</div>
          <div className="detail-reminders">
            {event.reminders.map((r) => (
              <span key={r} className="detail-reminder-tag">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                {REMINDER_OPTIONS.find((o) => o.value === r)?.label ?? `${r} min`}
              </span>
            ))}
          </div>
        </div>
      )}

      {conflicts.length > 0 && (
        <div className="detail-conflict">
          <div className="detail-conflict-header">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            <span>Conflit détecté</span>
          </div>
          {conflicts.map((c) => (
            <div key={c} className="detail-conflict-item">Chevauche avec « {c} »</div>
          ))}
        </div>
      )}

      <div className="detail-actions">
        <button className="detail-btn ghost" onClick={onClose}>Fermer</button>
        <button className="detail-btn primary" onClick={onEdit}>Modifier</button>
        <button className="detail-btn danger" onClick={onDelete}>Supprimer</button>
      </div>
    </div>
  )
}

function QuickAddModal({
  onCreate,
  onClose,
}: {
  onCreate: (data: { title: string; start: string; end: string }) => void
  onClose: () => void
}) {
  const [title, setTitle] = useState('')
  const [date, setDate] = useState(toISODate(new Date()))
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')

  const handleSubmit = () => {
    if (!title.trim()) return
    onCreate({ title: title.trim(), start: `${date}T${startTime}:00`, end: `${date}T${endTime}:00` })
    onClose()
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal glass-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">Ajout rapide</div>
        <input
          className="modal-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Titre de l'événement"
          autoFocus
        />
        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Date</label>
            <input type="date" className="form-input" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Début</label>
            <input type="time" className="form-input" value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </div>
          <div className="form-group">
            <label className="form-label">Fin</label>
            <input type="time" className="form-input" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
          </div>
        </div>
        <div className="modal-btn-row">
          <button className="modal-btn ghost" onClick={onClose}>Annuler</button>
          <button className="modal-btn primary" onClick={handleSubmit} disabled={!title.trim()}>Ajouter</button>
        </div>
      </div>
    </div>
  )
}

function ConfirmModal({
  title,
  message,
  onConfirm,
  onCancel,
}: {
  title: string
  message: string
  onConfirm: () => void
  onCancel: () => void
}) {
  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div className="modal glass-modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-title">{title}</div>
        <div className="confirm-text">{message}</div>
        <div className="modal-btn-row">
          <button className="modal-btn ghost" onClick={onCancel}>Annuler</button>
          <button className="modal-btn primary" onClick={onConfirm}>Confirmer</button>
        </div>
      </div>
    </div>
  )
}

export function App() {
  const [state, setState] = useState<AgendaState>(createDefaultState)
  const [loaded, setLoaded] = useState(false)
  const [view, setView] = useState<ViewMode>(DEFAULT_SETTINGS.defaultView)
  const [viewDate, setViewDate] = useState(new Date())
  const [selectedEvent, setSelectedEvent] = useState<AgendaEvent | null>(null)
  const [editingEvent, setEditingEvent] = useState<Partial<AgendaEvent> | null>(null)
  const [showQuickAdd, setShowQuickAdd] = useState(false)
  const [showConfirmDelete, setShowConfirmDelete] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [activeCategory, setActiveCategory] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])

  const saveTimer = useRef<number | null>(null)
  const stateRef = useRef(state)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    fetch('/api/state')
      .then((res) => res.json())
      .then((data: Record<string, unknown>) => {
        if (data && typeof data === 'object' && Array.isArray(data.events)) {
          const loadedState: AgendaState = {
            events: data.events as AgendaEvent[],
            categories: Array.isArray(data.categories) ? (data.categories as Category[]) : DEFAULT_CATEGORIES,
            settings: { ...DEFAULT_SETTINGS, ...(data.settings as Partial<Settings>) },
          }
          setState(loadedState)
          setView(loadedState.settings.defaultView)
        }
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
  }, [])

  const scheduleSave = useCallback((newState: AgendaState) => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newState),
      }).catch(() => {
        addToast('Erreur de sauvegarde', 'error')
      })
    }, 500)
  }, [])

  const addToast = useCallback((message: string, type: 'success' | 'error') => {
    const id = Date.now()
    setToasts((prev) => [...prev, { id, message, type }])
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id))
    }, 3_000)
  }, [])

  const updateState = useCallback((updater: (prev: AgendaState) => AgendaState) => {
    setState((prev) => {
      const next = updater(prev)
      scheduleSave(next)
      return next
    })
  }, [scheduleSave])

  const filteredEvents = useMemo(() => {
    let events = state.events
    if (activeCategory) {
      events = events.filter((e) => e.category === activeCategory)
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      events = events.filter(
        (e) =>
          e.title.toLowerCase().includes(q) ||
          e.description.toLowerCase().includes(q) ||
          e.location.toLowerCase().includes(q),
      )
    }
    return events
  }, [state.events, activeCategory, searchQuery])

  const conflicts = useMemo(() => findConflicts(filteredEvents), [filteredEvents])

  const getConflictTitles = useCallback(
    (eventId: string): string[] => {
      const ids = conflicts.get(eventId) ?? []
      return ids
        .map((id) => {
          const baseId = id.split('-occ-')[0]!
          const evt = state.events.find((e) => e.id === baseId)
          return evt?.title ?? 'Inconnu'
        })
        .filter(Boolean)
    },
    [conflicts, state.events],
  )

  const handleSaveEvent = useCallback(
    (eventData: Partial<AgendaEvent>) => {
      const now = toISODateTime(new Date())
      if (eventData.id) {
        updateState((prev) => ({
          ...prev,
          events: prev.events.map((e) =>
            e.id === eventData.id ? { ...e, ...eventData, updatedAt: now } as AgendaEvent : e,
          ),
        }))
        addToast('Événement mis à jour', 'success')
      } else {
        const newEvent: AgendaEvent = {
          id: generateId('evt'),
          title: eventData.title ?? '',
          description: eventData.description ?? '',
          start: eventData.start ?? toISODateTime(new Date()),
          end: eventData.end ?? toISODateTime(new Date(Date.now() + 3_600_000)),
          allDay: eventData.allDay ?? false,
          location: eventData.location ?? '',
          category: eventData.category ?? state.categories[0]?.id ?? '',
          recurrence: eventData.recurrence ?? { freq: null, interval: 1, until: null },
          reminders: eventData.reminders ?? [],
          createdAt: now,
          updatedAt: now,
        }
        updateState((prev) => ({ ...prev, events: [...prev.events, newEvent] }))
        addToast('Événement créé', 'success')
      }
      setEditingEvent(null)
      setSelectedEvent(null)
    },
    [updateState, addToast, state.categories],
  )

  const handleUpdateEvent = useCallback(
    (updates: Partial<AgendaEvent>) => {
      if (!selectedEvent) return
      const now = toISODateTime(new Date())
      updateState((prev) => ({
        ...prev,
        events: prev.events.map((e) =>
          e.id === selectedEvent.id ? { ...e, ...updates, updatedAt: now } as AgendaEvent : e,
        ),
      }))
      setSelectedEvent((prev) => prev ? { ...prev, ...updates } as AgendaEvent : prev)
    },
    [selectedEvent, updateState],
  )

  const handleDeleteEvent = useCallback(() => {
    if (!selectedEvent) return
    updateState((prev) => ({
      ...prev,
      events: prev.events.filter((e) => e.id !== selectedEvent.id),
    }))
    addToast('Événement supprimé', 'success')
    setSelectedEvent(null)
    setShowConfirmDelete(false)
  }, [selectedEvent, updateState, addToast])

  const handleQuickAdd = useCallback(
    (data: { title: string; start: string; end: string }) => {
      const now = toISODateTime(new Date())
      const newEvent: AgendaEvent = {
        id: generateId('evt'),
        title: data.title,
        description: '',
        start: data.start,
        end: data.end,
        allDay: false,
        location: '',
        category: state.categories[0]?.id ?? '',
        recurrence: { freq: null, interval: 1, until: null },
        reminders: [],
        createdAt: now,
        updatedAt: now,
      }
      updateState((prev) => ({ ...prev, events: [...prev.events, newEvent] }))
      addToast('Événement ajouté', 'success')
    },
    [updateState, addToast, state.categories],
  )

  const navigate = useCallback(
    (direction: -1 | 1) => {
      setViewDate((prev) => {
        switch (view) {
          case 'month':
            return addMonths(prev, direction)
          case 'week':
            return addDays(prev, 7 * direction)
          case 'day':
            return addDays(prev, direction)
          case 'agenda':
            return addDays(prev, 7 * direction)
        }
      })
    },
    [view],
  )

  const goToToday = useCallback(() => {
    setViewDate(new Date())
  }, [])

  const handleCreateAt = useCallback((d: Date) => {
    setEditingEvent({
      start: toISODateTime(d),
      end: toISODateTime(new Date(d.getTime() + 3_600_000)),
    })
    setSelectedEvent(null)
  }, [])

  const getUpcomingEvents = useCallback((): AgendaEvent[] => {
    const now = new Date()
    const rangeEnd = addDays(now, 7)
    return getEventsInRange(state.events, now, rangeEnd).slice(0, 8)
  }, [state.events])

  const getEventCountForCategory = useCallback(
    (catId: string): number => {
      return state.events.filter((e) => e.category === catId).length
    },
    [state.events],
  )

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Escape') {
        setSelectedEvent(null)
        setEditingEvent(null)
        setShowQuickAdd(false)
        setShowConfirmDelete(false)
      }
      if (e.key === 'n' || e.key === 'N') {
        if (!showQuickAdd && !editingEvent) {
          setShowQuickAdd(true)
        }
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [showQuickAdd, editingEvent])

  if (!loaded) {
    return (
      <div className="app">
        <div className="main" style={{ alignItems: 'center', justifyContent: 'center', color: 'var(--ink-faint)' }}>
          Chargement…
        </div>
      </div>
    )
  }

  const dateLabel = (() => {
    switch (view) {
      case 'month':
        return `${MONTHS_FR[viewDate.getMonth()]} ${viewDate.getFullYear()}`
      case 'week': {
        const ws = startOfWeek(viewDate, state.settings.weekStartsOn)
        const we = addDays(ws, 6)
        return `${ws.getDate()} ${MONTHS_SHORT_FR[ws.getMonth()]} – ${we.getDate()} ${MONTHS_SHORT_FR[we.getMonth()]} ${we.getFullYear()}`
      }
      case 'day':
        return formatDateFr(viewDate)
      case 'agenda':
        return `Prochains événements`
    }
  })()

  return (
    <div className={`app${selectedEvent || editingEvent ? '' : ' no-panel'}`}>
      <div className="topbar">
        <span className="topbar-brand">Agenda</span>
        <div className="topbar-nav">
          <button className="topbar-nav-btn" onClick={() => navigate(-1)} aria-label="Précédent">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
          </button>
          <button className="topbar-nav-btn today" onClick={goToToday}>Aujourd'hui</button>
          <button className="topbar-nav-btn" onClick={() => navigate(1)} aria-label="Suivant">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </button>
        </div>
        <span className="topbar-date-label">{dateLabel}</span>
        <div className="topbar-view-switcher">
          {(['month', 'week', 'day', 'agenda'] as ViewMode[]).map((v) => (
            <button
              key={v}
              className={`topbar-view-btn${view === v ? ' active' : ''}`}
              onClick={() => setView(v)}
            >
              {v === 'month' ? 'Mois' : v === 'week' ? 'Semaine' : v === 'day' ? 'Jour' : 'Liste'}
            </button>
          ))}
        </div>
        <div className="topbar-search">
          <svg className="topbar-search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input
            className="topbar-search-input"
            placeholder="Rechercher…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
        <button className="topbar-quick-add-btn" onClick={() => setShowQuickAdd(true)}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          Ajout rapide
        </button>
      </div>

      <div className="sidebar">
        <div className="sidebar-version">v4.0.0</div>
        <MiniCalendar selectedDate={viewDate} events={state.events} categories={state.categories} onSelect={setViewDate} />

        <div>
          <div className="sidebar-section-title">Catégories</div>
          <div className="cat-list">
            <div
              className={`cat-item${activeCategory === null ? ' active' : ''}`}
              onClick={() => setActiveCategory(null)}
            >
              <span className="cat-dot" style={{ background: 'var(--ink-dim)' }} />
              Toutes
              <span className="cat-count">{state.events.length}</span>
            </div>
            {state.categories.map((cat) => (
              <div
                key={cat.id}
                className={`cat-item${activeCategory === cat.id ? ' active' : ''}`}
                onClick={() => setActiveCategory(activeCategory === cat.id ? null : cat.id)}
              >
                <span className="cat-dot" style={{ background: cat.color }} />
                {cat.name}
                <span className="cat-count">{getEventCountForCategory(cat.id)}</span>
              </div>
            ))}
          </div>
        </div>

        <div>
          <div className="sidebar-section-title">À venir (7 jours)</div>
          <div className="upcoming-list">
            {getUpcomingEvents().length === 0 && (
              <div className="upcoming-empty">Aucun événement à venir</div>
            )}
            {getUpcomingEvents().map((e) => {
              const start = fromISODate(e.start)
              return (
                <div key={e.id} className="upcoming-item" onClick={() => { setSelectedEvent(e); setEditingEvent(null) }}>
                  <div className="upcoming-date">
                    <span className="upcoming-day-num">{start.getDate()}</span>
                    <span className="upcoming-month">{MONTHS_SHORT_FR[start.getMonth()]}</span>
                  </div>
                  <div className="upcoming-info">
                    <div className="upcoming-title">{e.title}</div>
                    <div className="upcoming-time">
                      {e.allDay ? 'Toute la journée' : formatTime(start)}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <div style={{ marginTop: 'auto' }}>
          <button
            className="panel-btn ghost"
            style={{ width: '100%' }}
            onClick={() => downloadICS(state.events)}
          >
            Exporter (.ics)
          </button>
        </div>
      </div>

      <div className="main">
        {view === 'month' && (
          <MonthView
            viewDate={viewDate}
            events={filteredEvents}
            categories={state.categories}
            weekStartsOn={state.settings.weekStartsOn}
            conflicts={conflicts}
            onSelectEvent={(e) => { setSelectedEvent(e); setEditingEvent(null) }}
            onSelectDate={(d) => { setViewDate(d); setView('day') }}
          />
        )}
        {view === 'week' && (
          <WeekView
            viewDate={viewDate}
            events={filteredEvents}
            categories={state.categories}
            weekStartsOn={state.settings.weekStartsOn}
            workingHours={state.settings.workingHours}
            conflicts={conflicts}
            onCreateAt={handleCreateAt}
            onSelectEvent={(e) => { setSelectedEvent(e); setEditingEvent(null) }}
          />
        )}
        {view === 'day' && (
          <DayView
            viewDate={viewDate}
            events={filteredEvents}
            categories={state.categories}
            conflicts={conflicts}
            onCreateAt={handleCreateAt}
            onSelectEvent={(e) => { setSelectedEvent(e); setEditingEvent(null) }}
          />
        )}
        {view === 'agenda' && (
          <AgendaView
            viewDate={viewDate}
            events={filteredEvents}
            categories={state.categories}
            onSelectEvent={(e) => { setSelectedEvent(e); setEditingEvent(null) }}
          />
        )}
      </div>

      {(selectedEvent || editingEvent) && (
        <div className="panel">
          {editingEvent ? (
            <EventForm
              event={editingEvent}
              events={state.events}
              categories={state.categories}
              onSave={handleSaveEvent}
              onCancel={() => { setEditingEvent(null); setSelectedEvent(null) }}
            />
          ) : selectedEvent ? (
            <EventDetail
              event={selectedEvent}
              categories={state.categories}
              conflicts={getConflictTitles(selectedEvent.id)}
              onUpdate={handleUpdateEvent}
              onEdit={() => { setEditingEvent(selectedEvent); setSelectedEvent(null) }}
              onDelete={() => {
                if (state.settings.confirmDelete) {
                  setShowConfirmDelete(true)
                } else {
                  handleDeleteEvent()
                }
              }}
              onClose={() => setSelectedEvent(null)}
            />
          ) : null}
        </div>
      )}

      {showQuickAdd && (
        <QuickAddModal onCreate={handleQuickAdd} onClose={() => setShowQuickAdd(false)} />
      )}

      {showConfirmDelete && selectedEvent && (
        <ConfirmModal
          title="Supprimer l'événement"
          message={`Voulez-vous vraiment supprimer « ${selectedEvent.title} » ? Cette action est irréversible.`}
          onConfirm={handleDeleteEvent}
          onCancel={() => setShowConfirmDelete(false)}
        />
      )}

      <ToastContainer toasts={toasts} />
    </div>
  )
}
