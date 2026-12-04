# Deploying eDNALite

For people and AI tools. Read all of it before you push `v2-prod` (or any
`vN-prod`), push tags, change `sw.js` CACHE_NAME, `release/vN` branches,
`wrangler.jsonc` or `.github/workflows/isru-*`.

**Push to `v2-prod` = deploy https://isru.dev/ednalite/v2/.** Run
`npm run hotfix` first if any app file changed (section 5).

## 1. What deploys where

| Site | Serves | Deploys when | How |
|---|---|---|---|
| isrudev.github.io/eDNALite/ | branch `main`, as is | a push to `main` | GitHub Pages (no workflow) |
| isrudev.github.io/eDNABook/ | redirect to /eDNALite/ only | a push to repo `isruDev/eDNABook` | GitHub Pages (no workflow) |
| isru.dev/ednalite/vN/ | tip of branch `vN-prod` if it exists, else newest release tag `vN.*.*` | a push to any `vN-prod`, a pushed release tag, or a manual run | Worker `ednalite` via `.github/workflows/isru-deploy.yml` |
| isru.dev/ednalite/ | generated version list | every isru.dev deploy | same |

Today: `/v1/` comes from tag `v1.1.0` (branch `release/v1`), `/v2/` from branch `v2-prod`.

- Worker `ednalite`: static files only, route `isru.dev/ednalite*` (zone isru.dev), config `wrangler.jsonc`.
- The isru.dev apex is not eDNALite's. Do not add routes, DNS records or Access apps for it here.
- Keep the DNS record `A isru.dev 192.0.2.1` (proxied). The route needs a proxied record.
- Uptime: the private repo `isruDev/site-monitor` checks every address above, both repos and the
  Zenodo DOIs each Monday and opens a `site-down` issue on failure. When a new major goes live
  (for example `/v3/`), add its lines to `urls.txt` there.

Source rule per major N (`scripts/site/sources.mjs`):
1. `origin/vN-prod`, else a local `vN-prod`: the branch tip. Shown with its short SHA and commit date.
2. Else the newest release tag `vMAJOR.MINOR.PATCH`, optional `-prerelease`
   (`v2.0.0-rc.1`). A prerelease is used only while its major has no final
   release, and it is shown as "preview".
3. Else the major is skipped. The build logs a WARNING for every major below
   the highest one that has no source, and the guard stops the deploy if that major is live.

The big "Open" button on isru.dev/ednalite/ goes to the highest major that is
branch-built or has a final release.

## 2. Storage names per major (one origin, so they must not collide)

| Major | Branch | IndexedDB | CACHE_NAME | activate deletes caches starting with | App name |
|---|---|---|---|---|---|
| 1 | `release/v1` (tags v1.x.y) | `ednalite-m1` | `ednalite-m1-N` | `ednalite-m1-` | eDNALite 1 |
| 2 | `v2-prod` (isru.dev), `main` (github.io) | `edna-logger` | `ednalite-vN` | `ednalite-v`, `edna-logger-v` | eDNALite |
| 3+ | `v3-prod` | `ednalite-mN` if v(N-1) cannot read vN records, else shared | `ednalite-mN-N` | `ednalite-mN-` only | eDNALite N |

Never change `DB_NAME` on `main` or `v2-prod`: users' data lives in `edna-logger`.
Never let a service worker delete caches outside its own prefix.

## 3. How the triggers work

GitHub runs a workflow from the version of the file at the event's commit:
"Each workflow run will use the version of the workflow that is present in the
associated commit SHA or Git ref of the event" (docs.github.com, Workflows).

- `push: branches: ['v*-prod']` in `isru-deploy.yml` reads the workflow from
  the pushed commit. The file lives on `v2-prod`, so a push there runs it.
- A `push: tags` trigger reads the workflow from the TAGGED commit. A tag on
  `release/v1` points at v1 code, which has no deploy workflow.
- `workflow_dispatch` runs the workflow file of the ref it is sent to, and
  "will only trigger a workflow run if the workflow file exists on the default branch".

So the pipeline is two files:

1. `.github/workflows/isru-deploy.yml` on `v2-prod`. Runs on a push to any
   `v*-prod` branch and on dispatch. Steps: checkout with full history, fetch
   every `vN-prod` branch into `origin/vN-prod` and every `v*` tag, pin the
   pushed branch to the tested commit, `npm ci`, `npm test`,
   `npm run build:site`, `npm run guard:site`, `wrangler deploy`, curl smoke test.
