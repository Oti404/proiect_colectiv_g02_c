# DogApp Frontend — Ghid de Handoff UI/UX (pentru Vlad)

Acest document descrie arhitectura funcțională, fluxurile implementate, contractele de interacțiune și regulile de separare a codului pentru frontend-ul **DogApp** (Angular 22 + TypeScript + SCSS), pregătit pentru redesign-ul UI/UX.

---

## A. Application Overview

**DogApp** este o aplicație web comunitară pentru proprietarii de câini din Cluj-Napoca. Frontend-ul este legat complet de [backend](../backend/) (Express + Prisma + PostgreSQL): toate datele vin din API-ul REST `/api/...`, autentificarea folosește JWT, iar datele sunt aceleași în orice browser sau dispozitiv. Nu mai există date mock sau stare locală în `localStorage` (în afară de token-ul JWT).

Aplicația include:
- Autentificare reală (login / register cu consimțământ GDPR), cu butoane de login rapid pentru conturile demo din seed-ul backend-ului.
- Căutare de câini compatibili cu filtre de rasă, talie, temperament, vârstă, sterilizare și distanță.
- Profiluri publice pentru câini și utilizatori, gestionarea propriului profil, CRUD pentru câinii proprii și `Block` / `Unblock`.
- Evenimente publice și private (`PLAYDATE`, `GROUP_WALK`, `BREED_MEETUP`), invitații private între conturi și RSVP per câine cu verificare de capacitate.
- Mesagerie 1-la-1 cu unread counter și read tracking (actualizare prin polling).
- Modul de îngrijire (`/care`) cu sfat zilnic personalizat pe rasă și vârstă, memento-uri (`OVERDUE`, `DUE_SOON`, `FUTURE`), grafic SVG de greutate și CRUD pentru fișe medicale.
- Social Feed (`/feed`) cu postări, tag pe câini proprii, imagini, Like/Unlike, comentarii, ștergere permisă doar autorului și filtrare mutuală la block.
- Director de locații dog-friendly (`/map`) importate din OpenStreetMap, cu filtrare pe categorii, detalii, link extern de directions și shortcut către crearea de evenimente.

---

## B. Complete Route Map

Toate rutele sunt definite în [`src/app/app.routes.ts`](src/app/app.routes.ts), cu `withComponentInputBinding()` activat în [`src/app/app.config.ts`](src/app/app.config.ts). Guard-urile sunt în [`core/auth/auth.guards.ts`](src/app/core/auth/auth.guards.ts).

| Rută | Guard | Componentă | Scop |
| --- | --- | --- | --- |
| `/` | — | Redirect → `/search` | Ruta implicită |
| `/login` | `guestGuard` | `LoginPageComponent` | Login cu email/parolă + selecție rapidă cont demo |
| `/register` | `guestGuard` | `RegisterPageComponent` | Înregistrare cont nou cu cartier și consimțământ GDPR |
| `/search` | `authGuard` | `SearchPageComponent` | Căutare și filtrare câini + shortcut către Mesaje / Playdate |
| `/dogs/:id` | `authGuard` | `DogDetailPageComponent` | Profil detaliat câine, info rasă, acțiuni mesaj / invitație / block |
| `/profile` | `authGuard` | `ProfilePageComponent` | Editare profil propriu, CRUD câinii mei (`My Dogs`), listă utilizatori blocați |
| `/users/:id` | `authGuard` | `UserProfilePageComponent` | Profil public utilizator, câinii acestuia, acțiuni mesaj / playdate / block |
| `/events` | `authGuard` | `EventsPageComponent` | Listă evenimente cu tab-uri (`PUBLIC`, `ORGANIZED`, `INVITATIONS`, `ALL`) |
| `/events/new` | `authGuard` | `EventFormPageComponent` | Creare eveniment public sau playdate privat; acceptă query params |
| `/events/:id` | `authGuard` | `EventDetailPageComponent` | Detalii eveniment, invitații, RSVP per câine, editare / anulare organizator |
| `/events/:id/edit` | `authGuard` | `EventFormPageComponent` | Editare eveniment (doar organizator) |
| `/messages` | `authGuard` | `MessagesPageComponent` | Listă conversații + pornire chat nou |
| `/messages/:id` | `authGuard` | `MessagesPageComponent` | Conversație activă, trimitere mesaje și marcare automată ca citit |
| `/care` | `authGuard` | `CarePageComponent` | Sfat zilnic, reminders, grafic SVG greutate, fișe medicale CRUD |
| `/feed` | `authGuard` | `FeedPageComponent` | Feed comunitar: postări, imagini, like-uri, comentarii, ștergere |
| `/map` | `authGuard` | `PlacesMapPageComponent` | Director locații dog-friendly cu filtre și link către evenimente |
| `**` | — | Redirect → `/search` | Fallback pentru rute inexistente |

