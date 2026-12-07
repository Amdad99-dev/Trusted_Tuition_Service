# Alerts and SMS: turn them on

What the website can send (all optional; the website works without any of this):

| When | Who gets it | What |
|---|---|---|
| A guardian posts a request | **You** (SMS, WhatsApp and/or Telegram) | Tuition ID, subject, area, guardian name and number |
| A tutor applies | **You** | Tuition ID, tutor name and number |
| A tutor applies | **The tutor** (SMS) | Only: `Trusted Tuition Service Cox's Bazar: Application received for Tuition ID 1001.` |
| **You press "Accept + send SMS"** on a tutor in /admin | **That tutor** (SMS) | Selected for the Tuition ID + location + guardian name and mobile number |

The guardian's number and address are sent to a tutor **only when you press Accept**. Nobody else can trigger it (admin login required).

Put the settings in your `.env` file on your computer, and in **Render > your service > Environment** for the live site.

## 1. SMS (BulkSMSBD): needed for tutor SMS and for SMS alerts to you

1. Create an account at bulksmsbd.net, add balance, and get your **API key** and an approved **Sender ID**.
2. **Turn off the IP whitelist / IP restriction** in your BulkSMSBD account settings. Render's address changes, so the SMS would be refused otherwise.
3. Add to the settings:
   ```
   SMS_PROVIDER=bulksmsbd
   SMS_API_KEY=your-api-key
   SMS_SENDER_ID=your-sender-id
   OWNER_PHONE=01XXXXXXXXX        (your own mobile: receives alerts)
   ```
   Other Bangladeshi gateways that use the same `smsapi` format can work by also setting `SMS_API_URL=` to their address (ask them for the "api_key / senderid / number / message" API).
4. SMS text is plain English letters (cheaper and reliable); Bangla names are left out of SMS but are included in WhatsApp/Telegram alerts.

## 2. WhatsApp alert to you (free, through CallMeBot)

CallMeBot is a free third-party service for personal use that sends WhatsApp messages **to your own number only** (it cannot message tutors).

1. Open **callmebot.com**, go to the WhatsApp API page and follow the 3 steps (save their number as a contact, send the activation message from your WhatsApp, and they reply with your **API key**). Their instructions and number can change, so always read the current page.
2. Add:
   ```
   OWNER_PHONE=01XXXXXXXXX
   CALLMEBOT_APIKEY=the-key-they-sent
   ```
It is a free hobby service with no promise of delivery. Use SMS or Telegram as well if you cannot miss alerts.

**What the WhatsApp/Telegram alert contains:** the whole form. For a guardian: ID, name, mobile, subject, class, medium, area, address, student, tutor wanted, days, time, salary and details. For a tutor: tuition ID(s), name, mobile, college/university, SSC, HSC and experience. (Mobile numbers and the private address are left out if `NOTIFY_INCLUDE_PHONE=false`.)

## 3. Telegram alert to you (free and very reliable)

1. In Telegram open **@BotFather**, send `/newbot`, choose a name; it gives a **token**.
2. Open your new bot and press Start / send "hi".
3. In a browser open `https://api.telegram.org/bot<YOUR-TOKEN>/getUpdates` and find `"chat":{"id":123456789` : that number is your **chat id**.
4. Add:
   ```
   TELEGRAM_BOT_TOKEN=your-token
   TELEGRAM_CHAT_ID=123456789
   ```

## 4. Test it

```
npm run test-alerts
```
It sends one test message to each channel you switched on and prints PASS or FAIL with the reason. Nobody else is contacted.

## Other settings

```
NOTIFY_INCLUDE_PHONE=true    # false = alerts to you contain only the tuition ID (more private)
SITE_URL=https://your-site   # adds an "open in admin" link to alerts
SMS_MAX_PER_HOUR=60          # cap on automatic tutor confirmation SMS per hour
```

## Protection against SMS abuse

- A phone number gets **one** confirmation SMS per 12 hours, and there is an hourly cap, so nobody can use your website to spam others or burn your SMS balance.
- If more than 40 alerts arrive in one hour (a spam attack?), you get one "many new requests" message instead of a flood.
- All sending happens in the background with time limits: a slow or broken SMS service never slows the website or loses a form.
- Your "Accept + send SMS" budget is separate, so spam can never block you.

## If SMS is not set up

Everything still works. Pressing Accept marks the tutor as selected and tells you "SMS is not set up", so you can call the tutor yourself.
After pressing Accept the tutor card shows whether the SMS was sent, or the reason it failed.
