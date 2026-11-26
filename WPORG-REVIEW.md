# WP.org Review — Continuation Notes

> Status: **PUBLISHED** — 0.4.4 committed to SVN as **r3828071** on 2026-11-26 (trunk + tags/0.4.4 + four screenshots): directory visibility work. Previous: 0.4.3 (r3827981, WordPress 7.2), 0.4.2 (r3678823, 2026-09-03). Listing: <https://wordpress.org/plugins/mailkite-smtp/> · Last updated 2026-11-26
> Repo: `~/code/mailkite/mailkite-smtp`

## History

| Round | Date | Review ID | Outcome |
|---|---|---|---|
| 1 | 2026-08-11 | `AUTOPREREVIEW ❗DESC-COM mailkite-smtp/mailkite/11Aug26/T1` | Fixed, v2 (0.4.0) uploaded 2026-08-15 |
| 2 | 2026-08-20 | `R mailkite-smtp/20Aug26/T1 20Aug26/4.2A1` | Fixed in 0.4.1, uploaded 2026-08-26 |
| 3 | 2026-08-29 | `R mailkite-smtp/mailkite/11Aug26/T5 29Aug26/4.2` (P0TDX350970HGN) | Fixed in 0.4.2, uploaded after 2026-08-30 |
| 4 | 2026-09-02 | — | **Approved.** See §Approved below |
| 5 | 2026-09-03 | r3678823 | **Published.** First SVN commit: trunk + tags/0.4.2 + assets |
| 6 | 2026-09-07 | r3685276 | Assets only: icon + banner redrawn from the real brand mark (`bin/gen-wporg-assets.mjs`) |
| 7 | 2026-11-26 | r3827981 | **0.4.3 published**: WordPress 7.2 compatibility. No code changes; `Tested up to: 7.2`. See §Round 7 |
| 8 | 2026-11-26 | r3828071 | **0.4.4 published**: directory visibility — screenshots, Installation + FAQ, keyword tags, review link. See §Round 8 |

Round-2 email: MailKite message `msg_8ab7e2ae6c3b4422900228795249c484`,
thread `<010f01a00300dbcb-c421f2c2-799f-4ddc-8d1d-77d9c6c96502-000000@us-east-2.amazonses.com>`.
(The message ~100s after our v2 reply, `msg_b6e2c3a3d9234010affe12e4ad342a97`, is only the auto-ack.)

## Round 2 — the five issues and what was done

### 1. 🔴 Undocumented 3rd party / external service
Their scanner cannot statically resolve `Options::get('api_base')` to a hostname, so it
reported "Domain(s) not mentioned in the readme" even though `api.mailkite.dev` and the
Mailgun hosts were already listed. Rewrote `= External services =` anyway to be
unambiguous: per service, the **host**, what is sent, **when**, and terms + privacy links.

Genuine gap that was found while auditing every `wp_remote_*` call: **the failure-alert
webhook** (`src/Alerts.php`) posts to Slack / Discord / a custom URL and had only a
one-line mention. It now has its own subsection stating the exact payload
(site hostname, subject, mailer error — no body, no recipient field).

### 2. 🔴 permission_callback in REST routes
- `src/Admin/Rest.php` — the shared `$permission` closure variable was invisible to their
  scanner. `current_user_can( 'manage_options' )` is now stated inline at all 4 routes.
- `src/Inbound.php` — **removed `__return_true` entirely.** The token + HMAC check moved
  out of `receive()` into a real `authorize()` permission callback, so an unauthenticated
  request is rejected before any handler code runs. This is a stronger answer than the
  round-2 explanation, which the reviewer did not accept.

### 3. 🔴 Nonce check — `Connect::handle_oauth_cb()`
The OAuth `state` now carries a WP nonce (`wp_create_nonce` → `state` → `wp_verify_nonce`),
verified before the transient is read. The existing single-use, user-bound state transient
and `hash_equals` comparison are unchanged — the nonce is an added layer, not a replacement.

### 4. 🔴 Data must be sanitized
`src/Admin/Menu.php` now sanitizes **at the point of input**, not only in `Options::sanitize()`:
- `handle_save()` — the field list became `field => type`; each value goes through
  `self::clean()` (`secret` / `key` / `email` / `url` / `int` / `text`).
