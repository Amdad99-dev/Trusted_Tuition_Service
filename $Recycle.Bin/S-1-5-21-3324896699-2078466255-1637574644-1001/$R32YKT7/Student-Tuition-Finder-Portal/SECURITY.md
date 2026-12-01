# Keeping your website and data safe

Plain-language guide. No website can honestly be called "unhackable". This one is built so that the
usual attacks fail, and so that even a stolen copy of the database does not reveal phone numbers.
The rest depends on **five habits** (see "Your 5 safety jobs").

## What the website already protects

| Danger | What stops it |
|---|---|
| Someone steals or copies the database | Phone numbers and detailed addresses are **encrypted** (AES-256-GCM) before saving. Without your `DATA_KEY` they are unreadable. The key lives only in your server settings, never in the database or GitHub. |
| A visitor tries to see a phone number | Public pages and public database queries never ask for it. 80 automated tests check every public page in both languages. |
| Someone guesses the owner password | 10 tries per 15 minutes per address, then blocked. Timing-safe check. Admin pages are never cached by the browser. |
| Fake forms from another website (CSRF) | Every form carries a secret token. |
| Hackers type code into forms (XSS / injection) | Everything typed is cleaned and escaped; only expected fields are read; database commands cannot be injected. |
| Robots filling the forms | Hidden trap field, limits per address, duplicate detection. |
| A huge crowd or attack floods the server | Crowd protection: extra requests get a friendly "try again in 5 seconds" page, the server keeps serving the rest. Pages are cached for a few seconds and compressed. |
| SMS abuse (someone enters other people's numbers) | A tutor's number gets only one confirmation SMS per 12 hours, with an hourly cap. Your own "Accept" SMS has a separate budget. |
| Passwords/keys leaking through logs | Logs never contain phone numbers, API keys or tokens (tested). |

## Your 5 safety jobs

**1. Strong passwords, only in the right places.**
`ADMIN_PASSWORD` 12+ characters (a sentence). A different strong password for MongoDB Atlas, and for
GitHub and Render. Turn on **two-step login (2FA)** on GitHub, Render and MongoDB Atlas. Never paste
passwords or `.env` into chats, screenshots or messages. If you ever did, change them now.

**2. Never put secrets on GitHub.**
`.env` is already in `.gitignore`. Before every first push, check:
```
git status
```
`.env` must **not** be listed. Make the repository **Private**. If `.env` was ever uploaded by accident:
```
git rm --cached .env
git commit -m "remove .env"
git push
```
and then **change every password and key in it** (Atlas password, ADMIN_PASSWORD, SMS key...). Deleting the file
is not enough because GitHub keeps history. In GitHub: Settings > Code security, switch on *secret scanning* and
*push protection*.

**3. Lock down MongoDB Atlas.**
- Database Access: create a user just for this website with the role **readWrite on the `tuition-finder` database only** (not "Atlas admin").
- Network Access: the free Render plan has changing addresses, so `0.0.0.0/0` is needed. Your strong password + encrypted phone numbers cover this. If your hosting plan gives fixed outgoing addresses, replace `0.0.0.0/0` with those.
- Use the Atlas-provided connection string with a long password (letters and numbers).

**4. Keep a safe copy of `DATA_KEY`.**
On Render the first deploy creates it for you. Open your service > **Environment**, copy the `DATA_KEY` value and save it in a
password manager. **If it is lost or changed, every saved phone number becomes unreadable forever.** Do not delete and
recreate the Render service without keeping the same `DATA_KEY`.

**5. Back up, and keep backups private.**
```
npm run backup
```
creates `backups/backup-DATE.json` on your computer (ignored by git, never upload it). Phone numbers inside stay encrypted, so a
stolen backup is useless without `DATA_KEY`. Do it weekly (the free Atlas plan has no automatic backups). Keep the
backup file and the `DATA_KEY` in different places.

## What you must still understand (honest limits)

- **The owner password is the master key.** Anyone who gets it can read all numbers in `/admin`. Use 2FA on your email, never share it.
- **Messages you send leave the server.** SMS, WhatsApp (CallMeBot) and Telegram providers see the alert text. If you set
  `NOTIFY_INCLUDE_PHONE=false`, the alerts to you contain only the tuition ID (you open /admin to see numbers).
  The "Accept" SMS to a selected tutor always contains the guardian's number and location: that is its purpose, and the guardian agrees to it in the form.
- **Free hosting has no guarantee.** Render's free plan sleeps, and can restart. Atlas free has no automatic backups.
  For a business with many users, plan to move to paid plans.
- **Your own computer matters.** Keep Windows updated, no cracked software, lock your PC. Your `.env` file is a secret.

## If you think something went wrong

1. Change the Atlas database password, then the same value in Render > Environment (`MONGODB_URI`).
2. Change `ADMIN_PASSWORD`, and change `SESSION_SECRET` (this signs everyone out, including attackers).
3. In Atlas: Security > check the access history / activity feed for unknown logins.
4. Change your SMS provider key if it may have leaked. Tell affected guardians and tutors honestly.
5. Do **not** change `DATA_KEY` unless you must: it makes saved numbers unreadable.
