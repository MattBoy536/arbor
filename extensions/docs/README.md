# Docs Extension

Gestion de documents markdown avec dossiers, tags, épinglés et recherche.

## Démarrage

```bash
npm install
npm run build
npm start
```

Ou en mode développement :

```bash
npm run dev
```

## Fonctionnalités

- Création, édition, suppression et réorganisation de documents
- Éditeur markdown avec aperçu en temps réel
- Hiérarchie de dossiers (arbre plat avec parentId)
- Recherche plein texte (titre + contenu + tags)
- Tags colorés
- Documents épinglés
- Documents récents
- Compteur de mots
- Export .md
- Sauvegarde automatique (debounce 500ms)

## API

- `GET /api/state` — charge toutes les données
- `PUT /api/state` — sauvegarde toutes les données (écriture atomique)

## Structure

```
data/docs.json  — persistance unique (documents, folders, recentIds, settings)
server.mjs      — serveur zéro-dépendance (dist + API)
vite.config.ts  — plugin Vite pour l'API en dev/preview
```
