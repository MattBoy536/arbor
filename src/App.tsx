import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'

type Status = 'todo' | 'in_progress' | 'completed'
type Point = { x: number; y: number }
type TrackingKind = 'status' | 'percent' | 'count'
// Suivi personnalisé d'une tâche. `status` reste le pivot de complétion (historique,
// repli, reset, minimap) : à chaque édition, il est resynchronisé depuis le tracking.
// Absent → comportement classique (3 états). `percent` 100 → terminée ; `count` avec
// cible atteinte → terminée (jamais automatique sans cible).
type Tracking =
  | { kind: 'status' }
  | { kind: 'percent'; value: number }
  | { kind: 'count'; value: number; target?: number }
type Task = {
  id: string
  title: string
  description: string
  status: Status
  position: Point
  parentId?: string
  tag?: string
  // Couleur du projet : portée par la racine uniquement, héritée visuellement par tout
  // l'arbre. Clé de la palette PROJECT_PALETTE (jamais de hex libre — lisibilité garantie).
  color?: string
  // due stores an ISO datetime. If `dueKind` is set the DueControl owns the value and renders
  // a live countdown; legacy free-text strings (no `dueKind`) remain readable on cards as a
  // static label and are quietly replaced on the next structured edit.
  due?: string
  dueKind?: DueKind
  // Suivi : type de mesure choisi par la tâche (état classique, % ou compteur).
  tracking?: Tracking
  // Cycle de réinitialisation automatique : porté par les racines (projets) uniquement.
  // `lastResetAt` est l'ancre du cycle — la première activation le pose, chaque
  // réinitialisation le repousse de la période suivante.
  reset?: ResetSchedule
  // Documents Docs rattachés (identifiants du module Docs, port 5174).
  // Le catalogue est lu via /api/docs (fichier partagé de l'extension Docs).
  docIds?: string[]
}
type ResetEvery = 'daily' | 'weekly' | 'monthly'
type ResetSchedule = { every: ResetEvery; lastResetAt?: string }
type HistoryKind = 'completed' | 'reset'
type HistoryEntry = { id: string; at: string; kind: HistoryKind; taskTitle: string; projectId?: string; projectTitle: string }
type ResetEvent = { kind: 'project'; projectId: string; projectTitle: string } | { kind: 'forest' }
type Connection = { id: string; from: string; to: string }
type DragState =
  | { type: 'node'; id: string; start: Point; origin: Point }
  | { type: 'pan'; start: Point; origin: Point }
  | null
type Toast = { id: number; message: string; kind: 'success' | 'warning' | 'info' }
type Settings = { confirmDelete: boolean; semanticZoom: boolean; autoReset?: ResetSchedule }
type DueKind = 'date' | 'timer'
type DuePatch = { due?: string; dueKind?: DueKind }
type PersistedState = { tasks: Task[]; connections: Connection[]; settings: Settings; projectOrder: string[]; history: HistoryEntry[] }

type IconName =
  | 'arrow' | 'branch' | 'calendar' | 'check' | 'chevron' | 'clock' | 'close'
  | 'expand' | 'focus' | 'gear' | 'grid' | 'leaf' | 'plus' | 'reset'
  | 'search' | 'spark' | 'target' | 'trash' | 'zoomIn' | 'zoomOut'

const iconPaths: Record<IconName, ReactNode> = {
  arrow: <><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></>,
  branch: <><path d="M6 4v12a4 4 0 0 0 4 4h8" /><path d="M6 8h8a4 4 0 0 1 4 4v8" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18" /><path d="M8 3v4M16 3v4" /></>,
  check: <path d="m5 12 4 4L19 6" />,
  chevron: <path d="m9 18 6-6-6-6" />,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  close: <><path d="M6 6l12 12" /><path d="M18 6 6 18" /></>,
  expand: <><path d="M8 3H3v5" /><path d="m3 3 6 6" /><path d="M16 21h5v-5" /><path d="m21 21-6-6" /><path d="M21 8V3h-5" /><path d="m21 3-6 6" /><path d="M3 16v5h5" /><path d="m3 21 6-6" /></>,
  focus: <><path d="M4 9V5a1 1 0 0 1 1-1h4" /><path d="M20 9V5a1 1 0 0 0-1-1h-4" /><path d="M4 15v4a1 1 0 0 0 1 1h4" /><path d="M20 15v4a1 1 0 0 1-1 1h-4" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" /></>,
  grid: <><rect x="4" y="4" width="6" height="6" rx="1" /><rect x="14" y="4" width="6" height="6" rx="1" /><rect x="4" y="14" width="6" height="6" rx="1" /><rect x="14" y="14" width="6" height="6" rx="1" /></>,
  leaf: <><path d="M20.8 3.2C14.1 3.3 7.2 5.4 5 11.5c-1.2 3.4.3 6.6 3.5 6.9 5.6.5 9.3-4.4 9.8-9.1" /><path d="M3 21c3.2-4.5 6.8-7.1 11-9" /></>,
  plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
  spark: <><path d="m12 3-1.2 5.8L5 10l5.8 1.2L12 17l1.2-5.8L19 10l-5.8-1.2Z" /><path d="m19 16-.5 2.5L16 19l2.5.5L19 22l.5-2.5L22 19l-2.5-.5Z" /></>,
  target: <><circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3" /><path d="M12 2v2M22 12h-2M12 22v-2M2 12h2" /></>,
  trash: <><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="m6 7 1 13h10l1-13" /><path d="M9 7V4h6v3" /></>,
  zoomIn: <><circle cx="10.8" cy="10.8" r="6.5" /><path d="M16 16 20 20M10.8 7.8v6M7.8 10.8h6" /></>,
  zoomOut: <><circle cx="10.8" cy="10.8" r="6.5" /><path d="M16 16 20 20M7.8 10.8h6" /></>,
  reset: <><path d="M21 12a9 9 0 1 1-3-6.7l3-2.3" /><path d="M21 3v5h-5" /></>,
}

function Icon({ name, size = 16, strokeWidth = 1.8 }: { name: IconName; size?: number; strokeWidth?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">{iconPaths[name]}</svg>
}

const API_STATE_URL = '/api/state'
// URL du module Docs (serveur standalone, port 5174) : les liens
// « ouvrir dans Docs » ouvrent le document visé via ?doc=<id>.
const DOCS_APP_URL = 'http://127.0.0.1:5174'
// Clés localStorage historiques : lues une seule fois, uniquement pour migrer l'ancienne
// mémoire vers le fichier partagé (data/arbor.json, serveur local).
const LEGACY_TASKS_KEY = 'arbor.tasks.v1'
const LEGACY_SETTINGS_KEY = 'arbor.settings.v1'
const LEGACY_CONNECTIONS_KEY = 'arbor.connections.v1'
const LEGACY_PROJECT_ORDER_KEY = 'arbor.project-order.v1'
const initialTasks: Task[] = []
const initialSettings: Settings = { confirmDelete: true, semanticZoom: false }

const RESET_LABELS: Record<ResetEvery, string> = { daily: 'Chaque jour', weekly: 'Chaque semaine', monthly: 'Chaque mois' }
const RESET_PERIOD_MS: Record<ResetEvery, number> = { daily: 86_400_000, weekly: 7 * 86_400_000, monthly: 30 * 86_400_000 }
const HISTORY_CAP = 2000
const RESET_EVERY_OPTIONS: ResetEvery[] = ['daily', 'weekly', 'monthly']

const statusLabel: Record<Status, string> = { todo: 'À faire', in_progress: 'En cours', completed: 'Terminée' }
const statusClass: Record<Status, string> = { todo: 'status-todo', in_progress: 'status-progress', completed: 'status-completed' }
const TRACKING_LABELS: Record<TrackingKind, string> = { status: 'État', percent: '%', count: 'Compteur' }

// ===== Suivi personnalisé (tracking) =====
// Validation d'un tracking lu sur disque / importé : kind hors enum ou valeur invalide →
// champ écarté (la tâche retombe en mode État, jamais de crash). Percent est borné 0-100,
// count arrondi à ≥ 0, target arrondie à ≥ 1.
function sanitizeTracking(value: unknown): Tracking | undefined {
  if (!value || typeof value !== 'object') return undefined
  const candidate = value as Partial<Tracking>
  if (candidate.kind === 'status') return { kind: 'status' }
  if (candidate.kind === 'percent') {
    if (typeof candidate.value !== 'number' || !Number.isFinite(candidate.value)) return undefined
    return { kind: 'percent', value: Math.max(0, Math.min(100, Math.round(candidate.value))) }
  }
  if (candidate.kind === 'count') {
    if (typeof candidate.value !== 'number' || !Number.isFinite(candidate.value)) return undefined
    const target = candidate.target
    const targetValid = typeof target === 'number' && Number.isFinite(target) && target >= 1
    return targetValid
      ? { kind: 'count', value: Math.max(0, Math.round(candidate.value)), target: Math.round(target) }
      : { kind: 'count', value: Math.max(0, Math.round(candidate.value)) }
  }
  return undefined
}

// Statut dérivé d'un suivi : 100 % (ou cible atteinte) → completed ; 0 → todo ; sinon
// in_progress. Un compteur sans cible n'est jamais complet automatiquement.
function effectiveStatusOf(status: Status, tracking: Tracking | undefined): Status {
  if (!tracking || tracking.kind === 'status') return status
  if (tracking.kind === 'percent') {
    return tracking.value >= 100 ? 'completed' : tracking.value > 0 ? 'in_progress' : 'todo'
  }
  if (tracking.kind === 'count') {
    if (tracking.target != null && tracking.value >= tracking.target) return 'completed'
    return tracking.value > 0 ? 'in_progress' : 'todo'
  }
  return status
}

// Remise à zéro du suivi (auto-reset, reset manuel) : valeur → 0, cible conservée —
// le cycle repart de zéro mais l'objectif reste posé.
function resetTrackingValue(tracking: Tracking | undefined): Tracking | undefined {
  if (!tracking) return tracking
  if (tracking.kind === 'percent') return { kind: 'percent', value: 0 }
  if (tracking.kind === 'count') return tracking.target != null
    ? { kind: 'count', value: 0, target: tracking.target }
    : { kind: 'count', value: 0 }
  return tracking
}

// Reset manuel : remet un sous-ensemble de tâches à « À faire » en remettant aussi les
// valeurs de suivi à zéro (les cibles sont conservées — jamais de 100 % fantôme).
function resetSubtreeStatus(tasks: Task[], ids: ReadonlySet<string>): Task[] {
  return tasks.map((task) => ids.has(task.id) ? { ...task, status: 'todo' as Status, tracking: resetTrackingValue(task.tracking) } : task)
}

// Resynchronise task.status depuis le tracking (invariant : status == état dérivé).
// Corrige aussi les données incohérentes (fichier édité à la main).
function syncTrackingStatuses(tasks: Task[]): Task[] {
  let changed = false
  const next = tasks.map((task) => {
    if (!task.tracking) return task
    const status = effectiveStatusOf(task.status, task.tracking)
    changed = changed || status !== task.status
    return status === task.status ? task : { ...task, status }
  })
  return changed ? next : tasks
}

// Assainit les suivis de toutes les tâches puis resynchronise les statuts.
function sanitizeTaskTracking(tasks: Task[]): Task[] {
  let changed = false
  const next = tasks.map((task) => {
    if (!task.tracking) return task
    const tracking = sanitizeTracking(task.tracking)
    changed = changed || tracking !== task.tracking
    return tracking ? { ...task, tracking } : { ...task, tracking: undefined }
  })
  return syncTrackingStatuses(changed ? next : tasks)
}

// Changer de type sans perdre de sens : status → % (0/50/100 selon l'état) ; % → compteur
// (valeur conservée, cible effacée) ; compteur → % (valeur conservée, bornée à 100).
function trackingForKind(task: Task, kind: TrackingKind): Tracking {
  if (kind === 'status') return { kind: 'status' }
  const current = task.tracking
  if (kind === 'percent') {
    if (current?.kind === 'count') return { kind: 'percent', value: Math.min(100, current.value) }
    const seed = task.status === 'completed' ? 100 : task.status === 'in_progress' ? 50 : 0
    return { kind: 'percent', value: seed }
  }
  if (kind === 'count') {
    if (current?.kind === 'percent') return { kind: 'count', value: current.value }
    return { kind: 'count', value: 0 }
  }
  return { kind: 'status' }
}

// Affichage carte : libellé compact (« 42 % », « 12/30 », « 12 ») + ratio de progression
// pour la barre (null quand le compteur n'a pas de cible → pas de barre).
function trackingDisplay(task: Task): { label: string; ratio: number | null } | null {
  const tracking = task.tracking
  if (!tracking || tracking.kind === 'status') return null
  if (tracking.kind === 'percent') return { label: `${tracking.value} %`, ratio: tracking.value / 100 }
  if (tracking.kind === 'count') {
    if (tracking.target != null) {
      return { label: `${tracking.value}/${tracking.target}`, ratio: tracking.target > 0 ? Math.min(1, tracking.value / tracking.target) : 0 }
    }
    return { label: `${tracking.value}`, ratio: null }
  }
  return null
}

// ===== Couleurs de projet =====
// 12 mid-tones accordés au graphite (#16181a) : suffisamment saturés pour différencier les
// projets, suffisamment doux pour rester lisibles en permanence sur fond sombre.
const PROJECT_PALETTE = [
  '#8fa6c9', // bleu ardoise
  '#8db8c9', // bleu ciel
  '#7cb8ad', // teal
  '#8fae72', // vert pin
  '#b8c164', // sap
  '#c9a05c', // ambre doux
  '#cf8e72', // corail
  '#c98da1', // rose poudré
  '#a694c9', // mauve
  '#8f8fd0', // violet
  '#c9b98c', // sable
  '#9aa3ad', // grège
] as const

// Hash stable d'un id → couleur de palette. Garantit qu'une racine sans couleur (données
// legacy) reçoit TOUJOURS la même couleur, d'un chargement à l'autre.
function colorFromId(id: string, palette: readonly string[] = PROJECT_PALETTE): string {
  let hash = 0
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) >>> 0
  return palette[hash % palette.length]
}

// Remonte d'un nœud jusqu'à la racine de son projet (garde anti-cycle : une forêt corrompue
// ne fait jamais boucler l'ascension). Retourne null si la racine est introuvable (orphelin).
function getRootTask(nodeId: string, source: Task[]): Task | null {
  let current = source.find((task) => task.id === nodeId) ?? null
  const visited = new Set<string>()
  while (current && current.parentId) {
    if (visited.has(current.id)) return null
    visited.add(current.id)
    const parentId = current.parentId
    current = source.find((task) => task.id === parentId) ?? null
  }
  return current
}

// Couleur visible d'un nœud : celle de la racine de son projet, sinon une couleur
// déterministe (racine sans couleur valide), sinon null (orphelin → neutre).
function projectColorFor(task: Task, source: Task[], palette: readonly string[] = PROJECT_PALETTE): string | null {
  const root = getRootTask(task.id, source)
  if (!root) return null
  return root.color && palette.includes(root.color) ? root.color : colorFromId(root.id, palette)
}

