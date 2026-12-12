import { useCallback, useEffect, useMemo, useRef, useState } from 'react'

type Doc = {
  id: string
  title: string
  content: string
  folderId: string | null
  tags: string[]
  createdAt: string
  updatedAt: string
}

type Folder = {
  id: string
  name: string
}

type PersistedState = {
  documents: Doc[]
  folders: Folder[]
}

function generateId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function countWords(text: string): number {
  const trimmed = text.trim()
  if (!trimmed) return 0
  return trimmed.split(/\s+/).length
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })
}

function isValidDoc(item: unknown): item is Doc {
  const c = item as Partial<Doc> | null
  return Boolean(c && typeof c.id === 'string' && typeof c.title === 'string' && typeof c.content === 'string' && Array.isArray(c.tags) && typeof c.createdAt === 'string' && typeof c.updatedAt === 'string')
}

function isValidFolder(item: unknown): item is Folder {
  const c = item as Partial<Folder> | null
  return Boolean(c && typeof c.id === 'string' && typeof c.name === 'string')
}

function sanitizeState(parsed: Record<string, unknown>): PersistedState {
  return {
    documents: Array.isArray(parsed.documents) ? parsed.documents.filter(isValidDoc) : [],
    folders: Array.isArray(parsed.folders) ? parsed.folders.filter(isValidFolder) : [],
  }
}

function renderMarkdown(source: string): string {
  const lines = source.split('\n')
  const html: string[] = []
  let inCodeBlock = false
  let inList = false

  for (const line of lines) {
    if (line.startsWith('```')) {
      if (inCodeBlock) { html.push('</code></pre>'); inCodeBlock = false }
      else { html.push('<pre><code>'); inCodeBlock = true }
      continue
    }
    if (inCodeBlock) { html.push(escapeHtml(line)); continue }
    if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) { html.push('<ul>'); inList = true }
      html.push(`<li>${renderInline(line.slice(2))}</li>`)
      continue
    }
    if (inList) { html.push('</ul>'); inList = false }
    if (line.startsWith('### ')) html.push(`<h3>${renderInline(line.slice(4))}</h3>`)
    else if (line.startsWith('## ')) html.push(`<h2>${renderInline(line.slice(3))}</h2>`)
    else if (line.startsWith('# ')) html.push(`<h1>${renderInline(line.slice(2))}</h1>`)
    else if (line.startsWith('> ')) html.push(`<blockquote>${renderInline(line.slice(2))}</blockquote>`)
    else if (line.trim() === '') html.push('')
    else html.push(`<p>${renderInline(line)}</p>`)
  }
  if (inList) html.push('</ul>')
  if (inCodeBlock) html.push('</code></pre>')
  return html.join('\n')
}

function renderInline(text: string): string {
  let result = escapeHtml(text)
  result = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  result = result.replace(/\*(.+?)\*/g, '<em>$1</em>')
  result = result.replace(/`(.+?)`/g, '<code>$1</code>')
  result = result.replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
  return result
}

function escapeHtml(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

async function fetchState(): Promise<PersistedState | null> {
  try {
    const response = await fetch('/api/state', { cache: 'no-store' })
    if (!response.ok) return null
    const parsed = (await response.json()) as Record<string, unknown>
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null
    return sanitizeState(parsed)
  } catch { return null }
}

async function saveStateToServer(state: PersistedState): Promise<void> {
  const response = await fetch('/api/state', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(state),
  })
  if (!response.ok) throw new Error(`save failed: ${response.status}`)
}