- `clean()`'s `secret` branch strips control characters rather than calling
  `sanitize_text_field()`, which would corrupt a legitimate password or API key.
- `routing_rules` → `self::sanitize_rules()`, sanitized field by field.
- `handle_import_settings()` → `self::sanitize_deep()` **after** `json_decode()`,
  which directly answers their note that `json_decode()` does not sanitize.

`Options::sanitize()` still re-validates everything against per-field allowlists.

### 5. 🔴 Unsafe SQL — `src/Log/Store.php:152/170`
False positive (the query *was* prepared) but unfixable by argument: `prepare()` sat in a
ternary assigned to `$sql`, then `get_row( $sql )`. Restructured into two branches, each
calling `$wpdb->prepare()` **inline inside** `$wpdb->get_row()`, matching every other query
in the codebase. The `PreparedSQL.NotPrepared` ignore is gone.


## Verification (round 2)

Static analysis:
- `php -l` — clean across all `src/**.php`
- `composer lint` (PHPCS/WPCS) — 7/7 clean
- `composer stan` (PHPStan level 6) — no errors

Plugin Check (the reviewer's own tool), run headlessly against `dist/mailkite-smtp.zip`
on a throwaway WP 7.1 + MySQL install driven by wp-cli:
- Categories `general, plugin_repo, security, performance` → **"No errors found."**
  This covers `plugin_review_phpcs`, `direct_db`, `direct_db_queries`, `late_escaping`
  and `setting_sanitization` — the sniffs behind all five round-2 issues.
- One real finding it *did* catch and that is now fixed: `outdated_tested_upto_header`
  — `Tested up to: 7.0` → **7.1**. Left unfixed this suppresses the plugin from
  directory search results.

Clean-install runtime test with `WP_DEBUG = true`, `WP_DEBUG_LOG = true`:
- Plugin activates cleanly; `debug.log` contains **zero** entries originating in
  `wp-content/plugins/mailkite-smtp`. (The handful of core notices come from
  `class-wp-site-health.php` and `wp_add_privacy_policy_content`, both provoked by the
  synthetic `do_action( 'admin_init' )` in the test harness, not by this plugin.)
- REST route dump confirms `/mailkite-smtp/v1/inbound` → `MailKite\Smtp\Inbound::authorize`.
  No `__return_true` anywhere in the plugin.

Behavioural checks on the refactored input handling:
- `clean()` preserves secrets byte-for-byte — `p@ss<w>ord!#$%^&*()_+` survives intact,
  which `sanitize_text_field()` would have mangled — while stripping control characters.
- `sanitize_rules()` cleans each rule field-by-field and drops non-array rows;
  `Options::sanitize()` then drops rules failing the field/mailer allowlists.
- `sanitize_deep()` recurses, preserves int/bool types, strips tags, sanitizes keys.
- OAuth `state` round-trip: valid nonce verifies, tampered and empty both fail, and the
  random segment never contains a `.` so the `strtok()` split is unambiguous.

Rebuild after the tested-up-to fix: `dist/mailkite-smtp.zip` v0.4.1, 40 files.

## Remaining steps (round 2 — done, uploaded 2026-08-26)

1. ~~Run Plugin Check + smoke-test on a clean WP with `WP_DEBUG = true`.~~ Done — see Verification.
2. Upload `dist/mailkite-smtp.zip` at <https://wordpress.org/plugins/developers/add/>,
   logged in as **`mailkite`** (password: `seal get wordpress/mailkite`).
   Web form only — no API for review re-uploads.
3. Reply to the round-2 email (draft in §Reply below). Brief; do **not** enumerate changes —
   the reviewer re-reads the whole plugin.

## "Additional information" field — round 2 upload

> All five reported issues are addressed in this version.
>
> The `/inbound` REST route no longer uses `__return_true`. Its `permission_callback` is
> now `Inbound::authorize()`, which authenticates the request itself: a constant-time
> comparison of a per-site secret token, plus an HMAC-SHA256 signature over the request
> body when a signing secret is configured. An unauthenticated request is rejected before
> the handler runs. The caller is MailKite's server, not a logged-in user, so there is no
> capability to test. Every other REST route checks `current_user_can( 'manage_options' )`,
> now stated inline at each route rather than through a shared variable.
>
> Settings input is sanitized at the point of input, with the function appropriate to each
> field's type, in addition to the per-field allowlist validation that already ran before
> storage. Imported settings JSON is sanitized after `json_decode()`. The OAuth callback
> carries a nonce through the `state` round-trip and verifies it with `wp_verify_nonce()`.
>
> On `src/Log/Store.php`: that query was already prepared, but `$wpdb->prepare()` sat in a
> variable assigned by a ternary, which is easy to miss on a read. It is now called inline
> inside `$wpdb->get_row()` in both branches.
>
> The readme's "External services" section now lists, per service, the host contacted, what
> data is sent and when, and links to terms and privacy policies — including the optional
> failure-alert webhooks (Slack / Discord / custom), which previously had only a one-line
> mention.
>
> Verified with Plugin Check (general, plugin_repo, security, performance — no errors) and
> on a clean WordPress 7.1 install with WP_DEBUG enabled, which logs nothing from this plugin.

## Reply draft (round 2)

> Thanks for the review — all five points are addressed in the uploaded version.
>
> Two notes that may save you time:
>
> The `/inbound` route no longer uses `__return_true`. Its `permission_callback` now
> performs the authentication itself — a constant-time comparison of a per-site secret
> token plus, when configured, an HMAC-SHA256 signature over the request body — so an
> unauthenticated request is rejected before the handler runs. The caller is MailKite's
> server rather than a logged-in user, so there is no capability to test.
>
> On `src/Log/Store.php`: that query was already going through `$wpdb->prepare()`, but
> `prepare()` sat in a variable assigned by a ternary, which is easy to miss. It is now
> called inline inside `$wpdb->get_row()` in both branches.

## Round 3 — one issue

Round-3 email: MailKite message `msg_f5529d3fad294868af0527deee344081`
(inbound to `gabe@mailkite.dev`, 2026-08-29 16:22 UTC), same thread
`<010f01a00300dbcb-c421f2c2-799f-4ddc-8d1d-77d9c6c96502-000000@us-east-2.amazonses.com>`.

### 🔴 permission_callback in REST API Route — `src/Admin/Rest.php:65`

> The endpoint requires manage_options, but get_logs exposes personal mailbox message
> metadata without enforcing the row owner restriction used by the log store.

**Not a false positive.** `GET /mailkite-smtp/v1/logs` was correctly gated on
`manage_options`, but `get_logs()` ran its own `SELECT ... FROM {log} ORDER BY id DESC`
with no `owner_user_id` filter. Every other reader of that table — the admin Email Log
screen, the CSV export, the conversation view — already scoped to `owner_user_id IS NULL`,
so the route returned recipient / sender / subject rows for mail belonging to a user's
personal MailKite Mailboxes inbox that the UI deliberately hides. `manage_options` gates
the site's mail log; it is not consent to read someone's private mailbox.

`get_logs()` now returns `Store::site_messages( 100 )` — no SQL of its own.

### Same class of issue, not listed by the reviewer

The team's email says they may not report every instance, so every other reader was
audited. Three more had the same missing restriction and are fixed:

| File | Was | Now |
|---|---|---|
| `src/Cli/Commands.php` (`wp mailkite log`) | selected the table directly, all rows | `Store::site_messages( $limit )` |
| `src/SiteHealth.php` (`test_failures`) | counted failures across all rows | `Store::site_failed_since()` |
| `src/Summary.php` (weekly digest) | counted sends and top errors across all rows | `Store::site_counts_since()` + `Store::site_top_errors()` |

`src/Admin/Menu.php` (CSV export, conversation view) already filtered correctly, but
still issued its own SQL. Both moved to `Store::site_export_rows()` and
`Store::site_thread()`.

**Result:** `grep -rF 'wpdb->' src/ | grep -v '^src/Log/'` is now empty. Ownership lives
in one place, which is what `Store`'s own docblock already claimed and is now true.

### Verification (round 3)

Static analysis:
- `php -l` across `src/**.php` — clean
- `composer lint` (PHPCS/WPCS) — 7/7 clean
- `composer stan` (PHPStan level 6) — no errors

Plugin Check, run headlessly against `dist/mailkite-smtp.zip` on a throwaway
WordPress 7.1 + MySQL 9.5 install driven by wp-cli 2.12:
- `--categories=general,plugin_repo,security,performance` → **"No errors found."**
- default category set (no `--categories`) → **"No errors found."**

Clean-install runtime test with `WP_DEBUG = true`, `WP_DEBUG_LOG = true`:
- Plugin activates cleanly; `debug.log` contains **zero** entries originating in
  `wp-content/plugins/mailkite-smtp` (all 263 lines come from `wp-includes/functions.php`
  — `doing_it_wrong` notices provoked by the harness re-firing `init`, not by this plugin).
- REST route dump: `/mailkite-smtp/v1/inbound` → `MailKite\Smtp\Inbound::authorize`;
  `/settings`, `/test` and `/logs` each carry their own inline `manage_options` closure.
  No `__return_true` anywhere in the plugin.

Behavioural proof of the fix — four log rows seeded, two site (`owner_user_id IS NULL`)
and two owned by user 1, then every reader called:

| Reader | Returned |
|---|---|
| `GET /logs` | site rows only |
| CLI log listing | site rows only |
| Site Health failure count | 1 (the site failure, not the personal one) |
| Weekly summary counts | sent=1 failed=1 received=0 |
| Weekly summary top errors | the site error only |
| CSV export | site rows only |
| `Store::mailbox_messages( 1 )` | the owner still reads their own mail |

Final artifact: `dist/mailkite-smtp.zip` v0.4.2, 40 files,
sha256 `0c5f43e3ba5ad4d55772bbd8e18b415e4f42d218e0df6d99e143c741d77a1578`.

### Submission steps (round 3)

1. Upload `dist/mailkite-smtp.zip` at <https://wordpress.org/plugins/developers/add/>,
   logged in as **`mailkite`** (password: `seal get wordpress/mailkite`).
   Web form only — there is no API for review re-uploads.
2. Paste the "Additional information" text below into the form's field.
3. Reply to the round-3 email on the existing thread (`plugins@wordpress.org`,
   subject `Re: [WordPress Plugin Directory] Review in Progress: MailKite SMTP …`),
   replying **above** the "Please reply above this line" marker.

## Reply draft (round 3)

> Thanks — that one was a real bug, not a false positive.
>
> `GET /logs` was gated on `manage_options`, but its query selected the log table
> directly instead of going through the log store, so it returned metadata for rows
> owned by a user's personal mailbox that the admin screen and the CSV export already
> excluded. The capability was never the issue; the missing owner restriction was.
>
> It now reads through the store, where `owner_user_id IS NULL` is part of the query. I
> audited every other reader of those tables and found the same omission in the WP-CLI
> log listing, the Site Health failure count and the weekly summary, all fixed the same
> way. No code outside the store queries those tables any more.

## "Additional information" field — round 3 upload

> The reported `/logs` issue is fixed, and so are three unreported instances of the same
> thing.
>
> The route's `permission_callback` was already `current_user_can( 'manage_options' )`;
> the defect was that `get_logs()` selected the log table directly and omitted the
> `owner_user_id IS NULL` restriction that the admin screen and the CSV export use, so it
> could return metadata for mail belonging to a user's personal mailbox. It now returns
> `Store::site_messages()`.
>
> Auditing the other readers found the same omission in the WP-CLI log listing, the Site
> Health failure count and the weekly summary digest. All four now read through the log
> store, where ownership is part of the query. The CSV export and conversation view were
> already scoped correctly but moved there too, so no code outside the store queries
> those tables.


## Approved — 2026-09-02

Approval email: MailKite message `msg_e66c4a821a8b466c878166d2840bec01`
(inbound to `gabe@mailkite.dev`, 2026-09-02 09:35 UTC, forwarded to Gmail),
thread `<xvxraSUaZhcADYst1H22fGrLtSOLiQNsxVM8NqOmjww@wordpress.org>`. Subject:
`[WordPress Plugin Directory] MailKite SMTP – … has been approved!`

What the email grants:

| | |
|---|---|
| SVN URL | <https://plugins.svn.wordpress.org/mailkite-smtp> |
| Public URL | <https://wordpress.org/plugins/mailkite-smtp> |
| SVN username | `mailkite` (case sensitive; the email address will not work) |
| SVN password | Separate from the wp.org login. Set it under Account & Security → SVN password: <https://profiles.wordpress.org/mailkite/profile/edit/group/3/?screen=svn-password>. Store it as `seal set wordpress/mailkite-svn` (wp.org web login stays at `wordpress/mailkite`). |
| Commit access | Granted within 1 hour of the email (so from ~2026-09-02 10:35 UTC) |
| Search index | Up to 72 hours after the first commit before the plugin appears in directory search |

Only the *hosting request* was approved. The public page is empty until code is
committed to SVN — **wp.org will not upload it for us**; SVN is the only path.
There is no web UI for assets, and the directory only repoints its `?rev=` URLs
on a cron, so the listing keeps showing the old art for ~15 minutes after commit.

### Regenerating the icon and banner

`bin/gen-wporg-assets.mjs` renders all four PNGs from the canonical MailKite mark
(the two-tone kite with its webhook tether, `website/public/favicon.svg`) so the
listing never drifts from the brand. It renders with `sharp`, which the script
borrows from the website workspace since this plugin has no JS dependencies:

```bash
cd ~/code/mailkite/mailkite-smtp
node bin/gen-wporg-assets.mjs
cp assets-wporg/*.png ~/code/mailkite/mailkite-smtp-svn/assets/
```


### Publishing 0.4.2 to SVN (first release)

**Done 2026-09-03:** r3678823, "Release 0.4.2", 83 adds (`trunk/` = dist tree,
`assets/` = 4 PNGs, `tags/0.4.2`). Working copy lives at `~/code/mailkite/mailkite-smtp-svn`.
The SVN password is a file on the secrets volume, piped in with `--password-from-stdin`;
it is not in seal and must never be on the command line:

```sh
tr -d '\r\n' < /Volumes/secrets/mailkite/wordpress-svn-pass \
  | svn ci -m "Release X.Y.Z" --username mailkite --password-from-stdin --non-interactive --no-auth-cache
```

Local `svn` is at `/opt/homebrew/bin/svn`. The repo is git; SVN is only the release
channel, so keep the checkout outside the repo.

```sh
cd ~/code/mailkite/mailkite-smtp
bin/build-zip.sh                                   # refreshes dist/mailkite-smtp/ from the tree
svn co https://plugins.svn.wordpress.org/mailkite-smtp ~/code/mailkite/mailkite-smtp-svn
cd ~/code/mailkite/mailkite-smtp-svn

rsync -a --delete ../mailkite-smtp/dist/mailkite-smtp/ trunk/     # ship tree only, never the git tree
cp ../mailkite-smtp/assets-wporg/* assets/                        # banner-772x250/1544x500, icon-128/256
svn add --force trunk assets
svn cp trunk tags/0.4.2
svn ci -m "Release 0.4.2" --username mailkite
```

Checks before `svn ci`:
- `Stable tag:` in `readme.txt` (0.4.2) must equal the header `Version:` — `build-zip.sh`
  already aborts if they drift, and wp.org serves whatever `tags/<Stable tag>` holds.
- `trunk/` must contain only what `dist/mailkite-smtp/` contains: no `vendor/`, `composer.*`,
  `phpcs.xml`, `phpstan.neon`, `.github`, `*.md` other than `readme.txt`.
- Assets go in the top-level `assets/` directory of the SVN repo, **not** inside `trunk/`.
  `assets-wporg/` has banner-772x250, banner-1544x500, icon-128x128, icon-256x256; no
  screenshots yet (add `screenshot-N.png` + matching `== Screenshots ==` entries later).

### Housekeeping unblocked by approval

- [x] Round-3 changes committed to git and tagged `v0.4.2` (2026-09-03).
- [x] `README.md` §Install leads with the wp.org listing and `wp plugin install mailkite-smtp`.
- [x] Announcement: <https://mailkite.dev/blog/mailkite-smtp-wordpress-plugin/> (+ changelog entry, integrations page, docs page).
- [x] `PLAN.md` deferred item "wp.org submission (locks slug)" — ticked 2026-09-03.
- [ ] Add screenshots (readme `== Screenshots ==` + `assets/screenshot-N.png`).
- [ ] Later releases: bump `Version:` + `Stable tag:`, `bin/build-zip.sh`, rsync to
      `trunk/`, `svn cp trunk tags/<ver>`, commit. Readme-only edits go to
      `tags/<stable>/readme.txt` too, or the listing won't change.

Reference links from the email:
- SVN how-to: <https://developer.wordpress.org/plugins/wordpress-org/how-to-use-subversion/>
- SVN password: <https://make.wordpress.org/meta/handbook/tutorials-guides/svn-access/>
- Developer FAQ: <https://developer.wordpress.org/plugins/wordpress-org/plugin-developer-faq/>
- readme.txt standard / validator: <https://wordpress.org/plugins/developers/#readme> · <https://wordpress.org/plugins/developers/readme-validator/>
- Plugin assets: <https://developer.wordpress.org/plugins/wordpress-org/plugin-assets/>
- Guidelines: <https://developer.wordpress.org/plugins/wordpress-org/detailed-plugin-guidelines/>


## Round 7 — WordPress 7.2 readiness (0.4.3, 2026-11-26)

Trigger: the Release Squad email "WordPress 7.2 is imminent! Are your plugins ready,
mailkite?" (2026-11-25 22:39 UTC, via MailKite to `gabe@mailkite.dev`, from
`plugins@wordpress.org`). 7.2 ships **2026-12-08**; plugins more than three majors
behind get a warning on their listing. The listing's only plugin is `mailkite-smtp`
(`mailkite-mailboxes` is not on WordPress.org).