---

## C. Feature Inventory

1. **Auth & Session (`AuthService`, `LoginPageComponent`, `RegisterPageComponent`):**
   - Login și register prin `/api/auth`; token-ul JWT e păstrat de `TokenStorageService`, iar `authInterceptor` îl trimite la fiecare cerere. La `401` cu token expirat, sesiunea se închide și utilizatorul ajunge la `/login`.
   - Butoane de login rapid cu conturile demo (`DEMO_ACCOUNTS` din `core/auth/demo-accounts.ts`, toate cu parola `pass1`).
   - În header: utilizatorul curent (link la `/profile`) și `Logout`. Pentru alt cont: Logout, apoi login.

2. **Search & Profiles (`SearchService`, `DogService`, `UserService`):**
   - Filtrare după text, rasă, talie (`SMALL`, `MEDIUM`, `LARGE`, `GIANT`), temperament (`FRIENDLY`, `PLAYFUL`, `SHY`, `REACTIVE`), grupă de vârstă, `neuteredOnly` și rază `maxDistanceKm` (calculate de backend).
   - Backend-ul exclude propriii câini și utilizatorii blocați în ambele sensuri.
   - `ProfilePageComponent`: editare nume, cartier (actualizează coordonatele aproximative), bio și poză de profil; adăugare / editare / ștergere câini proprii (cu poză) cu confirmare inline.
   - `Block` / `Unblock` între utilizatori, cu ascundere mutuală în Search, Profil, Events, Messages și Feed.

3. **Events, Private Invitations & Dog RSVP (`EventService`):**
   - Creare evenimente `PUBLIC` (cu `Place` din director) sau `PRIVATE` (playdate cu invitați și text locație), editare și anulare (doar organizator).
   - Validări (`endsAt > startsAt`, `maxParticipants >= 1` și nu mai mic decât numărul de câini `GOING`) — verificate și în formular, și de backend.
   - Acceptare/Refuz invitație (`ACCEPTED` cere cel puțin 1 câine; `DECLINED` elimină RSVP-urile utilizatorului).
   - RSVP per câine (`GOING`, `MAYBE`, `NOT_GOING`) cu verificare de capacitate; acțiunile sunt blocate pentru evenimente `CANCELLED`.
   - Badge-ul de invitații din navbar se actualizează prin polling (`INVITATIONS_POLL_MS` = 15 s).

4. **Messaging (`MessageService`, `MessagesPageComponent`):**
   - Creare/deschidere conversație 1-la-1 (`POST /conversations`); backend-ul refuză conversațiile cu utilizatori blocați.
   - Lista **Start new chat** e construită din proprietarii de câini (`listChatCandidates()` peste `/search/dogs`), fără utilizatorul curent și ordonată după distanță.
   - Lista de conversații sortată după cel mai recent mesaj, cu `unreadCount` și badge total în navbar.
   - Marcare automată ca citit la deschiderea `/messages/:id`.
   - Mesajele noi apar prin polling (`CHAT_POLL_MS` = 4 s în conversația deschisă, `INBOX_POLL_MS` = 15 s pentru inbox și badge).

