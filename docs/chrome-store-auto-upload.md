# Auto-upload to the Chrome Web Store

One-time setup to let GitHub Actions upload and submit new Alba versions to
the Chrome Web Store automatically whenever you push a `v*` tag.

After this is wired up, shipping a new version is just:

```
npm version patch   # or minor / major — bumps manifest.json via scripts/build.cjs if you wire it up
git push --tags
```

GitHub Actions then builds `dist/alba-extension.zip` and submits it for
review. Reviews typically land in 1–3 days.

---

## Prerequisites

The GitHub Actions workflow authenticates to Google with an OAuth 2.0 client
tied to **one Google account**. That account must be the one that owns (or
is a publisher on) the Chrome Web Store listing for Alba.

### A. Decide which account owns the listing going forward

The listing was first published under `lindsay.gross@duke.edu`. If you want
it to live under `lindsaygross32@gmail.com` instead, do this first:

1. Register `lindsaygross32@gmail.com` as a Chrome Web Store developer
   (one-time $5 fee) at https://chrome.google.com/webstore/devconsole.
2. Sign in to the Duke dashboard, open **Alba → Account → Transfer item**,
   and transfer to the gmail account.
3. Accept the transfer in the gmail account's dashboard.

The listing keeps its URL, install count, and reviews. This is the account
you'll create OAuth credentials under in step 1 below.

---

## 1. Create a Google Cloud OAuth client

1. Go to https://console.cloud.google.com, signed in with the account that
   owns the listing.
2. Create a new project (name it `alba-publishing` or similar).
3. **APIs & Services → Library**: search for **Chrome Web Store API** and
   click **Enable**.
4. **APIs & Services → OAuth consent screen**: pick **External** → fill in
   the required fields (app name `Alba`, support email and developer email
   both set to the same account). **Scopes**: skip (we'll declare it at
   runtime). **Test users**: add your own email. Save.
5. **APIs & Services → Credentials → Create credentials → OAuth client ID**:
   - Application type: **Desktop app**
   - Name: `Alba CI`
6. Copy the **Client ID** and **Client secret** — you'll paste them into the
   helper script next.

---

## 2. Get a refresh token

Run the helper locally (needs Node 18+ and your laptop's browser):

```
node scripts/get-cws-refresh-token.cjs
```

It opens the Google consent screen, you sign in with the listing-owner
account, approve the Chrome Web Store scope, and the script prints a
`refresh_token` to your terminal.

**Never commit this token. Never paste it in chat or a public doc.**

---

## 3. Find the extension ID

Open your Chrome Web Store dashboard (https://chrome.google.com/webstore/devconsole),
click Alba, and copy the 32-character item ID from the URL — it looks like
`abcdefghijklmnopqrstuvwxyz123456`.

---

## 4. Add four GitHub Actions secrets

In the Alba GitHub repo: **Settings → Secrets and variables → Actions →
New repository secret**. Add exactly these four names:

| Name                | Value                                 |
| ------------------- | ------------------------------------- |
| `CWS_EXTENSION_ID`  | the 32-char item id                   |
| `CWS_CLIENT_ID`     | from step 1                           |
| `CWS_CLIENT_SECRET` | from step 1                           |
| `CWS_REFRESH_TOKEN` | from step 2                           |

That's it — no other config.

---

## 5. Ship a release

Two ways to trigger the workflow:

**Tag push (recommended):**
```
# after bumping manifest.json version and merging to main
git tag v1.4.0
git push origin v1.4.0
```

**Manual:** go to the repo's **Actions** tab → **Publish to Chrome Web
Store** → **Run workflow**. Pick whether to also submit for review.

The workflow builds `dist/alba-extension.zip` fresh (from the tagged commit)
and uploads it. If you chose to submit for review, Google puts the new
version in the review queue automatically.

---

## Troubleshooting

- **`ITEM_NOT_UPDATABLE`** — your refresh token is for a different account
  than the one that owns the listing. Rerun step 2 signed in as the owner.
- **`invalid_grant`** — refresh token expired or was revoked. Rerun step 2.
- **`401 Unauthorized`** — client id/secret don't match the OAuth client
  that minted the refresh token. Make sure all three come from the same
  Google Cloud project.
- **Workflow passes but review never submitted** — check that
  `CWS_EXTENSION_ID` is the 32-character item id, not the public listing
  slug.
- **Review rejected** — unrelated to the workflow; check the rejection
  email, fix the listing, and push a new tag.

---

## Security notes

- The refresh token has publish access to this specific listing (that's the
  only scope requested). It does not give access to any other Google
  product.
- If a secret leaks, revoke the OAuth client in Google Cloud Console
  (**Credentials → delete**) and rerun this whole setup.
- The workflow never prints any secret to the job log (the CLI masks them).
