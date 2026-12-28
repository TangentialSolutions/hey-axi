// `hey-axi app tools` and `hey-axi app call`: read-only access to the HEY app on this
// computer, through HEY CLI v1.15.0's hidden `hey app` command.
//
// HEY registers `hey app` only when HEY_EXPERIMENTAL lists "app" (a comma-separated list),
// and leaves it out of `hey commands --json`, so it is not in src/manifest.json (the drift
// check compares that catalog). hey-axi routes `app` itself and adds "app" to
// HEY_EXPERIMENTAL only for these invocations, so every other command still talks to HEY's
// server as before.
//
// Read-only: `hey app call` lists the app's tools first and refuses any tool whose effect
// is not "read". hey-axi does the same check itself before it runs `hey app call`, and
// refuses (exit 2) unless the tool is listed with effect "read", so a write never reaches
// the app even if a later HEY loosens its own check. There is no opt-in that lifts this.

import { translateFailure } from "./errors.js";
import { GLOBAL_BOOLEAN_FLAGS, GLOBAL_SHORTHANDS, GLOBAL_VALUE_FLAGS, AXI_BOOLEAN_FLAGS, AXI_VALUE_FLAGS, RAW_OUTPUT_FLAGS, flagValue, hasAny, scanArgs, stripAxiFlags, valueFlagSet } from "./args.js";
import { FieldError, shapeEnvelope } from "./shape.js";
import { coverageLabel } from "./router.js";
import { shellWord } from "./text.js";

const EXPERIMENTAL = "HEY_EXPERIMENTAL";

// HEY_EXPERIMENTAL with "app" added: kept as is when "app" is already listed.
export function withExperimentalApp(value) {
  const current = typeof value === "string" ? value : "";
  if (current.split(",").some((feature) => feature.trim() === "app")) return current;
  return current.trim() ? `${current},app` : "app";
}

export function appEnv(env) {
  return { ...env, [EXPERIMENTAL]: withExperimentalApp(env[EXPERIMENTAL]) };
}

const NODES = {
  app: {
    path: "app",
    short: "Talk to the HEY app on this computer directly (read-only)",
    subcommands: [
      { path: "app tools", name: "tools", short: "List what the HEY app offers" },
      { path: "app call", name: "call", short: "Run one of the HEY app's read tools" },
    ],
  },
  "app tools": {
    path: "app tools",
    short: "List what the HEY app offers",
    synopsis: ["hey app tools [flags]"],
    flags: [],
  },
  "app call": {
    path: "app call",
    short: "Run one of the HEY app's read tools",
    synopsis: ["hey app call <tool> [arguments-json] [flags]"],
    flags: [{ name: "arg", value: true, type: "stringArray", desc: "An argument as name=value (repeatable)", default: "[]" }],
  },
};

const HELP = {
  app: [
    "hey-axi app — Talk to the HEY app on this computer directly (read-only)",
    "usage: hey-axi app <subcommand> [args] [flags]",
    "",
    "subcommands:",
    "  app tools — List what the HEY app offers",
    "  app call — Run one of the HEY app's read tools",
    "",
    "HEY CLI v1.15.0+ hides `hey app` behind HEY_EXPERIMENTAL=app; hey-axi sets that for these",
    "commands itself (adding \"app\" to any HEY_EXPERIMENTAL already set). The HEY app answers only",
    "while it is open and \"Let Agents Use HEY\" is on in its Settings.",
    "Read-only: hey-axi runs only tools that `app tools` lists with effect \"read\", and refuses",
    "anything else (exit 2) before it is called. There is no opt-in that lifts this.",
    "",
    "Run `hey-axi app <subcommand> --help` for one subcommand's arguments, flags and examples",
  ],
  "app tools": [
    "hey-axi app tools — List what the HEY app offers",
    "usage: hey-axi app tools [flags]",
    "",
    "Lists the tools the HEY app on this computer offers agents now, each with its effect",
    "(read, reversible or reaches_people). Only tools with effect \"read\" can be run with",
    "`hey-axi app call`. Needs HEY CLI v1.15.0 or newer.",
    "",
    "default fields: name, effect, description  (--fields a,b,c to choose, --fields all for every field including input_schema, --full for HEY's untouched result)",
    "",
    "examples:",
    "  hey-axi app tools",
    "  hey-axi app tools --fields name,effect,input_schema",
    "  hey-axi app tools --json",
  ],
  "app call": [
    "hey-axi app call — Run one of the HEY app's read tools",
    "usage: hey-axi app call <tool> [arguments-json] [flags]",
    "",
    "arguments:",
    "  <tool>  required",
    "  [arguments-json]  optional",
    "",
    "flags:",
    "  --arg stringArray  An argument as name=value (repeatable) (default: none)",
    "",
    "Runs a tool that `hey-axi app tools` lists with effect \"read\". Arguments are a JSON object,",
    "--arg name=value pairs, or both; the pairs win over the object. A value is read as JSON where",
    "it is JSON, so --arg sender=42 passes the number 42.",
    "Read-only: hey-axi lists the app's tools first and refuses (exit 2) any tool whose effect is",
    "not \"read\", or that the app does not list, without calling it. There is no opt-in that lifts this.",
    "Needs HEY CLI v1.15.0 or newer.",
    "",
    "examples:",
    "  hey-axi app call <tool>",
    "  hey-axi app call <tool> '{\"sender\": 42}'",
    "  hey-axi app call <tool> --arg sender=42",
  ],
};

