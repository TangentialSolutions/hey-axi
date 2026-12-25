// HEY CLI v1.14.0 & v1.15.0 coverage (manifest pinned to v1.15.0, commit 6d9749d):
// - removed --cookie sign-in (#641)
// - restore (#186)
// - named & app profiles (-P/--profile, profile subcommands, app-profile send gate) (#644-#655)
// - thread list system views (sent, spam, trash, everything) (#161)
// - Accounts & Settings commands (#712) + setup grok (#344)
// - message delete preview-only (--dry-run) unless --allow-destructive (#727)
// - screener approve/deny by clearance ID or email (#666/#674)
// Every test uses the fake HEY executable and never touches a real mailbox.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { makeFakeHey, runAxi } from "./helpers.js";
import { loadBundledManifest, resolveCommand, coverageLabel } from "../src/router.js";
import { checkPolicy, destructiveStaging, userOnly } from "../src/policy.js";

const manifest = loadBundledManifest();
const noOptIn = {
  HEY_AXI_ALLOW_SEND: "",
  HEY_AXI_ALLOW_SECRETS: "",
  HEY_AXI_ALLOW_DESTRUCTIVE: "",
};

const DRAFT_OK = JSON.stringify({
  ok: true,
  data: { id: 901, subject: "Check-in", app_url: "https://app.hey.com/drafts/901" },
  summary: "Draft saved",
  breadcrumbs: [{ action: "send", command: "hey draft send 901", description: "Send draft" }],
});

const SENT_OK = JSON.stringify({
  ok: true,
  data: { sent: true, message_id: 902, topic_id: 450 },
  summary: "Message sent",
});

const MSG_DELETE_PREVIEW = JSON.stringify({
  ok: true,
  data: { dry_run: true, count: 1, messages: [{ id: 67890, topic_id: 12345, from: "jane@example.com" }] },
  summary: "Preview: 1 message would be deleted",
  breadcrumbs: [{ action: "read", command: "hey thread read 12345", description: "Read thread" }],
});

const MSG_DELETE_DONE = JSON.stringify({
  ok: true,
  data: { deleted: 1, ids: [67890] },
  summary: "Deleted 1 message",
});

test("manifest pins HEY CLI v1.15.0 and keeps unreleased main forward flags out", () => {
  assert.equal(manifest.hey_version, "1.15.0");
  assert.equal(manifest.hey_commit, "6d9749d677318e27271d32629d79841d07befd2c");
  assert.equal(coverageLabel(manifest), "v1.15.0");
  const forward = resolveCommand(manifest.commands, ["forward"]);
  assert.equal(forward.error, undefined);
  const forwardFlags = new Set((forward.node.flags || []).map((f) => f.name));
  assert.equal(forwardFlags.has("draft"), false, "unreleased #745 forward --draft stays out of 0.3.6");
  assert.equal(forwardFlags.has("no-attachments"), false, "unreleased #745 forward --no-attachments stays out of 0.3.6");
});

test("dropped --cookie sign-in is absent from policy, help, docs, skill and rejected before HEY runs", async () => {
  const fake = await makeFakeHey({ stdout: '{"ok":true,"data":{}}' });
  for (const args of [
    ["auth", "login", "--cookie", "abc"],
    ["login", "--cookie", "abc"],
    ["auth", "login", "--cookie=abc"],
  ]) {
    const res = await runAxi(args, { fake, env: noOptIn });
    assert.equal(res.code, 2, args.join(" "));
    assert.match(res.stdout, /unknown flag --cookie/, args.join(" "));
  }
  for (const args of [["auth", "login", "--help"], ["login", "--help"]]) {
    const help = await runAxi(args, { fake, env: noOptIn });
    assert.equal(help.code, 0, args.join(" "));
    assert.doesNotMatch(help.stdout, /--cookie/, args.join(" "));
  }
  assert.deepEqual(await fake.calls(), []);
  await fake.cleanup();

  // Docs and skill files carry no --cookie references.
  for (const rel of ["../README.md", "../skills/hey-axi/SKILL.md", "../skills/hey-axi/references/commands.md"]) {
    const text = readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
    assert.doesNotMatch(text, /--cookie/, rel);
  }
});

