# Deploying eDNALite

For people and AI tools. Read all of it before you change tags, `sw.js`
CACHE_NAME, `release/vN` branches, `wrangler.jsonc` or `.github/workflows/isru-*`.

## 1. What deploys where

| Site | Serves | Deploys when | How |
|---|---|---|---|
| isrudev.github.io/eDNABook/ | branch `main`, as is | a push to `main` | GitHub Pages (no workflow) |
| isru.dev/ednalite/vN/ | newest release tag of each major N | a pushed release tag, or a manual run | Worker `ednalite` via `.github/workflows/isru-deploy.yml` |
| isru.dev/ednalite/ | generated version list | every isru.dev deploy | same |

- Worker `ednalite`: static files only, route `isru.dev/ednalite*` (zone isru.dev), config `wrangler.jsonc`.
- The isru.dev apex is not eDNALite's. Do not add routes, DNS records or Access apps for it here.
- Keep the DNS record `A isru.dev 192.0.2.1` (proxied). The route needs a proxied record.

Release tag: `vMAJOR.MINOR.PATCH`, optional `-prerelease` (`v2.0.0-rc.1`).
Per major the build takes the newest final release. A prerelease is used only
while its major has no final release, and it is shown as "preview". The big
"Open" button on isru.dev/ednalite/ goes to the highest major with a final release.

## 2. Storage names per major (one origin, so they must not collide)

| Major | Branch | IndexedDB | CACHE_NAME | activate deletes caches starting with | App name |
|---|---|---|---|---|---|
| 1 | `release/v1` (tags v1.x.y) | `ednalite-m1` | `ednalite-m1-N` | `ednalite-m1-` | eDNALite 1 |
| 2 | `main` (tags v2.x.y) | `edna-logger` | `ednalite-vN` | `ednalite-v`, `edna-logger-v` | eDNALite |
| 3+ | | `ednalite-mN` if v(N-1) cannot read vN records, else shared | `ednalite-mN-N` | `ednalite-mN-` only | eDNALite N |

Never change `DB_NAME` on `main`: github.io users' data lives in `edna-logger`.
Never let a service worker delete caches outside its own prefix.

## 3. How the trigger works (and why it is a dispatch)

GitHub runs a workflow from the version of the file at the event's commit:
"Each workflow run will use the version of the workflow that is present in the
associated commit SHA or Git ref of the event" (docs.github.com, Workflows).

- A `push: tags` trigger reads the workflow from the TAGGED commit. A tag on
  `release/v1` points at v1 code, which has no deploy workflow, so it never runs.
- `release: published` has the same problem: its GITHUB_SHA is "Last commit in the tagged release".
- `workflow_dispatch` runs the workflow file of the ref it is sent to, and
  "will only trigger a workflow run if the workflow file exists on the default branch".

So the pipeline is two files:

1. `.github/workflows/isru-deploy-dispatch.yml` (a 30-line stub) on EVERY branch
   that gets release tags (`main`, `release/v1`, future `release/vN`). On a tag
   push it runs `gh workflow run isru-deploy.yml --ref <default branch>`.
   A `workflow_dispatch` sent with `GITHUB_TOKEN` always creates a run (GitHub
   exempts it from the no-recursion rule). It needs only `actions: write`.
2. `.github/workflows/isru-deploy.yml` on the default branch: checkout with all
   tags, `npm ci`, `npm test`, `npm run build:site`, `npm run guard:site`,
   `wrangler deploy`, then a curl smoke test.

Every deploy rebuilds ALL majors from their newest tags, so it does not matter
which tag started it. Manual run: Actions > "isru.dev deploy" > Run workflow.

Limits:
- GitHub creates no tag events when more than 3 tags are pushed at once. Push tags one at a time, or run the deploy by hand.
- Until `isru-deploy.yml` is on the default branch, the stub's dispatch fails ("workflow not found"). Deploy locally (section 8) until then.
- A new `release/vN` branch cut from a tag that predates the stub needs the stub
  added (copy the file) before its first tag.

## 4. Release a new major (example: v3)

1. Finish it on `main` with its own storage names (section 2) if v2 cannot read v3 data.
2. `npm run hotfix` on `main` (tests, then CACHE_NAME bump). Commit and push `main`.
3. Before work on v4 starts, branch `release/v3` from the v3 tag so v3 can still get fixes.
4. `git tag v3.0.0` then `git push origin v3.0.0`. The stub starts the deploy.
5. Check isru.dev/ednalite/ lists v3 as newest.

## 5. Hotfix an old major (example: v1)

