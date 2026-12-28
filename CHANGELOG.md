# Changelog

All notable changes to hey-axi. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions follow [semver](https://semver.org/).

## Unreleased

### Added
- **Read-only `app tools` and `app call`** (HEY CLI v1.15.0's hidden, experimental `hey app`, which talks to the HEY app on this computer): `hey-axi app tools` lists the tools the app offers, each with its `effect` (`read`, `reversible` or `reaches_people`), as a counted list showing `name`, `effect` and `description` (`input_schema` with `--fields` or `--full`). `hey-axi app call <tool> [arguments-json] [--arg name=value]` runs a tool only when the app lists it with effect `read`. hey-axi lists the tools first and refuses (exit 2, nothing called) any tool that is not `read`, has no effect, or is not offered; there is no opt-in that lifts this. HEY registers `hey app` only when `HEY_EXPERIMENTAL` lists `app`, so hey-axi adds `app` to `HEY_EXPERIMENTAL` for these commands only (keeping any value already set); other commands are unchanged. `hey app` is not in HEY's `hey commands` catalog, so the manifest and the drift check are unchanged. On a HEY without `hey app` the result is `kind: hey_outdated`; a shut door (exit 6) and nobody signed in to the app (exit 3) keep HEY's hint and point at the HEY app rather than the network or `auth login`.

## 0.3.6 (2026-12-24)

Covers HEY CLI v1.14.0 and v1.15.0: drops removed `--cookie` sign-in, adds `restore`, named/app profile flags (`-P`/`--profile`, `profile …`), `thread list` system views, Accounts & Settings commands, and gates `message delete` as preview-only (`--dry-run`) unless `--allow-destructive` is passed. Sending rules are unchanged: nothing is sent without `--allow-send`, including from app profiles.

**HEY version covered:** HEY CLI v1.15.0 (basecamp/hey-cli tag `v1.15.0` at `6d9749d`, 2026-12-14). `src/manifest.json` was regenerated from that release tag (`node scripts/check-drift.js --ref v1.15.0 --write`); its `hey_version` now reads `1.15.0`. Unreleased commits on upstream `main` after `v1.15.0` (such as `forward --draft` / `--no-attachments` from #745) are intentionally excluded until HEY ships them in a release.

### Added
- **`message delete`** (HEY v1.15.0, #727): deletes individual email messages permanently (they do not go to Trash and cannot be restored with `restore`). Without `--allow-destructive` (or `HEY_AXI_ALLOW_DESTRUCTIVE=1`), hey-axi automatically adds `--dry-run` so it only previews the selection and deletes nothing, marking the output with `deleted: false`, `dry_run: true`, and an `axi_notice` (also written to stderr). Passing `--dry-run` explicitly previews without the notice; passing `--allow-destructive` executes the deletion. `--thread` and `--from` are validated together before HEY runs.
- **`restore <thread-id>...`** (HEY v1.14.0, #186): restores one or more email threads from Trash to active mail.
- **Named and app profiles** (HEY v1.14.0, #644/#646/#648/#649/#654/#655): global `-P` / `--profile <name>` flag is accepted on every command and carried into suggested next-command hints alongside `--account` and `--base-url`. Adds `profile list`, `profile show`, `profile set-default`, `profile delete`, and `profile create` (`profile create` opens a browser to sign in, so it is person-only and requires `--interactive`). Sending from an app profile still requires `--allow-send`.
- **`thread list --in <sent|spam|trash|everything>`** (HEY v1.15.0, #161): lists thread IDs (`topic_id`) from HEY's system views. `--in` is validated up front (required, one of `sent`, `spam`, `trash`, `everything`), and default list fields lead with `topic_id`.
- **Accounts & Settings commands** (HEY v1.15.0, #712): `account settings`, `account name`, `account name-tag`, `account senders default`, `account time-format`, `account time-zone`, `account undo-send`, `account week-start`, `account autoresponder` (with `--audience` validation), `account autoresponders`, `contact group` (`create`/`delete`/`list`/`show`/`update`), `notifications` (`imbox`/`list`/`off`), `recycling` (`list`/`set`/`stop`), `redelivery` (`list`/`stop`), `share list`, and `setup grok` (#344).
- 194 runnable command paths across 55 top-level groups (was 159 across 49).

### Changed
- **Removed dropped `--cookie` sign-in** (HEY v1.14.0, #641): removed `--cookie` from `auth login`/`login` policy, examples, docs, skill reference, and tests; passing `--cookie` now fails fast (exit 2) as an unknown flag.
- **Arity parser** handles multi-word placeholders (`<clearance-id or email>...` on `screener approve`/`deny`) and argument-or-flag alternatives (`<text | --off>` on `account name-tag`, `<address-or-id | --last-used>` on `account senders default`).
- Updated help text and notes from HEY v1.14.0–v1.15.0 (including Screener history/wording #666/#674, reply sender #665, and MCP error/attach notes #677/#678).
- README, skill, and consistency tests now point to HEY CLI v1.15.0.

## 0.3.5 (2026-11-10)

Adds HEY's `thread comment` and moves the catalog from HEY CLI v1.10.0 to HEY CLI v1.13.1, so the daily upstream drift check passes again. Sending rules are unchanged: nothing is sent without `--allow-send`.

**HEY version covered:** HEY CLI v1.13.1 (basecamp/hey-cli `main` at `d8cb8eb`, 2026-11-09, which is the v1.13.1 release commit). `src/manifest.json` was regenerated from that tag (`node scripts/check-drift.js --ref v1.13.1 --write`); its `hey_version` now reads `1.13.1`. v1.12.0 (`6c45b8b`, 2026-11-08) was the previous release, but by the time this pin was made, `main` had already moved to v1.13.1, and pinning v1.12.0 would have left the scheduled drift check red. Between `2f061c6` (v1.10.0) and `d8cb8eb` the command or flag changes are: `thread comment` (flags `--message`/`-m`, `--message-html`, `--dry-run`; #383, in v1.11.0), `--mcp` on `auth login`/`login` and `auth logout`/`logout` (v1.11.0, #618/#619/#622/#623), and `reply --from` (v1.13.0, #631). Help text also changed, including `thread read` (entries may carry `topic_id` and `screened_in`) and draft/compose/reply notes (`app_url` on a saved draft). The other upstream commits (release bumps, hey mcp's own sign-in #598, draft/review/send path #615, hey-sdk 0.35.0 #627, mcp help #633, test-only #630, and earlier v1.10.1 work) don't add or remove commands or flags. Upstream #625 (logout revokes the CLI sign-in) and #629 (`event --end-time-zone`) are still open and are not in this snapshot.

### Added
- **`thread comment <thread-id> -m "..."`** (HEY v1.11.0+, #383): adds a note to a thread. Classified as an ordinary write, like `contact note set`, not a send: HEY's source (`internal/cmd/thread_comment.go`) posts it to `POST /topics/{id}/comments.json` through hey-sdk's `Topics().CreateComment` and says "HEY never emails it to anyone". It is not private, though: everyone with access to the thread sees it, HEY for Domains teammates included; `--dry-run` asks HEY who would see it without adding it. The thread id is checked before HEY runs; HEY's own refusal of a blank note is a usage error (exit 2). HEY's summary and its `thread read` next-command hint are kept. With a HEY that lacks it (older than v1.11.0) it fails with `kind: hey_outdated`.
- **`--mcp` on `auth login`/`login` and `auth logout`/`logout`** (HEY v1.11.0+): signs hey mcp in or out with its own credential, separate from the CLI's. `auth login --mcp` and `login --mcp` still need `--interactive` (device code or browser; HEY refuses `--token`/`--cookie` together with `--mcp`). `auth logout --mcp` and `logout --mcp` are not person-only and are forwarded to HEY. `hey-axi mcp` itself is unchanged: it still needs `--interactive`, and sending is not gated on `--allow-send` (HEY already starts hey mcp with sending off until the person turns it on at sign-in).
- **`reply --from <sender>`** (HEY v1.13.0+): chooses a configured sender email or ID within the thread's account (`hey-axi account senders`). It is a value flag, is forwarded in argv order, and works with `--draft` and `--dry-run`. It does not bypass the send gate or change the default sender.
- **Draft `app_url` is kept** (HEY v1.11.0+, #614): `draft show`, `draft edit`, and a saved `compose`/`reply` draft keep `app_url`, the draft's page in HEY. URL keys next to lists are still dropped elsewhere (for example a box's `app_url`).
- **`thread read` surfaces `topic_id` and `screened_in`** (HEY v1.12.0+, #627): each entry whose message was read may carry the thread's id and whether it is screened in. `screened_in: false` (the thread is waiting in the Screener, or its sender was screened out) adds a help line pointing at `screener list` / `screener approve` / `screener deny`, and still keeps HEY's next-command hints. An older HEY that omits the keys is shown as before, with no invented fields and no hint.
- `NOTICE` with the full HEY CLI MIT notice (Copyright (c) 2026 37signals, LLC), covering the HEY help text copied into `src/manifest.json` and the skill text generated from it. It ships in the npm package (`files`).
- Independence/trademark line ("Independent project; not affiliated with or endorsed by Basecamp/37signals. HEY is a trademark of 37signals LLC.") in the README, `SKILL.md` and the generated `references/commands.md` (emitted by `scripts/gen-skill.js`, so it survives `npm run skill:gen`).
- README and skill link the repo, the MIT LICENSE and NOTICE.
- 159 runnable command paths (was 158).

### Changed
- README, skill and the README/router consistency tests now point to HEY CLI v1.13.1. `thread comment` is documented as needing HEY v1.11.0 or newer.
- README, skill and package descriptions say hey-axi "works with HEY CLI".

## 0.3.4 (2026-10-21)

Adds HEY's `contact photo set`/`remove`, moves the catalog to HEY CLI v1.10.0, keeps HEY's 422 refusal reasons whole in errors, and moves CI off the deprecated Node 20 GitHub Actions. Sending rules are unchanged: nothing is sent without `--allow-send`.

**HEY version covered:** HEY CLI v1.10.0 (basecamp/hey-cli `main` at `2f061c6`, 2026-10-21, which is the v1.10.0 release commit; every change listed here is in a HEY release). `src/manifest.json` was regenerated with `npm run manifest:main`; its `hey_version` now reads `1.10.0`. Between `732568e` (v1.8.0) and `2f061c6` the only change to commands or flags is `contact photo` / `contact photo set` / `contact photo remove` (#566, released in v1.9.0). Help text changed for 60 commands: the per-command agent notes from #579 and the `--cookie` description for `auth login`/`login`, which now names both `__Host-session_token` and `session_token` (#551/#583).

### Added
- **`contact photo set <contact-id> <file>`** and **`contact photo remove <contact-id>`** (HEY v1.9.0+): upload a PNG or JPEG as a contact's photo, or remove it. Classified like `contact update` and `contact note set`: ordinary writes, not a send, secret or destructive command, so they need no opt-in. Both arguments are checked before HEY runs. HEY's summary and next-command hint (`contact photo remove …` / `contact photo set … <file>`) are kept, as is HEY's not_found hint about which contacts can be edited. A not_found on `photo remove` is not treated as an "already removed" no-op, because HEY also answers not_found for contacts you can't edit. On a HEY older than v1.9.0 they fail with `kind: hey_outdated`.
- HEY's `avatar` alias for `photo` is handled like HEY's other subcommand aliases: hey-axi routes only the canonical name, so `contact avatar …` is refused (exit 2) before HEY runs. The refusal now names the canonical command (`Did you mean hey-axi contact photo?`), and the same goes for HEY's other aliases (`clip rm`, `thread rename`, `snippet edit`, …).
- `--help` on a command group that has no form of its own (`contact photo --help`, `contact note --help`, …) now lists its subcommands and HEY's notes (exit 0). Before, it answered "incomplete command" and told you to run the same `--help` again.
- 158 runnable command paths (was 156).

### Changed
- **HEY's refusal reasons are kept whole.** When HEY refuses a request (`code: validation`, HTTP 422), `error` now carries all of HEY's reasons instead of being cut at 200 characters, lists them under `reasons` when there are several, and `help` starts with "HEY refused the request for the reason(s) above: fix what they name, then run the command again". HEY v1.10.0 (hey-sdk 0.33, #592) is the first HEY release that passes those reasons through instead of a bare "validation error". `kind: usage`, `code: validation` and exit 2 are unchanged.
- **CI:** `actions/checkout`, `actions/setup-node` and `actions/setup-go` are now `@v7` (Node 24 runtimes) in both workflows, so the Node 20 deprecation warnings are gone.
- README, skill and the README consistency test now point to HEY v1.10.0 (`2f061c6`).

### Not changed (reported upstream behaviour)
- HEY v1.10.0's `hey mcp` now saves drafts and never sends (#584). hey-axi's `mcp` passthrough and its `--interactive`/`--allow-send` handling are unchanged in this release.

## 0.3.3 (2026-10-10)

Adds HEY's new `thread update` (rename a thread) and moves the catalog from HEY's unreleased `main` at `9dfe00f` to HEY CLI v1.8.0. Nothing else about how hey-axi behaves changes.

**HEY version covered:** HEY CLI v1.8.0 (basecamp/hey-cli `main` at `732568e`, 2026-10-09, which is the v1.8.0 release commit). `src/manifest.json` was regenerated with `npm run manifest:main`; its `hey_version` now reads `1.8.0`. Between `9dfe00f` and `732568e` the only change to commands or flags is `thread update` (#548, `06d51ac`); the other commits are a TUI key fix (#542), CI/toolchain bumps (#546, #550, #553) and the v1.8.0 version bump (#554). Everything that was "HEY main only" in 0.3.2 (`contact deliver`, `event delete --occurrence/--apply-to`, `screener clear`, the richer send answers) is now in a HEY release: upgrade to HEY v1.8.0 to use it.

### Added
- **`thread update <thread-id> --name <name>`** (HEY also accepts `thread edit` and `thread rename`; hey-axi, like for other HEY subcommand aliases, routes the canonical `thread update` only): renames a thread for everyone in the account, as HEY's web app does. Nothing is emailed. Classified like `collection update`: an ordinary write, not a send, secret or destructive command, so it needs no opt-in; `--name` is required and the thread id is checked before HEY runs. `thread update --help` shows usage, examples and HEY's notes (merged threads aren't renamed; a collection's discussion thread takes its collection's name). On a HEY older than v1.8.0 it fails with `kind: hey_outdated`.
- 156 runnable command paths (was 155); `thread`'s help reads "Read and rename email threads".

### Changed
- README, skill and error notes now point to HEY v1.8.0 instead of "a HEY built from main". The README consistency test also checks any short HEY commit named in the README for release snapshots.

## 0.3.2 (2026-10-09)

Follows HEY CLI's unreleased `main` branch, adds an upstream-drift check, puts HEY main's `screener clear` behind an explicit opt-in, and closes three gaps from the catalog review of 0.3.1. The rules that were already in place stay as they were: nothing is sent without `--allow-send`, tests use a fake HEY, and HEY's next-command hints are still shown.

**HEY version covered:** v1.7.0 plus the commands on basecamp/hey-cli `main` as of 2026-10-06 (commit `9dfe00f`). That branch is not released yet. `src/manifest.json` was regenerated with `npm run manifest:main`, which builds HEY from that commit and runs `hey commands --json` / `hey <command> --help` (its `hey_version` reads `1.7.0+main.9dfe00f`). The commands and flags are the same as at `8bf9310` (2026-10-03): the one commit since then (#545) only changes how HEY stores its auth tokens. With HEY v1.7.0 installed, everything from 0.3.1 works as before, and the main-only commands below fail with `kind: hey_outdated` until HEY is upgraded.

**Upgrading from 0.3.1:** `screener clear` (HEY main) is now refused unless you pass `--allow-destructive` or set `HEY_AXI_ALLOW_DESTRUCTIVE=1`. Scripts or agents that ran it bare get exit 2 and `error: destructive command blocked`, and nothing is changed; add the flag only where clearing the whole Screener is really intended.

### Added
- **`screener clear` needs `--allow-destructive`:** on HEY main, `screener clear` moves everything waiting in the Screener to Trash (the whole queue, every sender) with no confirmation. hey-axi now refuses it (exit 2, `error: destructive command blocked`, HEY isn't run) unless `--allow-destructive` or `HEY_AXI_ALLOW_DESTRUCTIVE=1` is given, like `--allow-send`/`--allow-secret`. The refusal says what it would do and suggests `screener list` and per-sender `screener deny` first; `screener clear --help`, its examples, `hey-axi --help` and the skill explain the flag, which is never forwarded to HEY.
- **HEY main commands:** `contact deliver <contact-id> --to imbox|feed|papertrail|screened-out` (screens a contact in and routes their mail; `--to` is required and checked before HEY runs), and `event delete --occurrence <date> --apply-to current|future` for recurring events (the two flags go together; `--apply-to` is checked for `event edit` too). Per-command help shows required flags, allowed values and flags that go together. 155 runnable command paths (was 154); help text for 33 commands follows HEY main's wording.
- **Send outcomes from HEY main:** with `--allow-send`, a confirmed send is marked `sent: true` and keeps the delivered message's `id`/`topic_id` when HEY reports them. A message held for Undo Send (`delayed: true`) gets a `held` line saying it hasn't gone out yet and the thread won't show it until it does. A send HEY refused and kept as a draft (`code: not_delivered`, usually the sending limit) is an error with `kind: not_delivered`, `sent: false`, the draft id, and a note not to repeat the send. HEY v1.7.0 output is still read as before (v1.7.0 reports a refused send as sent, so that case can't be detected there).
- **Recipient check:** `compose`, `reply`, `forward` and `draft edit` refuse (exit 2, `sent: false`) recipients HEY would drop without saying so (no domain or top-level domain), before HEY runs. HEY main's own "not a valid email address" refusal is reported the same way.
- **`kind: hey_outdated`:** when the installed HEY doesn't know a command or flag that's in the catalog, the error says so and suggests `hey-axi version` / `hey-axi upgrade` instead of a generic usage error.
- **Upstream drift check:** `npm run check-drift` builds HEY from basecamp/hey-cli `main` (or `--ref <tag>`, `--source <dir>`, `--hey <bin>`) and exits 1 with a readable diff when its commands or flags differ from `src/manifest.json`; help-text changes are listed (they fail only with `--strict`). `npm run manifest:main` rewrites the manifest from that build. The `upstream drift` GitHub Action runs it daily and on changes to the manifest or scripts, and warns when HEY publishes a newer release.
- **README consistency test:** `test/readme.test.js` fails when the README's command count, or the HEY version and commit it says it covers, stop matching `src/manifest.json` and the router.
- npm version and CI status badges in the README, next to the skills.sh badge.

### Changed
- **axi-sdk-js 0.1.13** (was 0.1.12): its generated OpenCode plugin loads on OpenCode 2.
- **OpenCode session-end plugin:** hey-axi's own `axi-hey-axi-session-end.js` plugin used the OpenCode 1 named export only. It now also has the OpenCode 2 default export (`id`, `setup`, `server`). Re-run `hey-axi setup hooks` (or `--project`) to update installed plugins; it replaces the old ones in place.
- `event delete --occurrence` failing with not found is no longer treated as "already deleted" (a missing occurrence isn't proof the event is gone).

### Fixed
- **Home view "nothing" (catalog review):** an empty Imbox page is only called "nothing" when HEY says there are no more pages or a total of 0. Otherwise it says `0 threads on this page …; HEY reported no total and no further pages` and suggests `--all` to check every page.
- **Generic error fallback (catalog review):** errors without a specific fix no longer say "run --help". They show the command's usage line and an example (or `hey-axi doctor` when there's no command), and HEY usage errors include them inline.
- **"Already done" for single ids (catalog review):** `seen 2` is only a no-op when HEY's message is about id 2 (or every requested id); "1 already seen" for a single id, or a message naming a different id, stays an error. A bare count is only accepted as "all N" matching the number of ids.
- **Error cleanup:** a sentence naming a networking library (`superagent`, `undici`, `axios`, `node-fetch`, …) is dropped from the error and its `meta`, and HEY's `code` is kept only when it's a HEY-style code (snake_case, not a library name).

## 0.3.1 (2026-10-03)

Closes the remaining gaps from the independent catalog review of 0.3.0. The rules that were already in place stay as they were: nothing is sent without `--allow-send`, tests use a fake HEY, HEY's next-command hints are still shown, `--interactive` stays opt-in, and the home view stays account-wide unless `setup scope` narrows it.

### Fixed
- **Empty counts (principle 4):** an empty list is only counted as `0 total` when HEY says nothing is left (`has_more: false`, a null next page/cursor, a total of 0) or `--all` fetched everything. Otherwise it says `0 shown; no more pages reported`, like a non-empty list without paging signals.
- **Empty-list suggestion keeps selectors (principle 9):** the `hey-axi <command> --help` hint after an empty list now carries `--account`/`--base-url`.
- **Dependency text scrubbed from errors (principle 6):** any `<Name>Error:`/`<Name>Exception:` line (for example `SqliteError`), Ruby/Python class paths (`PG::ConnectionBad`, `sqlalchemy.exc.…`), tracebacks and `node:internal` lines are dropped so the plain message for the error kind stands alone. SQLite codes become plain words ("the local database is busy; retry in a moment"), local file paths become "a local file", and library prefixes (`better-sqlite3:`, `node-fetch:` …) are removed. Short values in HEY's error `meta` that are a dependency error or just a library name (`undici`) are dropped too.
- **Content stays out of lists (principle 2):** `journal list` shows `id, date`, `clip list` shows `id, topic_id, at` and `snippet list` shows `id, name`. A help line says how to get the content (`hey-axi journal read <date>`, or `--fields …,content`).

### Added
- skills.sh badge in the README.

## 0.3.0 (2026-10-02)

Closes the gaps from the axi.md admission review (AXI principles 2-7, 9 and 10). The rules that were already in place stay as they were: nothing is sent without `--allow-send`, tests use a fake HEY, and HEY's next-command hints (breadcrumbs) are still shown.

### Added
- **Directory scope (principle 7):** `hey-axi setup scope --box|--label|--search [--account] [--limit]` writes `.hey-axi.json`. The home view in that directory tree shows the scoped mailbox view and carries `--account` into its suggestions. It has `--status` and `--remove`, and running it again is a no-op.
- **Session-end hooks (principle 7):** `hey-axi setup hooks` now also installs a session-end hook for Claude Code, Codex and OpenCode. It records a one-line summary of the session (drafts, sends, other changes; command names and numeric ids only), and the next home view shows it as `last_session` (one line, at most 300 characters). Entries are tagged with the agent's session id when the harness provides one, so concurrent sessions stay apart.
- **Counts everywhere (principles 4 and 9):** every list, including bare non-envelope lists, lists of plain values and results with several lists, gets a `count` (`N of T total`, `N total`, `N shown; more available`, or `N shown; no more pages reported`; hey-axi only says `total` when HEY does). Totals and cursors that HEY puts next to the list (box listings) are used too, results with several lists report HEY's total and paging, content next to a list is kept (truncated) rather than dropped, and neither the home view nor any list calls an empty page "nothing" when HEY reports more. The home view shows a thread count, a `--full` hint when it truncates, and how to see the rest of a truncated list.
- **Idempotent mutations (principle 6):** for state-setting commands, a HEY failure that says the command's own end state already holds (per-command patterns), or a delete whose target is already gone, gives `ok: true, noop: true` and exits 0. Reads, sends, generic conflicts, partial failures ("1 already seen; 2 failed"), `move` to a different destination than HEY names, "already exists" on creates, and deletes whose not-found names something other than the target stay errors.
- **Strict argument checks (principle 6):** missing or extra positional arguments, flags with a missing value, and wrongly typed values (for example `--limit abc`) all exit 2 before HEY runs. Unknown commands get "did you mean" suggestions.
- **Content-first writes (principle 6):** `compose`, `reply`, `draft edit`, `journal write`, `contact note set` and `bulk-reply send` must be given their content. `--message -` reads the body from stdin.
- **A next step on every list (principle 9):** when HEY's result has no breadcrumbs, hey-axi suggests the matching `view`/`show` command (or `--fields all`), and after an empty list the matching `create`/`add`.
- **Account carried into suggestions (principle 9):** HEY's next-command hints (object and string breadcrumbs, notices) and error fix-it lines keep `--account`/`--base-url` from the invocation.
- **Complete `--help` (principle 10):** per-command help lists arguments, every flag with its type and default, every global flag with its default, and 2-3 examples. The home view's `bin` is always an absolute path (with `~`). `hey-axi hook session-end --help` exists, and `setup scope --help` / `hey-axi --help` reject unknown flags (`hey-axi --help move` shows `move`'s help).
- `CHANGELOG.md`.

### Changed
- **Minimal default fields (principle 2):** list views show at most 4 columns.
- **Definitive empty states (principles 3 and 5):** bare lists get an explicit empty state, `--quiet` keeps it, long plain-text output is cut with a `--full` hint, and a command that returns no data prints `result: no data returned`, and non-JSON success output is wrapped as `ok: true` + `output`.
- **Structured errors and exit codes (principle 6):** errors have a `kind`; exit codes are now 0 = success, 1 = failure, 2 = usage error (HEY's 1-8 codes are no longer passed through, and `exit_code` was removed from error output). HEY's own error envelopes are translated too (one clean line; no stack traces; debug keys dropped from `meta`). `raw` and `stream` modes report failures as structured errors, and raw output is held until HEY succeeds, so a failed run prints only the error. Switches given a value (`--draft=false`, also on `setup hooks`/`setup scope`) and unknown letters in stacked shorthands (`-vZ`) are refused. A HEY killed by a signal is reported as a failure (exit 1). Refusals carry `--account`/`--base-url` into their suggestions too.
- **Never wait for input (principle 6):** `tui`, `mcp`, the `setup` wizard and browser `auth login` are refused (exit 2) unless the new `--interactive` opt-in is passed, terminal or not, with a hint for the alternative. Other `setup` commands and `upgrade` run captured, with stdin closed and `HEY_NONINTERACTIVE=1`.
- **Edge cases from the admission re-review:** "already done" matching for `label add/remove`, `collection add/remove`, set-aside and workflow commands checks the `--to`/`--from` container (a message naming a different label is still an error), and batch commands like `seen 1 2` are only a no-op when HEY's message covers every id. The next-page hint replaces an existing `--page`/`--all` instead of adding a second one. Scope values (search, label, box, account) are shell-quoted in suggestions. Plain-value lists nested in a container (`{items: [...], total_count}`) get counts and paging hints. `setup hooks --help` and `setup scope --help` show every flag's default. HEY's error line is cleaned further: runtime exceptions (`TypeError`, Go panics) fall back to a plain message for the error kind, network codes (`ECONNRESET`, `ETIMEDOUT`, `ENOTFOUND`, ...) are reworded, and library prefixes and raw URLs are removed.
- `--quiet` now means hey-axi drops HEY's summary, notice, breadcrumbs and meta, but keeps the data, count and hey-axi's hints. It is no longer passed to HEY.
- **`watch` speaks TOON (principle 1):** each event is printed as a TOON block followed by a blank line. **Breaking:** scripts that parse `hey-axi watch` as NDJSON need `--json`.
- **No runtime discovery:** unknown commands are rejected from the manifest snapshot alone, without running `hey commands`.
- `set-aside`, `set-aside group` and `skill` are runnable (154 runnable command paths).
- The manifest records every flag default and flag type.
- The agent skill and the home view suggest `npx -y hey-axi …` (principle 7: skill examples must run without a global install).
- Regenerated `docs/benchmarks.md` and `skills/hey-axi/references/commands.md`.

## 0.2.0

- Home view, `--version` fast path, minimal default fields, truncation, session-start hooks (Claude Code, Codex, OpenCode), unknown flags rejected up front, the agent skill, and npm packaging (MIT).

## Earlier

- Data-driven routing from `hey commands --json`, global flags anywhere, raw output selectors, the send gate (compose/reply staged as drafts), streaming `watch`, and HEY error parsing.