const GLOBAL_HELP = [
  "--account <id|all>  linked account (default: HEY's default account)",
  "-P, --profile <name>  named profile (default: HEY's default profile)",
  "--base-url <url>  HEY server (default: HEY's configured server)",
  "--json  the same shaped result as compact JSON (default false: TOON)",
  "--quiet  drop HEY's summary/notice/breadcrumbs/meta, keep data, count and hints (default false)",
  "--fields <a,b|all>  columns to show (default: the default fields)",
  "--full  HEY's complete, untruncated result (default false)",
  "--ids-only, --count, --markdown, --html, --styled, --jq <expr>  HEY's own output format, printed as-is (default: none)",
  "--stats, --verbose  request stats / debug logging on stderr (default false)",
];

function helpText(path) {
  return [...HELP[path], "", "global flags (allowed on every command):", ...GLOBAL_HELP.map((line) => `  ${line}`)].join("\n");
}

// The value flags `app` accepts: HEY's globals, hey-axi's --fields, and --arg on `app call`.
function appValueFlags(manifest) {
  const names = valueFlagSet(manifest.commands);
  names.add("--arg");
  return names;
}

function allowedFlags(path) {
  const allowed = new Set([
    ...[...GLOBAL_VALUE_FLAGS, ...GLOBAL_BOOLEAN_FLAGS, ...AXI_BOOLEAN_FLAGS, ...AXI_VALUE_FLAGS].map((name) => `--${name}`),
    ...GLOBAL_SHORTHANDS,
  ]);
  if (path === "app call") allowed.add("--arg");
  return allowed;
}

const flagName = (flag) => (flag.startsWith("--") ? flag : flag.slice(0, 2));

function usageError(fail, path, error, help) {
  fail({ ok: false, command: path, kind: "usage", error, help }, 2);
}

// Tools as `hey app tools --json` lists them: [{ name, description?, effect?, input_schema? }].
function toolsFrom(stdout) {
  const parsed = JSON.parse(stdout);
  const data = parsed && typeof parsed === "object" && "data" in parsed ? parsed.data : parsed;
  if (!Array.isArray(data)) throw new Error("not a list");
  return { parsed, tools: data };
}

