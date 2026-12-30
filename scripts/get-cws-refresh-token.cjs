#!/usr/bin/env node
/*
 * One-time helper: trade a Google OAuth 2.0 client id/secret for a refresh
 * token scoped to the Chrome Web Store API.
 *
 * Run locally (NEVER in CI):
 *
 *   node scripts/get-cws-refresh-token.cjs
 *
 * It asks for your CLIENT_ID and CLIENT_SECRET (from Google Cloud Console →
 * APIs & Services → Credentials → Desktop app OAuth client), spins up a
 * tiny loopback server on http://127.0.0.1:8976, opens your browser to the
 * consent screen, catches the auth code, exchanges it for a refresh token,
 * and prints the token to stdout.
 *
 * Paste the refresh token into the CWS_REFRESH_TOKEN GitHub Actions secret.
 * Do NOT commit it, log it, or paste it into chat. Treat it like a password.
 */

'use strict';

const http = require('http');
const readline = require('readline');
const { URL } = require('url');
const { exec } = require('child_process');

const REDIRECT_PORT = 8976;
const REDIRECT_URI = `http://127.0.0.1:${REDIRECT_PORT}`;
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';

function ask(rl, question) {
  return new Promise((resolve) => rl.question(question, (answer) => resolve(answer.trim())));
}

function openInBrowser(url) {
  const platform = process.platform;
  const command =
    platform === 'darwin' ? `open "${url}"` :
    platform === 'win32' ? `start "" "${url}"` :
    `xdg-open "${url}"`;
  exec(command, (err) => {
    if (err) {
      console.log('\n(Could not auto-open your browser. Open this URL manually:)');
      console.log(url + '\n');
    }
  });
}

function waitForCode() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, REDIRECT_URI);
      const code = u.searchParams.get('code');
      const err = u.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (code) {
        res.end('<p style="font-family:sans-serif">Auth code received. You can close this tab.</p>');
        server.close(() => resolve(code));
      } else {
        res.end(`<p style="font-family:sans-serif">No code received. Error: ${err || 'unknown'}</p>`);
        server.close(() => reject(new Error(err || 'no code')));
      }
    });
    server.listen(REDIRECT_PORT, '127.0.0.1');
    server.on('error', reject);
  });
}

async function exchangeCodeForToken(code, clientId, clientSecret) {
  const body = new URLSearchParams({
    code,
    client_id: clientId,
    client_secret: clientSecret,
    redirect_uri: REDIRECT_URI,
    grant_type: 'authorization_code',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok || !data.refresh_token) {
    throw new Error(`Token exchange failed: ${JSON.stringify(data, null, 2)}`);
  }
  return data.refresh_token;
}

(async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });

  console.log('\nChrome Web Store OAuth refresh-token helper');
  console.log('-------------------------------------------');
  console.log('You need a Google Cloud OAuth 2.0 Client (type: Desktop app) on');
  console.log('the Google account that owns the Alba listing.');
  console.log('See docs/chrome-store-auto-upload.md for how to create one.\n');

  const clientId = await ask(rl, 'OAuth CLIENT_ID: ');
  const clientSecret = await ask(rl, 'OAuth CLIENT_SECRET: ');
  rl.close();

  if (!clientId || !clientSecret) {
    console.error('\nBoth CLIENT_ID and CLIENT_SECRET are required.');
    process.exit(1);
  }

  const authUrl = new URL('https://accounts.google.com/o/oauth2/auth');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('scope', SCOPE);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');

  console.log('\nOpening your browser for the Google consent screen.');
  console.log('Sign in with the account that owns the Chrome Web Store listing');
  console.log(`and approve the scope: ${SCOPE}\n`);

  openInBrowser(authUrl.toString());

  try {
    const code = await waitForCode();
    const refreshToken = await exchangeCodeForToken(code, clientId, clientSecret);
    console.log('\n--- REFRESH TOKEN ---');
    console.log(refreshToken);
    console.log('---------------------');
    console.log('\nNext: in GitHub → Settings → Secrets and variables → Actions,');
    console.log('add CWS_REFRESH_TOKEN with the value above (plus CWS_CLIENT_ID,');
    console.log('CWS_CLIENT_SECRET, and CWS_EXTENSION_ID).');
    console.log('\nDO NOT commit this token or paste it anywhere public.\n');
  } catch (err) {
    console.error('\nFailed:', err.message);
    process.exit(1);
  }
})();
