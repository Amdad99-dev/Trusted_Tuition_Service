# Put your website online for FREE (no host, no domain needed)

You will use three free services. Total cost: **0 taka** to start.

| Service | What it does | Free plan notes (checked Nov 2026) |
|---|---|---|
| **MongoDB Atlas** | stores your data | Free "M0" cluster, 512 MB. Atlas may pause a free cluster that has had no connections for about 30 days; you can resume it with one click. |
| **GitHub** | keeps your code | Free |
| **Render** | runs the website | Free web service, free HTTPS address like `https://your-name.onrender.com`. It **goes to sleep after 15 minutes without visitors** and takes about a minute to wake up on the next visit. |

Free plans can change. If a button looks different, follow the same idea.

---

## Step 0: Fix your password FIRST (important)

The zip you sent contained a real MongoDB connection string (with password) inside `.env`. Treat that password as public.

1. MongoDB Atlas > **Database Access** > your user > **Edit** > set a **new password** (letters and numbers only is easiest, for example `Tuition2026Strong`).
2. From now on, never upload or send `.env`. The new `.gitignore` already blocks it from GitHub.

> This also explains the error in your `run_err.txt`: `bad auth: Authentication failed` means the user name or password in `MONGODB_URI` was wrong.

## Step 1: Database (MongoDB Atlas)

1. Sign in at https://cloud.mongodb.com
2. Create a **Free (M0)** cluster. Choose a region close to Bangladesh (Singapore or Mumbai).
3. **Database Access** > make sure you have a user and you know its password (Step 0).
4. **Network Access** > **Add IP Address** > **Allow access from anywhere** (`0.0.0.0/0`). (Render's address changes, so this is needed. Your password protects the data.)
5. **Database** > **Connect** > **Drivers** > copy the connection string. It looks like:
   `mongodb+srv://USER:<password>@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority`
6. Make your final address by replacing `<password>` with your password **and adding the database name** `tuition_finder` before the `?`:
   `mongodb+srv://USER:Tuition2026Strong@cluster0.xxxxx.mongodb.net/tuition_finder?retryWrites=true&w=majority`
   (If the password has `@ # / : ? %`, write them as `%40 %23 %2F %3A %3F %25`.)

**Test on your computer first:** put that address in `.env` as `MONGODB_URI`, then run `npm run verify-db`. You want: `ALL CHECKS PASSED`.

## Step 2: Put the code on GitHub

1. Create a free account at https://github.com and click **New repository** (name: `tuition-finder`, **Private** is fine).
2. In this project folder (no `node_modules`, no `.env`):
   ```
   git init
   git add .
   git commit -m "Tuition finder v2"
   git branch -M main
   git remote add origin https://github.com/YOUR-NAME/tuition-finder.git
   git push -u origin main
   ```
3. Open the repository on GitHub and check that **`.env` is NOT there**.

## Step 3: Run it on Render

1. Sign up at https://render.com (you can use your GitHub login; no card needed for the free plan).
2. **New +** > **Blueprint** > pick your repository. Render reads `render.yaml` and fills everything in.
   The business name, WhatsApp number (01575866309) and Facebook link are already built in.
   (Or: **New +** > **Web Service**, runtime **Node**, build `npm ci --omit=dev`, start `npm start`, instance type **Free**, health check path `/healthz`.)
3. Render asks for the secret values. Type them in its page (never in GitHub):

   | Name | Value |
   |---|---|
   | `MONGODB_URI` | your final address from Step 1 |
   | `ADMIN_USER` | the owner username you want |
   | `ADMIN_PASSWORD` | a long password (12+ characters; use a sentence) |

   `SESSION_SECRET` and `DATA_KEY` are created automatically.
   **Right after the first deploy: Render > your service > Environment > copy the `DATA_KEY` value into a password manager.** It scrambles phone numbers inside the database; if it is lost, saved numbers can never be read again (see SECURITY.md).
   To get SMS/WhatsApp alerts and tutor SMS, add the optional settings from ALERTS.md in the same Environment page (`OWNER_PHONE`, `SMS_PROVIDER`, `SMS_API_KEY`, `SMS_SENDER_ID`, ...).
4. Click **Deploy**. After a few minutes you get an address like `https://student-tuition-finder.onrender.com`.
5. Open it. Then check:
   - `https://YOUR-ADDRESS/healthz` shows `{"status":"ok","db":"up"...}`
   - Submit a test request on the site, sign in at `https://YOUR-ADDRESS/admin`, approve it, see it appear for tutors.
   - If `"db":"down"`: open Render > **Logs**. The message tells you what is wrong (wrong password, or Network Access not `0.0.0.0/0`).

## Step 4: Share it

Give guardians and tutors the Render address (put it on your Facebook page, WhatsApp groups, posters/QR code). A free QR-code maker works fine.

## Optional: your own domain (later)

A custom name like `tuitionfinder.com` costs money (roughly USD 10 to 15 per year for a `.com`, from any domain seller). Render supports custom domains with free HTTPS: your service > **Settings** > **Custom Domains**, then add the DNS records Render shows you at your domain seller. Afterwards set `SITE_URL=https://yourdomain.com` in Render. **You do not need a domain to start.**

## The "sleeping" problem on the free plan

The first visitor after 15 idle minutes waits about a minute. Options:
- Accept it while you are small (the site shows normally once awake).
- A free monitor such as UptimeRobot can open `https://YOUR-ADDRESS/healthz` every 5 minutes so the site rarely sleeps. A single service kept awake all month fits inside the 750 free hours, but this is a workaround.
- When you have regular users, upgrade the Render service to a paid plan (check Render's pricing page) and it never sleeps.

## Updating the site later

Change the code, then `git add . && git commit -m "change" && git push`. Render redeploys by itself.

## Backups

The free Atlas plan has no automatic backups. On your computer, run `npm run backup` every week: it saves a file in the `backups` folder (never upload that folder). Phone numbers inside stay encrypted. Keep your `DATA_KEY` separately in a password manager.

## Safety checklist

Read **SECURITY.md** once before you share the link with everyone. It lists the 5 habits that keep your data safe.

## If something goes wrong

| You see | Meaning | Fix |
|---|---|---|
| Logs: `Login rejected by MongoDB` | wrong user or password in `MONGODB_URI` | fix it in Render > Environment, special characters URL-encoded |
| Logs: `MongoDB did not answer in time` | Atlas blocks Render | Atlas > Network Access > `0.0.0.0/0` |
| Site says "We'll be right back" (503) | database not connected yet | wait one minute, check Logs; it reconnects by itself |
| Can't sign in at /admin | `ADMIN_USER`/`ADMIN_PASSWORD` missing or under 8 characters | set them in Render > Environment |
| First page is very slow | free plan was asleep | wait; see "sleeping" above |
| Local: `querySrv ECONNREFUSED` | your PC's DNS | keep `USE_PUBLIC_DNS=true` in your local `.env` |