function Icon({ name, size = 16, strokeWidth = 1.8 }: { name: string; size?: number; strokeWidth?: number }) {
  const paths: Record<string, React.ReactNode> = {
    doc: <><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" /><path d="M14 2v6h6" /><path d="M16 13H8" /><path d="M16 17H8" /><path d="M10 9H8" /></>,
    edit: <><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" /><path d="m15 5 4 4" /></>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z" /><circle cx="12" cy="12" r="3" /></>,
    plus: <><path d="M12 5v14" /><path d="M5 12h14" /></>,
    search: <><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4 4" /></>,
    trash: <><path d="M4 7h16" /><path d="M10 11v6M14 11v6" /><path d="m6 7 1 13h10l1-13" /><path d="M9 7V4h6v3" /></>,
    bold: <><path d="M6 4h8a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" /><path d="M6 12h9a4 4 0 0 1 4 4 4 4 0 0 1-4 4H6z" /></>,
    italic: <><line x1="19" y1="4" x2="10" y2="4" /><line x1="14" y1="20" x2="5" y2="20" /><line x1="15" y1="4" x2="9" y2="20" /></>,
    heading: <><path d="M6 4v16" /><path d="M18 4v16" /><path d="M6 12h12" /></>,
    list: <><line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" /></>,
    link: <><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></>,
  }
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>
}

