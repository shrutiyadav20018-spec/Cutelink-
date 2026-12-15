# 💖 CuteLink — Make Love a Little More Special

CuteLink lets customers build a personalised birthday surprise website with no coding. They can preview it for free, then pay ₹49 to unlock a permanent link they can share.

- **Frontend:** plain HTML, CSS and JavaScript. It's mobile-first and needs no build step.
- **Backend:** Node.js with **zero npm dependencies**. It uses the built-in `node:sqlite` database, so you don't need to run `npm install`.
- **Payments:** your UPI QR with an admin approval step that works today. You can also add Razorpay with webhook verification for automatic unlocking.

---

## 1. Project structure

```
cutelink/
├── server.js               # HTTP server + all API routes
├── package.json            # start scripts (no dependencies)
├── .env.example            # copy to .env and fill in
├── Dockerfile              # optional container deploy
├── lib/
│   ├── config.js           # loads .env, settings
│   ├── db.js               # SQLite schema + queries (projects, payments, webhook events)
│   ├── http.js             # JSON/body helpers, static files, security headers, rate limiting
│   ├── images.js           # validates & stores uploaded photos (checks real file signature)
│   ├── security.js         # edit tokens, slugs, admin sessions (signed cookies)
│   ├── razorpay.js         # order creation + signature/webhook verification (server-side only)
│   └── download.js         # builds the self-contained downloadable HTML
├── public/
│   ├── index.html          # landing page + builder (Details → Design → Preview → Unlock)
│   ├── birthday.html       # the public birthday page: /b/<unique-slug>
│   ├── admin.html          # payment verification panel: /admin
│   ├── css/  app.css · birthday.css (6 templates) · admin.css · status.css
│   ├── js/   app.js · templates.js · render.js · birthday-page.js · admin.js
│   └── assets/ upi-qr.jpg (YOUR uploaded QR) · favicon.svg
└── data/                   # created automatically: cutelink.db + uploads/ (keep this backed up!)
```

## 2. How it works

1. **Create:** the customer enters the name, photos (1–8), relationship, message and their own name. Photos are resized in the browser before upload.
2. **Design:** they pick one of six templates: Pink Romantic, Purple Dreamy, Cute Cartoon, Luxury Black & Gold, Pastel Floral or Blue Magical. Each has its own layout, colours, gallery style, decorations and animations.
3. **Preview:** the full website renders with their real photos and text: surprise reveal, countdown, confetti, animated cake, typed love letter, gallery, gift box, floating hearts and balloons, and music. A "PREVIEW" watermark is shown on top.
4. **Unlock:** clicking Unlock saves the project to the database, then shows the payment page with your QR code. The customer pays and enters the UTR. **Nothing unlocks yet.**
5. **Verify:** you open `/admin`, find the ₹49 with that UTR in your UPI app or bank, and tap **Approve**.
6. **Share:** the customer's page unlocks automatically within a few seconds, with the link, Copy, WhatsApp, Download and Open buttons. `/b/<slug>` stays live permanently.

**Security built in:**
- A project can only be edited or paid for with its private edit token.
- Locked pages return `402` until a payment is approved.
- The same UTR can't be used twice.
- Login and submissions are rate-limited.
- Customer text is always inserted as text, never as HTML.
- Uploads are checked by their real file signature.
- No secrets are ever sent to the browser.

## 3. Run it locally

You need **Node.js 22.13 or newer** (check with `node -v`).

```bash
cd cutelink
cp .env.example .env        # then edit ADMIN_PASSWORD at least
npm start
```

Open http://localhost:3000. The admin panel is at http://localhost:3000/admin.

## 4. Deploy (pick one)

> ⚠️ The database and photos live in `DATA_DIR`. That folder **must be on persistent storage**. Free hosting with temporary disks will wipe customers' websites on restart.