### Was any code affected? No.

Each 7.2 developer note was checked against the code:

| 7.2 change | Affects this plugin? |
|---|---|
| Client-side media processing | No — it handles no uploads and never touches the media library. Attachments are URLs from MailKite, not local files. |
| `@wordpress/components` SCSS migration | No — the admin UI is native PHP; there is no React and no block. |
| Abilities API | Not used. |
| REST: revision/autosave meta, comment `status` array, `rest_allowed_cors_methods` | Not used. The plugin registers four `manage_options` routes and one token/HMAC webhook; it reads no revision or comment data, sets no CORS header and only uses `status` as its own log-row field. |
| Inline SVG admin icons | Handled by core. `dashicons-email-alt` has a `core-admin` mapping, so the menu icon now renders as an SVG — confirmed in the rendered menu markup. No plugin CSS targets core icons (the plugin ships no CSS file). |
| Interactivity API, editor components, jQuery 4 prep | No — the only JS is ~50 lines of vanilla DOM (`assets/js/admin.js`); jQuery is never enqueued. |
| PHP 8.6 | No affected API: no `spl_object_hash()`, no custom stream wrapper, no GD/image calls, no `font/sfnt` comparison. |

`Tested up to:` goes from 7.1 to **7.2**. There is no behavioural change, so the
release is a patch: **0.4.3**. Republishing onto an existing, approved plugin needs
no review resubmission — it is an SVN commit (`trunk/` + `tags/0.4.3/`).