2. `.github/workflows/isru-deploy-dispatch.yml` (a 30-line stub) on EVERY
   branch that gets release tags (`release/v1`, `v2-prod`, future `release/vN`).
   On a tag push it runs `gh workflow run isru-deploy.yml --ref v2-prod`
   (`DEPLOY_REF`). A `workflow_dispatch` sent with `GITHUB_TOKEN` always
   creates a run. It needs only `actions: write`.

Every deploy rebuilds ALL majors, so it does not matter what started it: a
`v2-prod` push still ships v1 from tag `v1.1.0`, and a v1 tag still ships v2
from `v2-prod`. Manual run: Actions > "isru.dev deploy" > Run workflow, branch `v2-prod`.

Limits:
- Dispatch (tag stub and manual run) needs `isru-deploy.yml` on the default
  branch (`main`) as well. Any version works there; the run uses the
  `v2-prod` copy. A `v2-prod` push does not need it.
- GitHub creates no tag events when more than 3 tags are pushed at once. Push tags one at a time, or run the deploy by hand.
- A new `release/vN` branch cut from a tag that predates the stub needs the
  stub added (copy the file from `v2-prod`) before its first tag.
- When a newer `vN-prod` takes over the build tools, change `DEPLOY_REF` in every stub copy.

## 4. Push first (before the first `v2-prod` deploy)

The deploy only sees what is on GitHub. Without the v1 tag the build has no
v1; the guard then stops the deploy, because /ednalite/v1/ is live.

1. `git push origin v1.1.0` (the tag v1 is built from).
2. `git push origin release/v1` (v1 hotfixes; its stub must dispatch to `v2-prod`, see section 3).
3. Repo secret `CLOUDFLARE_API_TOKEN` (section 7).
4. `isru-deploy.yml` on `main`, for tag dispatch and manual runs (section 3).
5. `git push origin v2-prod`. This deploys.

## 5. Hotfix or update v2 (`v2-prod`)

1. `git switch v2-prod`. Write the failing test, then the fix.
2. `npm run hotfix` (runs the tests; only if green, bumps `ednalite-vN` in `sw.js`).
3. Commit the fix and `sw.js` together. `git push origin v2-prod`. This deploys.
4. Merge the same commit to `main` if github.io should get it too.

A `v2-prod` push that changes any app file but keeps the live CACHE_NAME
fails the guard and deploys nothing: installed phones serve files cache-first
and would never see the change. Release tags on `v2-prod` are optional labels;
the branch tip is what deploys.

## 6. Hotfix an old major (example: v1)

1. `git switch release/v1`.
2. Write the failing test, fix, `npm run hotfix` (runs tests, bumps `ednalite-m1-N`).
3. Commit the fix and `sw.js` together. `git push origin release/v1`.
4. `git tag v1.1.1` (next patch) then `git push origin v1.1.1`. The stub starts the deploy on `v2-prod`.
5. The deploy rebuilds every major; only v1's files change.

## 7. Roll back

- Normal: on `v2-prod`, `git revert <bad commit>`, `npm run hotfix`, commit,
  `git push origin v2-prod`. The same as pushing the previous code with a
  CACHE_NAME bump. CACHE_NAME only goes up, so phones that got the bad
  version pick up the old code. Do not force-push `v2-prod` to an older commit.
- Emergency (minutes count): `npx wrangler@4.171.0 deployments list`, then
  `npx wrangler@4.171.0 rollback <version-id>` (needs a Cloudflare login or a
  token with Workers Scripts Edit). This restores the previous Worker files for
  ALL majors. Then revert on `v2-prod` as above: the next deploy rebuilds from
  `v2-prod` and would ship the bad code again.

## 8. Build and guard

- `npm run build:site` writes `dist/` (gitignored) from git objects only:
  `dist/_headers`, `dist/ednalite/index.html`, `dist/ednalite/versions.json`,
  and `dist/ednalite/vN/` = `sw.js` + every path in that source's `PRECACHE_ASSETS`.
  It prints one line per major, for example
  `/ednalite/v1/ <- tag v1.1.0` and `/ednalite/v2/ <- branch origin/v2-prod 1a2b3c4 (2026-12-03)`.
  A listed file missing from the source fails the build. Uncommitted work and
  the checked-out branch never affect it. Locally, run
  `git fetch --tags origin` first; a local `vN-prod` counts when `origin/vN-prod` is absent.
