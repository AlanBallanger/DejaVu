# Dejavu

Ma collection de films : ceux que j'ai vus, ceux que je veux voir. Application web installable (PWA), en français, pensée pour Android. Aucun serveur : la collection vit sur le téléphone.

## Installer

1. Ouvrir <https://alanballanger.github.io/DejaVu/> dans Chrome sur Android.
2. Menu ⋮ → « Ajouter à l'écran d'accueil » → « Installer ».
3. Dans Dejavu, « Connecter le catalogue » et coller une [clé d'API TMDB](https://www.themoviedb.org/settings/api) gratuite.

## Ce que fait l'application

- **Vus / À voir** : ajout en une touche depuis la recherche ; date et note sur 10 facultatives ; recherche, tri, genre ; « On regarde quoi ? » propose un film.
- **Découvrir** : en salle, prochaines sorties (dates françaises), genres, thèmes.
- **Image** : lit un titre sur une photo ou une capture avec Tesseract, sur l'appareil. On peut aussi partager une capture vers Dejavu.
- **Netflix** : import du fichier d'historique (`netflix.com/viewingactivity` → « Tout télécharger »). Les séries sont écartées et les films déjà importés ne sont pas reproposés.
- **Hors connexion** : collection, fiches et affiches restent consultables.

### Pourquoi pas de connexion directe à Netflix ?

Netflix n'a pas d'API publique, et un navigateur interdit à un site de lire les pages d'un autre. Une synchronisation automatique demanderait un serveur détenant les identifiants, ou une application Android native.

## Mes données

- **JSON** : sauvegarde complète, à réimporter dans Dejavu. `{ format: "dejavu", version: 1, films: [...] }`, identifiants TMDB.
- **CSV** : tableur, ou import Letterboxd (colonnes `Title, Year, WatchedDate, Rating10, tmdbID`). `Status` vaut `seen` ou `wish` : Letterboxd l'ignore, importer les deux listes séparément.

La collection dépend des données du navigateur : les effacer la supprime. Exporter régulièrement.

## Développer

```sh
npm install
npm run dev
npm test                       # logique
npm run build && npm run e2e   # parcours complet, catalogue simulé (Playwright requis)
```

Chaque envoi sur `main` est testé puis publié sur GitHub Pages.

Ce produit utilise l'API TMDB mais n'est ni approuvé ni certifié par TMDB.
