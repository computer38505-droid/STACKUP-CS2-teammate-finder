# STACKUP — Steam registration backend

This is a backend-enabled starter project for the STACKUP CS2 teammate finder.

## What is real in this version

- Steam OpenID sign-in handled by the server through `passport-steam`.
- Server-side login session (Steam password is never sent to STACKUP).
- SQLite database for accounts, profiles and saved players.
- Profile editing: nickname, Steam Friend Code, Premier ELO, Faceit level, role, language and bio.
- Shared player directory: authenticated users can see other users who have completed their profiles.
- Favorite player list.

## Run locally

1. Install Node.js 18 or newer.
2. Copy `.env.example` to `.env`.
3. Get a Steam Web API key from https://steamcommunity.com/dev/apikey and set `STEAM_API_KEY`.
4. Set `BASE_URL=http://localhost:3000`.
5. Replace `SESSION_SECRET` with a long random value.
6. Run:

```bash
npm install
npm start
```

Open http://localhost:3000.

## Steam setup

Steam OpenID uses the server callback:
`{BASE_URL}/auth/steam/return`

For local development use `http://localhost:3000`. For public deployment, use your real HTTPS domain in `BASE_URL`, and configure the app so the same domain is used for the Steam callback. Do not deploy with the example session secret.

## Before public launch

- Deploy to a Node.js host with HTTPS.
- Use persistent disk or move SQLite to a managed PostgreSQL database.
- Set `NODE_ENV=production`, `BASE_URL`, `SESSION_SECRET`, and `STEAM_API_KEY` as host environment variables.
- Configure a persistent session store (the default express-session MemoryStore is for development only).
- Add rate limiting, CSRF protection for state-changing requests, abuse reporting/moderation, privacy policy and account deletion.
- Add a proper Steam profile link and user blocking/reporting.
- Premier ELO and Faceit level are currently user-entered profile fields; they are not verified automatically by Steam.

## Notes

This is a runnable starter, not a deployed public website. A public shared player directory only works after the server is deployed and users sign in to that same deployment.