// Garantit que chaque racine (projet) porte une couleur valide : conserve l'existante,
// remplace une couleur invalide ou manquante par la première couleur libre de la palette
// (dans l'ordre du tableau → déterministe, évite les doublons). Les enfants ne reçoivent
// jamais de couleur : ils héritent de leur racine.
function ensureRootColors(tasks: Task[], palette: readonly string[] = PROJECT_PALETTE): Task[] {
  const used = new Set<string>()
  return tasks.map((task) => {
    if (task.parentId) return task
    if (task.color && palette.includes(task.color)) {
      used.add(task.color)
      return task
    }
    const color = palette.find((candidate) => !used.has(candidate)) ?? colorFromId(task.id, palette)
    used.add(color)
    return { ...task, color }
  })
}

// Nouvelle couleur aléatoire pour un projet : évite les couleurs déjà portées par d'autres
// racines ; si toutes sont prises, retombe sur une couleur au hasard.
function pickProjectColor(tasks: Task[], palette: readonly string[] = PROJECT_PALETTE): string {
  const used = new Set(tasks.filter((task) => !task.parentId && task.color && palette.includes(task.color)).map((task) => task.color))
  const available = palette.filter((candidate) => !used.has(candidate))
  return available.length > 0
    ? available[Math.floor(Math.random() * available.length)]
    : palette[Math.floor(Math.random() * palette.length)]
}

function isValidTaskShape(item: unknown): item is Task {
  const candidate = item as Task | null
  return Boolean(candidate
    && typeof candidate.id === 'string'
    && candidate.position
    && Number.isFinite(candidate.position.x)
    && Number.isFinite(candidate.position.y)
    && (candidate.status === 'todo' || candidate.status === 'in_progress' || candidate.status === 'completed'))
}

function parseSettings(value: unknown): Settings {
  if (!value || typeof value !== 'object') return initialSettings
  const candidate = value as Partial<Settings>
  if (typeof candidate.confirmDelete !== 'boolean') return initialSettings
  // semanticZoom defaults to false (off) unless explicitly true — confort sur la vue Forêt.
  const parsed: Settings = { confirmDelete: candidate.confirmDelete, semanticZoom: candidate.semanticZoom === true }
  const autoReset = sanitizeReset(candidate.autoReset)
  if (autoReset) parsed.autoReset = autoReset
  return parsed
}

// ===== Réinitialisation automatique =====
// Un cycle (reset) vaut uniquement s'il a déjà été activé (lastResetAt posé par l'UI au
// moment du choix). Une donnée corrompue sans ancre ne déclenche jamais de reset surprise.
function sanitizeReset(value: unknown): ResetSchedule | undefined {
  if (!value || typeof value !== 'object') return undefined
  const candidate = value as Partial<ResetSchedule>
  if (candidate.every !== 'daily' && candidate.every !== 'weekly' && candidate.every !== 'monthly') return undefined
  const lastResetAt = typeof candidate.lastResetAt === 'string' && !Number.isNaN(new Date(candidate.lastResetAt).getTime())
    ? candidate.lastResetAt
    : undefined
  return lastResetAt ? { every: candidate.every, lastResetAt } : { every: candidate.every }
}

// Purge les cycles invalides portés par les tâches (import, données legacy).
function sanitizeTaskResets(tasks: Task[]): Task[] {
  let changed = false
  const next = tasks.map((task) => {
    if (!task.reset) return task
    const reset = sanitizeReset(task.reset)
    changed = changed || reset !== task.reset
    return reset ? { ...task, reset } : { ...task, reset: undefined }
  })
  return changed ? next : tasks
}

// Timestamp (ms) du prochain déclenchement du cycle, ou null si jamais activé.
function nextResetAtMs(lastResetAt: string | undefined, every: ResetEvery): number | null {
  if (!lastResetAt) return null
  const last = new Date(lastResetAt).getTime()
  if (Number.isNaN(last)) return null
  return last + RESET_PERIOD_MS[every]
}

// Un cycle est dû dès que now ≥ ancre + période. Jamais dû sans ancre.
function isResetDue(schedule: ResetSchedule | undefined, now: Date): boolean {
  if (!schedule || !schedule.lastResetAt) return false
  const next = nextResetAtMs(schedule.lastResetAt, schedule.every)
  return next !== null && now.getTime() >= next
}

// Applique tous les cycles arrivés à échéance : d'abord la forêt entière (qui re-ancre
// aussi les cycles de chaque projet pour éviter un double reset au même tick), puis chaque
// projet individuellement. Renvoie le nouvel état + la liste des resets réellement déclenchés.
function applyDueResets(tasks: Task[], settings: Settings, now: Date): { tasks: Task[]; settings: Settings; resets: ResetEvent[] } {
  const resets: ResetEvent[] = []
  let nextTasks = tasks
  let nextSettings = settings

  if (isResetDue(settings.autoReset, now)) {
    const anchor = now.toISOString()
    nextTasks = nextTasks.map((task) => ({
      ...task,
      status: 'todo' as Status,
      tracking: resetTrackingValue(task.tracking),
      reset: task.reset ? { ...task.reset, lastResetAt: anchor } : task.reset,
    }))
    nextSettings = { ...settings, autoReset: { ...settings.autoReset!, lastResetAt: anchor } }
    resets.push({ kind: 'forest' })
  }

  for (const root of nextTasks) {
    if (root.parentId || !root.reset || !isResetDue(root.reset, now)) continue
    const ids = new Set([root.id, ...getDescendantIds(root.id, nextTasks)])
    const anchor = now.toISOString()
    // Ordre des branches important : la racine appartient aussi à ids — si on teste ids
    // d'abord, son reset n'est jamais re-ancré et le cycle se re-déclenche à chaque tick.
    nextTasks = nextTasks.map((task) => {
      if (task.id === root.id) return { ...task, status: 'todo' as Status, tracking: resetTrackingValue(task.tracking), reset: { ...task.reset!, lastResetAt: anchor } }
      if (ids.has(task.id)) return { ...task, status: 'todo' as Status, tracking: resetTrackingValue(task.tracking) }
      return task
    })
    resets.push({ kind: 'project', projectId: root.id, projectTitle: root.title })
  }
  return { tasks: nextTasks, settings: nextSettings, resets }
}

function formatResetCountdown(nextMs: number | null, now: Date): string {
  if (nextMs === null) return ''
  const diff = nextMs - now.getTime()
  if (diff <= 0) return 'imminent'
  const hours = Math.ceil(diff / 3_600_000)
  if (hours < 48) return `dans ${hours} h`
  return `dans ${Math.ceil(hours / 24)} j`
}

// ===== Historique d'activité (infographie) =====
function isHistoryEntry(value: unknown): value is HistoryEntry {
  const candidate = value as Partial<HistoryEntry> | null
  return Boolean(candidate
    && typeof candidate.id === 'string'
    && typeof candidate.at === 'string'
    && !Number.isNaN(new Date(candidate.at).getTime())
    && (candidate.kind === 'completed' || candidate.kind === 'reset')
    && typeof candidate.taskTitle === 'string')
}

function sanitizeHistory(value: unknown): HistoryEntry[] {
  if (!Array.isArray(value)) return []
  return value.filter(isHistoryEntry).slice(-HISTORY_CAP)
}

// Ajoute une ou plusieurs entrées et élague les plus anciennes une fois le plafond atteint.
function addHistoryEntry(history: HistoryEntry[], ...entries: HistoryEntry[]): HistoryEntry[] {
  return [...history, ...entries].slice(-HISTORY_CAP)
}

// YYYY-MM-DD en heure LOCALE : l'infographie regroupe par jour calendaire local.
function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function historyDayKey(entry: HistoryEntry): string {
  return localDayKey(new Date(entry.at))
}

// Historique groupé par jour local, trié du plus ancien au plus récent dans une journée.
function groupHistoryByDay(history: HistoryEntry[]): Map<string, HistoryEntry[]> {
  const groups = new Map<string, HistoryEntry[]>()
  for (const entry of history) {
    const key = historyDayKey(entry)
    const group = groups.get(key)
    if (group) group.push(entry)
    else groups.set(key, [entry])
  }
  for (const group of groups.values()) group.sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime())
  return groups
}

// Nombre de tâches terminées par jour local (le signal d'intensité du heatmap).
function completionsPerDay(history: HistoryEntry[]): Map<string, number> {
  const counts = new Map<string, number>()
  for (const entry of history) {
    if (entry.kind !== 'completed') continue
    const key = historyDayKey(entry)
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }
  return counts
}

// Série de jours consécutifs avec au moins une tâche terminée, en comptant à rebours
// depuis aujourd'hui (un aujourd'hui encore vide ne casse pas la série tant que le jour
// n'est pas fini — on repart alors d'hier).
function completionStreak(history: HistoryEntry[], now: Date): number {
  const counts = completionsPerDay(history)
  const cursor = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (!counts.has(localDayKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (counts.has(localDayKey(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

// Seuils d'intensité du heatmap (0 = rien, 4 = très actif).
function heatLevel(count: number): 0 | 1 | 2 | 3 | 4 {
  if (count <= 0) return 0
  if (count === 1) return 1
  if (count <= 2) return 2
  if (count <= 4) return 3
  return 4
}

// Cellules de couleur pour les 4 niveaux du heatmap (teintes de --color-accent #b8c164),
// appliquées par classes .heat-level-1..4 dans styles.css.

const ROOT_CARD_WIDTH = 200
const ROOT_CARD_HEIGHT = 110
const MIN_ZOOM = 0.2
const MAX_ZOOM = 1.45
const ROOT_GAP_X = 60
const ROOT_GAP_Y = 90

function rootRectOverlaps(a: Point, b: Point) {
  return !(a.x + ROOT_CARD_WIDTH + ROOT_GAP_X <= b.x
    || b.x + ROOT_CARD_WIDTH + ROOT_GAP_X <= a.x
    || a.y + ROOT_CARD_HEIGHT + ROOT_GAP_Y <= b.y
    || b.y + ROOT_CARD_HEIGHT + ROOT_GAP_Y <= a.y)
}

// ===== Due / snooze helpers =====
// Live ticking clock — single subscription at App-level is enough; child components
// receive `now` as a prop so the countdown stays in sync without each owning an interval.
function useNow(intervalMs = 60_000) {
  // Lazy init so SSR-safe code path (no window) still produces a stable first value.
  const [now, setNow] = useState<Date>(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), intervalMs)
    return () => window.clearInterval(id)
  }, [intervalMs])
  return now
}

// YYYY-MM-DD (date input value) -> ISO at 09:00 local. Returns null on garbage input.
function parseDateInput(yyyyMmDd: string, now: Date): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(yyyyMmDd)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (!Number.isFinite(year) || month < 1 || month > 12 || day < 1 || day > 31) return null
  const local = new Date(year, month - 1, day, 9, 0, 0, 0)
  if (Number.isNaN(local.getTime())) return null
  // JS Date overflows (April 31 -> May 1, Feb 30 -> Mar 2). Guard by round-tripping the fields
  // so call-the-bullshit-out garbage rejects instead of silently bumping.
  if (local.getFullYear() !== year || local.getMonth() !== month - 1 || local.getDate() !== day) return null
  // Past dates get snapped to the next morning at 09:00 so the reminder always fires in the future;
  // JS Date arithmetic handles month-end roll-overs correctly (e.g. 31 → next-month 1st).
  if (local.getTime() < now.getTime()) {
    return new Date(year, month - 1, day + 1, 9, 0, 0, 0).toISOString()
  }
  return local.toISOString()
}

// ISO -> YYYY-MM-DD local date suitable for <input type="date">. Returns '' on garbage.
function isoToLocalDateInput(iso: string | undefined): string {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 10)
}

// Amount + unit (min / h / d) → ISO at now + offset. Returns null on garbage so the caller
// can stay in control when the user types an invalid value (e.g. "0" or negative).
function parseTimerInput(amount: number, unit: 'min' | 'h' | 'd', now: Date): string | null {
  if (!Number.isFinite(amount) || amount <= 0) return null
  const factor = unit === 'min' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000
  return new Date(now.getTime() + amount * factor).toISOString()
}

function formatLocalShort(d: Date) {
  // Browser-format like "ven. 25 déc." — locale-aware, no dependencies.
  return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
}

function formatLocalTime(d: Date) {
  return `${d.getHours()}h${String(d.getMinutes()).padStart(2, '0')}`
}

function startsOnLocalDay(target: Date, now: Date): number {
  // Returns the day delta between now and target, snapped to local-midnight.
  const targetMid = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime()
  const nowMid = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.round((targetMid - nowMid) / 86_400_000)
}

// Pure: derives a localized label + tone from an ISO datetime + kind + now.
function formatRelativeDue(iso: string | undefined, kind: DueKind | undefined, now: Date): { text: string; tone: 'past' | 'today' | 'soon' | 'future' | 'far' } | null {
  if (!iso || !kind) return null
  const target = new Date(iso)
  if (Number.isNaN(target.getTime())) return null
  const diffMs = target.getTime() - now.getTime()
  const future = diffMs > 0
  const absMs = Math.abs(diffMs)

  if (kind === 'timer') {
    if (absMs < 30_000) return { text: "à l'instant", tone: future ? 'soon' : 'past' }
    if (absMs < 3_600_000) return { text: future ? `dans ${Math.max(1, Math.round(absMs / 60_000))} min` : `il y a ${Math.max(1, Math.round(absMs / 60_000))} min`, tone: future ? 'soon' : 'past' }
    if (absMs < 86_400_000) {
      const hours = Math.round(absMs / 3_600_000)
      return { text: future ? `dans ${hours} h` : `il y a ${hours} h`, tone: future ? 'soon' : 'past' }
    }
    const days = Math.floor(absMs / 86_400_000)
    const remHours = Math.round((absMs - days * 86_400_000) / 3_600_000)
    const label = remHours === 0
      ? `${days} j`
      : `${days} j ${remHours} h`
    return { text: future ? `dans ${label}` : `il y a ${label}`, tone: future ? 'future' : 'past' }
  }

  // kind === 'date' — calendar-aware.
  const dayDelta = startsOnLocalDay(target, now)
  if (dayDelta === 0) return { text: `aujourd'hui, ${formatLocalTime(target)}`, tone: 'today' }
  if (dayDelta === 1) return { text: `demain, ${formatLocalTime(target)}`, tone: 'soon' }
  if (dayDelta === -1) return { text: `hier`, tone: 'past' }
  if (dayDelta > 1 && dayDelta < 7) return { text: `dans ${dayDelta} jours`, tone: 'future' }
  if (dayDelta < -1 && dayDelta > -7) return { text: `il y a ${-dayDelta} jours`, tone: 'past' }
  return { text: formatLocalShort(target), tone: future ? 'far' : 'past' }
}

function findRootPosition(requested: Point, roots: Task[]): Point {
  if (roots.length === 0 || !roots.some((root) => rootRectOverlaps(root.position, requested))) return requested
  const stepX = ROOT_CARD_WIDTH + ROOT_GAP_X * 1.6
  const stepY = ROOT_CARD_HEIGHT + ROOT_GAP_Y * 2
  const originX = 120
  const originY = 40
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 14; col += 1) {
      const candidate = { x: originX + col * stepX, y: originY + row * stepY }
      if (!roots.some((root) => rootRectOverlaps(root.position, candidate))) return candidate
    }
  }
  return requested
}

