import { useState, useEffect, useRef, useCallback, useMemo } from 'react'

// ─── Types ───

interface Subtask {
  id: string
  text: string
  done: boolean
}

interface TodoTask {
  id: string
  text: string
  description: string
  done: boolean
  priority: 'low' | 'medium' | 'high'
  category: string | null
  due: string | null
  recurrence: 'daily' | 'weekly' | null
  subtasks: Subtask[]
  createdAt: string
  completedAt: string | null
  order: number
}

interface Category {
  id: string
  name: string
  color: string
}

interface TodoSettings {
  confirmDelete: boolean
  view: 'list' | 'board'
}

interface TodoState {
  tasks: TodoTask[]
  categories: Category[]
  settings: TodoSettings
}

type FilterMode = 'all' | 'active' | 'done'
type SortMode = 'manual' | 'due' | 'priority' | 'created'

// ─── Constants ───

const DEFAULT_CATEGORIES: Category[] = [
  { id: 'perso', name: 'Perso', color: '#b8c164' },
  { id: 'work', name: 'Travail', color: '#7ba7bc' },
  { id: 'health', name: 'Santé', color: '#c98668' },
  { id: 'learn', name: 'Apprendre', color: '#a78bca' },
]

const DEFAULT_SETTINGS: TodoSettings = {
  confirmDelete: true,
  view: 'list',
}

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const

const MONTHS_SHORT_FR = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Jun', 'Jul', 'Aoû', 'Sep', 'Oct', 'Nov', 'Déc']
const DAYS_FR = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi']
const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre']

// ─── Utilities ───

