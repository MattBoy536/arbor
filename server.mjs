// Arbor — serveur local zéro-dépendance.
// Sert l'app buildée (./dist) et persiste la forêt dans un fichier unique sur le disque
// (./data/arbor.json) : la même mémoire est partagée par tous les navigateurs et tous les
// ports, contrairement au localStorage qui est cloisonné par origine.
// Le middleware API est aussi monté dans Vite (dev + preview) via vite.config.ts.
import { createServer } from 'node:http'
import { readFile, writeFile, mkdir, rename } from 'node:fs/promises'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { extname, join, normalize, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = fileURLToPath(new URL('.', import.meta.url))
const DIST_DIR = join(ROOT, 'dist')
const DATA_DIR = join(ROOT, 'data')
const DATA_FILE = join(DATA_DIR, 'arbor.json')
const PORT_FILE = join(DATA_DIR, 'arbor.port')
const PID_FILE = join(DATA_DIR, 'arbor.pid')
// Fichier partagé du module Docs : lu directement sur disque pour le
// catalogue /api/docs. Le serveur Docs l'écrit de façon atomique
// (tmp + rename), donc la lecture est toujours cohérente.
const DOCS_DATA_FILE = join(ROOT, 'extensions', 'docs', 'data', 'docs.json')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
}

export async function readState() {
  try {
    const raw = await readFile(DATA_FILE, 'utf8')
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed
  } catch {
    // fichier absent ou corrompu → l'app démarre vide
  }
  return null
}

export async function writeState(state) {
  await mkdir(DATA_DIR, { recursive: true })
  const tmp = `${DATA_FILE}.tmp`
  await writeFile(tmp, JSON.stringify(state, null, 2), 'utf8')
  // rename est atomique : un crash à mi-écriture ne peut pas laisser un fichier tronqué
  await rename(tmp, DATA_FILE)
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(JSON.stringify(body))
}

export function createApiMiddleware() {
  return (req, res, next) => {
    if (req.method === 'GET' && req.url === '/api/state') {
      readState()
        .then((state) => sendJson(res, 200, state ?? {}))
        .catch(() => sendJson(res, 500, { error: 'read failed' }))
      return
    }
    if (req.method === 'PUT' && req.url === '/api/state') {
      let body = ''
      req.on('data', (chunk) => { body += chunk })
      req.on('end', () => {
        try {
          const parsed = JSON.parse(body)
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
            sendJson(res, 400, { error: 'object expected' })
            return
          }
          writeState(parsed)
            .then(() => sendJson(res, 200, { ok: true }))
            .catch(() => sendJson(res, 500, { error: 'write failed' }))
        } catch {
          sendJson(res, 400, { error: 'invalid json' })
        }
      })
      return
    }
    if (req.method === 'GET' && req.url === '/api/docs') {
      readFile(DOCS_DATA_FILE, 'utf8')
        .then((raw) => {
          try {
            const parsed = JSON.parse(raw)
            const documents = parsed && Array.isArray(parsed.documents) ? parsed.documents : []
            sendJson(res, 200, { documents })
          } catch {
            sendJson(res, 200, { documents: [] })
          }
        })
        .catch(() => sendJson(res, 200, { documents: [] }))
      return
    }
    next()
  }
}

function serveStatic(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
  const relative = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '')
  const full = resolve(DIST_DIR, normalize(relative))
  if (full !== DIST_DIR && !full.startsWith(`${DIST_DIR}${process.platform === 'win32' ? '\\' : '/'}`)) {
    res.writeHead(403)
    res.end('forbidden')
    return
  }
  readFile(full)
    .then((content) => {
      res.writeHead(200, { 'content-type': MIME[extname(full)] ?? 'application/octet-stream' })
      res.end(content)
    })
    .catch(() => {
      if (extname(full) === '') {
        // route SPA → index.html
        readFile(join(DIST_DIR, 'index.html'))
          .then((content) => {
            res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
            res.end(content)
          })
          .catch(() => {
            res.writeHead(404)
            res.end('Arbor n\'est pas buildé — lancez `npm run build` puis `npm start`.')
          })
      } else {
        res.writeHead(404)
        res.end('not found')
      }
    })
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

// Le serveur partage une seule mémoire sur le disque : si un autre instance Arbor écoute
// déjà sur un port (serveur standalone OU serveur Vite dev), on la réutilise au lieu d'en
// lancer une seconde. La détection se fait sur le corps de /api/state (JSON avec `tasks`),
// pas sur le statut HTTP : un serveur statique quelconque répondrait 200 partout.
async function probeArbor(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/api/state`, {
      signal: AbortSignal.timeout(1500),
    })
    if (!res.ok) return false
    const text = await res.text()
    try {
      const data = JSON.parse(text)
      return data && typeof data === 'object' && !Array.isArray(data) && Array.isArray(data.tasks)
    } catch {
      return false
    }
  } catch {
    return false
  }
}

function writeMetaFile(name, content) {
  return mkdir(DATA_DIR, { recursive: true }).then(() => writeFile(join(DATA_DIR, name), content, 'utf8'))
}

function cleanupPid() {
  try {
    const content = readFileSync(PID_FILE, 'utf8')
    if (String(process.pid) === content.trim()) rmSync(PID_FILE, { force: true })
  } catch {
    // fichier absent → rien à nettoyer
  }
}

async function startOnPort(port) {
  const server = createServer((req, res) => createApiMiddleware()(req, res, () => serveStatic(req, res)))
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '127.0.0.1', () => resolve())
  })
  return server
}

async function listenOnPort(basePort) {
  const max = basePort + 126
  for (let port = basePort; port <= max; port++) {
    try {
      const server = await startOnPort(port)
      return { server, port }
    } catch (err) {
      if (err.code !== 'EADDRINUSE') throw err
      if (await probeArbor(port)) {
        await writeMetaFile('arbor.port', String(port))
        console.log(`Arbor : déjà actif sur http://127.0.0.1:${port}/ — réutilisation.`)
        process.exit(0)
      }
    }
  }
  console.error(`Arbor : aucun port libre entre ${basePort} et ${max}.`)
  process.exit(1)
}

if (isMain) {
  if (!existsSync(DIST_DIR)) {
    console.error('Arbor : dossier dist/ absent — lancez `npm run build` avant `npm start`.')
    process.exit(1)
  }
  process.on('exit', cleanupPid)
  process.on('SIGINT', () => process.exit(0))
  process.on('SIGTERM', () => process.exit(0))
  listenOnPort(Number(process.env.PORT || 5173))
    .then(async ({ server, port }) => {
      await writeMetaFile('arbor.port', String(port))
      await writeMetaFile('arbor.pid', String(process.pid))
      console.log(`Arbor — http://127.0.0.1:${port}/`)
      console.log(`Mémoire partagée : ${DATA_FILE}`)
      console.log('Fermez cette fenêtre ou lancez arreter-arbor.bat pour arrêter le serveur.')
    })
    .catch((err) => {
      console.error('Arbor :', err.message)
      process.exit(1)
    })
}