test("sending from an app profile still requires --allow-send (blocked/staged without it, allowed with it)", async () => {
  const fakeDraft = await makeFakeHey({ stdout: DRAFT_OK });
  // compose and reply with -P / --profile / --base-url / HEY_PROFILE are staged as drafts without --allow-send.
  const stagedCases = [
    { args: ["-P", "app", "compose", "--to", "a@example.com", "--subject", "Hi", "-m", "Hello"], env: noOptIn, expect: "-P app compose --to a@example.com --subject Hi -m Hello --draft --json" },
    { args: ["--profile", "app", "compose", "--to", "a@example.com", "--subject", "Hi", "-m", "Hello"], env: noOptIn, expect: "--profile app compose --to a@example.com --subject Hi -m Hello --draft --json" },
    { args: ["--profile", "app", "--base-url", "https://app.hey.com", "reply", "450", "-m", "Thanks"], env: noOptIn, expect: "--profile app --base-url https://app.hey.com reply 450 -m Thanks --draft --json" },
    { args: ["reply", "450", "-m", "Thanks"], env: { ...noOptIn, HEY_PROFILE: "app" }, expect: "reply 450 -m Thanks --draft --json" },
  ];
  for (const c of stagedCases) {
    const res = await runAxi(c.args, { fake: fakeDraft, env: c.env });
    assert.equal(res.code, 0, res.stdout);
    assert.match(res.stdout, /sent: false\nsaved_as: draft\naxi_notice:/, c.args.join(" "));
    assert.match(res.stderr, /Saved as a DRAFT/, c.args.join(" "));
  }
  assert.deepEqual(await fakeDraft.calls(), stagedCases.map((c) => c.expect));
  await fakeDraft.cleanup();

  // forward, draft send, and bulk-reply send with app profile flags are refused without --allow-send (HEY never invoked).
  const fakeBlocked = await makeFakeHey({ stdout: SENT_OK });
  for (const args of [
    ["-P", "app", "forward", "450", "--to", "b@example.com"],
    ["--profile", "app", "--base-url", "https://app.hey.com", "draft", "send", "901"],
    ["--profile=app", "bulk-reply", "send", "450", "451", "-m", "Thanks"],
  ]) {
    const res = await runAxi(args, { fake: fakeBlocked, env: noOptIn });
    assert.equal(res.code, 2, args.join(" "));
    assert.match(res.stdout, /error: send blocked/, args.join(" "));
    // Profile selector is carried into the safe alternative hint.
    assert.match(res.stdout, /--profile app/, args.join(" "));
  }
  assert.deepEqual(await fakeBlocked.calls(), []);
  await fakeBlocked.cleanup();

  // With --allow-send, sends from an app profile execute, stripping --allow-send and preserving profile flags.
  const fakeSend = await makeFakeHey({ stdout: SENT_OK });
  const allowedCases = [
    { args: ["-P", "app", "compose", "--to", "a@example.com", "--subject", "Hi", "-m", "Hello", "--allow-send"], expect: "-P app compose --to a@example.com --subject Hi -m Hello --json" },
    { args: ["--profile", "app", "--base-url", "https://app.hey.com", "draft", "send", "901", "--allow-send"], expect: "--profile app --base-url https://app.hey.com draft send 901 --json" },
    { args: ["-P", "app", "forward", "450", "--to", "b@example.com", "--allow-send"], expect: "-P app forward 450 --to b@example.com --json" },
  ];
  for (const c of allowedCases) {
    const res = await runAxi(c.args, { fake: fakeSend, env: noOptIn });
    assert.equal(res.code, 0, res.stdout);
    assert.match(res.stdout, /sent: true/, c.args.join(" "));
  }
  assert.deepEqual(await fakeSend.calls(), allowedCases.map((c) => c.expect));
  await fakeSend.cleanup();
});