5. **Care Module (`CareService`, `CarePageComponent`):**
   - Selector de câine (stare empty cu link la `/profile` dacă utilizatorul nu are câini).
   - Sfat zilnic calculat de backend (`/dogs/:id/daily-tip`) pe baza rasei și vârstei, cu disclaimer medical.
   - Memento-uri în statusuri `OVERDUE`, `DUE_SOON` (0–14 zile) și `FUTURE` (>14 zile), față de data curentă.
   - Grafic SVG inline pentru istoricul de greutate (`0`, `1` sau `N` puncte).
   - CRUD fișe medicale (`VACCINE`, `DEWORMING`, `VET_VISIT`, `WEIGHT`) cu filtrare pe tip și validări (`nextDueDate >= date`, `weightKg > 0`).

6. **Social Feed (`FeedService`, `FeedPageComponent`):**
   - Postări cu conținut obligatoriu, tag opțional pe un câine propriu și imagine opțională încărcată de pe dispozitiv.
   - Avatar sau inițiale fallback, link către profilul autorului (`/users/:id`) și câinele etichetat (`/dogs/:id`).
   - `Like` / `Unlike`, comentarii, ștergere permisă exclusiv autorului cu confirmare inline.

7. **Places Directory / Map (`PlaceService`, `PlacesMapPageComponent`):**
   - Locații din Cluj-Napoca (importate din OpenStreetMap cu `npm run osm:import` în backend), filtrare pe categorie (`PARK`, `DOG_PARK`, `CAFE`, `VET`, `PET_SHOP`) și search text, detalii, link extern de directions și buton `Create Event Here` spre `/events/new?placeId=...`.

---

## D. Angular Architecture

Structura proiectului în `frontend/src/app/`:

