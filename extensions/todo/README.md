# Todo — Extension Arbor

Une liste de tâches simple et élégante, inspirée des conventions du projet Arbor.

## Démarrage

```bash
npm install
npm run build
npm start
```

Puis ouvrez http://127.0.0.1:5177/

## Développement

```bash
npm run dev
```

## Fonctionnalités

- Ajout de tâches (Entrée pour valider)
- Complétion / décomplétion (case à cocher)
- Suppression (icône corbeille au survol)
- Édition en ligne (double-clic)
- Filtrage : Toutes / Actives / Terminées
- Effacement des tâches terminées
- Compteur de tâches restantes
- Réorganisation par glisser-déposer
- Date d'échéance optionnelle
- Recherche par texte

## API

- `GET /api/state` — charge toutes les données
- `PUT /api/state` — sauvegarde toutes les données (écriture atomique)

## Persistance

Les données sont stockées dans `data/todo.json` avec des écritures atomiques (tmp + rename).
