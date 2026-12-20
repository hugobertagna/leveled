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

Vercel : importer ce dépôt, preset « Other », aucun réglage de build.