export function App() {
  const [documents, setDocuments] = useState<Doc[]>([])
  const [folders, setFolders] = useState<Folder[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editMode, setEditMode] = useState<'edit' | 'preview'>('edit')
  const [query, setQuery] = useState('')
  const [stateHydrated, setStateHydrated] = useState(false)
  const [saveIndicator, setSaveIndicator] = useState<'saved' | 'saving' | 'idle'>('idle')
  const [pendingDelete, setPendingDelete] = useState(false)
  const [editingTitle, setEditingTitle] = useState('')
  const [editingContent, setEditingContent] = useState('')
  const [editingTags, setEditingTags] = useState('')
  const [showToolbar, setShowToolbar] = useState(false)

  const titleRef = useRef<HTMLInputElement>(null)
  const contentRef = useRef<HTMLTextAreaElement>(null)
  const documentsRef = useRef<Doc[]>(documents)
  documentsRef.current = documents

  useEffect(() => {
    let cancelled = false
    fetchState().then((state) => {
      if (cancelled) return
      if (state) {
        setDocuments(state.documents)
        setFolders(state.folders)
        // Un lien Arbor (?doc=<id>) ouvre directement le document visé
        // au lieu du document le plus récemment modifié.
        const wanted = new URLSearchParams(window.location.search).get('doc')
        const target = wanted ? state.documents.find((d) => d.id === wanted) : undefined
        const first = target ?? [...state.documents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0]
        if (first) {
          setSelectedId(first.id)
          setEditingTitle(first.title)
          setEditingContent(first.content)
          setEditingTags(first.tags.join(', '))
        }
      }
      setStateHydrated(true)
    }).catch(() => setStateHydrated(true))
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!stateHydrated) return
    setSaveIndicator('saving')
    const handle = window.setTimeout(() => {
      saveStateToServer({ documents, folders })
        .then(() => setSaveIndicator('saved'))
        .catch(() => setSaveIndicator('idle'))
    }, 500)
    return () => window.clearTimeout(handle)
  }, [documents, folders, stateHydrated])

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault()
        document.getElementById('global-search')?.focus()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])

  const selectedDoc = documents.find((d) => d.id === selectedId) ?? null

  const visibleDocs = useMemo(() => {
    let docs = [...documents].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    if (query.trim()) {
      const q = query.toLowerCase()
      docs = docs.filter((d) => d.title.toLowerCase().includes(q) || d.content.toLowerCase().includes(q) || d.tags.some((t) => t.toLowerCase().includes(q)))
    }
    return docs
  }, [documents, query])

  const createDocument = useCallback(() => {
    const now = new Date().toISOString()
    const doc: Doc = { id: generateId('doc'), title: '', content: '', folderId: null, tags: [], createdAt: now, updatedAt: now }
    setDocuments((current) => [...current, doc])
    setSelectedId(doc.id)
    setEditMode('edit')
    setEditingTitle('')
    setEditingContent('')
    setEditingTags('')
    setTimeout(() => titleRef.current?.focus(), 50)
  }, [])

  const updateDocument = useCallback((id: string, updates: Partial<Doc>) => {
    setDocuments((current) => current.map((doc) => doc.id === id ? { ...doc, ...updates, updatedAt: new Date().toISOString() } : doc))
  }, [])

  const deleteDocument = useCallback(() => {
    if (!selectedId) return
    setDocuments((current) => current.filter((d) => d.id !== selectedId))
    setSelectedId(null)
    setPendingDelete(false)
  }, [selectedId])

  const selectDocument = useCallback((id: string) => {
    setSelectedId(id)
    setEditMode('edit')
    const doc = documentsRef.current.find((d) => d.id === id)
    if (doc) {
      setEditingTitle(doc.title)
      setEditingContent(doc.content)
      setEditingTags(doc.tags.join(', '))
    }
  }, [])

  const insertMarkdown = useCallback((before: string, after = '', placeholder = '') => {
    const textarea = contentRef.current
    if (!textarea || !selectedDoc) return
    const start = textarea.selectionStart
    const end = textarea.selectionEnd
    const selected = editingContent.slice(start, end) || placeholder
    const newContent = editingContent.slice(0, start) + before + selected + after + editingContent.slice(end)
    setEditingContent(newContent)
    updateDocument(selectedDoc.id, { content: newContent })
    requestAnimationFrame(() => {
      textarea.focus()
      textarea.setSelectionRange(start + before.length, start + before.length + selected.length)
    })
  }, [editingContent, selectedDoc, updateDocument])

  const handleTagsChange = useCallback((value: string) => {
    setEditingTags(value)
    if (!selectedDoc) return
    const tags = value.split(',').map((t) => t.trim()).filter(Boolean)
    updateDocument(selectedDoc.id, { tags })
  }, [selectedDoc, updateDocument])

  const handleTextSelect = useCallback(() => {
    const selection = window.getSelection()
    if (selection && selection.toString().length > 0) {
      setShowToolbar(true)
    } else {
      setShowToolbar(false)
    }
  }, [])

  useEffect(() => {
    document.addEventListener('selectionchange', handleTextSelect)
    return () => document.removeEventListener('selectionchange', handleTextSelect)
  }, [handleTextSelect])

  if (!stateHydrated) {
    return (
      <div className="app-shell">
        <div className="loading-screen">
          <div className="loading-spinner" />
          <div className="loading-text">Chargement…</div>
        </div>
      </div>
    )
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-glass">
          <div className="brand">
            <span className="brand-mark"><Icon name="doc" size={14} /></span>
            <span className="brand-name">Docs</span>
            <span className="brand-version">v4.0.0</span>
          </div>

          <div className="sidebar-search">
            <Icon name="search" size={13} />
            <input
              id="global-search"
              type="text"
              placeholder="Rechercher…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <kbd>⌘K</kbd>
          </div>

          <button className="btn-primary btn-new" onClick={createDocument}>
            <Icon name="plus" size={13} />
            Nouveau
          </button>

          <div className="doc-list">
            {visibleDocs.map((doc) => (
              <button
                key={doc.id}
                className={`doc-item ${selectedId === doc.id ? 'active' : ''}`}
                onClick={() => selectDocument(doc.id)}
              >
                <span className="doc-item-title">{doc.title || 'Sans titre'}</span>
                <span className="doc-item-meta">
                  <span className="doc-item-date">{formatDate(doc.updatedAt)}</span>
                  {doc.tags.length > 0 && <span className="doc-item-tags">{doc.tags.length} tag{doc.tags.length > 1 ? 's' : ''}</span>}
                </span>
              </button>
            ))}
            {visibleDocs.length === 0 && (
              <div className="doc-list-empty">
                {documents.length === 0 ? 'Aucun document' : 'Aucun résultat'}
              </div>
            )}
          </div>
        </div>
      </aside>

      <main className="workspace">
        {selectedDoc ? (
          <div className="editor-container" key={selectedDoc.id}>
            <div className="editor-toolbar">
              <div className="editor-toolbar-left">
                <button className="tool-button" onClick={() => insertMarkdown('**', '**', 'gras')} title="Bold">
                  <Icon name="bold" size={14} />
                </button>
                <button className="tool-button" onClick={() => insertMarkdown('*', '*', 'italique')} title="Italic">
                  <Icon name="italic" size={14} />
                </button>
                <button className="tool-button" onClick={() => insertMarkdown('## ', '', 'Titre')} title="Heading">
                  <Icon name="heading" size={14} />
                </button>
                <button className="tool-button" onClick={() => insertMarkdown('- ', '', 'Élément')} title="List">
                  <Icon name="list" size={14} />
                </button>
                <button className="tool-button" onClick={() => insertMarkdown('[', '](url)', 'Lien')} title="Link">
                  <Icon name="link" size={14} />
                </button>
              </div>
              <div className="editor-toolbar-right">
                <button
                  className={`icon-button ${editMode === 'preview' ? 'active' : ''}`}
                  onClick={() => setEditMode(editMode === 'edit' ? 'preview' : 'edit')}
                  title={editMode === 'edit' ? 'Aperçu' : 'Éditer'}
                >
                  <Icon name="eye" size={15} />
                </button>
                <button className="icon-button icon-button-danger" onClick={() => setPendingDelete(true)} title="Supprimer">
                  <Icon name="trash" size={14} />
                </button>
              </div>
            </div>

            {editMode === 'edit' ? (
              <div className="editor-pane">
                <input
                  ref={titleRef}
                  type="text"
                  className="editor-title-input"
                  value={editingTitle}
                  onChange={(e) => { setEditingTitle(e.target.value); updateDocument(selectedDoc.id, { title: e.target.value }) }}
                  placeholder="Titre du document"
                />
                <div className="editor-content-wrapper">
                  <div className="editor-line-numbers">
                    {editingContent.split('\n').map((_, i) => (
                      <span key={i}>{i + 1}</span>
                    ))}
                  </div>
                  <textarea
                    ref={contentRef}
                    className="editor-content-input"
                    value={editingContent}
                    onChange={(e) => { setEditingContent(e.target.value); updateDocument(selectedDoc.id, { content: e.target.value }) }}
                    placeholder="Commencez à écrire en markdown…"
                    spellCheck={false}
                  />
                </div>
                <div className="editor-footer">
                  <div className="tag-chips">
                    {editingTags.split(',').map((t) => t.trim()).filter(Boolean).map((tag) => (
                      <span key={tag} className="tag-chip">{tag}</span>
                    ))}
                  </div>
                  <input
                    type="text"
                    className="tag-input"
                    value={editingTags}
                    onChange={(e) => handleTagsChange(e.target.value)}
                    placeholder="Tags (séparés par des virgules…)"
                  />
                  <span className="word-count">{countWords(editingContent)} mots</span>
                </div>
              </div>
            ) : (
              <div className="preview-pane">
                <div
                  className="preview-content"
                  dangerouslySetInnerHTML={{ __html: renderMarkdown(editingContent) }}
                />
              </div>
            )}
          </div>
        ) : (
          <div className="empty-state">
            <div className="empty-icon"><Icon name="edit" size={40} /></div>
            <p>Sélectionnez un document ou créez-en un nouveau</p>
            <button className="btn-primary" onClick={createDocument}>
              <Icon name="plus" size={13} />
              Créer un document
            </button>
          </div>
        )}
      </main>

      {pendingDelete && (
        <div className="modal-backdrop" onClick={() => setPendingDelete(false)}>
          <div className="confirm-dialog" onClick={(e) => e.stopPropagation()}>
            <div className="confirm-icon"><Icon name="trash" size={16} /></div>
            <h2>Supprimer le document ?</h2>
            <p><strong>{selectedDoc?.title || 'Sans titre'}</strong> sera définitivement supprimé.</p>
            <div className="confirm-actions">
              <button className="confirm-cancel" onClick={() => setPendingDelete(false)}>Annuler</button>
              <button className="confirm-confirm" onClick={deleteDocument}>Supprimer</button>
            </div>
          </div>
        </div>
      )}

      <div className={`save-indicator ${saveIndicator}`}>
        <span className="save-dot" />
        {saveIndicator === 'saving' ? 'Enregistrement…' : 'Enregistré'}
      </div>
    </div>
  )
}
