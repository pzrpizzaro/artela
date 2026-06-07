# Artela — Ghid complet de lansare (Windows)

Acest proiect transformă demo-ul tău `artela_app.jsx` într-o aplicație web reală,
instalabilă pe telefon (PWA), pe care prietenii o pot deschide printr-un link.

Backend gratuit: **Supabase** (conturi + date salvate).
Link public gratuit: **Vercel**.

Costuri: **0 lei**. Nu ai nevoie de App Store.

---

## PARTEA 0 — Ce instalezi o singură dată pe Windows

1. **Node.js** (motorul care rulează aplicația)
   - Intră pe https://nodejs.org → descarcă versiunea **LTS** → instalează (Next, Next, Finish).
   - Ca să verifici: deschide **Command Prompt** (caută "cmd" în Start) și scrie:
     ```
     node -v
     ```
     Trebuie să-ți arate ceva de tip `v20.x.x`.

2. (Opțional dar recomandat) **VS Code** — un editor de cod: https://code.visualstudio.com

---

## PARTEA 1 — Rulează aplicația pe computerul tău (local)

1. Dezarhivează `artela.zip` undeva (ex. `Documents\artela`).
2. Deschide Command Prompt în acel folder:
   - Deschizi folderul în Explorer → click pe bara de adresă sus → scrii `cmd` → Enter.
3. Instalează dependențele (o singură dată):
   ```
   npm install
   ```
4. Pornește aplicația:
   ```
   npm run dev
   ```
5. Îți va apărea un link de tip `http://localhost:5173`.
   Deschide-l în browser → ar trebui să vezi artela. 🎉

   Apasă `Ctrl + C` în Command Prompt ca să oprești.

> În acest moment aplicația merge cu **datele demo** (Elena Popescu, Lut & Suflet).
> Backend-ul real (conturi salvate) îl conectezi în Partea 3.

---

## PARTEA 2 — Pune-o online gratuit (Vercel) ca s-o testezi pe telefon

Există două variante. **Varianta A (GitHub)** e cea mai bună pentru actualizări viitoare.

### Varianta A — prin GitHub (recomandată)

1. Fă-ți cont gratuit pe https://github.com
2. Creează un repository nou (gol, fără README).
3. În folderul proiectului, în Command Prompt:
   ```
   git init
   git add .
   git commit -m "Prima versiune artela"
   git branch -M main
   git remote add origin https://github.com/UTILIZATORUL_TAU/artela.git
   git push -u origin main
   ```
   (Dacă `git` nu e instalat: https://git-scm.com/download/win)
4. Intră pe https://vercel.com → "Sign up" cu contul de GitHub.
5. "Add New… → Project" → alege repository-ul `artela` → **Deploy**.
6. În ~1 minut îți dă un link de tip `https://artela.vercel.app`.

### Varianta B — fără GitHub (drag & drop, cel mai rapid)

1. Pe computer: `npm run build` (creează folderul `dist`).
2. Intră pe https://vercel.com → cont gratuit.
3. Instalează unealta lor: `npm i -g vercel`, apoi în folder scrie `vercel` și urmează pașii.

> **Testul pe telefon:** deschizi link-ul `.vercel.app` pe telefon.
> - **iPhone (Safari):** buton Share → "Add to Home Screen".
> - **Android (Chrome):** meniul ⋮ → "Install app" / "Add to Home screen".
> Apare ca o aplicație cu iconul tău, fără bara de browser.

---

## PARTEA 3 — Backend real gratuit (Supabase): conturi + date salvate

Fără acest pas, fiecare prieten vede aceleași date demo și nimic nu se salvează.
Cu acest pas, fiecare își face cont și datele rămân.

1. Cont gratuit pe https://supabase.com → "New project".
   - Alege o parolă pentru baza de date (notează-o).
   - Regiune: alege **Frankfurt** (cea mai apropiată de România).
2. Așteaptă ~2 minute să se creeze proiectul.
3. **Creează tabelele:** meniul stâng → **SQL Editor** → "New query" →
   lipește tot conținutul din fișierul `supabase_schema.sql` → **Run**.
   Ar trebui să scrie "Success".
4. **Ia cheile:** meniul stâng → **Project Settings** → **API**. Copiază:
   - `Project URL`
   - cheia `anon` `public` (NU cea `service_role`!)
5. În folderul proiectului, copiază fișierul `.env.example` și redenumește copia în `.env`.
   Deschide-l și completează:
   ```
   VITE_SUPABASE_URL=aici-pui-Project-URL
   VITE_SUPABASE_ANON_KEY=aici-pui-cheia-anon-public
   ```
6. Repornește local (`npm run dev`) ca să încarce noile valori.
7. **Foarte important pentru Vercel:** intră pe proiectul tău din Vercel →
   Settings → Environment Variables → adaugă aceleași două variabile
   (`VITE_SUPABASE_URL` și `VITE_SUPABASE_ANON_KEY`) → apoi "Redeploy".

> **Notă pauză:** pe planul gratuit, dacă nimeni nu folosește baza de date
> 7 zile la rând, Supabase o pune pe pauză. O repornești cu un click din dashboard.

---

## PARTEA 4 — Conectarea în cod (next step împreună)

Fișierul `src/supabaseClient.js` e deja pregătit. Aplicația ta acum folosește
date demo din `App.jsx`. Pasul următor (îl facem împreună când ești gata) e să
înlocuim treptat datele demo cu apeluri reale către Supabase:

- ecran de login/register (`supabase.auth.signUp` / `signInWithPassword`)
- încărcarea produselor reale (`supabase.from('products').select()`)
- salvarea comenzilor (`supabase.from('orders').insert()`)

Nu trebuie să faci tot odată — aplicația merge și acum, demo. Spune-mi când vrei
să trecem la integrarea ecranelor, le luăm pe rând (login → produse → comenzi).

---

## Probleme frecvente

- **`npm` nu e recunoscut** → n-ai instalat Node.js sau nu ai redeschis Command Prompt.
- **Pagină albă pe Vercel** → ai uitat variabilele de mediu în Settings → Redeploy.
- **Build-ul dă eroare** → trimite-mi mesajul exact, îl rezolvăm.

Mult succes! 🇷🇴