function generateId(): string {
  return `todo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function formatDueDate(iso: string): string {
  const d = new Date(iso)
  const today = new Date()
  const tomorrow = new Date()
  tomorrow.setDate(tomorrow.getDate() + 1)
  if (toISODate(d) === toISODate(today)) return "Aujourd'hui"
  if (toISODate(d) === toISODate(tomorrow)) return 'Demain'
  return `${d.getDate()} ${MONTHS_SHORT_FR[d.getMonth()]}`
}

function isOverdue(iso: string): boolean {
  const d = new Date(iso)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  d.setHours(0, 0, 0, 0)
  return d.getTime() < today.getTime()
}

function formatFullDate(d: Date): string {
  return `${DAYS_FR[d.getDay()]} ${d.getDate()} ${MONTHS_FR[d.getMonth()]} ${d.getFullYear()}`
}

function createDefaultState(): TodoState {
  return { tasks: [], categories: DEFAULT_CATEGORIES, settings: DEFAULT_SETTINGS }
}

// Les tâches persistées peuvent dater d'une version antérieure : on
// normalise chaque champ manquant pour éviter un crash de rendu.
function normalizeTask(raw: Partial<TodoTask>): TodoTask {
  return {
    id: raw.id ?? generateId(),
    text: raw.text ?? '',
    description: raw.description ?? '',
    done: !!raw.done,
    priority: raw.priority === 'high' || raw.priority === 'medium' || raw.priority === 'low' ? raw.priority : 'medium',
    category: typeof raw.category === 'string' ? raw.category : null,
    due: typeof raw.due === 'string' ? raw.due : null,
    recurrence: raw.recurrence === 'daily' || raw.recurrence === 'weekly' ? raw.recurrence : null,
    subtasks: Array.isArray(raw.subtasks)
      ? raw.subtasks.map((s) => ({ id: s.id ?? generateId(), text: s.text ?? '', done: !!s.done }))
      : [],
    createdAt: raw.createdAt ?? new Date().toISOString(),
    completedAt: raw.completedAt ?? null,
    order: typeof raw.order === 'number' ? raw.order : 0,
  }
}

// ─── Particle Burst ───

function ParticleBurst({ x, y, color }: { x: number; y: number; color: string }) {
  const particles = useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => {
      const angle = (i / 12) * Math.PI * 2 + (Math.random() - 0.5) * 0.5
      const velocity = 30 + Math.random() * 50
      return {
        id: i,
        tx: Math.cos(angle) * velocity,
        ty: Math.sin(angle) * velocity,
        size: 3 + Math.random() * 4,
        delay: Math.random() * 0.1,
        duration: 0.5 + Math.random() * 0.3,
      }
    })
  }, [])

  return (
    <div style={{ position: 'fixed', left: x, top: y, pointerEvents: 'none', zIndex: 9999 }}>
      {particles.map((p) => (
        <span
          key={p.id}
          className="particle"
          style={{
            '--tx': `${p.tx}px`,
            '--ty': `${p.ty}px`,
            '--size': `${p.size}px`,
            '--delay': `${p.delay}s`,
            '--duration': `${p.duration}s`,
            background: color,
          } as React.CSSProperties}
        />
      ))}
    </div>
  )
}

// ─── Progress Ring ───

function ProgressRing({ progress, size = 56 }: { progress: number; size?: number }) {
  const stroke = 4
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const offset = c - (progress / 100) * c

  return (
    <svg width={size} height={size} className="progress-ring">
      <defs>
        <linearGradient id="ringGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#b8c164" />
          <stop offset="100%" stopColor="#7ba7bc" />
        </linearGradient>
      </defs>
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="rgba(255,255,255,0.06)"
        strokeWidth={stroke}
      />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        fill="none"
        stroke="url(#ringGrad)"
        strokeWidth={stroke}
        strokeLinecap="round"
        strokeDasharray={c}
        strokeDashoffset={offset}
        className="progress-ring-fill"
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
      <text
        x="50%"
        y="50%"
        dominantBaseline="central"
        textAnchor="middle"
        className="progress-ring-text"
      >
        {Math.round(progress)}%
      </text>
    </svg>
  )
}

// ─── Confetti Canvas ───

function ConfettiCanvas({ active }: { active: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const animRef = useRef<number>(0)

  useEffect(() => {
    if (!active) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    canvas.width = window.innerWidth
    canvas.height = window.innerHeight

    const colors = ['#b8c164', '#7ba7bc', '#c98668', '#a78bca', '#e4e2da']
    const particles = Array.from({ length: 150 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.5,
      vx: (Math.random() - 0.5) * 3,
      vy: 2 + Math.random() * 4,
      size: 4 + Math.random() * 6,
      color: colors[Math.floor(Math.random() * colors.length)]!,
      rotation: Math.random() * 360,
      rotSpeed: (Math.random() - 0.5) * 10,
    }))

    let frame = 0
    const maxFrames = 180

    function draw() {
      if (!ctx || !canvas) return
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      frame++
      const fade = frame > maxFrames - 30 ? (maxFrames - frame) / 30 : 1

      for (const p of particles) {
        p.x += p.vx
        p.y += p.vy
        p.vy += 0.05
        p.rotation += p.rotSpeed

        ctx.save()
        ctx.globalAlpha = fade
        ctx.translate(p.x, p.y)
        ctx.rotate((p.rotation * Math.PI) / 180)
        ctx.fillStyle = p.color
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6)
        ctx.restore()
      }

      if (frame < maxFrames) {
        animRef.current = requestAnimationFrame(draw)
      } else {
        ctx.clearRect(0, 0, canvas.width, canvas.height)
      }
    }

    animRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(animRef.current)
  }, [active])

  if (!active) return null
  return <canvas ref={canvasRef} className="confetti-canvas" />
}

// ─── Toast ───

interface ToastData {
  id: string
  message: string
  action?: { label: string; onClick: () => void }
}

function Toast({ toast, onDismiss }: { toast: ToastData; onDismiss: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onDismiss, 4000)
    return () => clearTimeout(timer)
  }, [toast.id, onDismiss])

  return (
    <div className="toast" onClick={onDismiss}>
      <span className="toast-message">{toast.message}</span>
      {toast.action && (
        <button
          className="toast-action"
          onClick={(e) => {
            e.stopPropagation()
            toast.action!.onClick()
            onDismiss()
          }}
        >
          {toast.action.label}
        </button>
      )}
    </div>
  )
}

// ─── Confirm Modal ───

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
      <div className="modal" onClick={(e) => e.stopPropagation()}>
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

// ─── Task Item ───

function TaskItem({
  task,
  categories,
  onToggle,
  onDelete,
  onEdit,
  onDragStart,
  onDragOver,
  onDrop,
  isDragging,
  onToggleSubtask,
  onAddSubtask,
  onDeleteSubtask,
  onUpdateDescription,
  onUpdatePriority,
  onUpdateCategory,
  onUpdateDue,
  onUpdateRecurrence,
  onSelect,
  isSelected,
  selectionMode,
}: {
  task: TodoTask
  categories: Category[]
  onToggle: (id: string, e?: React.MouseEvent) => void
  onDelete: (id: string) => void
  onEdit: (id: string, text: string) => void
  onDragStart: (id: string) => void
  onDragOver: (id: string) => void
  onDrop: (id: string) => void
  isDragging: boolean
  onToggleSubtask: (taskId: string, subId: string) => void
  onAddSubtask: (taskId: string, text: string) => void
  onDeleteSubtask: (taskId: string, subId: string) => void
  onUpdateDescription: (taskId: string, desc: string) => void
  onUpdatePriority: (taskId: string, p: 'low' | 'medium' | 'high') => void
  onUpdateCategory: (taskId: string, cat: string | null) => void
  onUpdateDue: (taskId: string, due: string | null) => void
  onUpdateRecurrence: (taskId: string, rec: 'daily' | 'weekly' | null) => void
  onSelect: (id: string) => void
  isSelected: boolean
  selectionMode: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [editText, setEditText] = useState(task.text)
  const [showDetails, setShowDetails] = useState(false)
  const [newSubtask, setNewSubtask] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus()
      inputRef.current.select()
    }
  }, [editing])

  const handleDoubleClick = () => {
    setEditText(task.text)
    setEditing(true)
  }

  const commitEdit = () => {
    const trimmed = editText.trim()
    if (trimmed) onEdit(task.id, trimmed)
    setEditing(false)
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') commitEdit()
    if (e.key === 'Escape') {
      setEditText(task.text)
      setEditing(false)
    }
  }

  const overdue = task.due && !task.done && isOverdue(task.due)
  const category = categories.find((c) => c.id === task.category)
  const subtaskDone = task.subtasks.filter((s) => s.done).length
  const subtotal = task.subtasks.length

  return (
    <div
      className={`task-item${task.done ? ' done' : ''}${isDragging ? ' dragging' : ''}${isSelected ? ' selected' : ''}`}
      style={{ '--priority-color': task.priority === 'high' ? '#c98668' : task.priority === 'medium' ? '#b8c164' : '#7ba7bc' } as React.CSSProperties}
      draggable={!editing}
      onDragStart={() => onDragStart(task.id)}
      onDragOver={(e) => { e.preventDefault(); onDragOver(task.id) }}
      onDrop={() => onDrop(task.id)}
    >
      {selectionMode && (
        <input
          type="checkbox"
          className="task-item-select"
          checked={isSelected}
          onChange={() => onSelect(task.id)}
        />
      )}
      <div className="task-item-drag-handle">⠿</div>
      <button
        className={`task-item-checkbox${task.done ? ' checked' : ''}`}
        onClick={(e) => onToggle(task.id, e)}
        aria-label={task.done ? 'Marquer comme active' : 'Marquer comme terminée'}
      >
        <svg viewBox="0 0 24 24" className="checkbox-svg">
          <circle cx="12" cy="12" r="10" className="checkbox-circle" />
          {task.done && <path d="M8 12.5l2.5 2.5L16 9.5" className="checkbox-check" />}
        </svg>
      </button>
      <div className="task-item-body" onDoubleClick={handleDoubleClick}>
        {editing ? (
          <input
            ref={inputRef}
            className="task-item-edit-input"
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onBlur={commitEdit}
            onKeyDown={handleKeyDown}
          />
        ) : (
          <>
            <span className="task-item-text">{task.text}</span>
            {task.recurrence && (
              <span className="task-item-badge recurrence">
                {task.recurrence === 'daily' ? '↗ Quotidien' : '↗ Hebdo'}
              </span>
            )}
            {category && (
              <span className="task-item-badge category" style={{ '--cat-color': category.color } as React.CSSProperties}>
                {category.name}
              </span>
            )}
            {task.due && (
              <span className={`task-item-badge due${overdue ? ' overdue' : ''}`}>
                {formatDueDate(task.due)}
              </span>
            )}
            {subtotal > 0 && (
              <span className="task-item-badge subtask-count">
                {subtaskDone}/{subtotal}
              </span>
            )}
          </>
        )}
      </div>
      <div className="task-item-actions">
        <button className="task-item-icon-btn" onClick={() => setShowDetails(!showDetails)} title="Détails">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <button className="task-item-icon-btn delete" onClick={() => onDelete(task.id)} title="Supprimer">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6" />
          </svg>
        </button>
      </div>
      {showDetails && (
        <div className="task-details">
          <div className="task-details-row">
            <label>Description</label>
            <textarea
              className="task-details-textarea"
              placeholder="Ajouter une note…"
              value={task.description}
              onChange={(e) => onUpdateDescription(task.id, e.target.value)}
              rows={2}
            />
          </div>
          <div className="task-details-row">
            <label>Priorité</label>
            <div className="priority-selector">
              {(['low', 'medium', 'high'] as const).map((p) => (
                <button
                  key={p}
                  className={`priority-dot ${p} ${task.priority === p ? 'active' : ''}`}
                  onClick={() => onUpdatePriority(task.id, p)}
                  title={p === 'low' ? 'Basse' : p === 'medium' ? 'Moyenne' : 'Haute'}
                />
              ))}
            </div>
          </div>
          <div className="task-details-row">
            <label>Catégorie</label>
            <div className="category-chips">
              <button
                className={`chip ${!task.category ? 'active' : ''}`}
                onClick={() => onUpdateCategory(task.id, null)}
              >
                —
              </button>
              {categories.map((c) => (
                <button
                  key={c.id}
                  className={`chip ${task.category === c.id ? 'active' : ''}`}
                  style={{ '--chip-color': c.color } as React.CSSProperties}
                  onClick={() => onUpdateCategory(task.id, c.id)}
                >
                  {c.name}
                </button>
              ))}
            </div>
          </div>
          <div className="task-details-row">
            <label>Échéance</label>
            <input
              type="date"
              className="task-details-date"
              value={task.due || ''}
              onChange={(e) => onUpdateDue(task.id, e.target.value || null)}
            />
          </div>
          <div className="task-details-row">
            <label>Récurrence</label>
            <div className="recurrence-selector">
              {([null, 'daily', 'weekly'] as const).map((r) => (
                <button
                  key={r || 'none'}
                  className={`chip ${task.recurrence === r ? 'active' : ''}`}
                  onClick={() => onUpdateRecurrence(task.id, r)}
                >
                  {r === 'daily' ? 'Quotidien' : r === 'weekly' ? 'Hebdomadaire' : 'Aucune'}
                </button>
              ))}
            </div>
          </div>
          {subtotal > 0 && (
            <div className="task-details-row">
              <label>Sous-tâches</label>
              <div className="subtask-list">
                {task.subtasks.map((s) => (
                  <div key={s.id} className="subtask-item">
                    <button
                      className={`subtask-check${s.done ? ' checked' : ''}`}
                      onClick={() => onToggleSubtask(task.id, s.id)}
                    >
                      {s.done && (
                        <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                          <path d="M5 13l4 4L19 7" />
                        </svg>
                      )}
                    </button>
                    <span className={`subtask-text ${s.done ? 'done' : ''}`}>{s.text}</span>
                    <button className="subtask-delete" onClick={() => onDeleteSubtask(task.id, s.id)}>
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div className="task-details-row">
            <label>Nouvelle sous-tâche</label>
            <div className="subtask-add">
              <input
                className="subtask-add-input"
                placeholder="Ajouter…"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && newSubtask.trim()) {
                    onAddSubtask(task.id, newSubtask.trim())
                    setNewSubtask('')
                  }
                }}
              />
              <button
                className="subtask-add-btn"
                onClick={() => {
                  if (newSubtask.trim()) {
                    onAddSubtask(task.id, newSubtask.trim())
                    setNewSubtask('')
                  }
                }}
              >
                +
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main App ───

export function App() {
  const [state, setState] = useState<TodoState>(createDefaultState)
  const [loaded, setLoaded] = useState(false)
  const [filter, setFilter] = useState<FilterMode>('all')
  const [sortMode, setSortMode] = useState<SortMode>('manual')
  const [searchQuery, setSearchQuery] = useState('')
  const [newTaskText, setNewTaskText] = useState('')
  const [newTaskPriority, setNewTaskPriority] = useState<'low' | 'medium' | 'high'>('medium')
  const [newTaskCategory, setNewTaskCategory] = useState<string | null>(null)
  const [newTaskDue, setNewTaskDue] = useState('')
  const [showConfirmDelete, setShowConfirmDelete] = useState<string | null>(null)
  const [draggingId, setDraggingId] = useState<string | null>(null)
  const [toast, setToast] = useState<ToastData | null>(null)
  const [showConfetti, setShowConfetti] = useState(false)
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [particleBursts, setParticleBursts] = useState<Array<{ id: string; x: number; y: number; color: string }>>([])

  const saveTimer = useRef<number | null>(null)
  const stateRef = useRef(state)
  const prevDoneCount = useRef(0)

  useEffect(() => {
    stateRef.current = state
  }, [state])

  useEffect(() => {
    fetch('/api/state')
      .then((res) => res.json())
      .then((data: Record<string, unknown>) => {
        const loadedState: TodoState = {
          tasks: Array.isArray(data?.tasks) ? (data.tasks as Partial<TodoTask>[]).map(normalizeTask) : [],
          categories: Array.isArray(data?.categories) ? (data.categories as Category[]) : DEFAULT_CATEGORIES,
          settings: { ...DEFAULT_SETTINGS, ...(data?.settings as Partial<TodoSettings>) },
        }
        setState(loadedState)
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
  }, [])

  const scheduleSave = useCallback((newState: TodoState) => {
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      fetch('/api/state', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newState),
      }).catch(() => {})
    }, 500)
  }, [])

  const updateState = useCallback((updater: (prev: TodoState) => TodoState) => {
    const next = updater(stateRef.current)
    setState(next)
    scheduleSave(next)
  }, [scheduleSave])

  const filteredTasks = useMemo(() => {
    let tasks = [...state.tasks]
    if (filter === 'active') tasks = tasks.filter((t) => !t.done)
    if (filter === 'done') tasks = tasks.filter((t) => t.done)
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      tasks = tasks.filter(
        (t) =>
          t.text.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q) ||
          t.subtasks.some((s) => s.text.toLowerCase().includes(q))
      )
    }
    switch (sortMode) {
      case 'due':
        tasks.sort((a, b) => {
          if (!a.due && !b.due) return a.order - b.order
          if (!a.due) return 1
          if (!b.due) return -1
          return a.due.localeCompare(b.due)
        })
        break
      case 'priority':
        tasks.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority] || a.order - b.order)
        break
      case 'created':
        tasks.sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        break
      default:
        tasks.sort((a, b) => a.order - b.order)
    }
    return tasks
  }, [state.tasks, filter, searchQuery, sortMode])

  const remainingCount = useMemo(() => state.tasks.filter((t) => !t.done).length, [state.tasks])
  const doneCount = useMemo(() => state.tasks.filter((t) => t.done).length, [state.tasks])
  const totalCount = state.tasks.length
  const progress = totalCount > 0 ? (doneCount / totalCount) * 100 : 0

  useEffect(() => {
    if (doneCount > prevDoneCount.current && doneCount === totalCount && totalCount > 0) {
      setShowConfetti(true)
      setTimeout(() => setShowConfetti(false), 3000)
    }
    prevDoneCount.current = doneCount
  }, [doneCount, totalCount])

  const handleAddTask = useCallback(() => {
    const text = newTaskText.trim()
    if (!text) return
    const now = new Date().toISOString()
    const maxOrder = stateRef.current.tasks.reduce((max, t) => Math.max(max, t.order), -1)
    const newTask: TodoTask = {
      id: generateId(),
      text,
      description: '',
      done: false,
      priority: newTaskPriority,
      category: newTaskCategory,
      due: newTaskDue || null,
      recurrence: null,
      subtasks: [],
      createdAt: now,
      completedAt: null,
      order: maxOrder + 1,
    }
    updateState((prev) => ({ ...prev, tasks: [...prev.tasks, newTask] }))
    setNewTaskText('')
    setNewTaskDue('')
  }, [newTaskText, newTaskPriority, newTaskCategory, newTaskDue, updateState])

  const handleToggle = useCallback((id: string, e?: React.MouseEvent) => {
    const now = new Date().toISOString()
    if (e) {
      const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const y = rect.top + rect.height / 2
      const burstId = generateId()
      setParticleBursts((prev) => [...prev, { id: burstId, x, y, color: '#b8c164' }])
      setTimeout(() => setParticleBursts((prev) => prev.filter((b) => b.id !== burstId)), 800)
    }
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === id ? { ...t, done: !t.done, completedAt: !t.done ? now : null } : t,
      ),
    }))
  }, [updateState])

  const handleDelete = useCallback((id: string) => {
    const task = stateRef.current.tasks.find((t) => t.id === id)
    if (!task) return
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => t.id !== id),
    }))
    setShowConfirmDelete(null)
    setToast({
      id: generateId(),
      message: 'Tâche supprimée',
      action: {
        label: 'Annuler',
        onClick: () => {
          updateState((prev) => ({
            ...prev,
            tasks: [...prev.tasks, task].sort((a, b) => a.order - b.order),
          }))
        },
      },
    })
  }, [updateState])

  const handleEdit = useCallback((id: string, text: string) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === id ? { ...t, text } : t)),
    }))
  }, [updateState])

  const handleClearCompleted = useCallback(() => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => !t.done),
    }))
  }, [updateState])

  const handleDragStart = useCallback((id: string) => {
    setDraggingId(id)
  }, [])

  const handleDragOver = useCallback((targetId: string) => {
    if (!draggingId || draggingId === targetId) return
    updateState((prev) => {
      const tasks = [...prev.tasks]
      const dragIdx = tasks.findIndex((t) => t.id === draggingId)
      const targetIdx = tasks.findIndex((t) => t.id === targetId)
      if (dragIdx === -1 || targetIdx === -1) return prev
      const dragOrder = tasks[dragIdx]!.order
      const targetOrder = tasks[targetIdx]!.order
      return {
        ...prev,
        tasks: tasks.map((t) => {
          if (t.id === draggingId) return { ...t, order: targetOrder }
          if (dragOrder < targetOrder) {
            if (t.order > dragOrder && t.order <= targetOrder) return { ...t, order: t.order - 1 }
          } else {
            if (t.order >= targetOrder && t.order < dragOrder) return { ...t, order: t.order + 1 }
          }
          return t
        }),
      }
    })
  }, [draggingId, updateState])

  const handleDrop = useCallback(() => {
    setDraggingId(null)
  }, [])

  const handleToggleSubtask = useCallback((taskId: string, subId: string) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: t.subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s)) }
          : t,
      ),
    }))
  }, [updateState])

  const handleAddSubtask = useCallback((taskId: string, text: string) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? { ...t, subtasks: [...t.subtasks, { id: generateId(), text, done: false }] }
          : t,
      ),
    }))
  }, [updateState])

  const handleDeleteSubtask = useCallback((taskId: string, subId: string) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId ? { ...t, subtasks: t.subtasks.filter((s) => s.id !== subId) } : t,
      ),
    }))
  }, [updateState])

  const handleUpdateDescription = useCallback((taskId: string, desc: string) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, description: desc } : t)),
    }))
  }, [updateState])

  const handleUpdatePriority = useCallback((taskId: string, p: 'low' | 'medium' | 'high') => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, priority: p } : t)),
    }))
  }, [updateState])

  const handleUpdateCategory = useCallback((taskId: string, cat: string | null) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, category: cat } : t)),
    }))
  }, [updateState])

  const handleUpdateDue = useCallback((taskId: string, due: string | null) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, due } : t)),
    }))
  }, [updateState])

  const handleUpdateRecurrence = useCallback((taskId: string, rec: 'daily' | 'weekly' | null) => {
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, recurrence: rec } : t)),
    }))
  }, [updateState])

  const handleSelect = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }, [])

  const handleBulkDelete = useCallback(() => {
    const ids = Array.from(selectedIds)
    const tasks = stateRef.current.tasks.filter((t) => ids.includes(t.id))
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.filter((t) => !selectedIds.has(t.id)),
    }))
    setSelectedIds(new Set())
    setSelectionMode(false)
    setToast({
      id: generateId(),
      message: `${ids.length} tâche${ids.length > 1 ? 's' : ''} supprimée${ids.length > 1 ? 's' : ''}`,
      action: {
        label: 'Annuler',
        onClick: () => {
          updateState((prev) => ({
            ...prev,
            tasks: [...prev.tasks, ...tasks].sort((a, b) => a.order - b.order),
          }))
        },
      },
    })
  }, [selectedIds, updateState])

  const handleBulkComplete = useCallback(() => {
    const now = new Date().toISOString()
    updateState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        selectedIds.has(t.id) ? { ...t, done: true, completedAt: now } : t,
      ),
    }))
    setSelectedIds(new Set())
    setSelectionMode(false)
  }, [selectedIds, updateState])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === '/' && !searchQuery && document.activeElement?.tagName !== 'INPUT' && document.activeElement?.tagName !== 'TEXTAREA') {
        e.preventDefault()
        document.querySelector<HTMLInputElement>('.header-search-input')?.focus()
      }
      if (e.key === 'Escape') {
        setSelectionMode(false)
        setSelectedIds(new Set())
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [searchQuery])

  const today = new Date()

  if (!loaded) {
    return (
      <div className="app">
        <div className="loading">
          <div className="loading-spinner" />
          <span>Chargement…</span>
        </div>
      </div>
    )
  }

  return (
    <div className="app">
      <ConfettiCanvas active={showConfetti} />
      {particleBursts.map((b) => (
        <ParticleBurst key={b.id} x={b.x} y={b.y} color={b.color} />
      ))}

      <header className="header">
        <div className="header-top">
          <div className="header-title-group">
            <h1 className="header-title">Todo</h1>
            <span className="header-date">{formatFullDate(today)}</span>
          </div>
          <ProgressRing progress={progress} />
        </div>
        <div className="header-search">
          <svg className="search-icon" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            className="header-search-input"
            placeholder="Rechercher…  ( / )"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>
      </header>

      <div className="input-area">
        <div className="input-row">
          <input
            className="input-row-text"
            placeholder="Nouvelle tâche…"
            value={newTaskText}
            onChange={(e) => setNewTaskText(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') handleAddTask() }}
          />
          <button className="input-row-add" onClick={handleAddTask} aria-label="Ajouter">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </div>
        <div className="input-options">
          <div className="input-priority">
            {(['low', 'medium', 'high'] as const).map((p) => (
              <button
                key={p}
                className={`priority-dot ${p} ${newTaskPriority === p ? 'active' : ''}`}
                onClick={() => setNewTaskPriority(p)}
                title={p === 'low' ? 'Basse' : p === 'medium' ? 'Moyenne' : 'Haute'}
              />
            ))}
          </div>
          <div className="input-categories">
            {state.categories.map((c) => (
              <button
                key={c.id}
                className={`chip ${newTaskCategory === c.id ? 'active' : ''}`}
                style={{ '--chip-color': c.color } as React.CSSProperties}
                onClick={() => setNewTaskCategory(newTaskCategory === c.id ? null : c.id)}
              >
                {c.name}
              </button>
            ))}
          </div>
          <input
            type="date"
            className="input-due"
            value={newTaskDue}
            onChange={(e) => setNewTaskDue(e.target.value)}
          />
        </div>
      </div>

      <div className="controls">
        <div className="filters">
          {([
            { key: 'all', label: 'Toutes', count: totalCount },
            { key: 'active', label: 'Actives', count: remainingCount },
            { key: 'done', label: 'Terminées', count: doneCount },
          ] as const).map((f) => (
            <button
              key={f.key}
              className={`filters-btn${filter === f.key ? ' active' : ''}`}
              onClick={() => setFilter(f.key)}
            >
              {f.label}
              <span className="filter-count">{f.count}</span>
            </button>
          ))}
        </div>
        <div className="controls-right">
          <select
            className="sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
          >
            <option value="manual">Manuel</option>
            <option value="due">Échéance</option>
            <option value="priority">Priorité</option>
            <option value="created">Création</option>
          </select>
          <button
            className={`selection-toggle${selectionMode ? ' active' : ''}`}
            onClick={() => {
              setSelectionMode(!selectionMode)
              setSelectedIds(new Set())
            }}
            title="Sélection multiple"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 11l3 3L22 4" />
              <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
            </svg>
          </button>
        </div>
      </div>

      {selectionMode && selectedIds.size > 0 && (
        <div className="bulk-bar">
          <span>{selectedIds.size} sélectionnée{selectedIds.size > 1 ? 's' : ''}</span>
          <button className="bulk-btn" onClick={handleBulkComplete}>Terminer</button>
          <button className="bulk-btn danger" onClick={handleBulkDelete}>Supprimer</button>
          <button className="bulk-btn ghost" onClick={() => { setSelectedIds(new Set()); setSelectionMode(false) }}>
            Annuler
          </button>
        </div>
      )}

      <div className="task-list">
        {filteredTasks.length === 0 && (
          <div className="task-list-empty">
            <div className="empty-icon">
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1">
                <path d="M9 11l3 3L22 4" />
                <path d="M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11" />
              </svg>
            </div>
            <p>
              {searchQuery
                ? 'Aucune tâche trouvée'
                : filter === 'done'
                  ? 'Aucune tâche terminée'
                  : filter === 'active'
                    ? 'Aucune tâche active — tout est fait !'
                    : 'Aucune tâche — ajoutez-en une !'}
            </p>
          </div>
        )}
        {filteredTasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            categories={state.categories}
            onToggle={handleToggle}
            onDelete={(id) => {
              if (state.settings.confirmDelete) setShowConfirmDelete(id)
              else handleDelete(id)
            }}
            onEdit={handleEdit}
            onDragStart={handleDragStart}
            onDragOver={handleDragOver}
            onDrop={handleDrop}
            isDragging={draggingId === task.id}
            onToggleSubtask={handleToggleSubtask}
            onAddSubtask={handleAddSubtask}
            onDeleteSubtask={handleDeleteSubtask}
            onUpdateDescription={handleUpdateDescription}
            onUpdatePriority={handleUpdatePriority}
            onUpdateCategory={handleUpdateCategory}
            onUpdateDue={handleUpdateDue}
            onUpdateRecurrence={handleUpdateRecurrence}
            onSelect={handleSelect}
            isSelected={selectedIds.has(task.id)}
            selectionMode={selectionMode}
          />
        ))}
      </div>

      <footer className="footer">
        <span className="footer-version">v4.0.0</span>
        <span className="footer-counter">
          {remainingCount} tâche{remainingCount !== 1 ? 's' : ''} restante{remainingCount !== 1 ? 's' : ''}
        </span>
        {doneCount > 0 && (
          <button className="footer-clear" onClick={handleClearCompleted}>
            Effacer les terminées
          </button>
        )}
      </footer>

      {toast && <Toast toast={toast} onDismiss={() => setToast(null)} />}

      {showConfirmDelete && (
        <ConfirmModal
          title="Supprimer la tâche"
          message="Êtes-vous sûr de vouloir supprimer cette tâche ?"
          onConfirm={() => handleDelete(showConfirmDelete)}
          onCancel={() => setShowConfirmDelete(null)}
        />
      )}
    </div>
  )
}