export async function handleApp(args, first, deps) {
  const { runHey, runHeyRaw, fail, output, writeWarnings, heyEnv, manifest } = deps;
  const scan = scanArgs(args, appValueFlags(manifest));
  const words = scan.words;
  const { flags } = scan;
  const wantsHelp = flags.has("--help") || flags.has("-h");
  const sub = words[1];

  if (sub === undefined) {
    if (wantsHelp) {
      process.stdout.write(`${helpText("app")}\n`);
      process.exit(0);
    }
    fail({ ok: false, error: "incomplete command", command: "app", subcommands: ["call", "tools"], help: ["Run `hey-axi app tools` to list what the HEY app offers", "Run `hey-axi app --help`"] }, 2);
  }
  if (sub !== "tools" && sub !== "call") {
    fail({ ok: false, error: "unknown subcommand", command: "app", word: sub, subcommands: ["call", "tools"], help: ["Run `hey-axi app --help`"] }, 2);
  }
  const path = `app ${sub}`;
  const node = NODES[path];

  const unknown = [...flags].map(flagName).filter((flag) => !allowedFlags(path).has(flag));
  if (unknown.length) {
    usageError(fail, path, `unknown flag ${[...new Set(unknown)].join(", ")} for \`${path}\``, [
      node.flags.length ? `valid flags for \`${path}\`: ${node.flags.map((flag) => `--${flag.name}`).join(", ")}` : `\`${path}\` takes no flags of its own`,
      "Run `hey-axi " + path + " --help`",
    ]);
  }
  if (wantsHelp) {
    process.stdout.write(`${helpText(path)}\n`);
    process.exit(0);
  }
  if (scan.missing.length) usageError(fail, path, `missing value for ${scan.missing.join(", ")} (use ${scan.missing[0]}=<value> if the value starts with "-")`, [`usage: hey-axi ${node.synopsis[0].slice(4)}`]);

  const positionals = words.slice(2);
  if (sub === "tools" && positionals.length) {
    usageError(fail, path, `unexpected argument${positionals.length > 1 ? "s" : ""} ${positionals.map((word) => `"${word}"`).join(" ")} for \`app tools\` (takes no arguments)`, ["usage: hey-axi app tools [flags]"]);
  }
  if (sub === "call") {
    if (!positionals.length) usageError(fail, path, "missing argument <tool> for `app call`", ["usage: hey-axi app call <tool> [arguments-json] [flags]", "example: hey-axi app call <tool> --arg sender=42"]);
    if (positionals.length > 2) {
      usageError(fail, path, `unexpected argument${positionals.length > 3 ? "s" : ""} ${positionals.slice(2).map((word) => `"${word}"`).join(" ")} for \`app call\` (takes at most 2: <tool> [arguments-json])`, ["quote text that contains spaces, e.g. \"two words\"", "usage: hey-axi app call <tool> [arguments-json] [flags]"]);
    }
    if (positionals.length === 2) {
      let object;
      try {
        object = JSON.parse(positionals[1]);
      } catch {
        object = undefined;
      }
      if (!object || typeof object !== "object" || Array.isArray(object)) {
        usageError(fail, path, "the arguments are not a JSON object", [`Pass an object, like '{"sender": 42}', or --arg sender=42`, "usage: hey-axi app call <tool> [arguments-json] [flags]"]);
      }
    }
    const seen = new Set();
    for (const [name, value] of scan.values) {
      if (name !== "--arg") continue;
      const eq = value.indexOf("=");
      if (eq <= 0) usageError(fail, path, `--arg ${value} is not name=value`, ["Pass --arg name=value, e.g. --arg sender=42"]);
      const key = value.slice(0, eq);
      if (seen.has(key)) usageError(fail, path, `--arg ${key} is given twice`, ["Pass each --arg name once"]);
      seen.add(key);
    }
  }

  const json = flags.has("--json");
  const quiet = flags.has("--quiet");
  const full = flags.has("--full");
  const raw = hasAny(flags, RAW_OUTPUT_FLAGS);
  const heyArgs = stripAxiFlags(args);
  const command = heyArgs.filter((arg) => arg !== "--json" && arg !== "--quiet");
  const fieldsArg = flagValue(args, "fields");
  const fields = fieldsArg === undefined ? null : fieldsArg.trim() === "all" ? "all" : fieldsArg.split(",").map((name) => name.trim()).filter(Boolean);
  const commandLine = ["hey-axi", ...heyArgs.filter((arg) => arg !== "--json" && arg !== "--quiet")].map(shellWord).join(" ");
  const carry = [];
  for (const [name, short] of [["account"], ["base-url"], ["profile", "P"]]) {
    const value = flagValue(args, name, short);
    if (value !== undefined) carry.push(`--${name}`, shellWord(value));
  }
  const env = appEnv(heyEnv());
  const usageLines = [`usage: hey-axi ${node.synopsis[0].slice(4)}`];

  const print = (value) => {
    if (json) process.stdout.write(`${JSON.stringify(value)}\n`);
    else output(value);
  };

  async function reportFailure(result, failedPath = path) {
    const { failure, exitCode, warnings } = translateFailure(result, { path: failedPath, usage: usageLines, coverage: coverageLabel(manifest) });
    for (const line of warnings) process.stderr.write(`${line}\n`);
    print(failure);
    process.exit(exitCode);
  }

  // Read-only gate for `app call`: ask the app what it offers, and refuse unless the named
  // tool is listed with effect "read". Nothing is called when this refuses.
  if (sub === "call") {
    const tool = positionals[0];
    const listed = await runHey(["app", "tools"], ["--json"], env);
    if (listed.status !== 0 || listed.error) await reportFailure(listed, "app tools");
    let tools;
    try {
      ({ tools } = toolsFrom(listed.stdout));
    } catch {
      fail({ ok: false, kind: "command_error", command: path, error: "couldn't read the HEY app's tool list, so hey-axi can't confirm the tool only reads; nothing was called", help: ["Run `hey-axi app tools` to see what the HEY app offers"] }, 1);
    }
    if (!tools.length) {
      // The door lists nothing while nobody is signed in to the app (HEY's own exit 3 for a call).
      fail({ ok: false, kind: "auth", command: path, error: "The HEY app offers nothing now: nobody is signed in", hint: "Sign in to HEY in the app", help: ["Sign in to HEY in the HEY app on this computer, then run the command again"] }, 1);
    }
    const found = tools.find((entry) => entry && entry.name === tool);
    if (!found) {
      fail({ ok: false, kind: "usage", command: path, error: `the HEY app does not offer ${tool} now; nothing was called`, help: ["Run `hey-axi app tools` to see the tools it offers now"] }, 2);
    }
    const effect = typeof found.effect === "string" ? found.effect : "";
    if (effect !== "read") {
      fail({
        ok: false,
        kind: "usage",
        command: path,
        tool,
        effect: effect || "unknown",
        error: `${tool} is ${effect || "not marked as read"}, and hey-axi app runs only what reads; nothing was called`,
        help: ["Do it in the HEY app itself", "Run `hey-axi app tools` to see which tools only read"],
      }, 2);
    }
  }

  if (raw) {
    const result = await runHeyRaw(heyArgs, env);
    if (result.error || result.status !== 0) await reportFailure({ ...result, stdout: "" });
    writeWarnings(result.stderr);
    if (result.stdout?.length) process.stdout.write(result.stdout);
    process.exit(0);
  }

  const result = await runHey(command, ["--json"], env);
  if (result.status !== 0 || result.error) await reportFailure(result);
  writeWarnings(result.stderr);

  let parsed;
  let plainText = false;
  try {
    parsed = JSON.parse(result.stdout);
  } catch {
    plainText = true;
    const text = String(result.stdout || "").trim();
    parsed = text ? { ok: true, output: text } : { ok: true, result: "done (HEY printed nothing)" };
  }

  let shaped;
  try {
    shaped = full || plainText ? parsed : shapeEnvelope(parsed, { path, fields, commandLine, carry, pageFlags: [], quiet, all: false });
  } catch (error) {
    if (!(error instanceof FieldError)) throw error;
    fail({ ok: false, kind: "usage", error: `unknown field ${error.unknown.join(", ")} for \`${path}\``, help: [`available fields: ${error.available.join(", ")}`, "dotted paths and --fields all also work"] }, 2);
  }

  if (sub === "tools" && !full && !plainText && shaped && typeof shaped === "object") {
    const body = parsed && typeof parsed === "object" && "data" in parsed ? parsed.data : parsed;
    if (Array.isArray(body)) {
      // The app lists every tool it offers now: the list is complete.
      shaped.count = `${body.length} total`;
      const reads = body.filter((tool) => tool && tool.effect === "read").map((tool) => tool.name);
      if (!quiet && body.length) {
        const help = Array.isArray(shaped.help) ? shaped.help : [];
        const next = reads.length
          ? `Run \`hey-axi app call <tool>\` with a tool whose effect is read (${reads.slice(0, 3).join(", ")}${reads.length > 3 ? ", …" : ""}); hey-axi refuses any other tool`
          : "No tool here has effect read, so `hey-axi app call` would refuse every one of them";
        shaped.help = [...help, next];
      }
      if (!quiet && body.some((tool) => tool && tool.input_schema !== undefined) && !fields) {
        shaped.help = [...(shaped.help || []), `Run \`${commandLine} --fields name,effect,input_schema\` to see each tool's arguments`];
      }
    }
  }

  print(shaped);
  process.exit(0);
}
