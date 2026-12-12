# Agenda — Extension Calendrier

Extension de calendrier pour l'écosystème Arbor. Gestion d'événements avec vues mensuelles, hebdomadaires, quotidiennes et en liste, récurrences, rappels, catégories et export ICS.

## Démarrage

```bash
npm install
npm run dev      # serveur Vite avec API intégrée
npm run build    # compilation TypeScript + build Vite
npm start        # serveur standalone (nécessite dist/)
npm run preview  # prévisualisation du build avec API
```

## Architecture

- **React 19 + Vite 8 + TypeScript** (strict)
- **Serveur zéro-dépendance** (`server.mjs`) servant `dist/` + API JSON
- **Persistance** dans `data/agenda.json` (écriture atomique tmp+rename)
- **Port par défaut** : 5176 (avec sondage de réutilisation)
- **Design Graphite** : minimaliste, bordures fines, sans gradients ni ombres

## API

| Méthode | Route | Description |
|---------|-------|-------------|
| GET | `/api/state` | Charge toutes les données |
| PUT | `/api/state` | Sauvegarde toutes les données |

## Fonctionnalités

- Création, édition, suppression d'événements
- Vues : mois, semaine, jour, liste (agenda)
- Récurrences : quotidienne, hebdomadaire, mensuelle, annuelle
- Rappels configurables (5min à 1 jour)
- Catégories colorées
- Événements toute la journée
- Détection de conflits
- Ajout rapide en langage naturel (français)
- Export ICS
- Mini-calendrier de navigation
- Événements à venir (7 jours)