function mergeProjectOrder(rootIds: string[], storedOrder: string[]): string[] {
  const available = new Set(rootIds)
  const remembered = storedOrder.filter((id, index) => available.has(id) && storedOrder.indexOf(id) === index)
  const rememberedSet = new Set(remembered)
  return [...remembered, ...rootIds.filter((id) => !rememberedSet.has(id))]
}

function moveProjectId(order: string[], draggedId: string, targetId: string): string[] {
  if (draggedId === targetId || !order.includes(draggedId) || !order.includes(targetId)) return order
  const next = order.filter((id) => id !== draggedId)
  const targetIndex = next.indexOf(targetId)
  next.splice(targetIndex, 0, draggedId)
  return next
}

function normalizeConnections(items: unknown[], taskIds?: Set<string>): Connection[] {
  const seen = new Set<string>()
  const seenEndpoints = new Set<string>()
  return items.filter((item): item is Connection => {
    const connection = item as Partial<Connection> | null
    if (!connection || typeof connection.id !== 'string' || typeof connection.from !== 'string' || typeof connection.to !== 'string') return false
    if (connection.from === connection.to || seen.has(connection.id)) return false
    if (taskIds && (!taskIds.has(connection.from) || !taskIds.has(connection.to))) return false
    const endpointKey = [connection.from, connection.to].sort().join('\u0000')
    if (seenEndpoints.has(endpointKey)) return false
    seen.add(connection.id)
    seenEndpoints.add(endpointKey)
    return true
  })
}

// ===== Persistance fichier local (API du serveur) =====
// La forêt vit dans data/arbor.json sur le disque : la même mémoire pour tous les
// navigateurs et tous les ports. Le localStorage n'est plus écrit — seulement migré.
async function fetchState(): Promise<PersistedState | null> {
  try {
    const response = await fetch(API_STATE_URL, { cache: 'no-store' })
    if (!response.ok) return null
    const parsed = (await response.json()) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    const tasks = Array.isArray(parsed.tasks) ? parsed.tasks.filter(isValidTaskShape) : []
    return {
      tasks,
      connections: Array.isArray(parsed.connections) ? normalizeConnections(parsed.connections, new Set(tasks.map((task) => task.id))) : [],
      settings: parseSettings(parsed.settings),
      projectOrder: Array.isArray(parsed.projectOrder) ? parsed.projectOrder.filter((id): id is string => typeof id === 'string') : [],
      history: sanitizeHistory(parsed.history),
    }
  } catch {
    return null
  }
}

async function saveStateToServer(state: PersistedState): Promise<void> {
  const response = await fetch(API_STATE_URL, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(state),
  })
  if (!response.ok) throw new Error(`save failed: ${response.status}`)
}

function readLegacyLocalState(): PersistedState | null {
  try {
    const rawTasks = window.localStorage.getItem(LEGACY_TASKS_KEY)
    const rawConnections = window.localStorage.getItem(LEGACY_CONNECTIONS_KEY)
    const rawSettings = window.localStorage.getItem(LEGACY_SETTINGS_KEY)
    const rawOrder = window.localStorage.getItem(LEGACY_PROJECT_ORDER_KEY)
    if (!rawTasks && !rawConnections && !rawSettings && !rawOrder) return null
    const parseArray = (raw: string | null): unknown[] => {
      if (!raw) return []
      try {
        const parsed = JSON.parse(raw)
        return Array.isArray(parsed) ? parsed : []
      } catch {
        return []
      }
    }
    const tasks = parseArray(rawTasks).filter(isValidTaskShape)
    return {
      tasks,
      connections: normalizeConnections(parseArray(rawConnections), new Set(tasks.map((task) => task.id))),
      settings: parseSettings((() => {
        try { return JSON.parse(rawSettings ?? '') } catch { return null }
      })()),
      projectOrder: parseArray(rawOrder).filter((id): id is string => typeof id === 'string'),
      history: [],
    }
  } catch {
    return null
  }
}

