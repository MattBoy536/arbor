# Arbor — Documentation

> Un gestionnaire de tâches spatial en 2D où chaque grand projet est une **racine** et chaque sous-tâche une **branche**. Arbor remplace la liste verticale par une toile spatiale infinie, avec mémoire locale et vie privée totale.

---

## 1. Vue d'ensemble

Arbor est une application React single-page conçue pour les penseurs visuels qui veulent décomposer un projet sans écrire une ligne de code :

- **Toile spatiale infinie** : pan à la souris, zoom à la molette, double-clic pour créer.
- **Modèle d'arbre** : un nœud racine se ramifie en branches via des courbes de Bézier.
- **Mémoire PC** : la forêt vit dans un fichier unique sur le disque (`data/arbor.json`), servi par une petite API locale (`server.mjs`, zéro dépendance). Même mémoire pour Edge, Chrome, tous les ports.
- **Vraiment utilisable** : démarrage vide, aucun compte, aucun serveur distant, aucun secret.
- **Cycles de réinitialisation automatique** : chaque projet (ou la forêt entière) peut repasser à « À faire » selon un cycle quotidien / hebdomadaire / mensuel, avec rattrapage au démarrage si l'app était fermée.
- **Infographie d'activité** : chaque tâche terminée et chaque réinitialisation est horodatée ; une vue calendrier (heatmap 14 semaines) + détail chronologique par jour montre les jours réellement travaillés.
- **Suites de tests** : 113 assertions headless vérifient la logique pure (`getDescendantIds`, `getAncestorIds`, validation du schéma, hydratation, rappels, connexions, scope projet, cycles de reset, historique).

Qualité du bundle final : ~41 kB CSS (7.1 kB gzip) + ~251 kB JS (76.9 kB gzip).

---

## 2. Démarrage rapide

```bash
# Installer les dépendances (npm install, ~2 min la première fois)
npm install --no-audit --no-fund

# Lancer le serveur de dev sur http://127.0.0.1:5173/ (la mémoire est partagée quel que soit le port)
npm run dev

# Compiler pour la production
npm run build

# Servir la version compilée + la même mémoire (http://127.0.0.1:5173/)
npm start

# Exécuter les suites de tests headless
npm test
```

### Lancement sans terminal

Double-cliquez sur **Arbor** (raccourci sur le Bureau) : le serveur démarre en arrière-plan (aucune fenêtre) et votre navigateur par défaut s'ouvre sur la forêt. Si Arbor tourne déjà, le raccourci rouvre simplement le navigateur.

- Arrêter le serveur : double-cliquez sur `arreter-arbor.bat` (dans le dossier du projet).
- Le port est choisi automatiquement (5173, sinon +1 si occupé) et mémorisé dans `data/arbor.port`. Seule la présence d'un vrai serveur Arbor (API `/api/state` valide) déclenche la réutilisation — un autre serveur occupé sur le port est ignoré.
- Les fichiers source du lanceur sont `lancer-arbor.vbs` et `server.mjs` (détection/réutilisation de port).

Le fichier .freebuff/run.md documente la procédure complète pour relancer le projet dans un nouveau worktree, incluant le log du serveur dans `.freebuff/preview-*.log`.

---

## 3. Mode d'emploi complet

### Interactions souris

| Action | Effet |
|---|---|
| **Double-clic** sur le canvas (zone vide) | Crée une nouvelle tâche à l'endroit du curseur |
| **Glisser** une carte | La déplace sur la toile |
| **Glisser** une carte **sur une autre** | Rattache la carte glissée comme **enfant** de l'autre (re-parenting) |
| **Clic gauche + glisser** sur le canvas | Panoramique manuel de la vue |
| **Molette** | Zoom avant/arrière centré sur la position du curseur |
| **Clic** sur une carte | Sélectionne la carte et ouvre le panneau détail |

### Raccourcis clavier

| Touche | Action |
|---|---|
| `Tab` | Ajoute une **branche enfant** à la tâche sélectionnée (uniquement quand le focus est sur le canvas ou une carte) |
| `Entrée` | Ajoute une **tâche voisine** au même niveau |
| `Espace` (maintenu) + clic-glisser | Mode panoramique sans tenir le bouton |
| `⌘ K` / `Ctrl K` | Ouvre la palette de commandes (`Créer une nouvelle tâche` / `Activer le mode focus`) |
| `⌘ ,` / `Ctrl ,` | Ouvre les paramètres |
| `Échap` | Ferme les panneaux / la palette de commandes |
| `⌘ Z` / `Ctrl Z` | Non implémenté (la protection est la **modale de confirmation** avant suppression) |

### Raccourcis UI intégrés