### Verification (WordPress 7.2-RC3)

Two clean installs driven by wp-cli 2.12, `WP_DEBUG` + `WP_DEBUG_LOG` on, one on
**PHP 8.5.7** and one on **PHP 8.6.0** (both freshly installed WordPress 7.2-RC3,
MySQL 9.5, pretty permalinks so the REST routes are reachable at `/wp-json/…`):

- **Plugin Check 2.2.0**, `--categories=general,plugin_repo,security,performance`
  → **"No errors found."** on both installs (it also runs the default category set).
- **Every admin screen**: Settings, Email Log, Inbound, Domain Health, Send Test and
  the plugin's Site Health section all return 200 with zero `Fatal error` / `Warning`
  / `Notice` / `Deprecated` strings in the HTML.
- **REST**: `GET /mailkite-smtp/v1/logs` → 401 unauthenticated, 200 for an
  administrator (returns site mail only, the round-3 fix still holds).
- **Inbound webhook**: correctly signed request → 200 and the row lands in the log;
  no token → 403; wrong token → 403; missing signature with a signing secret set → 403.
- **WP-CLI**: `wp mailkite status`, `wp mailkite log` and `wp mailkite purge` all run.
- **Scheduled jobs**: `mailkite_smtp_health_check`, `mailkite_smtp_weekly_summary`
  and `mailkite_smtp_purge_logs` run without error.