test("message delete is preview-only (--dry-run) without --allow-destructive, and executes only with it", async () => {
  // Policy check: staged as --dry-run without opt-in, no staging when --dry-run or --allow-destructive is present.
  assert.equal(checkPolicy("message delete", new Set(), {}, { stdin: true, stdout: true }), null);
  assert.equal(destructiveStaging("message delete", new Set(), {})?.flag, "--dry-run");
  assert.equal(destructiveStaging("message delete", new Set(["--dry-run"]), {}), null);
  assert.equal(destructiveStaging("message delete", new Set(["--allow-destructive"]), {}), null);
  assert.equal(destructiveStaging("message delete", new Set(), { HEY_AXI_ALLOW_DESTRUCTIVE: "1" }), null);

  // Without --allow-destructive: hey-axi adds --dry-run, emits deleted: false / dry_run: true / axi_notice, and keeps HEY's hint.
  const fakePreview = await makeFakeHey({ stdout: MSG_DELETE_PREVIEW });
  const preview1 = await runAxi(["message", "delete", "67890"], { fake: fakePreview, env: noOptIn });
  assert.equal(preview1.code, 0, preview1.stdout);
  assert.match(preview1.stdout, /deleted: false\ndry_run: true\naxi_notice: Preview only \(--dry-run\)\. Nothing was deleted\./);
  assert.match(preview1.stdout, /hey-axi thread read 12345/);
  assert.match(preview1.stderr, /Preview only \(--dry-run\)\. Nothing was deleted/);

  const preview2 = await runAxi(["message", "delete", "--thread", "12345", "--from", "jane@example.com", "--json"], { fake: fakePreview, env: noOptIn });
  assert.equal(preview2.code, 0, preview2.stdout);
  const parsed = JSON.parse(preview2.stdout);
  assert.equal(parsed.deleted, false);
  assert.equal(parsed.dry_run, true);
  assert.match(parsed.axi_notice, /--allow-destructive/);

  // Explicit --dry-run runs cleanly without duplicating --dry-run or adding axi_notice.
  const explicitDry = await runAxi(["message", "delete", "67890", "--dry-run"], { fake: fakePreview, env: noOptIn });
  assert.equal(explicitDry.code, 0, explicitDry.stdout);
  assert.doesNotMatch(explicitDry.stdout, /axi_notice:/);

  assert.deepEqual(await fakePreview.calls(), [
    "message delete 67890 --dry-run --json",
    "message delete --thread 12345 --from jane@example.com --dry-run --json",
    "message delete 67890 --dry-run --json",
  ]);
  await fakePreview.cleanup();

  // With --allow-destructive or HEY_AXI_ALLOW_DESTRUCTIVE=1: executes real deletion without --dry-run and strips --allow-destructive.
  const fakeDelete = await makeFakeHey({ stdout: MSG_DELETE_DONE });
  const delFlag = await runAxi(["message", "delete", "67890", "--allow-destructive"], { fake: fakeDelete, env: noOptIn });
  assert.equal(delFlag.code, 0, delFlag.stdout);
  assert.match(delFlag.stdout, /Deleted 1 message/);
  assert.doesNotMatch(delFlag.stdout, /axi_notice:/);

  const delEnv = await runAxi(["message", "delete", "--thread", "12345", "--from", "jane@example.com"], { fake: fakeDelete, env: { ...noOptIn, HEY_AXI_ALLOW_DESTRUCTIVE: "1" } });
  assert.equal(delEnv.code, 0, delEnv.stdout);
  assert.deepEqual(await fakeDelete.calls(), [
    "message delete 67890 --json",
    "message delete --thread 12345 --from jane@example.com --json",
  ]);
  await fakeDelete.cleanup();

  // --thread without --from (or vice versa) is rejected before HEY runs; --help explains preview-only mode offline.
  const fakeUnused = await makeFakeHey();
  assert.equal((await runAxi(["message", "delete", "--thread", "12345"], { fake: fakeUnused, env: noOptIn })).code, 2);
  assert.equal((await runAxi(["message", "delete", "--from", "jane@example.com"], { fake: fakeUnused, env: noOptIn })).code, 2);
  const help = await runAxi(["message", "delete", "--help"], { fake: fakeUnused, env: noOptIn });
  assert.equal(help.code, 0);
  assert.match(help.stdout, /--allow-destructive {2}really delete \(default false: previewed with --dry-run, nothing is deleted\)/);
  assert.match(help.stdout, /without --allow-destructive \(or HEY_AXI_ALLOW_DESTRUCTIVE=1\) hey-axi adds --dry-run/);
  assert.deepEqual(await fakeUnused.calls(), []);
  await fakeUnused.cleanup();
});

test("restore forwards thread IDs intact, keeps HEY hints, and rejects missing IDs", async () => {
  const fake = await makeFakeHey({
    stdout: JSON.stringify({
      ok: true,
      data: { restored: [12345, 67890] },
      summary: "Restored 2 threads",
      breadcrumbs: [{ action: "read", command: "hey thread read 12345", description: "Read restored thread" }],
    }),
  });
  const ok = await runAxi(["restore", "12345", "67890"], { fake, env: noOptIn });
  assert.equal(ok.code, 0, ok.stdout);
  assert.match(ok.stdout, /Restored 2 threads/);
  assert.match(ok.stdout, /hey-axi thread read 12345/);

  const missing = await runAxi(["restore"], { fake, env: noOptIn });
  assert.equal(missing.code, 2);
  assert.match(missing.stdout, /missing argument <thread-id>/);
  assert.deepEqual(await fake.calls(), ["restore 12345 67890 --json"]);
  await fake.cleanup();
});