- **`Rechercher ⌘ K`** dans la topbar
- **`Activité`** (icône calendrier) dans la topbar : ouvre la vue infographique — heatmap des 14 dernières semaines (intensité = tâches terminées par jour), résumé (total / aujourd'hui / série de jours consécutifs), et détail chronologique du jour sélectionné
- **`Focus`** dans la toolbar canvas : isole la tâche sélectionnée et ses descendants (vue chirurgicale)
- **`Relier`** dans la toolbar canvas : crée des liens libres entre branches
- **`Ajouter`** dans la toolbar canvas : crée une tâche racine centrée

### Panneau détail

Pour la tâche sélectionnée :

- **Titre** : éditable (édition en place)
- **État** : trois boutons `À faire / En cours / Terminée` (toggle visuel)
- **Description** : éditable en multiligne
- **RAPPEL** : échéance précise (date) ou compte à rebours (min/h/j) — déclenche un toast + notification navigateur (permission demandée au premier réglage)
- **RÉINITIALISATION AUTO** (visible uniquement sur une racine) : `Chaque jour / Chaque semaine / Chaque mois / Jamais` — le sous-arbre entier repasse à « À faire » à la fin de chaque période, avec compte à rebours « Prochain reset dans … » jusqu'au premier déclenchement
- **🗑️** : déclenche la modale de confirmation avant suppression définitive
- **Astuce** : rappel compact des raccourcis `Tab` / `Entrée`

### Zoom sémantique

Quand **Réduire les cartes au zoom arrière** est activé (Paramètres), en dessous de `0.68x` de zoom, les cartes passent en **mode forêt** :
- Le titre reste, mais la description, le statut, les tags disparaissent
- La carte devient un petit rectangle `78 × 22 px`
- L'état se lit via une **bande latérale 2 px** (Sap = en cours, vide = à faire, opacité réduite = terminée)
- Idéal pour voir la structure globale d'un grand projet

### Modes spéciaux

- **Vue globale** (par défaut) : tout est visible
- **Mode Focus** (toolbar → `Focus`) : la tâche sélectionnée + ses descendants + ses ancêtres restent visibles, le reste du canvas est masqué

### Réinitialisation automatique

Deux niveaux, déclenchés **au chargement** (rattrapage si l'app était fermée pendant plusieurs périodes) **et** à chaque tick de 60 s :

- **Par projet** : panneau détail d'une racine → `RÉINITIALISATION AUTO` (`Chaque jour` / `Chaque semaine` / `Chaque mois`)
- **Forêt entière** : Paramètres → `Réinitialiser la forêt automatiquement`

Le premier choix pose une **ancre** (`lastResetAt`) ; le premier reset n'arrive qu'à la fin d'une période complète. À chaque déclenchement : toast « Le projet X a été réinitialisé », entrée d'historique, et re-ancrage sur l'instant courant (le cycle ne se re-déclenche jamais deux fois au même tick).

### Vue infographique « Activité »

Ouverte par le bouton calendrier de la topbar. Trois blocs :

1. **Résumé** : total de tâches terminées, terminées aujourd'hui, série de jours consécutifs travaillés
2. **Heatmap des 14 dernières semaines** : un carré par jour, teinte croissante avec le nombre de tâches terminées (état vide = aucun jour travaillé, sans rétroactivité), aujourd'hui souligné, clic pour sélectionner un jour
3. **Détail du jour** : liste chronologique des tâches terminées (pastille de la couleur du projet + heure) et des réinitialisations

Fermeture par `Échap`, clic sur la croix, ou clic sur l'overlay.

---

## 4. Architecture technique

### Pile technologique

| Niveau | Choix | Raison |
|---|---|---|
| Build | Vite 8 + TypeScript strict | Build incrémental rapide, types stricts dès l'éditeur |
| UI | React 19 | Composants fonctionnels + hooks modernes, pas de runtime lourd |
| State | `useState` / `useRef` / `useEffect` / `useCallback` | Pas de Redux ni Zustand |
| Persistance | `data/arbor.json` via l'API locale (`/api/state`, `server.mjs`) | Une seule mémoire sur le disque, partagée par tous les navigateurs et ports ; debounce 500 ms |
| SVG | Inline (couches `.edges`, minimap) | Rendu vectoriel net, pas de dépendance canvas/WebGL |
| Tests | Headless Node pur (pas de framework) | `verify-arbor.mjs`, 113 assertions, exécution en moins d'une seconde |
| Animations | CSS keyframes + `transition` | Pas de Framer Motion pour rester léger |

### Structure des fichiers

```
task-manager/
├── src/
│   ├── App.tsx            # ~1 900 lignes — toute l'app en un seul composant + utils
│   ├── styles.css         # ~430 lignes — design system minimaliste
│   └── (pas de sous-dossiers — la codebase reste examinable d'un coup d'œil)
├── server.mjs             # Serveur local zéro-dépendance : dist/ + API /api/state + auto-port
├── lancer-arbor.vbs       # Lanceur double-clic (serveur caché + navigateur) — raccourci Bureau
├── arreter-arbor.bat      # Arrête le serveur en arrière-plan
├── verify-arbor.mjs       # 1 302 lignes — suite de tests headless (113 assertions)
├── data/
│   ├── arbor.json         # La mémoire partagée (créée au premier lancement)
│   ├── arbor.port         # Dernier port utilisé (récupéré au double-clic)
│   └── arbor.pid          # PID du serveur actif
├── package.json           # 5 scripts : dev, build, preview, start, test
├── tsconfig.{json,app.json,node.json}
├── .freebuff/
│   ├── run.md             # Procédure de réplication du worktree
│   └── preview-*.log      # Log du serveur Vite
├── index.html             # Point d'entrée Vite (lang fr, theme-color graphite)
├── vite.config.ts         # Plugin React + middleware de persistance (dev & preview)
└── README.md              # Ce fichier
```

### Modèle de données

```ts
type Status = 'todo' | 'in_progress' | 'completed'
type Task = {
  id: string                  // 'task-1', 'task-2'... (compteur séquentiel)
  title: string
  description: string
  status: Status
  position: { x: number; y: number }  // coordonnées libres (monde CSS 4200 × 2400)
  parentId?: string           // référence à un autre Task
  tag?: string                // ex. "Fondations", "Design", "Recherche"
  color?: string              // clé PROJECT_PALETTE — portée par la racine, héritée par l'arbre
  due?: string                // ISO datetime ; avec dueKind, le rappel est structuré
  dueKind?: 'date' | 'timer'  // échéance précise vs compte à rebours
  reset?: ResetSchedule       // (racines uniquement) cycle de réinitialisation automatique
}
type Connection = { id: string; from: string; to: string }  // liens libres entre branches
type ResetSchedule = { every: 'daily' | 'weekly' | 'monthly'; lastResetAt: string }  // ancre posée au choix du cycle
type HistoryEntry = { id: string; at: string; kind: 'completed' | 'reset'; taskTitle: string; projectId?: string; projectTitle?: string }
type PersistedState = {
  tasks: Task[]
  connections: Connection[]
  settings: { confirmDelete: boolean; semanticZoom: boolean; autoReset?: ResetSchedule }  // autoReset = cycle forêt entière
  projectOrder: string[]
  history: HistoryEntry[]     // journal d'activité — plafond 2 000, plus anciennes élaguées
}
```

Les **liens libres** relient deux tâches quelconques (hors hiérarchie) ; ils sont dédupliqués à la lecture et supprimés avec leurs nœuds.

Un arbre = `Task[]`. Pas de récursivité dans la structure : tous les nœuds sont au même niveau dans le tableau, reliés par `parentId`. C'est la représentation la plus simple qui permette à la fois :

- un `O(N)` scan pour trouver racine / descendants / ancêtres,
- une sérialisation JSON triviale,
- un `O(N)` update sur n'importe quelle modif.

### Fonctions pures (`src/App.tsx`)

- `getDescendantIds(rootId, source)` — récursion sur `parentId` pour retourner tous les enfants/descendants
- `getAncestorIds(nodeId, source)` — itération remontant jusqu'à la racine

Ces deux fonctions sont les pivots de **toute** la logique de filtrage (recherche, focus mode, reparenting).

### Pipeline de la sauvegarde

```
[React state { tasks, connections, settings, projectOrder, history } change]
     │
     ▼ (useEffect → debounce 500 ms)
PUT /api/state → server.mjs → data/arbor.json (écriture atomique tmp + rename)
```

À la réhydratation (mount) :

```
GET /api/state → JSON.parse(body)
    │
    ▼ (validation typeguard : id string, position.{x,y} number, status enum)
filter(isValidTask) ; settings/projectOrder/history assainis si présents
    │
    ▼
setTasks(valid) ; set connections/settings/projectOrder/history
set max(idRef.current) for new IDs
    │
    ▼ (si un reset auto est dû — rattrapage de l'app fermée)
applyDueResets → sous-arbre concerné repassé à « À faire », ancres re-posées, entrée d'historique ajoutée
```

Si le serveur renvoie une forêt vide : bascule sur l'ancienne mémoire `localStorage` (`arbor.*.v1`) pour la **migrer** dans le fichier, puis efface les clés.

---

## 5. Le système de design

### Palette (graphite minimaliste)

| Token | Valeur | Usage |
|---|---|---|
| `--color-bg` | `#16181a` | Fond global, base de tout |
| `--color-surface-1` | `#1c1f24` | Sidebar, topbar, panneau détail |
| `--color-surface-2` | `#23272d` | Cartes de tâches (détail) |
| `--color-surface-3` | `#2d3239` | (réservé pour états élevés) |
| `--color-ink` | `#e4e2da` | Texte principal |
| `--color-ink-soft` | `#a39f97` | Texte secondaire |
| `--color-ink-mute` | `#6a6660` | Texte tertiaire, labels |
| `--color-accent` | `#b8c164` | Le vert Sap — accent **interactif** (focus, sélection, action disponible) |
| `--color-accent-deep` | `#8e9a52` | Hover du primary tool |
| `--color-warn` | `#c98668` | Rust — réservé aux suppressions |
| `--color-line` | `rgba(255,255,255,0.06)` | Hairline standard (remplace toutes les shadow/glow) |
| `--color-line-strong` | `rgba(255,255,255,0.12)` | Hairline emphatique (hover, focus) |

**Deux familles de couleur, deux rôles.** Le **Sap** reste l'unique accent interactif (focus, sélection, actions) — il ne porte pas de sens sémantique. À côté, une **palette de 12 couleurs de projet** (`PROJECT_PALETTE` dans App.tsx) teinte chaque arbre : mid-tones accordés au graphite (ardoise, ciel, teal, pin, sap, ambre, corail, rose, mauve, violet, sable, grège), suffisamment saturés pour différencier les projets, assez doux pour rester lisibles en permanence. La couleur est portée par la racine et héritée par tout l'arbre (courbes, liseré gauche des cartes, points sidebar/minimap). Changer la couleur d'un projet se fait dans son panneau détail (12 pastilles + « Aléa »). Assignation déterministe à l'ouverture (hash de l'id), aléatoire sans doublon à la création.

### Typographie

| Rôle | Police | Poids | Usage |
|---|---|---|---|
| Display | **Fraunces** (variable : opsz/wght/SOFT) | `wght: 480-500` | Marque "arbor", titre du panneau détail (opsz 96) |
| Body | **DM Sans** | 400-600 | Tout le reste du texte |
| Mono | **DM Mono** | 400-500 | Kbd, tags, dates, micro‑libellés techniques |

Le choix Fraunces en display est délibéré : c'est un caractère variable avec un côté éditorial/optical qui distingue Arbor des SaaS habituels. Pas de serif générique « Playfair-like » qui ferait "dashboard startup".

### Pas de gradient, pas de glow

À dessein, **zéro** des éléments suivants n'apparaît dans le code actuel :

- `linear-gradient` sur les surfaces
- `radial-gradient` derrière l'app
- `box-shadow` sur les cartes (`box-shadow: none` est posé explicitement)
- `backdrop-filter: blur(...)` au niveau de l'app

Les états hover/focus se lisent à travers des changements de **couleur de bordure**, jamais à travers des glows lumineux.

### Animations (subtiles, GPU)

Micro-interactions uniquement — `transform`/`opacity`, 150-280 ms, jamais de mouvement permanent :

| Effet | Où | Durée |
|---|---|---|
| Apparition en fondu + glissement (stagger 12 ms/carte, plafonné) | Cartes | 300 ms |
| Tracé des courbes (dashoffset → 0) | Courbes parent→enfant + liens | 600 ms |
| Glissement depuis la droite | Panneau détail | 220 ms |
| Fondu + léger zoom | Modales (palette, confirm, réglages) + fond | 150-200 ms |
| « Pop » du check | Complétion d'une tâche | 250 ms |
| Soulèvement + liseré | Hover des cartes | 150 ms |
| Micro-zoom au clic | Tous les boutons (`:active` sauf `node-add`) | instantané |
| Glissement latéral | Hover des projets dans la sidebar | 150 ms |

`prefers-reduced-motion: reduce` désactive l'ensemble (règle globale).

---

## 6. Persistance et intégrité

### Format de stockage

`PUT /api/state` → écrit `data/arbor.json` (écriture atomique : fichier temporaire + rename, un crash ne laisse jamais de fichier tronqué). Le serveur local (`server.mjs`, zéro dépendance) est monté dans Vite (dev et preview) et en standalone (`npm start`) : **la même mémoire est servie à tous les navigateurs et tous les ports**. La lecture passe par `GET /api/state`, avec le même schéma validé côté client :

```json
{ "tasks": [...], "connections": [...], "settings": { "confirmDelete": true, "semanticZoom": false, "autoReset": { "every": "daily", "lastResetAt": "…" } }, "projectOrder": [...], "history": [{ "id": "hist-…", "at": "ISO", "kind": "completed|reset", "taskTitle": "…", "projectId": "…", "projectTitle": "…" }] }
```

Le champ `v1` historique (`localStorage`) n'est plus écrit : il est lu **une seule fois** pour migrer l'ancienne forêt vers le fichier partagé, puis effacé. Les tâches écrites par l'ancien schéma restent lisibles (validation tolérante). Les entrées `history` sont assainies à la lecture (kind hors enum ou `at` non-date écartés) et plafonnées à 2 000 (les plus anciennes sont élaguées à l'ajout).

### Garde de validation

Toute lecture passe par :

```ts
const valid = parsed.filter((item): item is Task => Boolean(
  item
  && typeof item.id === 'string'
  && item.position
  && typeof item.position.x === 'number'
  && (item.status === 'todo' || item.status === 'in_progress' || item.status === 'completed')
  // (en plus : id non-vide, title string — extensions futures)
))
```

Si le JSON est corrompu (`parseInt`/`JSON.stringify` cassé), le `try/catch` autour du `JSON.parse` avale l'exception sans planter, laissant `tasks = []`.

### `idRef` continu

À la réhydratation, `idRef.current = max(existing ids) + 1`. Sans ça, ajouter une nouvelle tâche après reload pourrait réutiliser un id existant et écraser silencieusement un nœud.

### Aperçu des scénarios de perte

| Scénario | Conséquence |
|---|---|
| Serveur local arrêté (app servie ailleurs) | La session fonctionne en mémoire vive, les saves échouent — la barre du bas passe en « Échec de sauvegarde » (pastille rust) |
| `data/arbor.json` corrompu | `readState` retourne null, l'app démarre vide (fail-soft) |
| Fichier verrouillé / disque plein | Écriture atomique annulée, même affichage d'échec — l'état en mémoire reste intact |
| `position.x` non numérique | Filtré en sortie, écarté sans crash |
| `status` invalide | Filtré en sortie, écarté |

---

## 7. Tests

### Comment lancer

```bash
node verify-arbor.mjs   # ou : npm test
```

### Couverture

113 assertions couvrent :

| Domaine | Cas |
|---|---|
| **Pure functions** | `getDescendantIds` (arbre complet, feuille, entrée nulle), `getAncestorIds` (remontée, racine/inconnu), `maxIdIn` |
| **Validation guard** | typeguard `isValidTask` : forme valide, id non-string, position manquante/non-numérique, NaN/Infinity, status hors enum |
| **State round-trip** | persist+load via l'API locale, JSON corrompu avalé, hydratation avec filtrage, `idRef` qui avance après reload |
| **Zoom / placement racines** | bornes `clampZoom`, `findRootPosition` (collision, grille, fallback, buffer de gap) |
| **Rappels (due / timer)** | `parseDateInput`, snap des dates passées, `parseTimerInput`, `isoToLocalDateInput`, round-trip, `formatRelativeDue` (aujourd'hui/demain/hier, jours, loin, min/h/j, passé) |
| **Ordre sidebar** | `mergeProjectOrder`, `moveProjectId` (sans mutation des tâches) |
| **Scope projet & focus** | `projectScopeIds`, `getRootOf` (anti-cycles), `findDropTarget` (scope, bbox, self), garde de drop cross-projet, résolution d'ancre focus |
| **Connexions** | géométrie canonique, `normalizeConnections` (ids dupliqués, self-links, endpoints manquants, doublons inversés), suppression avec la tâche |
| **Import / wipe / settings** | formats legacy et `{tasks, connections}`, rejet des payloads invalides, gate `VIDER`, flags settings persistés |
| **Couleurs de projet** | hash déterministe `colorFromId`, héritage racine→arbre (`projectColorFor`), orphelins neutres, `ensureRootColors` (gardes les valides, remplace les invalides, jamais de doublon, déterministe), `pickProjectColor` (évite les couleurs prises) |
| **Reset auto** | `sanitizeReset` (cycles valides, rejet des autres), `nextResetAt` 24 h / 7 j / 30 j, échéance future, `isResetDue`, `applyDueResets` sur forêt + projet, pas de re-déclenchement au même tick (re-ancrage), assainissement des ancres invalides |
| **Historique d'activité** | `sanitizeHistory` (kind hors enum / `at` invalide écartés), plafond 2 000 (élagage des plus anciennes), `addHistoryEntry`, `groupEntriesByDay` (local timezone), `historyStreak` (séries consécutives, arrêt au jour vide), `historyHeatCounts` (14 semaines, intensité par jour) |

### Pourquoi pas Jest / Vitest ?

- Aucune pipeline CI configurée → pas besoin de framework lourd
- La logique pure tient dans 4 fonctions
- Node suffit : `node verify-arbor.mjs; echo $?` boucle en <1s

L'ajout de Vitest serait pertinent le jour où l'app dépasse ~30 fonctions pures ou a besoin de mocks DOM.

---

## 8. Le parcours de création

Une chronologie honnête, phases par phases.

### Phase 1 — Le PRD initial
Brief reçu : « Arbor, gestionnaire spatial 2D, mental model de mind-map, à destination des étudiants et developers qui décomposent des langages à apprendre ». Stack suggérée : React + Vite, Tailwind+Framer Motion, SQLite+FastAPI pour le backend.

**Décision initiale** : nous n'avons pas utilisé tout. Pas de Framer Motion (animations CSS natives suffisent), pas de Tailwind (CSS natif factorisé en tokens), pas de SQLite (un fichier JSON servi par `server.mjs` fait le job et préserve la vie privée : tout reste sur la machine).

### Phase 2 — Le premier blocage : preview qui ne s'affiche pas
Le serveur Vite tournait sur le port 5173, le `register_preview` rejetait ses appels. Cause : l'outil exigeait un couple `url + pid` valide ou un `htmlPath`. L'erreur était silencieuse côté console, sans montrer le bon format.

**Solution** : inspection du log serveur + relance en `nohup` pour avoir un PID détaché qui survit à la conversation.

### Phase 3 — Le design system v1
Première itération : palette « Forêt de saule au crépuscule » — Moss `#14221b`, Sap `#b8c164`, Sun `#f1ae4f`, Bloom `#e96c82`. Glassmorphism, aurora gradients sur le body, Bloom Burst sur la complétion. Beau. Lourd.

**Problème utilisateur** : « Pourquoi tu mets du bloom partout ? » → direction « c'est trop ». Réduction progressive : on a coupé le Bloom Burst d'animation sur chaque complétion de tâche, puis abandonné les aurora, puis basculé en dark mode avec toujours les mêmes trois accents.

### Phase 4 — La revue selector specificity
Deux leçons tirées pendant la review CSS :

1. **`.app-shell { background: gradient }` ET `body { background: var(--color-bg) }`** se contredisaient : la première ne s'appliquait jamais visuellement parce que le body le masquait. Fix : `body { background: transparent }` quand l'app-shell porte sa propre couleur.
2. **`.nav-item:hover` ET `.nav-item.active`** : le `.active` ne respectait pas l'ordre alphabétique de spécificité ; fix : `.nav-item.active` après `.nav-item:hover`.

**Solution générique** : tous les overrides utilisent maintenant des sélecteurs plus spécifiques (ex. `.profile .profile-avatar { ... }`) plutôt que `!important`.

### Phase 5 — Le « trop de bouton »
Question utilisateur : « IL y a trop de bouton partout reste à l'essentiel ! ». On avait ajouté entre temps :

- Un bouton **Help** dans la topbar
- Un **FAB** d'aide en bas à gauche
- Un **overlay** d'aide avec 8 raccourcis en grille
- Une **carte d'onboarding** avec 3 tuiles d'actions
- Une **Undo-bar** flottante au centre
- Un bouton **Annuler** dans le toast

**Décision** : strip complet. On retire :

- Le bouton Help de la topbar
- Le FAB d'aide
- L'overlay d'aide complet (le composant React reste supprimé)
- La carte d'onboarding (la zone reste vide, plus de « Plante ta première graine » en grand)
- L'undo-bar flottante
- Le bouton Annuler du toast

Reste uniquement : **modale de confirmation avant suppression** (sécurité, pas suppression), **toast simple** (feedback, pas bouton).

### Phase 6 — Le mode vitrine vs outil
Question utilisateur : « Pourquoi tu me fait une version vitrine avec déjà des choses dessus, je veux rien dessus avec une mémoire, un outil directement utilisable ».

**Décision** : `initialTasks = []`. Plus de scénarios de démo « Lancer Arbor / Définir le concept / Prototyper l'interface » qui s'imposaient à l'utilisateur. Implémentation de la mémoire sur fichier partagé (`server.mjs` + `data/arbor.json`) avec debounce et validation. La sidebar « Projets » devient dynamique : filtrée sur `tasks.filter(!parentId)`.

### Phase 7 — Le polish final
Échanges serrés sur les détails :

- **Profil** : libellé générique « Arbor / v0.1 · local » + avatar 🌳 (plutôt qu'un faux compte utilisateur)
- **Éditabilité** : BRANCHE et ÉCHÉANCE étaient des `<span>` read-only → inputs éditables en place (sans nouveau bouton)
- **Hot path** : les inputs éditables relançaient `setTasks` à chaque keystroke → refactor avec `tasksRef.current` + suppression des deps `[tasks]` des `useCallback`
- **Confusion round/cancel** : `confirmDelete` remettait `selectedId = 'root'` (héritage de la version seed) → `null` (cohérent avec l'invariant `string | null`)
- **Bug placeholder** : `placeholder="ex.&nbsp;: demain"` rendait littéralement `&nbsp;` (HTML entities ignorées dans les strings JSX) → `"ex. : demain"` avec espace normal
- **`!important` smell** : l'avatar 🌳 était illisible sur le gradient original sun/bloom → override ciblé avec sélecteur plus spécifique (`.profile .profile-avatar`) au lieu de `!important`
- **Constantes dupliquées** : 190/126/82/96 apparaissaient 4 fois dans le drag handler et `getEdgePath` → helper `cardDims(id)`

### Phase 8 — La refonte minimaliste
Question utilisateur : « Revoit le choix des couleurs et change le style pour un style minimalist ».

**Décision** : remplacer la palette Moss+Sun+Bloom par une monochrome graphite `#16181a` avec **un seul accent Sap**. Suppression de tous les gradients, glows, shadows, glassmorphism. Restent : hairline borders, typographie seule à structurer la hiérarchie.

Résultat : bundle CSS de 28.53 kB → **23.91 kB** (4.71 kB gzip). 4.6 kB perdus = exactement le surpoids décoratif que le design minimaliste retire.

### Phase 9 — Réinitialisation automatique + infographie d'activité

Demande : « je reviens chaque jour — des cycles pour remettre les projets à zéro automatiquement, et une vue infographique de mon activité ».

- **Design du cycle** : `reset.every` (daily/weekly/monthly) sur les racines + `settings.autoReset` pour la forêt, avec une **ancre** `lastResetAt` posée au moment du choix. Le premier reset arrive après une période complète, jamais immédiatement. Déclenchements : au chargement (rattrapage si l'app était fermée) et à chaque tick de 60 s.
- **Bug attrapé par les tests** : dans `applyDueResets`, le projet était matché avant la mise à jour de son `reset` → après le reset, le nouveau `lastResetAt` était ignoré et le cycle se re-déclenchait **à chaque tick** (toasts en boucle). Les tests `reset` (8 assertions) ont verrouillé le bon ordre : calcul de l'échéance sur l'ancienne ancre, reset, re-ancrage sur `Date.now()`.
- **Infographie sans rétroactivité** : l'historique (`history`, plafond 2 000) démarre à partir de la mise en production de la fonctionnalité. Pas de reconstruction rétroactive depuis l'ancienne forêt — impossible à déduire des données.
- **Mi­roir tests → code** : les helpers purs (`nextResetAt`, `applyDueResets`, `groupEntriesByDay`, `historyStreak`…) existent en double (App + suite) ; la suite reste la référence et a été écrite en premier.

---

## 9. Problèmes techniques et solutions

| Problème | Symptôme | Solution |
|---|---|---|
| **CSS specificity conflicts** | `.app-shell ::avant` masqué par body background | Suppression du background du body, `app-shell` porte sa propre couleur |
| **Hot path setTasks à chaque keystroke** | Création dans inputs BRANCHE relançait callbacks + listeners | `tasksRef = useRef<Task[]>(tasks); tasksRef.current = tasks` lue inline pendant render, deps `[tasks]` retirées de `setTaskStatus`, `toggleTask`, mousemove |
| **Bug JSX entity** | `placeholder="ex.&nbsp;: demain"` rendait `&nbsp;` littéralement | Remplacé par espace normal (`"ex. : demain"`) |
| **idRef collisions après reload** | Nouveaux nœuds chosiraient parfois un id déjà pris | `idRef.current = max(existing IDs) + 1` à la réhydratation |
| **Fichier mémoire corrompu** | `JSON.parse` planting | `readState` retourne null, l'app démarre vide (fail-soft) |
| **Schema guard sur hydration** | Items ayant `position: { x: 'foo' }` ou `status: 'banana'` plantaient au render | Typeguard `isValidTask(item): item is Task` filtrant avant `setTasks` |
| **`selectId` legacy `'root'`** | `confirmDelete` réinitialisait à `'root'` mais cet id n'existe plus en empty-start | `setSelectedId(null)` |
| **Sidebar compte Focus du jour fantôme** | Bouton désactivé avec count 0 → mensonge | Rollback : suppression pure (Focus reste sur toolbar canvas) |
| **Mode Focus + selectedId null** | `focusIds = new Set([null, ...])` matche tout en null | Garde `focusIds = (isFocusMode && selectedId) ? ... : null` |
| **Lockfile présent (`package-lock.json`)** | Le worktree le copiait comme symlink, risquant des valeurs stale | Procédure `.freebuff/run.md` : copier (pas symlink) le `package-lock.json`, puis `npm install` adaptera |

---

## 10. Limites connues

- **Pas d'undo** : choix assumé (« rester à l'essentiel »). Le trade-off est la **modale de confirmation** avant suppression. À reconsidérer si la demande évolue.
- **Notifications de rappel** : toast + `Notification` navigateur uniquement quand l'onglet est ouvert ; sans service worker, rien ne se déclenche si Arbor est fermé (le toast « N rappels en retard » du démarrage compense au retour).
- **Pas de synchronisation multi‑onglets temps réel** : ouvrir Arbor dans deux onglets produit deux forêts en mémoire indépendantes, chacune écrasant le fichier (last write wins). La mémoire reste commune à tous les navigateurs et ports, mais l'onglet le plus récent gagne.
- **Pas de multi-utilisateur** : pas de notion de compte. C'est un outil strictement personnel — c'est aussi son identité.
- **`!important` zéro** par construction, mais l'avatar profile a failli en avoir un. L'override via spécificité (`.profile .profile-avatar`) reste sous contrôle.
- **Mobile** : Arbor n'a pas été testé sur touch ; l'UX souris/trackpad est l'axe.
- **Accessibilité** : les raccourcis clavier principaux (`Tab`, `Entrée`, `Échap`, `⌘ K`, `Espace`) sont couverts. `:focus-visible` partout sur les interactifs. Pas de screen‑reader full‑audit mené.
- **Internationalisation** : l'UI est en français (sidebar, panneau, toasts). Aucune extraction i18n.

---

## 11. Roadmap optionnelle

Pistes classées par valeur/risque :

### Haute valeur, faible risque
- **Mode Lumière** : un toggle topbar qui bascule `[data-theme="light"]` sur les tokens existants. Survit dans le fichier mémoire (`settings`).
- **Sync multi‑onglets** via `BroadcastChannel('arbor.sync')` avec garde de version.
- **Undo / historique** : stack de snapshots ou timeline des dernières mutations.

### Valeur moyenne
- **Mode Monochrome pur** : aucune couleur d'accent, statuts différenciés par `line-through` + typographie. Pour export PDF.
- **Density slider** Confort / Dense dans la topbar.
- **`@media print`** : export A4 avec page de garde.
- **Markdown dans la description** : headings, listes, liens cliquables.
- **`Tab`/`Entrée`** documentés en bas du canvas (actuellement seulement dans le panneau détail).

### Valeur haute, risque moyen
- **Suggestion IA de branches** : paste d'un intitulé, génération d'une racine + 4‑6 branches essentielles éditables.
- **Historique d'actions** : timeline latérale des dernières mutations, undo selectif.
- **Filtres avancés** : par tag, par état, par recherche dans le corps de la description.

### Valeur haute, risque haut
- **Synchronisation serveur** (WebDAV, iCloud, Firebase) — la mémoire locale resterait le fallback hors-ligne.
- **Multi-utilisateurs réels** : notion de projets partagés, conflits de merge.
- **Versioning sémantique** des tâches (v1: replace `parentId` references → migrate).

---

## 12. Glossaire technique

| Terme | Définition |
|---|---|
| **Canvas world** | L'espace logique où vivent les coordonnées des tâches (`0,0` à `4200 × 2400`). Indépendant de la viewport visible. |
| **Viewport** | La transformation `translate(x, y) scale(zoom)` appliquée au canvas world pour afficher une partie. |
| **Semantic zoom** | Quand il est activé dans Paramètres : sous `< 0.68x`, les cartes passent en mode forêt (78 × 22, juste le titre). |
| **Rappel** | Un `due` ISO + `dueKind` (`date`/`timer`) ; au passage à échéance, toast + notification navigateur, une fois par session. |
| **Reset auto** | Cycle `reset.every` sur une racine (ou `settings.autoReset` pour la forêt) : à chaque fin de période (ancre `lastResetAt`), le sous-arbre entier repasse à « À faire ». |
| **Historique d'activité** | Journal `history` horodaté des tâches terminées et des réinitialisations, alimentant la vue infographique « Activité ». |
| **Root / projets** | Tâche sans `parentId` — équivaut à un projet. Affichée dans la sidebar Projets. |
| **Drop target** | Carte survolée pendant un drag-to-parent. Bordure pointillée Sap. |
| **Visible tasks** | Sous-ensemble des `tasks` après filtres : recherche + focus mode + scope projet. La complétion ne masque jamais un nœud : terminée = visible (statut affiché), jamais enlevé du canvas. |

---

*Cette documentation est vivante. Le code est la source de vérité ; quand les deux divergent, le code gagne.*