- **`debug.log`**: **zero** lines originating in `wp-content/plugins/mailkite-smtp`
  on both installs. The only entries are wp-cli's own phar (`spl_object_hash()` and
  `Colors.php` deprecations on PHP 8.6 — upstream, not this plugin) and the harness's
  `wp_add_privacy_policy_content` notice from re-firing `admin_init`.
- `composer lint` (PHPCS/WPCS) 7/7 and `composer stan` (PHPStan level 6) → no errors.

Artifact: `dist/mailkite-smtp.zip` v0.4.3, 40 files.

### Release steps (0.4.3)

```sh
cd ~/code/mailkite/mailkite-smtp
bin/build-zip.sh                                   # 0.4.3, 40 files
cd ~/code/mailkite/mailkite-smtp-svn
rsync -a --delete ../mailkite-smtp/dist/mailkite-smtp/ trunk/
svn add --force trunk
svn cp trunk tags/0.4.3
svn ci -m "Release 0.4.3 — tested with WordPress 7.2" --username mailkite
```

`Tested up to` must be in the **stable tag's** readme, which is what wp.org serves —
`tags/0.4.3/` carries it (a trunk-only readme edit would not change the listing).

## Round 8 — directory visibility (0.4.4, 2026-11-26)

The plugin converts the little traffic it gets (3 real signups from ~12 directory
visits) but is invisible in directory search. Measured against the directory's own
query API on 2026-11-26, `mailkite-smtp` ranked:

| Query | Results | Our rank |
|---|---|---|
| `inbound email` | 280 | **21** |
| `smtp failover` | 34 | **20** |
| `inbound email wordpress` | 274 | 41 |
| `multi provider smtp` | 242 | 50 |
| `smtp`, `email log`, `wp mail`, `email api`, `email delivery`, `sendgrid`, `mailgun` | 296–10,000 | not in the top 100 |

With `active_installs: 0` (under 10) the broad terms are unwinnable — the top 100 of
`smtp` is entirely plugins with thousands of installs. The only surface a zero-install
plugin can own is the long tail, and the readme was not naming it: tags stopped at
`smtp, email, email log, deliverability, wp mail`.

### What shipped in 0.4.4

- **Tags** → `smtp, email log, inbound email, email delivery, email debugging`. Tag
  pages are separate indexed listings and most of these are nearly empty:
  `inbound-email` had **1** plugin, `email-debugging` **1**, `email-delivery` **1**
  (checked 2026-11-26). Each now lists us second instead of not at all, and the tag
  terms feed the search index for the queries above.
- **Screenshots** — the readme had four captions and no images, so the listing had no
  Screenshots tab at all. Captured from a real WordPress 7.2-RC3 install (Settings,
  Email Log with sent/failed/inbound rows, Inbound in its connected state, Domain
  Health with live SPF/DMARC passes) at 1200×900 @2x, uploaded as
  `assets/screenshot-1..4.png`. Sources kept in `assets-wporg/`.