test("profile commands and global -P / --profile flags work, and profile create needs --interactive", async () => {
  const tty = { stdin: true, stdout: true };
  assert.match(userOnly("profile create", new Set(), tty).error, /needs the user/);
  assert.equal(userOnly("profile create", new Set(["--interactive"]), tty), null);

  const fake = await makeFakeHey({
    stdout: JSON.stringify({
      ok: true,
      data: [{ name: "personal", default: true, base_url: "https://app.hey.com" }],
      summary: "1 profile",
      breadcrumbs: [{ action: "show", command: "hey profile show personal", description: "Show profile" }],
    }),
  });
  for (const args of [
    ["profile", "list"],
    ["profile", "show"],
    ["profile", "show", "personal"],
    ["profile", "set-default", "personal"],
    ["profile", "delete", "old"],
    ["-P", "personal", "box", "list"],
    ["-Ppersonal", "box", "list"],
    ["--profile", "personal", "box", "list"],
    ["--profile=personal", "box", "list"],
  ]) {
    const res = await runAxi(args, { fake, env: noOptIn });
    assert.equal(res.code, 0, args.join(" ") + ": " + res.stdout);
  }
  // -P is carried into next-command hints as --profile.
  const carried = await runAxi(["-P", "work", "box", "list"], { fake, env: noOptIn });
  assert.match(carried.stdout, /--profile work/);

  // profile create without --interactive is refused before HEY runs.
  const blocked = await runAxi(["profile", "create", "staging", "--base-url", "https://staging.example.com"], { fake, env: noOptIn });
  assert.equal(blocked.code, 2);
  assert.match(blocked.stdout, /error: needs the user/);
  assert.match(blocked.stdout, /hey-axi profile create <name> --interactive/);
  await fake.cleanup();
});

test("thread list validates --in system views and shapes topic_id first", async () => {
  const fake = await makeFakeHey({
    stdout: JSON.stringify({
      ok: true,
      data: [{ id: 1, topic_id: 555, subject: "Receipt", creator: { name: "Shop" }, updated_at: "2026-12-20T10:00:00Z", extra_field: "drop" }],
      summary: "1 thread in Trash",
      breadcrumbs: [{ action: "restore", command: "hey restore 555", description: "Restore thread" }],
    }),
  });
  for (const view of ["sent", "spam", "trash", "everything"]) {
    const res = await runAxi(["thread", "list", "--in", view, "--limit", "5"], { fake, env: noOptIn });
    assert.equal(res.code, 0, view + ": " + res.stdout);
    assert.match(res.stdout, /topic_id/);
    assert.match(res.stdout, /555/);
    assert.match(res.stdout, /hey-axi restore 555/);
  }
  // Missing or invalid --in fails before HEY runs.
  assert.equal((await runAxi(["thread", "list"], { fake, env: noOptIn })).code, 2);
  const bad = await runAxi(["thread", "list", "--in", "imbox"], { fake, env: noOptIn });
  assert.equal(bad.code, 2);
  assert.match(bad.stdout, /--in takes one of sent, spam, trash, everything/);
  assert.equal((await fake.calls()).length, 4);
  await fake.cleanup();
});

test("Accounts & Settings commands, screener email args, and setup grok route and validate cleanly", async () => {
  const fake = await makeFakeHey({ stdout: '{"ok":true,"data":{"updated":true},"summary":"OK"}' });
  const validLines = [
    ["account", "settings"],
    ["account", "name", "Jane Doe"],
    ["account", "name-tag", "Founder"],
    ["account", "name-tag", "--off"],
    ["account", "senders", "default", "jane@example.com"],
    ["account", "senders", "default", "--last-used"],
    ["account", "time-format", "24h"],
    ["account", "time-zone", "auto"],
    ["account", "undo-send", "on"],
    ["account", "week-start", "monday"],
    ["account", "autoresponder"],
    ["account", "autoresponder", "on", "--message", "Out of office", "--audience", "screened_only"],
    ["account", "autoresponders"],
    ["contact", "group", "list"],
    ["contact", "group", "show", "42"],
    ["contact", "group", "create", "VIP", "--contact", "a@example.com"],
    ["contact", "group", "update", "42", "--name", "Team"],
    ["contact", "group", "delete", "42"],
    ["notifications", "list"],
    ["notifications", "imbox", "on"],
    ["notifications", "off", "sgid-123"],
    ["recycling", "list"],
    ["recycling", "set", "feed", "30d"],
    ["recycling", "stop", "feed"],
    ["redelivery", "list"],
    ["redelivery", "stop", "99"],
    ["share", "list"],
    ["setup", "grok"],
    ["screener", "approve", "jane@example.com"],
    ["screener", "deny", "spammer@example.com", "--spam"],
  ];
  for (const args of validLines) {
    const res = await runAxi(args, { fake, env: noOptIn });
    assert.equal(res.code, 0, args.join(" ") + ": " + res.stdout);
  }
  // Missing required arg or bad --audience fails before HEY runs.
  assert.equal((await runAxi(["account", "name-tag"], { fake, env: noOptIn })).code, 2);
  assert.equal((await runAxi(["account", "senders", "default"], { fake, env: noOptIn })).code, 2);
  const badAudience = await runAxi(["account", "autoresponder", "on", "--audience", "everyone"], { fake, env: noOptIn });
  assert.equal(badAudience.code, 2);
  assert.match(badAudience.stdout, /--audience takes one of screened_only, screened_and_new_contacts/);
  assert.equal((await fake.calls()).length, validLines.length);
  await fake.cleanup();
});
