// Read-only hey-axi app tools / app call (HEY CLI v1.15.0's hidden, experimental hey app).
// Every test runs a fake hey that records its argv and HEY_EXPERIMENTAL, and points
// HEY_LOCAL_SOCKET at a path that does not exist, so nothing touches a real HEY app or mailbox.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { makeFakeHeyScript, runAxi } from "./helpers.js";
import { withExperimentalApp } from "../src/app.js";

const TOOLS = JSON.stringify({
  ok: true,
  data: [
    { name: "box.list", description: "List the boxes", effect: "read", input_schema: { type: "object", properties: {} } },
    { name: "thread.read", description: "Read a thread", effect: "read", input_schema: { type: "object", properties: { thread: { type: "integer" } } } },
    { name: "thread.trash", description: "Move a thread to Trash", effect: "reversible" },
    { name: "message.send", description: "Send a message", effect: "reaches_people" },
    { name: "mystery.tool", description: "No effect given" },
  ],
  summary: "The HEY app offers 5 tools",
  meta: { endpoint: "app" },
});

const ANSWER = JSON.stringify({ ok: true, data: { boxes: [{ id: 1, name: "Imbox" }] }, summary: "The HEY app ran box.list", meta: { endpoint: "app" } });

const DOOR_SHUT = JSON.stringify({
  ok: false,
  error: "The HEY app isn't letting agents in: nothing answers at /tmp/none.sock",
  code: "network",
  hint: "Open HEY on this computer, and turn on \"Let Agents Use HEY\" in its Settings (General)",
  meta: { endpoint: "app" },
});

const SIGNED_OUT = JSON.stringify({ ok: false, error: "The HEY app refused box.list: signed_out", code: "auth", hint: "Sign in to HEY in the app", meta: { endpoint: "app" } });

const UNKNOWN = JSON.stringify({ ok: false, error: "unknown command \"app\" for \"hey\"\n\nDid you mean this?\n\tmcp\n", code: "usage", hint: "Run 'hey --help' for usage information" });