### Option A: VPS (recommended; Hostinger, DigitalOcean, AWS Lightsail ~₹400–500/month)
```bash
# on the server (Ubuntu)
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - && sudo apt install -y nodejs nginx
git clone <your-repo> cutelink && cd cutelink   # or upload the zip
cp .env.example .env && nano .env               # set PUBLIC_BASE_URL, ADMIN_PASSWORD, SESSION_SECRET
sudo npm i -g pm2 && pm2 start npm --name cutelink -- start && pm2 save && pm2 startup
```
Nginx (`/etc/nginx/sites-available/cutelink`):
```nginx
server {
  server_name your-domain.com;
  client_max_body_size 40m;
  location / { proxy_pass http://127.0.0.1:3000; proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for; proxy_set_header X-Forwarded-Proto $scheme; }
}
```
Then run `sudo certbot --nginx -d your-domain.com` for free HTTPS, and keep `TRUST_PROXY=1`.

### Option B: Railway / Render
- Create a web service from the repo. Start command: `npm start`.
- **Add a persistent volume or disk** mounted at `/app/data` (Railway "Volume", Render "Disk"), and set `DATA_DIR=/app/data`.
- Add the variables from `.env.example` in the dashboard and set `TRUST_PROXY=1`.

### Option C: Docker
```bash
docker build -t cutelink .
docker run -d -p 3000:3000 --env-file .env -v cutelink-data:/app/data --restart unless-stopped cutelink
```

**Backups:** copy the `data/` folder daily (for example, a cron job `tar czf backup-$(date +%F).tgz data`).

## 5. Verifying payments (admin workflow)

1. Set `ADMIN_PASSWORD` in `.env` and restart.
2. Open `https://your-domain.com/admin` and log in.
3. The **Pending** tab lists every submission with the UTR, payer name, amount and a **View site** button.
4. Check your UPI app or bank statement for **₹49 with the same UTR**, then tap **Approve** twice to confirm. The customer's page unlocks within about 8 seconds.
5. If you can't find the payment, tap **Reject** and add a reason. The customer sees it and can resubmit.

Optional instant alerts: create a Telegram bot with @BotFather, then set `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID`. You'll get a message every time someone submits a UTR.

## 6. Automatic verification with Razorpay (optional)

Razorpay requires a business/merchant account (KYC). Once approved:

1. In Razorpay Dashboard → **API Keys**, generate keys and set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`.
2. In Dashboard → **Webhooks**, add `https://your-domain.com/api/webhooks/razorpay`. Choose a secret and put it in `RAZORPAY_WEBHOOK_SECRET`. Tick the events **payment.captured** and **order.paid**.
3. In Payment settings, enable **automatic capture**.
4. Restart the server. A **"⚡ Pay ₹49 instantly"** button then appears above the QR code.

How it's verified:
- The ₹49 order is created on the server, so the browser can't change the amount.
- After checkout, the server checks Razorpay's HMAC signature and re-fetches the payment from Razorpay.
- The signed webhook confirms it independently. Duplicate events are ignored, and the amount and currency are re-checked.
- Clicking a button never unlocks anything by itself.

The manual UPI QR option keeps working alongside Razorpay.

## 7. Customising

- **Price:** `PRICE_INR` in `.env`.
- **QR code:** replace `public/assets/upi-qr.jpg` (same file name).
- **Templates:** colours and copy are in `public/js/templates.js`. Styles are under "TEMPLATE THEMES" in `public/css/birthday.css`.
- **Relationship wishes:** `RELATIONSHIPS` in `public/js/templates.js`.
- **Music:** a "Happy Birthday" music box (public-domain melody) generated in the browser, so no audio file is needed. It starts when the person taps "Open your surprise", because mobile browsers block autoplay.

## 8. API reference

| Method | Path | Who |
|---|---|---|
| GET | `/api/config` | public |
| POST | `/api/projects` | customer (returns private edit token) |
| GET/PUT | `/api/projects/:id` | customer, header `X-Edit-Token` |
| POST | `/api/projects/:id/upi` | customer: submit UTR |
| POST | `/api/projects/:id/razorpay/order` · `/verify` | customer |
| POST | `/api/webhooks/razorpay` | Razorpay (signed) |
| GET | `/api/public/:slug` · `/download` | public, paid only |
| POST | `/api/admin/login` · `/logout` | admin |
| GET | `/api/admin/payments?status=pending` | admin |
| POST | `/api/admin/payments/:id/approve` · `/reject` | admin |
