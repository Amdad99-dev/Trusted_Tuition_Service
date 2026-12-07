<<<<<<< HEAD
# Trusted Tuition Service Cox’s Bazar: Tuition Portal (v3)

A bilingual (বাংলা / English) tuition portal.

- **Guardians** fill in a "Request a Tutor" form (Bangla + English labels). They choose the **area from the full Cox’s Bazar list** (all 9 upazilas and their main areas) and get a **Tuition ID at once**.
- **Tutors** see every open tuition (everything the guardian typed **except the mobile number**), filter by class, medium and area, and apply with the **Tutor Form** (name, college/university, phone, SSC school + result, HSC college + result, experience, Tuition ID(s)).
- **Only the owner** (you) can see guardian and tutor phone numbers, inside a password-protected `/admin` panel, with one-tap **Call** and **WhatsApp** buttons.
- **Contact page** with the WhatsApp number (01575866309), WhatsApp QR code and the Facebook page link.
- By default a new request is **published at once** (`AUTO_PUBLISH=true`). Set `AUTO_PUBLISH=false` if you want to approve each request first; you can also unpublish or reject any post later.

Works on phones, tablets and computers. Stack: Node.js, Express 5, MongoDB (Mongoose), EJS. No new npm packages were added to your original project.

---

## Run it on your own computer

1. Install Node.js 20 or newer from https://nodejs.org
2. In this folder: `npm install`
3. Copy `.env.example` to `.env` and fill it in (database address, owner username/password).
4. Check your database: `npm run verify-db` (it should end with **ALL CHECKS PASSED**)
5. Optional demo data: `npm run seed` (remove later with `npm run seed -- --clear`)
6. Start: `npm run dev` then open http://localhost:3000
7. Owner panel: http://localhost:3000/admin

Put it online for free: see **DEPLOY.md** (English) or **DEPLOY-BN.md** (বাংলা).

## Owner daily routine

1. Open `/admin` and sign in. Yellow boxes show what needs attention.
2. **Pending** request: read it, call the guardian if you want, press **Approve** (it appears for tutors) or **Reject**.
3. When tutors apply you see their name, phone, education and message. Use **Call/WhatsApp**, then mark them *contacted / selected / rejected*.
4. When a tutor is found, open the request and press **Mark as filled**.

## WhatsApp buttons in the owner panel (/admin)

Next to every guardian number and every tutor number there is a **WhatsApp** button. Tap it and two options open:

- **Guardian:** *Chat with guardian only* (empty chat) or *Send full tutor details* (WhatsApp opens with the name, mobile, college/university, SSC, HSC and experience of the tutors who applied, already typed).
- **Tutor:** *Chat with tutor only* or *Send full guardian details* (guardian name, mobile, address, subject, class, area, salary, time).

One tuition can have many tutors; each tutor has their own button. You can still edit the typed message in WhatsApp before pressing Send. To change the wording, edit `utils/messages.js`.

## How the phone numbers stay private

| Layer | What it does |
|---|---|
| Database model | `guardianPhone` is `select: false`: MongoDB never returns it unless the code asks by name. It is also removed from `toJSON()`. |
| Public queries | Every public page uses an **allow-list** of fields (`Tuition.PUBLIC_FIELDS`). Phone fields are not on it. |
| Pages | Public pages show the tuition details and the guardian’s name (set `SHOW_GUARDIAN_NAME=false` to hide the name too), never a phone number. Tutor applications are never shown publicly at all. |
| Admin | Behind a signed, expiring login cookie (12 h). Admin pages are `no-store`, so numbers are not kept in browser cache. |
| Tests | 80 automated tests (`npm test`) sweep every public page, in both languages, and fail if any phone number or any tutor detail appears. `npm run verify-db` repeats the privacy check against your real database. |

## Security included

CSRF tokens on every form · login rate limit (10 tries / 15 min per IP) · timing-safe password check · security headers + strict Content-Security-Policy (no inline scripts) · all user text HTML-escaped · NoSQL-injection-safe input (whitelisted fields, strings only) · hidden spam trap (honeypot) · double-submit protection · request size limit · delete and approve actions only for the owner (your old version let anyone delete posts).

## Reliability included

- If MongoDB is slow or down, the site **stays online**, shows a friendly "try again" page and reconnects by itself (it no longer exits).
- `/healthz` health check for hosting services.
- Clear start-up messages, e.g. a wrong Atlas password is explained in plain words.
- Graceful shutdown; unexpected crashes are logged and the host restarts the app.

## Project map

```
app.js            start-up (database retry, shutdown, crash logging)
createApp.js      builds the website (middleware order lives here)
config.js         reads .env safely
controllers/      public pages and admin actions
services/         ALL database queries (public ones can't read phones)
models/           Tuition, Application, Counter
middleware/       security, CSRF, language, rate limit, admin login, errors
i18n/en.js bn.js  every text on the site, in both languages
utils/options.js  classes, mediums, area suggestions (edit here)
views/  public/   pages, CSS, small JS
scripts/          seed.js, verify-db.js
test/             80 automated tests (testing/ holds the fake database they use)
```

## Easy customisations

- **Business name and slogan**: keys `site.name` and `site.tagline` in `i18n/en.js` and `i18n/bn.js`. Logo and banner: replace the files in `public/img/`.
- **WhatsApp / Facebook**: defaults are in `config.js`; override with `CONTACT_PHONE` and `FACEBOOK_URL`. The two QR images (`public/img/qr-whatsapp.svg`, `qr-facebook.svg`) are made for the default values: if you change them, replace those two files with new QR codes (the site hides a QR automatically when its link no longer matches).
- **Default language**: `DEFAULT_LANG=en` or `bn`.
- **Cox’s Bazar areas, classes, mediums**: `utils/options.js` (one line each, with Bangla text). Please read the area list once and add any local area you want; keep each `value` unique.
- **Any wording**: `i18n/en.js` and `i18n/bn.js` (a test makes sure both files always match).
- **Colours**: the `:root` block at the top of `public/style.css`.

## Good to know (honest notes)

- Rate limits and login sessions live in the server's memory: perfect for one server (what a free host gives you). To sign out everyone at once, change `SESSION_SECRET`.
- Areas are a fixed list (a dropdown), so searching and filtering by area is exact in both languages.
- The Privacy & Terms page (`i18n/*.js`, keys `privacy.*`; it says the guardian’s name is shown, so edit it if you set `SHOW_GUARDIAN_NAME=false`) is a sensible starting text. Read it and change it to match your real rules (for example your fee policy) before you launch.
- Data is stored in the collections `tuition_requests` and `tutor_applications`. The old collection `tuitions` from your first version is not used and can be deleted in MongoDB Atlas.
- Tested here without a live MongoDB (not available in the build environment): the website, forms, security, privacy and every database *query* were tested; run `npm run verify-db` once on your machine to confirm against your real Atlas database.

## Ideas for later

Edit-a-request form for the owner, email/SMS alert when a new request arrives, tutor profiles, a monthly export of data.
=======
# Trusted_Tuition_Service
>>>>>>> 9cbff18e77d283eb73a314e9ff0b63dfb382c813
