# Ask Freely — Anonymous Question Website

A small Node.js + Express + SQLite app with:
- A public question form that does not ask for a name, email, phone number, or login.
- A private admin inbox protected by a username and password.
- A database table that stores only a random internal question ID and question text.
- No application-level IP, user-agent, location, device-ID, or submission-time field for public questions.

## 1. Install the tools

1. Install Node.js 20 or newer from https://nodejs.org/
2. Install Visual Studio Code.
3. Extract this project folder and open it in VS Code.
4. In VS Code, open **Terminal → New Terminal**.

## 2. Configure the admin login

In the terminal, run:

```bash
npm install
```

Copy `.env.example` to a new file named `.env`.

- Windows PowerShell: `Copy-Item .env.example .env`
- macOS/Linux: `cp .env.example .env`

Open `.env`. Set a unique admin password of at least 14 characters and a random session secret of at least 32 characters. Keep `.env private; never upload it or share it. The default username is `admin`, but you can change it.

Example session secret generator:
- Windows PowerShell: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
- macOS/Linux: same command.

Paste the generated value into `SESSION_SECRET` in `.env`.

## 3. Start the website

```bash
npm run dev
```

Open:
- Public form: http://localhost:3000
- Private admin: http://localhost:3000/admin

Submit a test question using the public page. Then sign in to the admin page with the values in `.env`.

Stop the server with Ctrl+C.

## 4. Important privacy and deployment notes

This project is designed to avoid collecting sender identity in the application database. The questions table stores only a random internal ID and the question text. The public form does not create a login session.

**No website can promise that absolutely nobody can identify a visitor.** Your hosting provider, reverse proxy, CDN, firewall, or network provider may independently keep IP addresses or access logs. Before sharing a public link, check your host's logging and retention settings and choose a provider/configuration that meets your privacy needs. Do not add analytics, tracking pixels, or third-party form services.

The supplied pages use system fonts and do not load Google Fonts or third-party analytics.

For production:
- Use HTTPS.
- Set `NODE_ENV=production`.
- Set a strong, unique `SESSION_SECRET` and admin password.
- Use a host with a persistent writable disk and set `DATA_DIR` to that disk's mount path. Otherwise the SQLite database may be lost when the host restarts or redeploys.
- Back up the database securely.
- Keep Node.js and dependencies updated.
- Do not expose the SQLite files or `.env` publicly.
- Add host-level protection against abusive traffic if needed, while understanding that IP-based protection involves processing IP addresses.

## 5. Files

- `server.js` — server, database, admin authentication, API routes.
- `public/index.html`, `styles.css`, `app.js` — public question form.
- `public/admin.html`, `admin.css`, `admin.js` — private admin inbox.
- `.env` — private configuration (create this yourself; do not commit it).