const q = (text) => "'" + text.replace(/'/g, "'\\''") + "'";

// A fake hey: logs argv and HEY_EXPERIMENTAL, answers app tools / app call separately.
async function fakeApp({ tools = TOOLS, toolsExit = 0, call = ANSWER, callExit = 0 } = {}) {
  const fake = await makeFakeHeyScript(`printf 'env:%s\\n' "$HEY_EXPERIMENTAL" >> "$0.env"
if [ "$1" = "app" ] && [ "$2" = "tools" ]; then printf '%s\\n' ${q(tools)}; exit ${toolsExit}; fi
if [ "$1" = "app" ] && [ "$2" = "call" ]; then printf '%s\\n' ${q(call)}; exit ${callExit}; fi
printf '%s\\n' '{"ok":true,"data":[]}'
`);
  fake.envLog = async () => {
    try {
      return (await readFile(`${fake.bin}.env`, "utf8")).split("\n").filter(Boolean).map((line) => line.slice(4));
    } catch {
      return [];
    }
  };
  return fake;
}

const isolated = { HEY_LOCAL_SOCKET: "/nonexistent/hey-axi-test/agent.sock", XDG_RUNTIME_DIR: "/nonexistent/hey-axi-test", HEY_EXPERIMENTAL: "" };

test("withExperimentalApp adds app to HEY_EXPERIMENTAL's comma-separated list", () => {
  assert.equal(withExperimentalApp(undefined), "app");
  assert.equal(withExperimentalApp(""), "app");
  assert.equal(withExperimentalApp("foo"), "foo,app");
  assert.equal(withExperimentalApp("foo,bar"), "foo,bar,app");
  assert.equal(withExperimentalApp("app"), "app");
  assert.equal(withExperimentalApp("foo, app"), "foo, app");
  assert.equal(withExperimentalApp("apple"), "apple,app");
});

test("app tools lists tools in TOON with count, name, effect and description, and passes HEY_EXPERIMENTAL=app", async () => {
  const fake = await fakeApp();
  const res = await runAxi(["app", "tools"], { fake, env: isolated });
  assert.equal(res.code, 0, res.stdout);
  assert.match(res.stdout, /summary: The HEY app offers 5 tools/);
  assert.match(res.stdout, /count: 5 total/);
  for (const word of ["box.list", "thread.trash", "message.send", "reversible", "reaches_people", "Move a thread to Trash"]) assert.ok(res.stdout.includes(word), word + "\n" + res.stdout);
  assert.doesNotMatch(res.stdout, /input_schema:/);
  assert.match(res.stdout, /hey-axi app call <tool>/);
  assert.deepEqual(await fake.calls(), ["app tools --json"]);
  assert.deepEqual(await fake.envLog(), ["app"]);
  await fake.cleanup();
});

test("app tools --json, --fields and --full", async () => {
  const fake = await fakeApp();
  const json = await runAxi(["app", "tools", "--json"], { fake, env: isolated });
  assert.equal(json.code, 0, json.stdout);
  const parsed = JSON.parse(json.stdout);
  assert.equal(parsed.count, "5 total");
  assert.deepEqual(parsed.data.map((tool) => tool.name), ["box.list", "thread.read", "thread.trash", "message.send", "mystery.tool"]);
  assert.equal(parsed.data[2].effect, "reversible");

  const fields = await runAxi(["--json", "app", "tools", "--fields", "name,effect,input_schema"], { fake, env: isolated });
  assert.equal(fields.code, 0, fields.stdout);
  assert.deepEqual(JSON.parse(fields.stdout).data[1].input_schema, { type: "object", properties: { thread: { type: "integer" } } });

  const full = await runAxi(["app", "tools", "--full"], { fake, env: isolated });
  assert.equal(full.code, 0, full.stdout);
  assert.match(full.stdout, /input_schema/);
  await fake.cleanup();
});

test("an existing HEY_EXPERIMENTAL is kept and app appended", async () => {
  const fake = await fakeApp();
  await runAxi(["app", "tools"], { fake, env: { ...isolated, HEY_EXPERIMENTAL: "foo" } });
  await runAxi(["app", "tools"], { fake, env: { ...isolated, HEY_EXPERIMENTAL: "foo,app" } });
  assert.deepEqual(await fake.envLog(), ["foo,app", "foo,app"]);
  // Other commands don't get the experimental flag from hey-axi.
  await runAxi(["box", "list"], { fake, env: { ...isolated, HEY_EXPERIMENTAL: "" } });
  assert.equal((await fake.envLog())[2], "");
  await fake.cleanup();
});

test("app call passes a read tool through, with its JSON arguments and --arg pairs", async () => {
  const fake = await fakeApp();
  const res = await runAxi(["app", "call", "thread.read", '{"thread": 42}', "--arg", "full=true"], { fake, env: isolated });
  assert.equal(res.code, 0, res.stdout);
  assert.match(res.stdout, /summary: The HEY app ran box.list/);
  assert.match(res.stdout, /Imbox/);
  assert.deepEqual(await fake.calls(), ["app tools --json", 'app call thread.read {"thread": 42} --arg full=true --json']);
  assert.deepEqual(await fake.envLog(), ["app", "app"]);
  await fake.cleanup();
});

test("app call refuses tools that are not read, unknown tools, and tools with no effect, without calling them", async () => {
  const fake = await fakeApp();
  for (const [tool, effect] of [["thread.trash", "reversible"], ["message.send", "reaches_people"], ["mystery.tool", "not marked as read"]]) {
    const res = await runAxi(["app", "call", tool, "--allow-send"], { fake, env: isolated });
    assert.equal(res.code, 2, tool + ": " + res.stdout);
    assert.match(res.stdout, /kind: usage/);
    assert.ok(res.stdout.includes(tool + " is " + effect), res.stdout);
    assert.match(res.stdout, /nothing was called/);
  }
  const missing = await runAxi(["app", "call", "nope"], { fake, env: isolated });
  assert.equal(missing.code, 2, missing.stdout);
  assert.match(missing.stdout, /does not offer nope now/);
  const calls = await fake.calls();
  assert.equal(calls.length, 4);
  assert.ok(calls.every((call) => call === "app tools --json"), calls.join(" | "));
  await fake.cleanup();
});

test("app call refuses when the tool list is empty (nobody signed in) or unreadable", async () => {
  const empty = await fakeApp({ tools: JSON.stringify({ ok: true, data: [], summary: "The HEY app offers 0 tools" }) });
  const res = await runAxi(["app", "call", "box.list"], { fake: empty, env: isolated });
  assert.equal(res.code, 1, res.stdout);
  assert.match(res.stdout, /kind: auth/);
  assert.match(res.stdout, /nobody is signed in/);
  assert.deepEqual(await empty.calls(), ["app tools --json"]);
  await empty.cleanup();

  const junk = await fakeApp({ tools: "not json" });
  const bad = await runAxi(["app", "call", "box.list"], { fake: junk, env: isolated });
  assert.equal(bad.code, 1, bad.stdout);
  assert.match(bad.stdout, /nothing was called/);
  assert.deepEqual(await junk.calls(), ["app tools --json"]);
  await junk.cleanup();
});

test("door shut (exit 6) and nobody signed in (exit 3) keep HEY's hint and get app-specific next steps", async () => {
  const shut = await fakeApp({ tools: DOOR_SHUT, toolsExit: 6 });
  for (const args of [["app", "tools"], ["app", "call", "box.list"]]) {
    const res = await runAxi(args, { fake: shut, env: isolated });
    assert.equal(res.code, 1, res.stdout);
    assert.match(res.stdout, /kind: network/);
    assert.match(res.stdout, /isn't letting agents in/);
    assert.match(res.stdout, /hint: .*Let Agents Use HEY/);
    assert.doesNotMatch(res.stdout, /network connection/);
  }
  assert.ok((await shut.calls()).every((call) => call === "app tools --json"));
  await shut.cleanup();

  const out = await fakeApp({ call: SIGNED_OUT, callExit: 3 });
  const res = await runAxi(["app", "call", "box.list"], { fake: out, env: isolated });
  assert.equal(res.code, 1, res.stdout);
  assert.match(res.stdout, /kind: auth/);
  assert.match(res.stdout, /signed_out/);
  assert.match(res.stdout, /Sign in to HEY in the app/);
  assert.doesNotMatch(res.stdout, /auth login/);
  await out.cleanup();
});

test("a HEY without hey app (older than v1.15.0) is reported as hey_outdated", async () => {
  const old = await fakeApp({ tools: UNKNOWN, toolsExit: 1 });
  for (const args of [["app", "tools"], ["app", "call", "box.list"]]) {
    const res = await runAxi(args, { fake: old, env: isolated });
    assert.equal(res.code, 1, res.stdout);
    assert.match(res.stdout, /kind: hey_outdated/);
    assert.match(res.stdout, /doesn't have the command `app/);
  }
  await old.cleanup();
});

test("bad usage for app exits 2 before HEY runs", async () => {
  const fake = await fakeApp();
  const cases = [
    [["app"], /incomplete command/],
    [["app", "dance"], /unknown subcommand/],
    [["app", "call"], /missing argument <tool>/],
    [["app", "call", "a", "{}", "extra"], /unexpected argument/],
    [["app", "call", "a", "not-json"], /not a JSON object/],
    [["app", "call", "a", "[1]"], /not a JSON object/],
    [["app", "call", "a", "--arg", "novalue"], /not name=value/],
    [["app", "call", "a", "--arg", "x=1", "--arg", "x=2"], /given twice/],
    [["app", "call", "a", "--arg"], /missing value for --arg/],
    [["app", "tools", "extra"], /unexpected argument/],
    [["app", "tools", "--arg", "x=1"], /unknown flag --arg/],
    [["app", "tools", "--bogus"], /unknown flag --bogus/],
  ];
  for (const [args, pattern] of cases) {
    const res = await runAxi(args, { fake, env: isolated });
    assert.equal(res.code, 2, args.join(" ") + ": " + res.stdout);
    assert.match(res.stdout, pattern, args.join(" "));
  }
  assert.deepEqual(await fake.calls(), []);
  await fake.cleanup();
});

test("app help works for the group and both subcommands without running HEY", async () => {
  const fake = await fakeApp();
  const group = await runAxi(["app", "--help"], { fake, env: isolated });
  assert.equal(group.code, 0, group.stdout);
  assert.match(group.stdout, /app tools/);
  assert.match(group.stdout, /app call/);
  assert.match(group.stdout, /Read-only/);
  const tools = await runAxi(["app", "tools", "--help"], { fake, env: isolated });
  assert.equal(tools.code, 0, tools.stdout);
  assert.match(tools.stdout, /usage: hey-axi app tools/);
  const call = await runAxi(["--help", "app", "call"], { fake, env: isolated });
  assert.equal(call.code, 0, call.stdout);
  assert.match(call.stdout, /usage: hey-axi app call <tool> \[arguments-json\]/);
  assert.match(call.stdout, /--arg/);
  assert.deepEqual(await fake.calls(), []);
  await fake.cleanup();
});