- `core/api/` — Legătura cu backend-ul: `ApiService` (singurul loc care face cereri HTTP), `authInterceptor`, `TokenStorageService`, tipurile `ApiModel<'X'>` generate din Swagger (`schema.ts`) și `ApiError`. Detalii în [README](README.md#legarea-de-backend).
- `core/auth/` — `AuthService` (sesiunea curentă ca signal), `authGuard` / `guestGuard`, conturile demo și lista de cartiere.
- `core/services/` — Servicii de domeniu peste `ApiService` (`UserService`, `DogService`, `SearchService`, `EventService`, `MessageService`, `CareService`, `FeedService`, `PlaceService`), cu teste `*.spec.ts` bazate pe `HttpTestingController`.
- `core/models/` — Enum-urile comune (`enums.ts`). Tipurile de date vin din `ApiModel<'X'>`.
- `shared/components/` — `ImagePickerComponent` (`<app-image-picker formControlName="...">`): alege o imagine, o încarcă imediat prin `UploadService` (`POST /uploads/images`) și pune URL-ul primit în control; anunță formularul prin `uploadingChange` cât timp upload-ul e în curs.
- `shared/utils/` — Utilitare pure: `dog-age.util.ts`, `distance.util.ts`.
- `features/` — Componentele de pagină, organizate pe domeniu (`auth/`, `search/`, `dogs/`, `profile/`, `events/`, `messages/`, `care/`, `feed/`, `places/`).
- `app.ts`, `app.html`, `app.scss`, `styles.scss` — App shell (header cu navbar, badge-uri, utilizatorul curent cu link la profil, Logout) și clasele CSS globale.

Paginile citesc date cu `rxResource` (stările `isLoading()`, `error()`, `value()`) și scriu cu `subscribe` + tratarea erorilor după `ApiError.code`.

---

## E. Data and Demo Accounts

- **Sursa datelor:** baza de date PostgreSQL a backend-ului. Seed-ul (`backend/prisma/seed.ts`) rulează automat la `docker compose up` și creează 17 rase, 7 utilizatori și 12 câini.
- **Locațiile** pentru `/map` se importă automat din OpenStreetMap la pornirea Docker, dacă nu există încă (`npm run osm:import -- --if-empty`; fără rețea se folosește un set local).
- **Conturi demo** (parola `pass1` pentru toate): `ana.pop@demo.dogapp`, `mihai.ionescu@demo.dogapp`, `elena.rusu@demo.dogapp`, `andrei.muresan@demo.dogapp`, `ioana.cristea@demo.dogapp`, `radu.moldovan@demo.dogapp`, `mara.popescu@demo.dogapp`.
- **Resetarea datelor** se face din backend (de ex. ștergerea volumului bazei de date și repornirea), nu din UI.

---

## F. Component Interaction Contracts

- **App Shell (`App` in `app.ts` / `app.html`):**
  - Consumă `currentUser`, `isAuthenticated`, `unreadMessagesCount`, `pendingInvitationsCount`.
  - Acțiune expusă template-ului: `onLogout()`.
- **Route & Query Parameter Inputs (via `withComponentInputBinding()`):**
  - `DogDetailPageComponent`: `id = input<string>()`.
  - `UserProfilePageComponent`: `id = input<string>()`.
  - `EventDetailPageComponent`: `id = input<string>()`.
  - `EventFormPageComponent`: route param `id = input<string>()` (edit mode) + query params `inviteUserId`, `type`, `visibility`, `placeId` (create mode).
  - `MessagesPageComponent`: route param `id = input<string>()` (active conversation ID).
- **Navigații cross-feature esențiale de păstrat în template-urile noi:**
  - `/search` și `/dogs/:id` și `/users/:id` → `onSendMessage(...)` / `onInviteToPlaydate(...)` (nu înlocui cu link-uri statice fără `queryParams` sau creare conversație!).
  - `/map` → `Create Event Here` navighează la `/events/new` cu `[queryParams]="{ placeId: place.id, visibility: 'PUBLIC', type: 'GROUP_WALK' }"`.
  - `/care` empty state (0 dogs) → link către `/profile`; formularul păstrează câmpul condițional `weightKg` când `recordForm.controls.type.value === 'WEIGHT'`.
  - `/feed` → link-uri pe autor `/users/:id` și pe câine `/dogs/:id`; confirmare inline înainte de `confirmDeletePost(...)`; `item.canDelete` ascunde butonul de ștergere pentru alți utilizatori.
- **FormGroup contracts:** Formularele Reactive Forms (`loginForm`, `registerForm`, `profileForm`, `dogForm`, `eventForm`, `recordForm`, `postForm`) sunt definite în `.ts` și legate în `.html` prin `[formGroup]` și `formControlName`. Păstrează numele controalelor și semnalele `(ngSubmit)` / `(submit)` dacă modifici structura HTML.
- **Stări de încărcare și eroare:** fiecare pagină afișează `isLoading()` / `error()` din resursele ei. Păstrează aceste ramuri în template-urile noi.

---

## G. Files Vlad Can Modify

Vlad poate redesena liber layout-ul, structura HTML, clasele CSS, componentele vizuale și token-urile de design în:
- `frontend/src/styles.scss` și `frontend/src/index.html` (fonturi, theme variables, grid-uri, card-uri, butoane, responsive design)
- `frontend/src/app/app.html` și `frontend/src/app/app.scss` (navbar, sidebar, mobile drawer — păstrând legăturile din `App`)
- Toate fișierele `*.html` și `*.scss` din `frontend/src/app/features/**`:
  - `features/auth/login-page.html`, `register-page.html`
  - `features/search/search-page.html`
  - `features/dogs/dog-detail-page.html`
  - `features/profile/profile-page.html`, `user-profile-page.html`
  - `features/events/events-page.html`, `event-detail-page.html`, `event-form-page.html`
  - `features/messages/messages-page.html`
  - `features/care/care-page.html`
  - `features/feed/feed-page.html`
  - `features/places/places-map-page.html`
- Poate adăuga componente prezentaționale noi (ex: sub `src/app/shared/components/`) pentru UI (avatar, badge-uri, card-uri, modaluri), atâta timp cât păstrează binding-urile către proprietățile și metodele componentelor `*-page.ts`.

---

## H. Files Vlad Should Preserve

Nu modifica fără coordonare următoarele directoare/fișiere (conțin legătura cu backend-ul, logica și testele automate):
- `frontend/src/app/core/api/*.ts` (`schema.ts` se regenerează doar cu `npm run api:types`)
- `frontend/src/app/core/auth/*.ts`
- `frontend/src/app/core/services/*.ts`
- `frontend/src/app/core/models/*.ts`
- `frontend/src/app/shared/utils/*.ts`
- `frontend/src/app/app.routes.ts` și `frontend/src/app/app.config.ts`
- Testele `*.spec.ts` (actualizează-le doar dacă modifici voit texte verificate în assertion-uri UI și rulează `npm test -- --watch=false`)
- În fișierele `*-page.ts`, evită modificarea `input()`, `FormGroup`, `computed()`, `rxResource` și a metodelor apelate din template.

---

## I. Demo Scenarios

Walkthrough pentru prezentarea live, cu stack-ul pornit în Docker (`http://localhost:8080`). Pentru partea cu 2 conturi, folosește două browsere (sau o fereastră normală + una incognito) ca să fie logați simultan:
1. În `/login`, intră ca **Ana Pop**.
2. În `/search`, caută `Luna` (câinele Elenei Rusu) și deschide profilul ei.
3. Apasă **Invite to Playdate**; în `/events/new` (Elena preselectată) ajustează titlul și selectează Rex ca participant.
4. Trimite formularul pentru a crea playdate-ul privat.
5. În al doilea browser, intră ca **Elena Rusu**.
6. Intră la `Events` (badge invitații) → `Invitations` → deschide playdate-ul, bifează `Luna` și apasă **Accept Invitation**.
7. Înapoi la Ana, reîncarcă evenimentul și verifică faptul că `Rex` și `Luna` apar ca `GOING`.
8. Din detaliul evenimentului sau al Lunei, apasă **Send Message** și trimite un mesaj Elenei.
9. La Elena, verifică badge-ul `Messages` (apare în cel mult ~15 s), deschide conversația și confirmă că unread count se resetează. Răspunde; mesajul apare la Ana în câteva secunde.
10. La Ana, deschide `/profile`, încarcă o poză de profil (apare și în header), apoi adaugă un câine nou cu poză și editează-l.
11. Navighează la `/care`, selectează câinele și adaugă un `Weight` record cu `nextDueDate` în viitor; verifică graficul și reminder-ul.
12. Navighează la `/feed`, creează o postare cu text, tag pe un câine propriu și opțional o imagine.
13. La Elena, dă **Like** pe postarea Anei și adaugă un comentariu.
14. La Ana, blochează-o pe Elena din profilul ei; verifică faptul că Elena și câinii ei dispar din Search și Feed (și invers). Apoi deblochează din `/profile`.
15. Dă **Refresh (F5)**: sesiunea și toate datele rămân (vin din backend).

*(Bonus Map)*: Navighează la `/map`, filtrează după o categorie, selectează o locație și apasă **Create Event Here** pentru a deschide `/events/new` cu locația preselectată.

---

## J. Known Limitations

- **Imagini:** JPEG, PNG, GIF sau WebP, maximum 5 MB, fără decupare/redimensionare. O imagine încărcată dar nesalvată (formular anulat) rămâne pe server până la ștergerea contului. Fără avatar se afișează inițialele.
- **Fără meteo în sfatul zilnic:** sfatul din `/care` se bazează doar pe rasă și vârstă.
- **Fără timp real prin WebSockets:** mesajele și badge-urile se actualizează prin polling (4–15 s).
- **Map fără hartă interactivă:** `/map` este un director (listă + filtre + detalii), fără Leaflet / Google Maps SDK; are link extern de directions.
- **Browser E2E automat neconfigurat:** testele rulează cu Vitest + Angular TestBed + `jsdom`; verificarea vizuală se face manual.

---

## K. Development Instructions

### Cerințe mediu
- **Node.js 24.15.0 sau mai nou** și **Docker** (pentru backend și baza de date).

### Rulare completă în Docker (din rădăcina repo-ului)

```bash
docker compose up -d --build
# opțional, reimport al locațiilor din /map (prima dată se importă automat):
docker compose run --rm --no-deps migrate npm run osm:import
```

Aplicația e la `http://localhost:8080`.

### Lucru zilnic pe frontend (din directorul `frontend/`)

```bash
npm install
npm start          # http://localhost:4200, cu /api trimis la backend-ul din Docker
npm run build      # build de producție
npm test -- --watch=false
```
