# HugTrack

Application web mobile de suivi de poids et de musculation.

- Site statique, sans étape de build : `index.html`, `styles.css`, `app.js`.
- Comptes et données : Supabase (`config.js` contient l'adresse du projet et sa clé publique).
- Schéma de la base : `supabase/migrations/`.
- La rubrique Santé affiche des données d'exemple en attendant la liaison Google Health.

## Lancer en local

```
python -m http.server 4173 --bind 127.0.0.1
```

Puis ouvrir http://localhost:4173.

## Mise en ligne

GitHub Pages, depuis la branche `main` : https://hugobertagna.github.io/hugtrack/

Dans Supabase (Authentication, URL Configuration), l'adresse du site doit être cette URL pour que le lien de confirmation par e-mail ramène sur l'application.

## Données tierces

`data/exercises.json` est dérivé de [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (domaine public, Unlicense) : noms, muscle principal et matériel, sans les images.