function App() {
  const [tasks, setTasks] = useState<Task[]>(initialTasks)
  const [connections, setConnections] = useState<Connection[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [settings, setSettings] = useState<Settings>(initialSettings)
  const [showSettings, setShowSettings] = useState(false)
  const [pendingImport, setPendingImport] = useState<Task[] | null>(null)
  const [pendingImportConnections, setPendingImportConnections] = useState<Connection[]>([])
  const [pendingWipe, setPendingWipe] = useState(false)
  const [stateHydrated, setStateHydrated] = useState(false)
  const [saveFailed, setSaveFailed] = useState(false)
  const [wipeText, setWipeText] = useState('')
  const [linkMode, setLinkMode] = useState(false)
  const [linkSource, setLinkSource] = useState<string | null>(null)
  const [projectOrder, setProjectOrder] = useState<string[]>([])
  const [history, setHistory] = useState<HistoryEntry[]>([])
  const historyIdRef = useRef(0)
  const [showActivity, setShowActivity] = useState(false)
  const [draggedProjectId, setDraggedProjectId] = useState<string | null>(null)
  const [projectDropTargetId, setProjectDropTargetId] = useState<string | null>(null)
  const projectDragMovedRef = useRef(false)

  // Garde d'intégrité : les connexions orphelines (nœud supprimé côté serveur, import,
  // etc.) sont retirées dès que la forêt est chargée ou modifiée.
  useEffect(() => {
    if (!stateHydrated) return
    const taskIds = new Set(tasks.map((task) => task.id))
    setConnections((current) => {
      const valid = normalizeConnections(current, taskIds)
      const unchanged = valid.length === current.length && valid.every((item, index) => {
        const previous = current[index]
        return previous.id === item.id && previous.from === item.from && previous.to === item.to
      })
      return unchanged ? current : valid
    })
  }, [stateHydrated, tasks])
  const [viewport, setViewport] = useState({ x: 35, y: 8, zoom: 0.86 })
  // Single live clock — one interval drives every countdown in the tree.
  const now = useNow(60_000)
  const [drag, setDrag] = useState<DragState>(null)
  const [dropTargetId, setDropTargetId] = useState<string | null>(null)
  const [isSpacePressed, setIsSpacePressed] = useState(false)
  const [query, setQuery] = useState('')
  const [isFocusMode, setIsFocusMode] = useState(false)
  const [docsCatalog, setDocsCatalog] = useState<DocCatalogItem[]>([])
  const [showCommand, setShowCommand] = useState(false)
  const [showDetails, setShowDetails] = useState(true)
  // Catalogue Docs : chargé au montage puis rafraîchi à chaque
  // ouverture du panneau de détail. Chemin principal : /api/docs
  // (proxy du serveur Arbor). Repli : lecture directe du serveur
  // Docs via CORS — utile si un ancien serveur Arbor (sans
  // /api/docs) est encore en mémoire sur le port 5173.
  useEffect(() => {
    if (!showDetails) return
    let cancelled = false
    const load = async () => {
      let docs: DocCatalogItem[] | null = null
      try {
        const res = await fetch('/api/docs', { cache: 'no-store' })
        const data: { documents?: DocCatalogItem[] } = await res.json()
        if (Array.isArray(data?.documents)) docs = data.documents
      } catch {
        // ancien serveur Arbor : /api/docs n'existe pas (réponse HTML)
      }
      if (docs === null) {
        try {
          const res = await fetch(`${DOCS_APP_URL}/api/state`, { cache: 'no-store' })
          const data: { documents?: DocCatalogItem[] } = await res.json()
          if (Array.isArray(data?.documents)) docs = data.documents
        } catch {
          // Docs hors ligne : catalogue vide
        }
      }
      if (!cancelled && docs) setDocsCatalog(docs)
    }
    load()
  }, [showDetails])
  const [showMinimap, setShowMinimap] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<string | null>(null)
  const [pendingResetRoot, setPendingResetRoot] = useState<string | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])
  const canvasRef = useRef<HTMLDivElement>(null)
  const idRef = useRef(20)
  const connectionIdRef = useRef(0)
  const toastIdRef = useRef(0)
  const tasksRef = useRef<Task[]>(tasks)
  tasksRef.current = tasks
  const settingsRef = useRef<Settings>(settings)
  settingsRef.current = settings
  const selectedIdRef = useRef<string | null>(selectedId)
  selectedIdRef.current = selectedId
  // Reminder bookkeeping: `seenDueRef` remembers every task that ever carried a structured
  // due (so an overdue reminder is summarized once at load, not spammed), `notifiedDueRef`
  // remembers which dues were already announced in this session, and `seededTasksRef` keys
  // the seeding to the tasks array identity (mount, hydration, import, wipe).
  const seenDueRef = useRef<Set<string>>(new Set())
  const notifiedDueRef = useRef<Set<string>>(new Set())
  const seededTasksRef = useRef<Task[] | null>(null)
  // Live mirror of the project scope so the drag/drop handler can read it without forcing
  // the effect to re-bind whenever activeRootId/tasks change. Without this, the drop-target
  // search would happily reparent a card into a task hidden by the current project scope.
  // Updated right after `projectScopeIds` is computed below.
  const projectScopeIdsRef = useRef<Set<string> | null>(null)

  const rootTasks = useMemo(() => {
    const roots = tasks.filter((task) => !task.parentId)
    const order = mergeProjectOrder(roots.map((task) => task.id), projectOrder)
    const byId = new Map(roots.map((task) => [task.id, task]))
    return order.map((id) => byId.get(id)).filter((task): task is Task => Boolean(task))
  }, [projectOrder, tasks])

  const selectedTask = tasks.find((task) => task.id === selectedId) ?? null
  // Active project = walk up from `selectedTask` to its root. The project stays anchored
  // even when the user drills into a child; this is the "I'm currently in [project]" anchor.
  // Cycle guard: persisted / imported tasks could theoretically have a self-referencing or
  // cyclic `parentId`; we cap with a visited set so a corrupt forest never hangs the tree walk.
  const activeRootId = useMemo(() => {
    let current: Task | null = selectedTask
    const visited = new Set<string>()
    while (current && current.parentId) {
      if (visited.has(current.id)) break
      visited.add(current.id)
      const parentId = current.parentId
      current = tasks.find((task) => task.id === parentId) ?? null
    }
    return current?.id ?? null
  }, [selectedTask, tasks])

  // Project scope: when a root project is anchored (via sidebar click or activeRootId walk),
  // limit the canvas to that root + its descendants — the canvas IS that project's world.
  // When nothing is selected ("Ma forêt" mode), no scope is applied and every root is visible.
  const projectScopeIds = useMemo(() => {
    if (!activeRootId) return null
    return new Set([activeRootId, ...getDescendantIds(activeRootId, tasks)])
  }, [activeRootId, tasks])
  projectScopeIdsRef.current = projectScopeIds

  const focusIds = useMemo(() => {
    if (!isFocusMode || !selectedId || (projectScopeIds && !projectScopeIds.has(selectedId))) return null
    return new Set([selectedId, ...getDescendantIds(selectedId, tasks), ...getAncestorIds(selectedId, tasks)])
  }, [isFocusMode, projectScopeIds, selectedId, tasks])

  // Visibilité du canvas : SEULE la recherche, le mode focus et le périmètre du projet
  // actif peuvent restreindre l'affichage. Le statut (todo / en cours / terminée) n'a
  // AUCUN effet : compléter une branche ne peut jamais la faire disparaître du canvas.
  const visibleTasks = useMemo(() => filterCanvasTasks(tasks, { query, focusIds, projectScopeIds }), [query, focusIds, projectScopeIds, tasks])

  // Mirror of the filtered set so the drag/drop search never targets a card the user cannot
  // see (hidden by search, focus mode or project scope).
  const visibleTasksRef = useRef<Task[]>(visibleTasks)
  visibleTasksRef.current = visibleTasks

  // Mirror of the active root for topbar-context display (project name + reset trigger).
  const activeRootTask = activeRootId ? tasks.find((task) => task.id === activeRootId) ?? null : null

  // Couleur visible de chaque nœud (héritée de la racine de son projet). Un seul parcours
  // memoïsé : cartes, courbes, sidebar et minimap se servent tous de cette carte.
  const taskColors = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const task of tasks) map.set(task.id, projectColorFor(task, tasks))
    return map
  }, [tasks])

  // Focus is only "effective" when the filter actually narrows the canvas: the toggle button
  // has to reflect that, otherwise the user sees a "selected" focus button without any visual
  // narrowing — a dead-control bug whenever `selectedId` is null (e.g. after Cmd+K → Focus).
  const focusEffective = isFocusMode && selectedId !== null && (!projectScopeIds || projectScopeIds.has(selectedId))

  const handleFocusToggle = useCallback(() => {
    if (isFocusMode) {
      setIsFocusMode(false)
      return
    }
    // Turning focus on: pick a sensible anchor so the narrowing actually takes effect.
    // Order of preference: current selection (if in scope) → active project root → first
    // visible task. With no anchor at all we bail — the forest is empty.
    let anchor: string | null = selectedId
    if (!anchor || (projectScopeIds && !projectScopeIds.has(anchor))) {
      anchor = activeRootTask ? activeRootTask.id : (visibleTasks[0]?.id ?? null)
    }
    if (!anchor) return
    if (anchor !== selectedId) {
      setSelectedId(anchor)
      setShowDetails(true)
    }
    setIsFocusMode(true)
  }, [activeRootTask, isFocusMode, projectScopeIds, selectedId, visibleTasks])

  const pushToast = useCallback((message: string, kind: Toast['kind'] = 'info') => {
    const id = ++toastIdRef.current
    setToasts((current) => [...current, { id, message, kind }])
  }, [])

  useEffect(() => {
    if (toasts.length === 0) return
    const timeout = window.setTimeout(() => setToasts((current) => current.slice(1)), 2800)
    return () => window.clearTimeout(timeout)
  }, [toasts])

  // Reminder firing: when the tasks array is replaced (mount, hydration, import, wipe) we
  // seed the seen/notified sets and summarize overdue reminders in a single toast; on every
  // tick and every edit, dues that cross into the past fire exactly once (toast + browser
  // notification when permission was granted).
  useEffect(() => {
    if (seededTasksRef.current !== tasks) {
      seededTasksRef.current = tasks
      const activeIds = new Set(tasks.filter((task) => task.due && task.dueKind).map((task) => task.id))
      notifiedDueRef.current = new Set([...notifiedDueRef.current].filter((id) => activeIds.has(id)))
      const newOverdue: Task[] = []
      tasks.forEach((task) => {
        if (!task.due || !task.dueKind || seenDueRef.current.has(task.id)) return
        seenDueRef.current.add(task.id)
        if (task.status !== 'completed' && new Date(task.due).getTime() <= now.getTime()) newOverdue.push(task)
      })
      if (newOverdue.length > 0) {
        pushToast(`${newOverdue.length} rappel${newOverdue.length > 1 ? 's' : ''} en retard`, 'warning')
        newOverdue.forEach((task) => notifiedDueRef.current.add(task.id))
      }
      return
    }
    tasks.forEach((task) => {
      if (!task.due || !task.dueKind || task.status === 'completed') return
      if (notifiedDueRef.current.has(task.id)) return
      if (new Date(task.due).getTime() > now.getTime()) return
      notifiedDueRef.current.add(task.id)
      pushToast(`Rappel : « ${task.title} » est arrivé à échéance`, 'warning')
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
        try { new Notification('Arbor — rappel', { body: `« ${task.title} » est arrivé à échéance.` }) } catch { /* ignore */ }
      }
    })
  }, [now, pushToast, tasks])

  // Réinitialisation automatique : au chargement (rattrapage si l'app était fermée) puis à
  // chaque tick, tout cycle de projet ou de la forêt arrivé à échéance repasse son sous-arbre
  // à « À faire ». Chaque reset déclenché re-ancre son cycle (lastResetAt = maintenant) :
  // l'effet se re-joue sans rien trouver de dû — pas de boucle, pas de double reset.
  useEffect(() => {
    if (!stateHydrated) return
    const result = applyDueResets(tasks, settings, now)
    if (result.resets.length === 0) return
    setTasks(result.tasks)
    setSettings(result.settings)
    const entries: HistoryEntry[] = result.resets.map((event) => {
      const root = event.kind === 'project' ? result.tasks.find((task) => task.id === event.projectId) ?? null : null
      return {
        id: `hist-${Date.now()}-${historyIdRef.current++}`,
        at: now.toISOString(),
        kind: 'reset',
        taskTitle: root ? root.title : 'toute la forêt',
        projectId: root?.id,
        projectTitle: root ? root.title : 'Forêt entière',
      }
    })
    setHistory((current) => addHistoryEntry(current, ...entries))
    const projectResets = result.resets.filter((event) => event.kind === 'project')
    if (result.resets.some((event) => event.kind === 'forest')) {
      pushToast('Forêt réinitialisée (cycle automatique)', 'info')
    } else if (projectResets.length === 1) {
      pushToast(`« ${projectResets[0].projectTitle} » réinitialisé (cycle automatique)`, 'info')
    } else if (projectResets.length > 1) {
      pushToast(`${projectResets.length} projets réinitialisés (cycle automatique)`, 'info')
    }
  }, [now, pushToast, settings, stateHydrated, tasks])

  // Chargement de la mémoire partagée (data/arbor.json via l'API locale). Migration unique :
  // si le fichier est vide et que le localStorage contient l'ancienne forêt, elle est
  // rapatriée dans le fichier puis effacée du localStorage.
  useEffect(() => {
    if (typeof window === 'undefined') { setStateHydrated(true); return }
    let cancelled = false
    const applyState = (state: PersistedState, migrated: boolean) => {
      if (cancelled) return
      if (state.tasks.length) setTasks(ensureRootColors(state.tasks))
      const maxId = state.tasks.reduce((max, item) => {
        const num = parseInt(String(item.id).replace(/\D/g, ''), 10)
        return Number.isFinite(num) && num > max ? num : max
      }, 0)
      if (maxId >= idRef.current) idRef.current = maxId + 1
      const maxConnId = state.connections.reduce((max, conn) => {
        const num = parseInt(conn.id.replace(/\D/g, ''), 10)
        return Number.isFinite(num) && num > max ? num : max
      }, -1)
      if (maxConnId >= connectionIdRef.current) connectionIdRef.current = maxConnId + 1
      setConnections(state.connections)
      setSettings(state.settings)
      setProjectOrder(state.projectOrder)
      setHistory(sanitizeHistory(state.history))
      if (state.tasks.length) setTasks(sanitizeTaskTracking(sanitizeTaskResets(ensureRootColors(state.tasks))))
      if (migrated) pushToast('Ancienne mémoire locale migrée vers le fichier partagé', 'info')
      setStateHydrated(true)
    }
    fetchState()
      .then((state) => {
        if (cancelled) return
        if (state && (state.tasks.length > 0 || state.connections.length > 0)) {
          applyState(state, false)
          return
        }
        const legacy = readLegacyLocalState()
        if (!legacy || (legacy.tasks.length === 0 && legacy.connections.length === 0)) {
          setStateHydrated(true)
          return
        }
        applyState(legacy, true)
        saveStateToServer(legacy)
          .then(() => {
            try {
              window.localStorage.removeItem(LEGACY_TASKS_KEY)
              window.localStorage.removeItem(LEGACY_CONNECTIONS_KEY)
              window.localStorage.removeItem(LEGACY_SETTINGS_KEY)
              window.localStorage.removeItem(LEGACY_PROJECT_ORDER_KEY)
            } catch { /* ignore */ }
          })
          .catch(() => setSaveFailed(true))
      })
      .catch(() => setStateHydrated(true))
    return () => { cancelled = true }
  }, [pushToast])

  // Sauvegarde unifiée : un seul debounce écrit tout l'état dans data/arbor.json.
  useEffect(() => {
    if (typeof window === 'undefined' || !stateHydrated) return
    const handle = window.setTimeout(() => {
      saveStateToServer({ tasks, connections, settings, projectOrder, history })
        .then(() => setSaveFailed(false))
        .catch(() => setSaveFailed(true))
    }, 500)
    return () => window.clearTimeout(handle)
  }, [connections, history, projectOrder, settings, stateHydrated, tasks])

  const updateTask = useCallback((id: string, updates: Partial<Task>) => {
    if (updates.due !== undefined && typeof window !== 'undefined' && 'Notification' in window) {
      // A fresh due must be able to fire again even if the previous one already did.
      notifiedDueRef.current.delete(id)
      // Asking here (inside the user's interaction) is the only gesture Chrome accepts.
      if (Notification.permission === 'default') {
        try { Notification.requestPermission().catch(() => {}) } catch { /* ignore */ }
      }
    }
    setTasks((current) => current.map((task) => task.id === id ? { ...task, ...updates } : task))
  }, [])

  // Rattache / détache un document Docs sur la tâche sélectionnée.
  const attachDoc = useCallback((docId: string) => {
    const task = tasksRef.current.find((t) => t.id === selectedId)
    if (!task) return
    const docIds = task.docIds ?? []
    if (docIds.includes(docId)) return
    updateTask(task.id, { docIds: [...docIds, docId] })
  }, [selectedId, updateTask])

  const detachDoc = useCallback((docId: string) => {
    const task = tasksRef.current.find((t) => t.id === selectedId)
    if (!task) return
    updateTask(task.id, { docIds: (task.docIds ?? []).filter((id) => id !== docId) })
  }, [selectedId, updateTask])

  const setTaskStatus = useCallback((id: string, status: Status) => {
    const task = tasksRef.current.find((item) => item.id === id)
    if (!task) return
    updateTask(id, { status })
    if (status === 'completed') {
      pushToast('Tâche terminée', 'success')
      // Journal d'activité : chaque tâche terminée est horodatée avec son projet pour
      // l'infographie (heatmap des jours + détail chronologique par jour).
      const root = getRootTask(id, tasksRef.current)
      setHistory((current) => addHistoryEntry(current, {
        id: `hist-${Date.now()}-${historyIdRef.current++}`,
        at: new Date().toISOString(),
        kind: 'completed',
        taskTitle: task.title,
        projectId: root?.id,
        projectTitle: root?.title ?? '—',
      }))
    }
  }, [pushToast, updateTask])

  const toggleTask = useCallback((id: string) => {
    const task = tasksRef.current.find((item) => item.id === id)
    if (task) setTaskStatus(id, task.status === 'completed' ? 'todo' : 'completed')
  }, [setTaskStatus])

  // Édite le suivi (type + valeur) : met à jour le tracking ET resynchronise task.status
  // (invariant « status == état dérivé »). Une entrée d'historique n'est déclenchée que sur
  // une transition entrante vers completed — jamais en sortant (pas d'entrée négative, comme
  // le toggle actuel).
  const setTracking = useCallback((id: string, tracking: Tracking) => {
    const task = tasksRef.current.find((item) => item.id === id)
    if (!task) return
    const before = effectiveStatusOf(task.status, task.tracking)
    const status = effectiveStatusOf(task.status, tracking)
    updateTask(id, { tracking, status })
    if (status === 'completed' && before !== 'completed') {
      pushToast('Tâche terminée', 'success')
      const root = getRootTask(id, tasksRef.current)
      setHistory((current) => addHistoryEntry(current, {
        id: `hist-${Date.now()}-${historyIdRef.current++}`,
        at: new Date().toISOString(),
        kind: 'completed',
        taskTitle: task.title,
        projectId: root?.id,
        projectTitle: root?.title ?? '—',
      }))
    }
  }, [pushToast, updateTask])

  const addTask = useCallback((requested: Point, parentId?: string) => {
    const id = `task-${idRef.current++}`
    setSelectedId(id)
    setShowDetails(true)
    // New project becomes the active one: `activeRootId` derived from `selectedId` resolves
    // to this brand-new root, so `projectScopeIds` narrows the canvas to that project alone.
    // Side effect: any other roots are hidden from the canvas until the user picks one in
    // the sidebar — that's intentional ("one world at a time").
    setTasks((current) => {
      const parent = parentId ? current.find((task) => task.id === parentId) : undefined
      let position: Point
      if (parent) {
        position = { x: parent.position.x + 310, y: parent.position.y + 30 }
      } else {
        const roots = current.filter((task) => !task.parentId)
        position = findRootPosition(requested, roots)
      }
      const newTask: Task = {
        id,
        title: parent ? 'Nouvelle branche' : 'Nouveau projet',
        description: '',
        status: 'todo',
        position,
        parentId,
        color: parent ? undefined : pickProjectColor(current),
      }
      return [...current, newTask]
    })
  }, [])

  const performDelete = useCallback((id: string | null) => {
    if (!id) return
    if (selectedIdRef.current === id) { setSelectedId(null); setShowDetails(false) }
    setTasks((current) => current.filter((task) => task.id !== id && !getDescendantIds(id, current).has(task.id)))
    // Remove connections involving the deleted task
    setConnections((prev) => prev.filter((c) => c.from !== id && c.to !== id))
    // Cancel link mode if the source was deleted
    if (linkSource === id) { setLinkSource(null) }
  }, [linkSource])

  const requestDelete = useCallback((id: string) => {
    if (settingsRef.current.confirmDelete) setPendingDelete(id)
    else performDelete(id)
  }, [performDelete])

  const confirmDelete = useCallback(() => {
    if (!pendingDelete) return
    performDelete(pendingDelete)
    setPendingDelete(null)
  }, [pendingDelete, performDelete])

  const requestResetProject = useCallback((rootId: string) => {
    if (!rootId) return
    setPendingResetRoot(rootId)
  }, [])

  const cancelResetProject = useCallback(() => {
    setPendingResetRoot(null)
  }, [])

  // Resets the active project's whole subtree (root + descendants) back to 'todo'. Titles,
  // descriptions, tags and reminders are preserved — only the status flips and tracking
  // values return to zero (targets are kept). Designed for daily re-runs of the same tree;
  // harmless to run mid-day since nothing is destructible.
  const confirmResetProject = useCallback(() => {
    if (!pendingResetRoot) return
    const rootId = pendingResetRoot
    const subtree = tasksRef.current.find((task) => task.id === rootId && !task.parentId)
      ? [rootId, ...getDescendantIds(rootId, tasksRef.current)]
      : []
    if (subtree.length === 0) { setPendingResetRoot(null); return }
    const ids = new Set(subtree)
    setTasks((current) => resetSubtreeStatus(current, ids))
    setPendingResetRoot(null)
    pushToast(`Tâches réinitialisées (${ids.size} nœud${ids.size > 1 ? 's' : ''})`, 'info')
    const root = tasksRef.current.find((task) => task.id === rootId) ?? null
    setHistory((current) => addHistoryEntry(current, {
      id: `hist-${Date.now()}-${historyIdRef.current++}`,
      at: new Date().toISOString(),
      kind: 'reset',
      taskTitle: root?.title ?? '',
      projectId: rootId,
      projectTitle: root?.title ?? '',
    }))
  }, [pendingResetRoot, pushToast])

  const cancelSettings = useCallback(() => {
    setShowSettings(false)
    setPendingImport(null)
    setPendingImportConnections([])
    setPendingWipe(false)
    setWipeText('')
  }, [])

  const handleExport = useCallback(() => {
    if (typeof window === 'undefined') return
    const snapshot = { tasks: tasksRef.current, connections: connectionsRef.current }
    const blob = new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `arbor-${new Date().toISOString().slice(0, 10)}.json`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    window.setTimeout(() => URL.revokeObjectURL(url), 1500)
    pushToast(`Forêt exportée (${snapshot.tasks.length} nœud${snapshot.tasks.length > 1 ? 's' : ''}, ${snapshot.connections.length} lien${snapshot.connections.length > 1 ? 's' : ''})`, 'success')
  }, [pushToast])

  const handleImportFile = useCallback((file: File) => {
    const reader = new FileReader()
    reader.onload = (event) => {
      try {
        const result = event.target?.result
        const parsed = JSON.parse(typeof result === 'string' ? result : '')
        // New format: { tasks: Task[], connections: Connection[] }
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed) && Array.isArray(parsed.tasks)) {
          const validTasks = parsed.tasks.filter(isValidTaskShape)
          const importedTaskIds = new Set<string>(validTasks.map((task: Task) => task.id))
          const validConns = Array.isArray(parsed.connections) ? normalizeConnections(parsed.connections, importedTaskIds) : []
          if (validTasks.length === 0) { pushToast('Aucun nœud valide trouvé', 'warning'); return }
          setPendingImport(validTasks)
          setPendingImportConnections(validConns)
          return
        }
        // Legacy format: plain array of tasks
        if (!Array.isArray(parsed)) { pushToast('Fichier invalide — tableau attendu', 'warning'); return }
        const valid = parsed.filter(isValidTaskShape)
        if (valid.length === 0) { pushToast('Aucun nœud valide trouvé', 'warning'); return }
        setPendingImport(valid)
        setPendingImportConnections([])
      } catch { pushToast('Fichier JSON illisible', 'warning') }
    }
    reader.readAsText(file)
  }, [pushToast])

  const confirmImport = useCallback(() => {
    if (!pendingImport) return
    const n = pendingImport.length
    setTasks(sanitizeTaskTracking(sanitizeTaskResets(ensureRootColors(pendingImport))))
    setConnections(pendingImportConnections)
    setPendingImport(null)
    setPendingImportConnections([])
    setSelectedId(null)
    setShowDetails(false)
    const maxId = pendingImport.reduce((max, item) => {
      const num = parseInt(String(item.id).replace(/\D/g, ''), 10)
      return Number.isFinite(num) && num > max ? num : max
    }, 0)
    if (maxId >= idRef.current) idRef.current = maxId + 1
    const maxConnId = pendingImportConnections.reduce((max, conn) => {
      const num = parseInt(String(conn.id).replace(/\D/g, ''), 10)
      return Number.isFinite(num) && num > max ? num : max
    }, -1)
    connectionIdRef.current = Math.max(connectionIdRef.current, maxConnId + 1)
    pushToast(`Forêt importée (${n} nœud${n > 1 ? 's' : ''})`, 'success')
  }, [pendingImport, pendingImportConnections, pushToast])

  const performWipe = useCallback(() => {
    setTasks([])
    setConnections([])
    setProjectOrder([])
    setHistory([])
    setSelectedId(null)
    setShowDetails(false)
    setLinkMode(false)
    setLinkSource(null)
    setPendingWipe(false)
    setWipeText('')
    pushToast('Forêt vidée', 'info')
  }, [pushToast])

  const storageBytes = useMemo(() => {
    try { return JSON.stringify({ tasks, connections, settings, projectOrder, history }).length } catch { return null }
  }, [connections, history, projectOrder, settings, tasks])

  const handleProjectDragStart = useCallback((event: DragEvent<HTMLButtonElement>, projectId: string) => {
    projectDragMovedRef.current = true
    setDraggedProjectId(projectId)
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('text/plain', projectId)
  }, [])

  const handleProjectDragOver = useCallback((event: DragEvent<HTMLButtonElement>, projectId: string) => {
    event.preventDefault()
    if (draggedProjectId && draggedProjectId !== projectId) {
      event.dataTransfer.dropEffect = 'move'
      setProjectDropTargetId(projectId)
    }
  }, [draggedProjectId])

  const handleProjectDrop = useCallback((event: DragEvent<HTMLButtonElement>, projectId: string) => {
    event.preventDefault()
    const sourceId = draggedProjectId ?? event.dataTransfer.getData('text/plain')
    if (sourceId && sourceId !== projectId) {
      setProjectOrder((current) => moveProjectId(mergeProjectOrder(rootTasks.map((task) => task.id), current), sourceId, projectId))
    }
    setDraggedProjectId(null)
    setProjectDropTargetId(null)
  }, [draggedProjectId, rootTasks])

  const handleProjectDragEnd = useCallback(() => {
    setDraggedProjectId(null)
    setProjectDropTargetId(null)
    window.setTimeout(() => { projectDragMovedRef.current = false }, 0)
  }, [])

  const addConnection = useCallback((fromId: string, toId: string) => {
    if (fromId === toId) return
    // Prevent duplicates
    const exists = connectionsRef.current.some(
      (c) => (c.from === fromId && c.to === toId) || (c.from === toId && c.to === fromId)
    )
    if (exists) { pushToast('Lien déjà existant', 'warning'); return }
    const id = `conn-${connectionIdRef.current++}`
    setConnections((prev) => [...prev, { id, from: fromId, to: toId }])
    pushToast('Branche reliée', 'success')
  }, [pushToast])

  const removeConnection = useCallback((connectionId: string) => {
    setConnections((prev) => prev.filter((c) => c.id !== connectionId))
    pushToast('Lien supprimé', 'info')
  }, [pushToast])

  const connectionsRef = useRef<Connection[]>(connections)
  connectionsRef.current = connections

  const handleLinkModeClick = useCallback((taskId: string) => {
    if (!linkMode) return false
    if (!linkSource) {
      setLinkSource(taskId)
      pushToast('Sélectionnez le second nœud pour créer le lien', 'info')
      return true
    }
    if (linkSource === taskId) {
      setLinkSource(null)
      pushToast('Sélection annulée', 'info')
      return true
    }
    addConnection(linkSource, taskId)
    setLinkSource(null)
    return true
  }, [linkMode, linkSource, addConnection, pushToast])

  const handleCanvasDoubleClick = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element
    if (target.closest('.task-card, .zoom-controls, .minimap, .minimap-expanded, .canvas-hint, .toast-stack, .settings-page')) return
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    const { w, h } = cardDims()
    addTask({
      x: (event.clientX - rect.left - viewport.x) / viewport.zoom - w / 2,
      y: (event.clientY - rect.top - viewport.y) / viewport.zoom - (semanticForestActive ? h / 2 : 35),
    })
  }

  const handleCanvasMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as Element
    if (event.button !== 0 || target.closest('.task-card, .zoom-controls, .minimap, .minimap-expanded, .canvas-hint, .toast-stack, .settings-page')) return
    setDrag({ type: 'pan', start: { x: event.clientX, y: event.clientY }, origin: { x: viewport.x, y: viewport.y } })
  }

  const handleCanvasWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    const target = event.target as Element
    if (target.closest('.zoom-controls, .minimap, .minimap-expanded, .settings-page')) return
    event.preventDefault()
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((viewport.zoom * (event.deltaY > 0 ? 0.92 : 1.08)).toFixed(2))))
    const worldX = (event.clientX - rect.left - viewport.x) / viewport.zoom
    const worldY = (event.clientY - rect.top - viewport.y) / viewport.zoom
    setViewport({ zoom: nextZoom, x: event.clientX - rect.left - worldX * nextZoom, y: event.clientY - rect.top - worldY * nextZoom })
  }

  const handleNodeMouseDown = (event: MouseEvent, task: Task) => {
    if (event.button !== 0) return
    event.stopPropagation()
    if (isSpacePressed) {
      event.preventDefault()
      setDrag({ type: 'pan', start: { x: event.clientX, y: event.clientY }, origin: { x: viewport.x, y: viewport.y } })
      return
    }
    setSelectedId(task.id)
    setShowDetails(true)
    setDrag({ type: 'node', id: task.id, start: { x: event.clientX, y: event.clientY }, origin: task.position })
  }

  useEffect(() => {
    const move = (event: globalThis.MouseEvent) => {
      if (!drag) return
      if (drag.type === 'pan') {
        setViewport((current) => ({ ...current, x: drag.origin.x + event.clientX - drag.start.x, y: drag.origin.y + event.clientY - drag.start.y }))
        return
      }
      const rect = canvasRef.current?.getBoundingClientRect()
      const worldPoint = rect ? { x: (event.clientX - rect.left - viewport.x) / viewport.zoom, y: (event.clientY - rect.top - viewport.y) / viewport.zoom } : null
      // Project-scope guard: when a project is anchored, ignore cards that belong to other
      // projects even if their bounding box overlaps the cursor — we never want drag/drop to
      // silently reparent across worlds.
      const scope = projectScopeIdsRef.current
      const target = worldPoint && visibleTasksRef.current.find((task) => {
        if (task.id === drag.id) return false
        if (scope && !scope.has(task.id)) return false
        const { w: targetWidth, h: targetHeight } = cardDims(task.id)
        return task.position.x <= worldPoint.x && worldPoint.x <= task.position.x + targetWidth && task.position.y <= worldPoint.y && worldPoint.y <= task.position.y + targetHeight
      })
      if (target && !getDescendantIds(drag.id, tasks).has(target.id)) setDropTargetId(target.id)
      else if (!target) setDropTargetId(null)
      updateTask(drag.id, { position: { x: drag.origin.x + (event.clientX - drag.start.x) / viewport.zoom, y: drag.origin.y + (event.clientY - drag.start.y) / viewport.zoom } })
    }
    const up = () => {
      // Re-check scope at drop time too, in case the user switched projects in between.
      const scopeAtDrop = projectScopeIdsRef.current
      if (drag?.type === 'node' && dropTargetId && dropTargetId !== drag.id && !getDescendantIds(drag.id, tasks).has(dropTargetId) && (!scopeAtDrop || scopeAtDrop.has(dropTargetId))) updateTask(drag.id, { parentId: dropTargetId })
      setDropTargetId(null)
      setDrag(null)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
    return () => { window.removeEventListener('mousemove', move); window.removeEventListener('mouseup', up) }
  }, [drag, dropTargetId, selectedId, viewport])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      const isFormField = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target.isContentEditable
      if (isFormField) return
      if (event.key === ' ' && !(target.closest('button'))) { event.preventDefault(); setIsSpacePressed(true); return }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setShowCommand((value) => !value); return }
      if ((event.metaKey || event.ctrlKey) && event.key === ',') { event.preventDefault(); setShowSettings((value) => !value); return }
      if (event.key === 'Escape') { setShowCommand(false); setPendingDelete(null); setQuery(''); cancelSettings(); cancelResetProject(); setShowMinimap(false); setShowActivity(false); if (linkMode) { setLinkMode(false); setLinkSource(null); }; return }
      const modalOpen = showSettings || showCommand || showActivity || pendingDelete !== null || pendingWipe || pendingImport !== null || pendingResetRoot !== null
      // Tab adds a child only when focus sits on the canvas or a task card — never from a
      // form field or a toolbar/sidebar control, and never with Shift (backwards tabbing
      // must stay free so keyboard users can leave a focused card).
      if (event.key === 'Tab' && !event.shiftKey && selectedTask && !modalOpen) {
        const isControl = target.closest('button, input, textarea, select, a')
        if (!isControl || target.closest('.task-card')) {
          event.preventDefault()
          addTask({ x: selectedTask.position.x + 300, y: selectedTask.position.y }, selectedTask.id)
        }
      }
      // Enter creates a SIBLING: same parent as the selected task so the user stays inside
      // the current project. Per the original PRD brief ("Tab → child, Enter → sibling");
      // the earlier "Enter creates a new root" behavior silently ripped the user out of
      // their project (the new root's anchor became the active one). For roots themselves
      // — which have no siblings — Enter falls back to creating another root at the offset.
      if (event.key === 'Enter' && selectedTask && !modalOpen) {
        event.preventDefault()
        const siblingPos = { x: selectedTask.position.x, y: selectedTask.position.y + 115 }
        addTask(siblingPos, selectedTask.parentId)
      }
    }
    const onKeyUp = (event: KeyboardEvent) => { if (event.key === ' ') setIsSpacePressed(false) }
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    return () => { window.removeEventListener('keydown', onKeyDown); window.removeEventListener('keyup', onKeyUp) }
  }, [addTask, cancelResetProject, cancelSettings, linkMode, pendingDelete, pendingImport, pendingResetRoot, pendingWipe, selectedTask, showCommand, showActivity, showSettings])

  const adjustZoom = (delta: number) => setViewport((current) => ({ ...current, zoom: Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number((current.zoom + delta).toFixed(2)))) }))
  const fitView = () => setViewport({ x: 35, y: 8, zoom: 0.86 })
  const semanticForestActive = settings.semanticZoom && viewport.zoom < 0.68
  const cardDims = (id?: string | null): { w: number; h: number } => {
    if (semanticForestActive) return { w: id && id === selectedId ? 96 : 82, h: 22 }
    return { w: 190, h: 126 }
  }
  const getEdgePath = (parent: Task, child: Task) => {
    const { w: cardWidth, h: cardHeight } = cardDims(parent.id)
    const sx = parent.position.x + cardWidth
    const sy = parent.position.y + cardHeight / 2
    const tx = child.position.x
    const ty = child.position.y + cardHeight / 2
    const bend = Math.max(90, Math.abs(tx - sx) * 0.48)
    return `M ${sx} ${sy} C ${sx + bend} ${sy}, ${tx - bend} ${ty}, ${tx} ${ty}`
  }

  const getConnectionPath = (from: Task, to: Task) => {
    // Connections are undirected. Canonicalize them from the visually left card to the
    // visually right card, so linking A → B and B → A produces the exact same branch stroke.
    // This is what keeps the line identical whether the user starts from the front or back.
    const fromIsLeft = from.position.x < to.position.x
      || (from.position.x === to.position.x && from.position.y <= to.position.y)
    return fromIsLeft ? getEdgePath(from, to) : getEdgePath(to, from)
  }

  const pendingDeleteTask = pendingDelete ? tasks.find((task) => task.id === pendingDelete) : null
  const pendingResetTask = pendingResetRoot ? tasks.find((task) => task.id === pendingResetRoot) : null
  const pendingResetSubtreeSize = pendingResetTask ? pendingResetTask.parentId === undefined ? 1 + getDescendantIds(pendingResetTask.id, tasks).size : 0 : 0

  return (
    <main className={`app-shell ${showDetails ? 'with-details' : ''}`}>
      <aside className="sidebar">
        <div className="brand"><div className="brand-mark"><Icon name="leaf" size={20} /></div><span>arbor</span></div>
        <div className="workspace-switcher"><div className="workspace-avatar">A</div><div><strong>Mémoire PC</strong><span>fichier partagé entre navigateurs</span></div></div>
        <div className="sidebar-section-label">VUE D'ENSEMBLE</div>
        <nav className="sidebar-nav">
          <button className="nav-item" onClick={() => { setSelectedId(null); setShowDetails(false); setIsFocusMode(false) }} title="Désélectionner et voir tous les projets"><Icon name="grid" /><span>Ma forêt</span><span className="nav-count">{tasks.length}</span></button>
        </nav>
        <div className="sidebar-section-label projects-label">PROJETS</div>
        <div className="project-list">
          {rootTasks.map((task) => {
            const descendantCount = tasks.filter((child) => child.parentId === task.id).length
            return (
              <button
                key={task.id}
                draggable
                className={`project-item ${activeRootId === task.id ? 'active-project' : ''} ${draggedProjectId === task.id ? 'dragging-project' : ''} ${projectDropTargetId === task.id ? 'project-drop-target' : ''}`}
                onClick={() => {
                  if (projectDragMovedRef.current) return
                  setSelectedId(task.id)
                  setShowDetails(true)
                }}
                onDragStart={(event) => handleProjectDragStart(event, task.id)}
                onDragOver={(event) => handleProjectDragOver(event, task.id)}
                onDrop={(event) => handleProjectDrop(event, task.id)}
                onDragEnd={handleProjectDragEnd}
                title="Cliquer pour ouvrir · glisser pour réorganiser la liste"
              >
                <span className="project-drag-grip" aria-hidden="true">⋮⋮</span>
                <span className="project-dot" style={{ background: taskColors.get(task.id) ?? undefined }} />
                <span className="project-title">{task.title}</span>
                {descendantCount > 0 && <span className="project-count">{descendantCount}</span>}
              </button>
            )
          })}
          <button className="add-project" onClick={() => addTask({ x: 220, y: 120 })}><Icon name="plus" size={14} />Nouveau projet</button>
        </div>
        <div className="sidebar-bottom">
          <div className="profile"><div className="profile-avatar">🌳</div><div><strong>Arbor</strong><span>v0.1 · local</span></div></div>
        </div>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div className="topbar-context">
            {activeRootTask ? (
              <>
                <span className="project-dot" style={{ background: taskColors.get(activeRootTask.id) ?? undefined }} />
                <span className="topbar-context-title">{activeRootTask.title}</span>
                <button
                  type="button"
                  className="topbar-context-reset"
                  aria-label={`Réinitialiser ${activeRootTask.title}`}
                  title="Tout recommencer ce projet"
                  onClick={() => requestResetProject(activeRootTask.id)}
                >
                  <Icon name="reset" size={12} />
                </button>
              </>
            ) : (
              <span className="topbar-context-empty">Ma forêt</span>
            )}
          </div>
          <div className="topbar-actions">
            <button className="search-trigger" onClick={() => setShowCommand(true)} title="Rechercher (⌘ K)"><Icon name="search" size={15} /><span>Rechercher</span><kbd>⌘ K</kbd></button>
            <button className="icon-button" aria-label="Activité" title="Activité — calendrier de vos journées" onClick={() => setShowActivity(true)}><Icon name="calendar" size={17} /></button>
            <button className="icon-button" aria-label="Paramètres" title="Paramètres (⌘ ,)" onClick={() => setShowSettings(true)}><Icon name="gear" size={17} /></button>
          </div>
        </header>
        <div className="canvas-toolbar">
          <div className="canvas-title"><span>{activeRootTask ? 'Projet en cours' : 'Ma forêt'}</span><span className="toolbar-divider" /><span className="muted-label">{isFocusMode ? 'Branche isolée du reste du projet' : activeRootTask ? 'Sous-tâches et descendants visibles' : 'Tous les projets côte à côte'}</span></div>
          <div className="toolbar-actions">
            <button className={`toolbar-button ${focusEffective ? 'selected-tool' : ''}`} onClick={handleFocusToggle} title="Isoler une branche"><Icon name="focus" size={15} />Focus</button>
            <button className={`toolbar-button ${linkMode ? 'link-tool-active' : ''}`} onClick={() => { setLinkMode((v) => !v); setLinkSource(null) }} title="Relier deux branches"><Icon name="branch" size={15} />Relier</button>
            <button className="toolbar-button primary-tool" onClick={() => addTask({ x: 220, y: 120 })} title="Ajouter une tâche"><Icon name="plus" size={15} />Ajouter</button>
          </div>
        </div>

        <div ref={canvasRef} className={`canvas ${drag ? 'is-dragging' : ''} ${semanticForestActive ? 'semantic-forest' : 'semantic-detail'} ${linkMode ? 'link-mode' : ''}`} onMouseDown={handleCanvasMouseDown} onWheel={handleCanvasWheel} onDoubleClick={handleCanvasDoubleClick}>
          {visibleTasks.length < 4 && !linkMode && <div className="canvas-hint"><span className="hint-key">Double-clic</span><span>pour créer une tâche</span></div>}
          {linkMode && <div className="canvas-hint link-hint"><span className="hint-key">Relier</span><span>{linkSource ? 'Cliquez sur le second nœud' : 'Cliquez sur le premier nœud'}</span><span className="hint-separator">·</span><span className="hint-key">ESC</span><span>pour annuler</span></div>}
          <div className="zoom-controls">
            <button onClick={() => adjustZoom(0.1)} aria-label="Zoom avant" title="Zoom avant"><Icon name="zoomIn" /></button>
            <div className="zoom-value">{Math.round(viewport.zoom * 100)}%</div>
            <button onClick={() => adjustZoom(-0.1)} aria-label="Zoom arrière" title="Zoom arrière"><Icon name="zoomOut" /></button>
            <div className="control-separator" />
            <button onClick={fitView} aria-label="Recentrer" title="Recentrer la vue"><Icon name="target" /></button>
          </div>
          <div className="canvas-world" style={{ transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` }}>
            <svg className="edges" width="3000" height="2000" viewBox="0 0 3000 2000" aria-hidden="true">
              {visibleTasks.map((task) => {
                const parent = visibleTasks.find((candidate) => candidate.id === task.parentId)
                const color = taskColors.get(task.id)
                return parent ? <path key={task.id} className="edge-path" d={getEdgePath(parent, task)} style={color ? { stroke: color, opacity: 0.55 } : undefined} /> : null
              })}
              {connections.map((conn) => {
                const fromTask = visibleTasks.find((t) => t.id === conn.from)
                const toTask = visibleTasks.find((t) => t.id === conn.to)
                if (!fromTask || !toTask) return null
                return <path key={conn.id} className="connection-path" d={getConnectionPath(fromTask, toTask)} onClick={() => removeConnection(conn.id)} />
              })}
            </svg>
            {visibleTasks.map((task, index) => <TaskCard key={task.id} task={task} color={taskColors.get(task.id)} enterDelay={Math.min(index * 12, 250)} selected={selectedId === task.id} dropTarget={dropTargetId === task.id} linkSource={linkSource === task.id} now={now} onMouseDown={handleNodeMouseDown} onSelect={(id) => { if (linkMode) { handleLinkModeClick(id); return }; setSelectedId(id); setShowDetails(true) }} onToggle={toggleTask} onAddChild={(id) => addTask({ x: 0, y: 0 }, id)} onRequestDelete={(id) => requestDelete(id)} />)}
          </div>
          <div className="canvas-legend"><span><i className="legend-dot progress-dot" />En cours</span></div>
          <MiniMap
            tasks={visibleTasks}
            allTasks={tasks}
            selectedId={selectedId}
            connections={connections}
            expanded={showMinimap}
            onOpen={() => setShowMinimap(true)}
            onClose={() => setShowMinimap(false)}
          />
        </div>
      </section>

      {showDetails && <aside className="details-panel">
        <div className="details-header"><span className="eyebrow">DÉTAIL DE LA TÂCHE</span><button className="close-button" onClick={() => setShowDetails(false)} aria-label="Fermer"><Icon name="close" size={17} /></button></div>
        {selectedTask ? <>
          <div className={`detail-icon ${statusClass[selectedTask.status]}`}><Icon name={selectedTask.status === 'completed' ? 'check' : selectedTask.status === 'in_progress' ? 'spark' : 'leaf'} size={22} /></div>
          <input className="detail-title" value={selectedTask.title} onChange={(event) => updateTask(selectedTask.id, { title: event.target.value })} aria-label="Titre de la tâche" />

          <div className="detail-field"><label>TYPE</label><div className="status-picker">{(['status', 'percent', 'count'] as TrackingKind[]).map((kind) => { const active = (selectedTask.tracking?.kind ?? 'status') === kind; return <button key={kind} type="button" className={`status-choice ${active ? 'active-choice' : ''}`} onClick={() => setTracking(selectedTask.id, trackingForKind(selectedTask, kind))}><span className="choice-dot" />{TRACKING_LABELS[kind]}</button> })}</div></div>
          {(selectedTask.tracking?.kind ?? 'status') === 'status'
            ? <div className="detail-field"><label>ÉTAT</label><div className="status-picker">{(['todo', 'in_progress', 'completed'] as Status[]).map((status) => <button key={status} type="button" className={selectedTask.status === status ? `status-choice active-choice ${statusClass[status]}` : 'status-choice'} onClick={() => setTaskStatus(selectedTask.id, status)}><span className="choice-dot" />{statusLabel[status]}</button>)}</div></div>
            : selectedTask.tracking?.kind === 'percent'
              ? <div className="detail-field"><label>PROGRESSION</label><PercentControl value={selectedTask.tracking.value} onChange={(value) => setTracking(selectedTask.id, { kind: 'percent', value })} /></div>
              : selectedTask.tracking?.kind === 'count'
                ? <div className="detail-field"><label>COMPTEUR</label><CountControl value={selectedTask.tracking.value} target={selectedTask.tracking.target} onChange={(patch) => setTracking(selectedTask.id, { kind: 'count', ...patch })} /></div>
                : null}
          {!selectedTask.parentId && <div className="detail-field"><label>COULEUR DU PROJET</label><div className="color-row">{PROJECT_PALETTE.map((color) => <button key={color} type="button" className={`color-swatch ${selectedTask.color === color ? 'active' : ''}`} style={{ background: color }} onClick={() => updateTask(selectedTask.id, { color })} aria-label={`Couleur ${color}`} title={color} />)}<button type="button" className="color-random" onClick={() => updateTask(selectedTask.id, { color: pickProjectColor(tasks) })} title="Tirer une couleur au hasard">Aléa</button></div></div>}
          {!selectedTask.parentId && <div className="detail-field"><label>RÉINITIALISATION AUTO</label><ResetPicker value={selectedTask.reset} onPick={(reset) => updateTask(selectedTask.id, { reset })} now={now} /></div>}
          <div className="detail-field"><label>DESCRIPTION</label><textarea value={selectedTask.description} onChange={(event) => updateTask(selectedTask.id, { description: event.target.value })} rows={4} /></div>
          <div className="detail-field"><label htmlFor="due-input">RAPPEL</label><DueControl
            due={selectedTask.due}
            dueKind={selectedTask.dueKind}
            now={now}
            onChange={(patch: DuePatch) => updateTask(selectedTask.id, patch)}
          /></div>
          <div className="detail-field"><label>DOCUMENTS LIÉS</label><DocLinks task={selectedTask} docs={docsCatalog} onAttach={attachDoc} onDetach={detachDoc} /></div>
          <div className="detail-actions">
            <button title="Supprimer" aria-label="Supprimer la tâche" onClick={() => requestDelete(selectedTask.id)}><Icon name="trash" size={15} /></button>
          </div>
        </> : <div className="empty-details">Sélectionnez un nœud dans la forêt pour afficher ses détails.</div>}
      </aside>}

      <div className="bottom-status"><span><i className={`sync-dot ${saveFailed ? 'sync-dot-error' : ''}`} />{saveFailed ? 'Échec de sauvegarde' : 'Sauvegardé'}</span><span className="status-separator" /><span>{tasks.length === 0 ? 'forêt vide — double-clic pour commencer' : `${tasks.length} nœud${tasks.length > 1 ? 's' : ''} en mémoire`}</span>{connections.length > 0 && <><span className="status-separator" /><span>{connections.length} lien{connections.length > 1 ? 's' : ''}</span></>}<span className="status-spacer" /><span>Panoramique <kbd>Espace</kbd></span><span>Zoom <kbd>molette</kbd></span></div>

      {showCommand && <CommandPalette query={query} setQuery={setQuery} onClose={() => { setShowCommand(false); setQuery('') }} onFocus={handleFocusToggle} onAdd={() => { addTask({ x: 220, y: 120 }); setShowCommand(false); setQuery('') }} />}

      {showActivity && <ActivityView history={history} now={now} colors={taskColors} onClose={() => setShowActivity(false)} />}

      {pendingDeleteTask && <ConfirmDelete title={pendingDeleteTask.title} onCancel={() => setPendingDelete(null)} onConfirm={confirmDelete} />}
      {pendingResetTask && <ResetConfirm count={pendingResetSubtreeSize} projectTitle={pendingResetTask.title} onCancel={cancelResetProject} onConfirm={confirmResetProject} />}

      {showSettings && <SettingsPage
        settings={settings}
        setSettings={setSettings}
        tasks={tasks}
        now={now}
        onClose={cancelSettings}
        onExport={handleExport}
        onImport={handleImportFile}
        onConfirmImport={confirmImport}
        onWipe={() => setPendingWipe(true)}
        pendingImport={pendingImport}
        setPendingImport={(next) => { setPendingImport(next); if (!next) setPendingImportConnections([]) }}
        pendingWipe={pendingWipe}
        wipeText={wipeText}
        setWipeText={setWipeText}
        onConfirmWipe={performWipe}
        onCancelWipe={() => setPendingWipe(false)}
        storageBytes={storageBytes}
      />}

      <ToastStack toasts={toasts} />
    </main>
  )
}

function getDescendantIds(rootId: string, source: Task[]) {
  const descendants = new Set<string>()
  const visit = (parentId: string) => source.forEach((task) => {
    if (task.parentId === parentId && !descendants.has(task.id)) {
      descendants.add(task.id)
      visit(task.id)
    }
  })
  visit(rootId)
  return descendants
}

function getAncestorIds(nodeId: string, source: Task[]) {
  const ancestors = new Set<string>()
  let current = source.find((task) => task.id === nodeId)
  while (current?.parentId) {
    ancestors.add(current.parentId)
    current = source.find((task) => task.id === current?.parentId)
  }
  return ancestors
}

// Filtre de visibilité du canvas. Volontairement SANS paramètre de statut : aucune
// terminaison ne peut masquer une tâche ou une branche entière. Seuls la recherche,
// le mode focus et le périmètre du projet actif restreignent l'affichage.
function filterCanvasTasks(tasks: Task[], opts: { query: string; focusIds: Set<string> | null; projectScopeIds: Set<string> | null }) {
  const normalized = opts.query.trim().toLowerCase()
  return tasks.filter((task) => {
    const matchesQuery = !normalized || task.title.toLowerCase().includes(normalized)
    const matchesFocus = !opts.focusIds || opts.focusIds.has(task.id)
    const matchesProject = !opts.projectScopeIds || opts.projectScopeIds.has(task.id)
    return matchesQuery && matchesFocus && matchesProject
  })
}

function PercentControl({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  return (
    <div className="percent-control">
      <div className="percent-line">
        <input className="percent-slider" type="range" min={0} max={100} step={1} value={value} onChange={(event) => onChange(Number(event.target.value))} aria-label="Progression en pourcentage" />
        <input className="percent-number" type="number" min={0} max={100} value={value} onChange={(event) => onChange(Math.max(0, Math.min(100, Math.round(Number(event.target.value) || 0))))} aria-label="Valeur en pourcentage" />
      </div>
      <div className="percent-hint">{value >= 100 ? 'Terminée à 100 %' : value > 0 ? `${100 - value} % restants` : 'À faire — glissez pour progresser'}</div>
    </div>
  )
}

function CountControl({ value, target, onChange }: { value: number; target?: number; onChange: (patch: { value: number; target?: number }) => void }) {
  return (
    <div className="count-control">
      <div className="count-line">
        <button className="count-step" type="button" onClick={() => onChange({ value: Math.max(0, value - 1), target })} aria-label="Décrémenter" title="−1">−</button>
        <input className="count-number" type="number" min={0} value={value} onChange={(event) => onChange({ value: Math.max(0, Math.round(Number(event.target.value) || 0)), target })} aria-label="Valeur du compteur" />
        <button className="count-step" type="button" onClick={() => onChange({ value: value + 1, target })} aria-label="Incrémenter" title="+1">+</button>
      </div>
      <label className="count-target"><span>Cible (optionnelle)</span><input type="number" min={1} placeholder="—" value={target ?? ''} onChange={(event) => { const raw = event.target.value; onChange({ value, target: raw === '' ? undefined : Math.max(1, Math.round(Number(raw) || 0)) }) }} aria-label="Cible du compteur" /></label>
      {target != null && <div className="percent-hint">{value >= target ? 'Cible atteinte — terminée' : `${target - value} restants avant la cible`}</div>}
    </div>
  )
}

function TaskCard({ task, color, enterDelay, selected, dropTarget, linkSource, now, onMouseDown, onSelect, onToggle, onAddChild, onRequestDelete }: { task: Task; color: string | null | undefined; enterDelay: number; selected: boolean; dropTarget: boolean; linkSource: boolean; now: Date; onMouseDown: (event: MouseEvent, task: Task) => void; onSelect: (id: string) => void; onToggle: (id: string) => void; onAddChild: (id: string) => void; onRequestDelete: (id: string) => void }) {
  // Prefer the live countdown when the value is structured; fall back to the legacy free-text
  // label so existing data still reads naturally until a future edit upgrades it.
  const dueDisplay = task.dueKind && task.due ? formatRelativeDue(task.due, task.dueKind, now) : null
  const legacyDue = !task.dueKind && (task.due ?? '').trim() ? task.due!.trim() : null
  const dueLabel = dueDisplay?.text ?? legacyDue
  const dueTone = dueDisplay?.tone ?? null
  const trackingView = trackingDisplay(task)
  return <article className={`task-card ${selected ? 'selected-task' : ''} ${dropTarget ? 'drop-target' : ''} ${linkSource ? 'link-source' : ''} ${statusClass[task.status]}`} style={{ left: task.position.x, top: task.position.y, borderLeft: `2px solid ${color ?? 'transparent'}`, animationDelay: `${enterDelay}ms` }} onMouseDown={(event) => onMouseDown(event, task)} onClick={(event) => { event.stopPropagation(); onSelect(task.id) }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onSelect(task.id) } }} tabIndex={0} role="button" aria-label={`Tâche ${task.title}`}>
    <div className="task-card-top">{trackingView
      ? <span className="task-tracking-value">{trackingView.label}</span>
      : <><button className={`task-check ${task.status === 'completed' ? 'checked' : ''}`} onMouseDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onToggle(task.id) }} aria-label="Basculer l'état"><Icon name="check" size={13} /></button><span className="task-status-label">{statusLabel[task.status]}</span></>}</div>
    <h3>{task.title}</h3>
    {trackingView && trackingView.ratio !== null && <div className="card-progress"><div className={`card-progress-fill ${task.status === 'completed' ? 'done' : ''}`} style={{ width: `${Math.round(trackingView.ratio * 100)}%` }} /></div>}
    <p>{task.description}</p><div className="task-card-bottom">{dueLabel && <span className={`task-due ${dueTone ? `tone-${dueTone}` : ''}`}>{dueLabel}</span>}</div>
    {selected && <button className="node-add" onMouseDown={(event) => event.stopPropagation()} onClick={(event) => { event.stopPropagation(); onAddChild(task.id) }} aria-label="Ajouter une sous-tâche"><Icon name="plus" size={16} /></button>}
  </article>
}

function DueControl({ due, dueKind, now, onChange }: { due?: string; dueKind?: DueKind; now: Date; onChange: (patch: DuePatch) => void }) {
  // The control remembers which tab the user picked (date vs timer) between renders; we sync
  // it with the prop only when the external `dueKind` actually changes (e.g. selecting a
  // different task) so a local tab switch isn't wiped on every keystroke.
  const [mode, setMode] = useState<DueKind>(dueKind ?? 'date')
  useEffect(() => { setMode(dueKind ?? 'date') }, [dueKind])

  const dateInputValue = useMemo(() => mode === 'date' ? isoToLocalDateInput(due) : '', [mode, due])
  const [timerAmount, setTimerAmount] = useState<string>('25')
  const [timerUnit, setTimerUnit] = useState<'min' | 'h' | 'd'>('min')

  const display = formatRelativeDue(due, dueKind, now)

  return (
    <div className="due-control">
      <div className="due-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'date'}
          className={`due-tab ${mode === 'date' ? 'active-due-tab' : ''}`}
          onClick={() => setMode('date')}
          title="Choisir une date précise"
        >
          <Icon name="calendar" size={12} />Échéance
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'timer'}
          className={`due-tab ${mode === 'timer' ? 'active-due-tab' : ''}`}
          onClick={() => setMode('timer')}
          title="Définir un compte à rebours"
        >
          <Icon name="clock" size={12} />Compteur
        </button>
        {due && dueKind && (
          <button
            type="button"
            className="due-clear"
            aria-label="Retirer le rappel"
            title="Retirer le rappel"
            onClick={() => onChange({ due: undefined, dueKind: undefined })}
          >
            <Icon name="close" size={13} />
          </button>
        )}
      </div>

      <div className="due-input-row">
        {mode === 'date' ? (
          <input
            type="date"
            className="due-date-input"
            value={dateInputValue}
            onChange={(event) => {
              const next = parseDateInput(event.target.value, now)
              if (next) onChange({ due: next, dueKind: 'date' })
            }}
            aria-label="Date du rappel"
          />
        ) : (
          <div className="due-timer-row">
            <input
              type="number"
              min={1}
              max={999}
              className="due-timer-amount"
              value={timerAmount}
              onChange={(event) => {
                const next = event.target.value
                setTimerAmount(next)
                const iso = parseTimerInput(Number(next), timerUnit, now)
                if (iso) onChange({ due: iso, dueKind: 'timer' })
              }}
              aria-label="Durée du minuteur"
            />
            <select
              className="due-timer-unit"
              value={timerUnit}
              onChange={(event) => {
                const unit = event.target.value as 'min' | 'h' | 'd'
                setTimerUnit(unit)
                const iso = parseTimerInput(Number(timerAmount), unit, now)
                if (iso) onChange({ due: iso, dueKind: 'timer' })
              }}
              aria-label="Unité du minuteur"
            >
              <option value="min">min</option>
              <option value="h">h</option>
              <option value="d">j</option>
            </select>
          </div>
        )}
      </div>

      {display && (
        <div className={`due-countdown tone-${display.tone}`} aria-live="polite">
          <Icon name={dueKind === 'timer' ? 'clock' : 'calendar'} size={11} />
          <span>{display.text}</span>
        </div>
      )}
      {!display && (
        <div className="due-countdown due-countdown-empty">Aucun rappel — choisissez une date ou une durée.</div>
      )}
    </div>
  )
}

// Choix du cycle de réinitialisation automatique (Jamais / jour / semaine / mois). Le premier
// choix pose l'ancre (lastResetAt = maintenant) : le premier reset arrive après une période.
function ResetPicker({ value, onPick, now }: { value: ResetSchedule | undefined; onPick: (reset: ResetSchedule | undefined) => void; now: Date }) {
  const pick = (every: ResetEvery) => onPick({ every, lastResetAt: value?.lastResetAt ?? new Date().toISOString() })
  return (
    <div className="reset-picker">
      <button type="button" className={`reset-choice ${!value ? 'active-choice' : ''}`} onClick={() => onPick(undefined)}>Jamais</button>
      {RESET_EVERY_OPTIONS.map((every) => (
        <button key={every} type="button" className={`reset-choice ${value?.every === every ? 'active-choice' : ''}`} onClick={() => pick(every)}>{RESET_LABELS[every]}</button>
      ))}
      {value && (
        <div className="due-countdown">
          <Icon name="reset" size={11} />
          <span>{value.lastResetAt
            ? `Prochain reset ${formatResetCountdown(nextResetAtMs(value.lastResetAt, value.every), now)} · ${RESET_LABELS[value.every].toLowerCase()}`
            : `Premier reset ${formatResetCountdown(now.getTime() + RESET_PERIOD_MS[value.every], now)}`}</span>
        </div>
      )}
    </div>
  )
}

// ===== Documents liés (module Docs) =====
// Section du panneau de détail : liste les documents Docs rattachés à la
// tâche, permet d'en rattacher d'autres via un mini-picker de recherche,
// de détacher, et d'ouvrir le document dans l'app Docs (?doc=<id>).
type DocCatalogItem = { id: string; title: string; content: string; tags: string[]; updatedAt: string }

function DocLinks({ task, docs, onAttach, onDetach }: { task: Task; docs: DocCatalogItem[]; onAttach: (docId: string) => void; onDetach: (docId: string) => void }) {
  const [pickerOpen, setPickerOpen] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')
  const docIds = task.docIds ?? []
  const available = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase()
    return docs
      .filter((d) => !docIds.includes(d.id))
      .filter((d) => !q || d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q) || d.tags.some((t) => t.toLowerCase().includes(q)))
      .slice(0, 8)
  }, [docs, task.docIds, pickerQuery])
  return (
    <div className="doc-links">
      {docIds.map((id) => {
        const doc = docs.find((d) => d.id === id)
        return doc ? (
          <div key={id} className="doc-link-item">
            <a className="doc-link-title" href={`${DOCS_APP_URL}/?doc=${id}`} target="_blank" rel="noreferrer" title="Ouvrir dans Docs">{doc.title || 'Sans titre'}</a>
            <button type="button" className="doc-link-detach" onClick={() => onDetach(id)} title="Détacher" aria-label="Détacher le document">×</button>
          </div>
        ) : (
          <div key={id} className="doc-link-item doc-link-missing">
            <span className="doc-link-title">Document supprimé</span>
            <button type="button" className="doc-link-detach" onClick={() => onDetach(id)} title="Détacher" aria-label="Détacher le document">×</button>
          </div>
        )
      })}
      {pickerOpen ? (
        <div className="doc-picker">
          <input className="doc-picker-input" placeholder="Rechercher un document…" value={pickerQuery} onChange={(event) => setPickerQuery(event.target.value)} autoFocus />
          {available.length === 0 ? (
            <div className="doc-picker-empty">Aucun document disponible</div>
          ) : (
            available.map((d) => (
              <button key={d.id} type="button" className="doc-picker-choice" onClick={() => { onAttach(d.id); setPickerOpen(false); setPickerQuery('') }}>
                <span className="doc-picker-choice-title">{d.title || 'Sans titre'}</span>
                {d.tags.length > 0 && <span className="doc-picker-choice-tags">{d.tags.join(', ')}</span>}
              </button>
            ))
          )}
        </div>
      ) : (
        <button type="button" className="doc-link-add" onClick={() => setPickerOpen(true)}>+ Rattacher un document</button>
      )}
    </div>
  )
}

function MiniMap({ tasks, allTasks, selectedId, connections, expanded, onOpen, onClose }: { tasks: Task[]; allTasks: Task[]; selectedId: string | null; connections: Connection[]; expanded: boolean; onOpen: () => void; onClose: () => void }) {
  const clamp = (n: number) => Math.max(0, Math.min(100, n))
  const [overviewZoom, setOverviewZoom] = useState(1)
  const [overviewPan, setOverviewPan] = useState({ x: 0, y: 0 })
  const overviewDrag = useRef<{ startX: number; startY: number; originX: number; originY: number } | null>(null)
  const overviewRef = useRef<HTMLDivElement>(null)

  const bounds = useMemo(() => {
    if (allTasks.length === 0) return { minX: 0, minY: 0, width: 1000, height: 600 }
    const xs = allTasks.map((task) => task.position.x)
    const ys = allTasks.map((task) => task.position.y)
    const minX = Math.min(...xs) - 120
    const minY = Math.min(...ys) - 100
    return {
      minX,
      minY,
      width: Math.max(1000, Math.max(...xs) - minX + 260),
      height: Math.max(600, Math.max(...ys) - minY + 220),
    }
  }, [allTasks])

  // Chaque nœud de la minimap prend la couleur de son projet (les nœuds terminés restent
  // neutres — leur opacité réduite ne se lit pas à cette échelle).
  const miniColors = useMemo(() => {
    const map = new Map<string, string | null>()
    for (const task of allTasks) map.set(task.id, projectColorFor(task, allTasks))
    return map
  }, [allTasks])

  useEffect(() => {
    if (!expanded) {
      setOverviewZoom(1)
      setOverviewPan({ x: 0, y: 0 })
    }
  }, [expanded])

  const nodePosition = (task: Task) => ({
    left: `${clamp(((task.position.x - bounds.minX) / bounds.width) * 100)}%`,
    top: `${clamp(((task.position.y - bounds.minY) / bounds.height) * 100)}%`,
  })

  const handleOverviewPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('button')) return
    overviewDrag.current = { startX: event.clientX, startY: event.clientY, originX: overviewPan.x, originY: overviewPan.y }
    try { overviewRef.current?.setPointerCapture(event.pointerId) } catch {
      // Some test/embedded browser environments do not expose pointer capture; dragging
      // still works through the element's pointer events without it.
    }
  }
  const handleOverviewPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const drag = overviewDrag.current
    if (!drag) return
    setOverviewPan({ x: drag.originX + event.clientX - drag.startX, y: drag.originY + event.clientY - drag.startY })
  }
  const handleOverviewPointerUp = () => { overviewDrag.current = null }
  const handleOverviewWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault()
    setOverviewZoom((current) => Math.min(4, Math.max(.5, Number((current * (event.deltaY > 0 ? .9 : 1.1)).toFixed(2)))))
  }

  const overviewContent = <div
    ref={overviewRef}
    className="minimap-canvas minimap-canvas-large"
    onPointerDown={handleOverviewPointerDown}
    onPointerMove={handleOverviewPointerMove}
    onPointerUp={handleOverviewPointerUp}
    onPointerCancel={handleOverviewPointerUp}
    onLostPointerCapture={handleOverviewPointerUp}
    onWheel={handleOverviewWheel}
  >
    <div className="minimap-overview-world" style={{ transform: `translate(${overviewPan.x}px, ${overviewPan.y}px) scale(${overviewZoom})` }}>
      <svg className="minimap-edges" viewBox={`0 0 ${bounds.width} ${bounds.height}`} preserveAspectRatio="none" aria-hidden="true">
        {connections.map((connection) => {
          const from = allTasks.find((task) => task.id === connection.from)
          const to = allTasks.find((task) => task.id === connection.to)
          if (!from || !to) return null
          return <line key={connection.id} x1={from.position.x - bounds.minX} y1={from.position.y - bounds.minY} x2={to.position.x - bounds.minX} y2={to.position.y - bounds.minY} />
        })}
        {allTasks.map((task) => {
          const parent = allTasks.find((candidate) => candidate.id === task.parentId)
          return parent ? <line key={`parent-${task.id}`} x1={parent.position.x - bounds.minX} y1={parent.position.y - bounds.minY} x2={task.position.x - bounds.minX} y2={task.position.y - bounds.minY} /> : null
        })}
      </svg>
      {allTasks.map((task) => <span key={task.id} className={`mini-node mini-node-large ${task.id === selectedId ? 'mini-selected' : ''} ${task.status}`} style={{ ...nodePosition(task), background: task.status === 'completed' ? undefined : (miniColors.get(task.id) ?? undefined) }} />)}
    </div>
    <div className="minimap-pan-hint">Glisser pour déplacer · molette pour zoomer</div>
  </div>

  if (expanded) return <div className="minimap-expanded" role="dialog" aria-modal="true" aria-label="Vue d'ensemble de toute la forêt">
    <div className="minimap-expanded-header"><div><span className="eyebrow">VUE D'ENSEMBLE</span><strong>La forêt entière</strong><small>{allTasks.length} nœud{allTasks.length > 1 ? 's' : ''} · tous les projets, même hors de la vue actuelle</small></div><div className="minimap-expanded-actions"><span className="overview-zoom-value">{Math.round(overviewZoom * 100)}%</span><button type="button" className="overview-zoom-button" onClick={() => setOverviewZoom((value) => Math.min(4, Number((value + .1).toFixed(2))))} aria-label="Zoom avant"><Icon name="zoomIn" size={15} /></button><button type="button" className="overview-zoom-button" onClick={() => setOverviewZoom((value) => Math.max(.5, Number((value - .1).toFixed(2))))} aria-label="Zoom arrière"><Icon name="zoomOut" size={15} /></button><button type="button" className="overview-zoom-button" onClick={() => { setOverviewZoom(1); setOverviewPan({ x: 0, y: 0 }) }} aria-label="Réinitialiser la vue"><Icon name="target" size={15} /></button><button type="button" className="minimap-close" onClick={onClose} aria-label="Fermer la vue d'ensemble" title="Fermer"><Icon name="close" size={19} /></button></div></div>
    {overviewContent}
  </div>

  return <div className="minimap"><button type="button" className="minimap-header" onClick={onOpen} aria-label="Agrandir la minimap" title="Voir toute la forêt"><span>MINIMAP</span><Icon name="expand" size={13} /></button><div className="minimap-canvas">{tasks.map((task) => <span key={task.id} className={`mini-node ${task.id === selectedId ? 'mini-selected' : ''} ${task.status}`} style={{ ...nodePosition(task), background: task.status === 'completed' ? undefined : (miniColors.get(task.id) ?? undefined) }} />)}</div></div>
}

// ===== Infographie « Activité » : heatmap des 14 dernières semaines + détail par jour =====
function ActivityView({ history, now, colors, onClose }: { history: HistoryEntry[]; now: Date; colors: Map<string, string | null>; onClose: () => void }) {
  const todayKey = localDayKey(now)
  const [selectedDay, setSelectedDay] = useState<string>(todayKey)

  const counts = useMemo(() => completionsPerDay(history), [history])
  const byDay = useMemo(() => groupHistoryByDay(history), [history])
  const streak = useMemo(() => completionStreak(history, now), [history, now])
  const totalDone = useMemo(() => history.reduce((sum, entry) => sum + (entry.kind === 'completed' ? 1 : 0), 0), [history])

  // 14 semaines de jours consécutifs terminant aujourd'hui ; la semaine en cours contient
  // des jours futurs, rendus atténués (aucune donnée n'y existe encore).
  const weeks = useMemo(() => {
    const days: { key: string; date: Date }[] = []
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (14 * 7 - 1))
    for (let i = 0; i < 14 * 7; i += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)
      days.push({ key: localDayKey(date), date })
    }
    return days
  }, [now])

  // Si minuit passe pendant que la vue est ouverte, un jour sélectionné devenu futur revient à aujourd'hui.
  useEffect(() => {
    if (selectedDay > todayKey) setSelectedDay(todayKey)
  }, [selectedDay, todayKey])

  const selectedEntries = byDay.get(selectedDay) ?? []
  const selectedFuture = selectedDay > todayKey
  const selectedDate = new Date(`${selectedDay}T12:00:00`)

  return (
    <div className="command-backdrop" role="dialog" aria-modal="true" aria-label="Activité" onMouseDown={onClose}>
      <div className="activity-panel" onMouseDown={(event) => event.stopPropagation()}>
        <div className="settings-header">
          <div className="eyebrow">ACTIVITÉ</div>
          <button className="close-button" onClick={onClose} aria-label="Fermer l'activité"><Icon name="close" size={17} /></button>
        </div>

        <div className="activity-stats">
          <div className="activity-stat"><strong>{totalDone}</strong><span>tâches terminées</span></div>
          <div className="activity-stat"><strong>{counts.get(todayKey) ?? 0}</strong><span>aujourd'hui</span></div>
          <div className="activity-stat"><strong>{streak}</strong><span>jour{streak > 1 ? 's' : ''} d'affilée</span></div>
        </div>

        {history.length === 0 ? (
          <p className="activity-empty">Aucune activité enregistrée — l'historique démarre à partir de maintenant : chaque tâche terminée et chaque réinitialisation sera horodatée ici.</p>
        ) : (
          <div className="activity-body">
            <div className="activity-calendar-column">
              <div className="activity-calendar">
                {['Lun', '', 'Mer', '', 'Ven', '', 'Dim'].map((label, index) => <span key={`weekday-${index}`} className="activity-weekday">{label}</span>)}
                {weeks.map(({ key, date }) => {
                  const count = counts.get(key) ?? 0
                  const level = heatLevel(count)
                  const label = `${date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}${key > todayKey ? ' (à venir)' : ''} — ${count} tâche${count > 1 ? 's' : ''} terminée${count > 1 ? 's' : ''}`
                  return (
                    <button
                      key={key}
                      type="button"
                      className={`heat-cell ${level > 0 ? `heat-level-${level}` : ''} ${key === todayKey ? 'heat-today' : ''} ${key > todayKey ? 'heat-future' : ''} ${key === selectedDay ? 'heat-selected' : ''}`}
                      onClick={() => setSelectedDay(key)}
                      title={label}
                      aria-label={label}
                    />
                  )
                })}
              </div>
              <div className="activity-legend"><span>Moins</span>{[0, 1, 2, 3, 4].map((level) => <i key={`legend-${level}`} className={`heat-cell heat-legend-cell ${level > 0 ? `heat-level-${level}` : ''}`} />)}<span>Plus</span></div>
            </div>

            <div className="activity-day">
              <div className="activity-day-header">
                <strong>{formatLocalShort(selectedDate)}</strong>
                {selectedDay !== todayKey && <button type="button" className="activity-today-button" onClick={() => setSelectedDay(todayKey)}>Aujourd'hui</button>}
              </div>
              {selectedEntries.length === 0 ? (
                <p className="activity-day-empty">{selectedFuture ? 'Jour à venir — rien à montrer.' : 'Rien de noté ce jour-là.'}</p>
              ) : (
                <ul className="activity-day-list">
                  {selectedEntries.map((entry) => (
                    <li key={entry.id} className={`activity-entry ${entry.kind === 'reset' ? 'activity-entry-reset' : ''}`}>
                      <span className="activity-entry-dot" style={entry.projectId ? { background: colors.get(entry.projectId) ?? undefined } : undefined} />
                      {entry.kind === 'reset' ? <Icon name="reset" size={13} /> : <Icon name="check" size={13} />}
                      <span className="activity-entry-title">{entry.kind === 'reset'
                        ? `Réinitialisation${entry.projectId ? ` de « ${entry.taskTitle} »` : ' de toute la forêt'}`
                        : entry.taskTitle}</span>
                      <span className="activity-entry-meta">{formatLocalTime(new Date(entry.at))}{entry.projectTitle ? ` · ${entry.projectTitle}` : ''}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function CommandPalette({ query, setQuery, onClose, onFocus, onAdd }: { query: string; setQuery: (value: string) => void; onClose: () => void; onFocus: () => void; onAdd: () => void }) {
  return <div className="command-backdrop" onMouseDown={onClose}><div className="command-palette" onMouseDown={(event) => event.stopPropagation()}><div className="command-search"><Icon name="search" size={18} /><input autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Rechercher dans votre forêt..." /><kbd>ESC</kbd></div><div className="command-label">ACTIONS RAPIDES</div><button onClick={onAdd}><span className="command-action-icon"><Icon name="plus" /></span><span><strong>Créer une nouvelle tâche</strong><small>Ajouter un nœud à votre espace</small></span></button><button onClick={onFocus}><span className="command-action-icon"><Icon name="focus" /></span><span><strong>Activer le mode focus</strong><small>Masquer les autres branches</small></span></button></div></div>
}

function ConfirmDelete({ title, onCancel, onConfirm }: { title: string; onCancel: () => void; onConfirm: () => void }) {
  return <div className="command-backdrop" role="dialog" aria-label="Confirmer la suppression" onMouseDown={onCancel}>
    <div className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()}>
      <div className="confirm-icon"><Icon name="trash" size={20} /></div>
      <h2>Supprimer cette tâche&nbsp;?</h2>
      <p>« <strong>{title}</strong> » sera retirée de votre forêt. Cette action est définitive.</p>
      <div className="confirm-actions">
        <button type="button" className="confirm-cancel" onClick={onCancel}>Annuler</button>
        <button type="button" className="confirm-confirm" onClick={onConfirm}>Supprimer</button>
      </div>
    </div>
  </div>
}

function ResetConfirm({ count, projectTitle, onCancel, onConfirm }: { count: number; projectTitle: string; onCancel: () => void; onConfirm: () => void }) {
  return <div className="command-backdrop" role="dialog" aria-label="Confirmer la réinitialisation du projet" onMouseDown={onCancel}>
    <div className="confirm-dialog" onMouseDown={(event) => event.stopPropagation()}>
      <div className="confirm-icon"><Icon name="reset" size={20} /></div>
      <h2>Recommencer « {projectTitle} »&nbsp;?</h2>
      <p><strong>{count}</strong> tâche{count > 1 ? 's' : ''} du projet repassent{count > 1 ? 'ent' : ''} à « À faire ».</p>
      <p className="reset-note">Titres, descriptions et rappels sont préservés — seul l'état avance à zéro.</p>
      <div className="confirm-actions">
        <button type="button" className="confirm-cancel" onClick={onCancel}>Annuler</button>
        <button type="button" className="reset-confirm" onClick={onConfirm}>Tout recommencer</button>
      </div>
    </div>
  </div>
}

function ToastStack({ toasts }: { toasts: Toast[] }) {
  if (toasts.length === 0) return null
  return <div className="toast-stack" role="status" aria-live="polite">
    {toasts.slice(-3).map((toast) => (
      <div key={toast.id} className={`toast toast-${toast.kind}`}>
        <span className="toast-dot" />
        <span>{toast.message}</span>
      </div>
    ))}
  </div>
}

type SettingsPageProps = {
  settings: Settings
  setSettings: (next: Settings) => void
  tasks: Task[]
  now: Date
  onClose: () => void
  onExport: () => void
  onImport: (file: File) => void
  onConfirmImport: () => void
  onWipe: () => void
  pendingImport: Task[] | null
  setPendingImport: (next: Task[] | null) => void
  pendingWipe: boolean
  wipeText: string
  setWipeText: (next: string) => void
  onConfirmWipe: () => void
  onCancelWipe: () => void
  storageBytes: number | null
}

function SettingsPage(props: SettingsPageProps) {
  const { settings, setSettings, tasks, now, onClose, onExport, onImport, onConfirmImport, onWipe, pendingImport, setPendingImport, pendingWipe, wipeText, setWipeText, onConfirmWipe, onCancelWipe, storageBytes } = props
  const fileInputRef = useRef<HTMLInputElement>(null)
  const importValidRef = useRef<HTMLInputElement>(null)

  return (
    <div className="command-backdrop" role="dialog" aria-label="Paramètres" onMouseDown={onClose}>
      <div className="settings-page" onMouseDown={(event) => event.stopPropagation()}>
        <div className="settings-header">
          <div className="eyebrow">PARAMÈTRES</div>
          <button className="close-button" onClick={onClose} aria-label="Fermer les paramètres"><Icon name="close" size={17} /></button>
        </div>

        <section className="settings-section">
          <h3 className="settings-section-title">Données</h3>
          {pendingImport ? (
            <div className="settings-confirm" data-test="settings-import-confirm">
              <Icon name="branch" size={18} />
              <div>
                <p><strong>Remplacer votre forêt actuelle&nbsp;?</strong></p>
                <p>Le fichier contient <strong>{pendingImport.length}</strong> nœud{pendingImport.length > 1 ? 's' : ''} valide{pendingImport.length > 1 ? 's' : ''}. Votre forêt actuelle sera définitivement remplacée.</p>
              </div>
              <div className="confirm-actions">
                <button type="button" className="confirm-cancel" onClick={() => setPendingImport(null)}>Annuler</button>
                <button type="button" className="confirm-confirm" onClick={onConfirmImport}>Importer</button>
              </div>
            </div>
          ) : pendingWipe ? (
            <div className="settings-confirm" data-test="settings-wipe-confirm">
              <Icon name="trash" size={18} />
              <div>
                <p><strong>Cette action est définitive.</strong></p>
                <p>Tapez <code>VIDER</code> pour confirmer la suppression de tous les nœuds.</p>
              </div>
              <input ref={importValidRef} className="settings-confirm-input" autoFocus value={wipeText} onChange={(event) => setWipeText(event.target.value)} placeholder="VIDER" />
              <div className="confirm-actions">
                <button type="button" className="confirm-cancel" onClick={onCancelWipe}>Annuler</button>
                <button type="button" className="confirm-confirm" disabled={wipeText.trim() !== 'VIDER'} onClick={onConfirmWipe}>Vider</button>
              </div>
            </div>
          ) : (
            <div className="settings-action-group">
              <button type="button" className="settings-action" onClick={onExport} disabled={tasks.length === 0}>
                <span className="settings-action-icon"><Icon name="arrow" size={14} /></span>
                <span className="settings-action-text">
                  <strong>Exporter ma forêt</strong>
                  <small>téléchargement <code>arbor-YYYY-MM-DD.json</code> — {tasks.length} nœud{tasks.length > 1 ? 's' : ''}</small>
                </span>
              </button>
              <button type="button" className="settings-action" onClick={() => fileInputRef.current?.click()}>
                <span className="settings-action-icon"><Icon name="branch" size={14} /></span>
                <span className="settings-action-text">
                  <strong>Importer une forêt</strong>
                  <small>remplace votre forêt actuelle après confirmation</small>
                </span>
              </button>
              <button type="button" className="settings-action danger-action" onClick={onWipe} disabled={tasks.length === 0}>
                <span className="settings-action-icon"><Icon name="trash" size={14} /></span>
                <span className="settings-action-text">
                  <strong>Vider toute la forêt</strong>
                  <small>suppression définitive de tous les nœuds</small>
                </span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json,.json"
                style={{ display: 'none' }}
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onImport(file)
                  event.target.value = ''
                }}
              />
            </div>
          )}
        </section>

        <section className="settings-section">
          <h3 className="settings-section-title">Comportement</h3>
          <label className="settings-row settings-toggle-row">
            <span className="settings-row-text">
              <strong>Confirmation avant suppression</strong>
              <small>désactivez pour supprimer en un clic — action définitive sans retour</small>
            </span>
            <span className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.confirmDelete}
                onChange={(event) => setSettings({ ...settings, confirmDelete: event.target.checked })}
              />
              <span className="settings-toggle-track" aria-hidden="true"><span className="settings-toggle-thumb" /></span>
            </span>
          </label>
          <label className="settings-row settings-toggle-row">
            <span className="settings-row-text">
              <strong>Réduire les cartes au zoom arrière</strong>
              <small>affiche uniquement la structure (« vue Forêt ») en dezoomant — désactivé par défaut pour garder la lisibilité des cartes</small>
            </span>
            <span className="settings-toggle">
              <input
                type="checkbox"
                checked={settings.semanticZoom}
                onChange={(event) => setSettings({ ...settings, semanticZoom: event.target.checked })}
              />
              <span className="settings-toggle-track" aria-hidden="true"><span className="settings-toggle-thumb" /></span>
            </span>
          </label>
        </section>

        <section className="settings-section">
          <h3 className="settings-section-title">Réinitialisation de la forêt</h3>
          <p className="settings-section-note">Toute la forêt repasse à « À faire » selon un cycle automatique. Les projets peuvent aussi avoir leur propre cycle (panneau de détail d'une racine).</p>
          <ResetPicker value={settings.autoReset} onPick={(reset) => setSettings({ ...settings, autoReset: reset })} now={now} />
        </section>

        <section className="settings-section">
          <h3 className="settings-section-title">À propos</h3>
          <div className="settings-readout">
            <div><span>Version</span><strong>Arbor v0.1</strong></div>
            <div><span>Stockage</span><strong>fichier local · partagé</strong></div>
            <div><span>Nœuds</span><strong>{tasks.length}</strong></div>
            <div><span>Taille</span><strong>{storageBytes !== null ? formatBytes(storageBytes) : '—'}</strong></div>
          </div>
          <h4 className="settings-shortcuts-title">Raccourcis clavier</h4>
          <div className="settings-shortcuts">
            <div><kbd>Tab</kbd><span>Ajouter une sous-tâche</span></div>
            <div><kbd>Entrée</kbd><span>Ajouter un voisin</span></div>
            <div><kbd>Échap</kbd><span>Fermer une boîte</span></div>
            <div><kbd>Espace</kbd><span>Panoramique (maintenir)</span></div>
            <div><kbd>⌘ K</kbd><span>Rechercher / actions rapides</span></div>
            <div><kbd>⌘ ,</kbd><span>Ouvrir les paramètres</span></div>
            <div><kbd>molette</kbd><span>Zoomer</span></div>
            <div><kbd>double-clic</kbd><span>Créer une tâche sur la toile</span></div>
          </div>
        </section>
      </div>
    </div>
  )
}

function formatBytes(n: number) {
  if (n < 1024) return `${n} o`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} ko`
  return `${(n / 1024 / 1024).toFixed(2)} Mo`
}

export default App