- **Installation section** — none existed. It now names the plugin in the ways people
  search for it ("MailKite SMTP", "SMTP", "email log", "inbound email") and mentions
  WP-CLI.
- **FAQ** — added "How do I log every email WordPress sends?", "How do I test my SMTP
  settings?" and "How can I support the plugin?" (the review ask, worded as help
  rather than a trade).
- **Settings screen** — one line under Backup & migrate linking to the review page.
  That is the only review lever available at this install count; there is no incentive
  and no gating.

### Verification

- `php -l`, PHPCS/WPCS (7/7) and PHPStan level 6 clean.
- Plugin Check 2.2.0 on WordPress 7.2-RC3, PHP 8.6: **no errors**.
- Settings screen renders the new line, no PHP notices.
- After the SVN commit the directory API reports `version 0.4.4`, `tested 7.2`, the
  five new tags, and a `screenshots` section with four `ps.w.org` images
  (`?rev=3828071`). The public HTML page is cached and catches up on the directory's
  own cron.

### What to watch

- Re-run the rank table above after the directory reindexes; `inbound email` moving
  into the top 10 is the realistic first win.
- `active_installs` is the actual ceiling. Reviews and installs compound; nothing here
  substitutes for them.

## Useful commands

```sh
cd ~/code/mailkite/mailkite-smtp
bin/build-zip.sh                        # rebuild dist/mailkite-smtp.zip + dist/mailkite-smtp/
svn co https://plugins.svn.wordpress.org/mailkite-smtp ~/code/mailkite/mailkite-smtp-svn   # release channel
composer lint && composer stan          # QA gate
find src -name '*.php' | xargs -n1 php -l
```