- `versions.json`: `{ latest, versions, tags, branches, prerelease }`;
  `branches` maps a major to `{ branch, commit, date }`.
- Files are read with `git cat-file blob`, not `git archive` or a checkout,
  because both apply line-ending conversion (core.autocrlf on Windows), and the
  guard compares bytes.
- `_headers` sets `Cache-Control: no-cache` on `/ednalite/`, `versions.json`,
  and each major's `/`, `index.html`, `sw.js`.
- `npm run guard:site` compares `dist/` with the live site. It stops the deploy when:
  - a major's files differ and its CACHE_NAME is unchanged (the fix text names `vN-prod` for branch-built majors);
  - a major in the live `versions.json` is missing from `dist/`;
  - the live site answers anything but 200 or 404 (302 = Access login).
  A major whose live `sw.js` is 404 is new and passes. `ISRU_BASE_URL` overrides the origin.

## 9. Secrets and minimum token scopes

CI needs ONE repo secret, `CLOUDFLARE_API_TOKEN` (Settings > Secrets and variables > Actions):

- Account > Workers Scripts > Edit (account 4eecc02ca96ee95437bd22c3eaee48b0 only)
- Zone > Workers Routes > Edit (zone isru.dev only)
- Nothing else: no DNS, Access, Pages, or account-wide admin. Add a TTL/IP filter if you like.

`account_id` and the route's `zone_id` are in `wrangler.jsonc` (they are not
secret), so wrangler never needs to list accounts or look up zones and no
`CLOUDFLARE_ACCOUNT_ID` variable is needed. Creating a NEW Worker needs Workers
Admin, so that is a local step (section 10). CI only updates.
The dispatch stub uses the built-in `GITHUB_TOKEN` with `actions: write`.

## 10. Create the Worker (local, only if Worker `ednalite` does not exist)

1. Cloudflare Access: the `ednalite public` Bypass app for `isru.dev/ednalite`
   and `isru.dev/ednalite/*` (issue #37). Without it every request gets a login redirect.
2. In a checkout with the tags and `vN-prod` branches: `git fetch --tags origin`, then `npm run build:site`.
3. Wrangler uses an API token from the environment INSTEAD of your login. Clear both names in this shell:
   `unset CLOUDFLARE_API_TOKEN CF_API_TOKEN`
4. `npx wrangler@4.171.0 login` (browser OAuth as the account owner).
5. `npx wrangler@4.171.0 deploy` (creates Worker `ednalite` and route `isru.dev/ednalite*`).
6. Check: `curl -sI https://isru.dev/ednalite/v1/` shows 200 and no cloudflareaccess.com
   redirect; `curl -sI https://isru.dev/` still redirects to the login.

## 11. Rules for AI tools

- A push to `v2-prod` (any `vN-prod`) is a production deploy. Never push it, run
  `wrangler deploy`/`rollback`, push tags, or edit Cloudflare settings unless the user asks in this session.
- Never force-push a `vN-prod` branch; roll forward (section 7).
- Every change to a deployed file needs a CACHE_NAME bump (`npm run hotfix`), on every branch.
- Fix old majors on `release/vN`, never by moving or re-pushing an existing tag.
- Do not add a service worker at scope `/ednalite/` or above.
- Do not switch `not_found_handling` to `single-page-application`.

## 12. Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| guard: "answered 302" | Access in front of /ednalite | Section 10 step 1 |
| guard: "differ from the live site but CACHE_NAME is still ..." | Files changed, no bump | `npm run hotfix` on that branch, commit, push it (`vN-prod`) or tag a new patch (`release/vN`) |
| guard: "vN is live but not in this build" | Tag or `vN-prod` branch not on GitHub | Push it (section 4) |
| build: "WARNING: vN: skipped" | Same, before the guard runs | Same |
| guard flags `index.html` only, nothing changed | A zone feature rewrites HTML (Email Obfuscation) | Turn it off for /ednalite, or compare by hand |
| build: "... has no file ..." | PRECACHE_ASSETS lists a file the source lacks | Fix sw.js on that branch, push it or tag a new patch |
| build: "No release tags ... or vN-prod branches" | Nothing fetched | `git fetch --tags origin` |
| tag pushed, no deploy | Stub missing on that branch, `isru-deploy.yml` missing on `main`, or more than 3 tags pushed | Add the file, or run the deploy by hand |
| `v2-prod` pushed, no deploy | `isru-deploy.yml` missing on that commit | Merge it into `v2-prod` |