1. `git switch release/v1` (exists; created from main at 3fbbd75).
2. Write the failing test, fix, `npm run hotfix` (runs tests, bumps `ednalite-m1-N`).
3. Commit the fix and `sw.js` together. `git push origin release/v1`.
4. `git tag v1.1.1` (next patch) then `git push origin v1.1.1`.
5. The deploy rebuilds every major; only v1's files change.

Hotfix the current major (v2 on `main`): fix, `npm run hotfix`, push `main`
(github.io updates), then tag `v2.x.(y+1)` and push the tag (isru.dev updates).
Same commit and CACHE_NAME on both sites.

## 6. Build and cache-bump guard

- `npm run build:site` writes `dist/` (gitignored) from git objects only:
  `dist/_headers`, `dist/ednalite/index.html`, `dist/ednalite/versions.json`,
  and `dist/ednalite/vN/` = `sw.js` + every path in that tag's `PRECACHE_ASSETS`.
  A listed file missing from the tag fails the build. Uncommitted work and the
  current branch never affect it. Run `git fetch --tags` first.
- Files are read with `git cat-file blob`, not `git archive` or a checkout,
  because both apply line-ending conversion (core.autocrlf on Windows), and the
  guard compares bytes.
- `_headers` sets `Cache-Control: no-cache` on `/ednalite/`, `versions.json`,
  and each major's `/`, `index.html`, `sw.js`.
- `npm run guard:site` fetches each built file from the live site. If any file
  differs and that major's CACHE_NAME is unchanged, it fails: installed apps
  would never see the change. A major whose live `sw.js` is 404 is new and
  passes. Any other status (302 = Access login) fails with the reason.
  `ISRU_BASE_URL` overrides the origin.

## 7. Secrets and minimum token scopes

CI needs ONE repo secret, `CLOUDFLARE_API_TOKEN` (Settings > Secrets and variables > Actions):

- Account > Workers Scripts > Edit (account 4eecc02ca96ee95437bd22c3eaee48b0 only)
- Zone > Workers Routes > Edit (zone isru.dev only)
- Nothing else: no DNS, Access, Pages, or account-wide admin. Add a TTL/IP filter if you like.

`account_id` and the route's `zone_id` are in `wrangler.jsonc` (they are not
secret), so wrangler never needs to list accounts or look up zones and no
`CLOUDFLARE_ACCOUNT_ID` variable is needed. Creating a NEW Worker needs Workers
Admin, which is why the first deploy is local (section 8). CI only updates.
The dispatch stub uses the built-in `GITHUB_TOKEN` with `actions: write`.

## 8. First deploy (Luke, once, local)

1. Cloudflare Access: the `ednalite public` Bypass app for `isru.dev/ednalite`
   and `isru.dev/ednalite/*` (issue #37). Without it every request gets a login redirect.
2. In a checkout with the release tags: `git fetch --tags`, then `npm run build:site`.
3. Wrangler uses an API token from the environment INSTEAD of your login. Clear both names in this shell:
   `unset CLOUDFLARE_API_TOKEN CF_API_TOKEN`
4. `npx wrangler@4.171.0 login` (browser OAuth as the account owner).
5. `npx wrangler@4.171.0 deploy` (creates Worker `ednalite` and route `isru.dev/ednalite*`).
   Skip `npm run guard:site` this once: nothing is live to compare.
6. Check: `curl -sI https://isru.dev/ednalite/v1/` shows 200 and no cloudflareaccess.com
   redirect; `curl -sI https://isru.dev/` still redirects to the login.

## 9. Rules for AI tools

- Never run `wrangler deploy`, push tags, or edit Cloudflare settings unless the user asks in this session.
- Every change to a deployed file needs a CACHE_NAME bump (`npm run hotfix`), on every branch.
- Fix old majors on `release/vN`, never by moving or re-pushing an existing tag.
- Do not add a service worker at scope `/ednalite/` or above.
- Do not switch `not_found_handling` to `single-page-application`.

## 10. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| guard: "answered 302" | Access in front of /ednalite | Section 8 step 1 |
| guard: "differ from the live site but CACHE_NAME is still ..." | Files changed, no bump | `npm run hotfix` on that branch, new patch tag |
| guard flags `index.html` only, nothing changed | A zone feature rewrites HTML (Email Obfuscation) | Turn it off for /ednalite, or compare by hand |
| build: "Tag vX has no file ..." | PRECACHE_ASSETS lists a file the tag lacks | Fix sw.js on that branch, new patch tag |
| build: "No release tags" | Tags not fetched | `git fetch --tags` |
| tag pushed, no deploy | Stub missing on that branch, or more than 3 tags pushed | Add the stub, or run the deploy by hand |
