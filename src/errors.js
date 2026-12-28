// Turn a failed HEY run into hey-axi's error shape (AXI principle 6):
//   - HEY's own error envelope ({ok:false,error,code,hint,meta}) is kept, with hints
//     rewritten to name hey-axi commands
//   - anything else is translated: one cleaned line of HEY's text (no warnings, stack
//     frames or terminal escapes) under a hey-axi message for the failure kind
//   - plain warning lines HEY prints first (e.g. about the keyring) go to stderr, not stdout
//   - exit codes follow AXI: 2 for usage errors, 1 for everything else that failed
// A `help` line always says what to do next.

import { heyToAxi } from "./text.js";
import { HEY_BAD_ADDRESS, notDelivered, recipientRefusal } from "./send.js";

// HEY's exit codes (`hey help exit-codes`) → a kind, a message and the next step.
const KINDS = {
  // No fixed help: the fix for an unrecognized failure is built from the command (fixFor).
  1: { kind: "command_error", message: "the command failed" },
  2: { kind: "not_found", message: "not found", help: "Check the id; list commands such as `hey-axi box view imbox` show valid ids (threads use topic_id)" },
  3: { kind: "auth", message: "not signed in to HEY", help: "Run `hey-axi auth login --token <token>` if you have a token; otherwise ask the user to run `hey-axi auth login --interactive` in their terminal. Check with `hey-axi auth status`" },
  4: { kind: "forbidden", message: "this account can't do that", help: "Check `hey-axi account list` and --account" },
  5: { kind: "rate_limited", message: "rate limited by HEY", help: "Wait a minute, then retry" },
  6: { kind: "network", message: "couldn't reach HEY", help: "Check the network connection, then retry" },
  7: { kind: "api_error", message: "HEY's API returned an error", help: "Retry later, or run `hey-axi doctor`" },
  8: { kind: "ambiguous", message: "more than one match", help: "Pass an exact id instead of a name" },
  127: { kind: "hey_missing", message: "HEY CLI not found", help: "Install the HEY CLI (curl -fsSL https://hey.com/install-cli | bash) or set HEY_BIN" },
};

const USAGE_CODES = new Set(["usage", "invalid_argument", "invalid_flag", "validation"]);

const DOCTOR = "Run `hey-axi doctor` to check HEY's sign-in, configuration and connection";

// The specific next step for a failure that matched no known kind, or a usage error: the
// command's own USAGE line and an example inline (no "see --help" round trip), then the
// one command that diagnoses HEY itself.
//   context: { path, usage: ["usage: hey-axi thread read <thread-id>"], example }
function fixFor(context = {}, { usageError = false } = {}) {
  const { path, usage = [], example } = context;
  if (!path) return [DOCTOR];
  const lines = usage.length ? [...usage] : [];
  if (example) lines.push(`example: ${example}`);
  if (!lines.length) lines.push(`Run \`hey-axi ${path} --help\` for its arguments and flags`);
  if (!usageError) lines.push("Run `hey-axi doctor` if the arguments are right (it checks HEY's sign-in, configuration and connection)");
  return lines;
}

// AXI exit code for a failed HEY run.
export function axiExitCode(status, code) {
  if (status === 0) return 0;
  if (USAGE_CODES.has(code)) return 2;
  return 1;
}

const ANSI = /\u001b\[[0-9;?]*[ -/]*[@-~]/g;
const NOISE = /^(warning:|panic:|fatal error:|\[signal |runtime error|\s+at |goroutine \d|\s*[\w./-]+\.go:\d+|exit status \d+$|\[\w+\]\s)/i;

// The one line of HEY's plain-text output worth showing an agent.
// Programming-language errors from inside HEY or its libraries say nothing an agent can
// act on: they are dropped, and the failure's own message (by kind) stands alone.
const INTERNAL = /^(Uncaught )?(TypeError|ReferenceError|SyntaxError|RangeError|InternalError|AssertionError|panic|fatal|runtime error|invalid memory address|nil pointer|unexpected end of JSON|json: |SIGSEGV)\b/i;
// Any other "<Something>Error:" / "<Something>Exception:" line, a Ruby/Python-style
// class path (Foo::Bar, foo.bar.BazError) or a traceback is a dependency's own error
// (SqliteError, PG::ConnectionBad, sqlalchemy.exc.OperationalError): dropped the same way.
const DEPENDENCY = /^(Uncaught\s+)?([\w$]+(\.[\w$]+|::[\w$]+)*(Error|Exception|Fault)\b|[A-Z]\w*(::[A-Z]\w*)+\b|Traceback\b|Caused by\b|node:internal\b)/;
// Names of HTTP/database libraries; a short value that is just one of these says nothing.
const LIBRARY = /\b(undici|axios|node-fetch|got|superagent|sqlite3?|better-sqlite3|sequel|activerecord|faraday|net\/http|go-http-client|libcurl|openssl|electron|node(\.js)?|v8)\b/i;
// The ones that are never ordinary words: a line or meta value that still names one,
// even mid-sentence ("request via superagent failed"), is dependency detail and is dropped.
const LIBRARY_NAME = /(^|[^\w-])(undici|axios|node-fetch|superagent|better-sqlite3|sqlite3|activerecord|faraday|net\/http|go-http-client|libcurl|node\.js|nodejs)(?![\w-])/i;
// HEY's error codes are snake_case words (usage, not_found, not_delivered ...); anything
// else in `code` (SqliteError, ECONNRESET) is a dependency's and is left out.
const HEY_CODE = /^[a-z][a-z0-9]*(_[a-z0-9]+)*$/;
// Low-level network codes become plain words.
const NETWORK = [
  [/\bECONNRESET\b/, "the connection was reset"], [/\bECONNREFUSED\b/, "the connection was refused"],
  [/\bETIMEDOUT\b|\bi\/o timeout\b|context deadline exceeded/i, "the request timed out"], [/\bENOTFOUND\b|no such host/i, "the server name could not be resolved"],
  [/\bEAI_AGAIN\b/, "DNS lookup failed"], [/\bcertificate\b|\bx509\b|\bTLS\b/i, "a TLS/certificate problem"],
  // Local database codes (HEY's cache) become plain words too.
  [/\bSQLITE_(BUSY|LOCKED)\b|database is locked/i, "the local database is busy; retry in a moment"], [/\bSQLITE_[A-Z]+\b/, "a local database error"],
];

export function cleanLine(text, max = 200) {
  const lines = String(text || "").replace(ANSI, "").split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim() && !NOISE.test(line));
  if (!lines.length) return "";
  let line = lines[0].trim().replace(/^(error|Error|ERROR):\s*/, "");
  const network = NETWORK.find(([pattern]) => pattern.test(line));
  if (network) return network[1];
  if (INTERNAL.test(line) || DEPENDENCY.test(line)) return "";
  // Library prefixes ("axios:", "fetch failed:", "Get \"https://…\":") and raw URLs add nothing.
  line = line.replace(/^((axios|undici|node-fetch|got|superagent|faraday|sqlite3?|better-sqlite3)(\s*error)?|fetch failed|request failed|(get|post|put|patch|delete) "[^"]*"):?\s*/i, "")
    .replace(/\bhttps?:\/\/\S+/g, "the HEY server")
    // File paths and source locations (/usr/lib/…/x.js:12:3, C:\\…) are internal detail.
    .replace(/(^|\s)(\/|~\/|[A-Za-z]:\\)[^\s:]+(:\d+)*/g, "$1a local file").replace(/\s{2,}/g, " ").trim();
  // A line that is still a dependency error after its prefix came off is dropped too.
  if (!line || INTERNAL.test(line) || DEPENDENCY.test(line) || LIBRARY_NAME.test(line) || /^[\w./-]+$/.test(line) && LIBRARY.test(line)) return "";
  return heyToAxi(line.length > max ? `${line.slice(0, max)}…` : line);
}

// HEY's stderr after a successful run, minus terminal escapes and debug noise (stack
// frames, panics): warnings and notices such as `next_page: …` stay, on stderr.
export function warningLines(text) {
  return String(text || "").replace(ANSI, "").split(/\r?\n/).map((line) => line.trimEnd())
    .filter((line) => line.trim() && (/^warning:/i.test(line.trim()) || !NOISE.test(line)))
    .map((line) => heyToAxi(line));
}

// Keys in HEY's error meta that only carry debugging detail.
const DEBUG_KEYS = /stack|trace|backtrace|panic|goroutine|debug|caller|frames?$/i;

// HEY's error meta without debugging detail: stack-like keys are dropped and
// multi-line strings are cut to their one meaningful line.
export function cleanMeta(value, depth = 0) {
  if (typeof value === "string") {
    if (/[\r\n\u001b]/.test(value) || value.length > 200) return cleanLine(value);
    // Short values are kept as they are, unless they are a dependency's error or name.
    const bare = value.trim().replace(/^(error|Error|ERROR):\s*/, "");
    return INTERNAL.test(bare) || DEPENDENCY.test(bare) || LIBRARY_NAME.test(bare) || (/^[\w./@ -]{1,40}$/.test(bare) && LIBRARY.test(bare) && !/\s\w+\s\w+/.test(bare)) ? undefined : value;
  }
  if (!value || typeof value !== "object" || depth > 3) return depth > 3 ? undefined : value;
  if (Array.isArray(value)) return value.slice(0, 20).map((item) => cleanMeta(item, depth + 1)).filter((item) => item !== undefined && item !== "");
  const out = {};
  for (const [key, item] of Object.entries(value)) {
    if (DEBUG_KEYS.test(key)) continue;
    const cleaned = cleanMeta(item, depth + 1);
    if (cleaned !== undefined && cleaned !== "") out[key] = cleaned;
  }
  return Object.keys(out).length ? out : undefined;
}

function warnings(text) {
  return String(text || "").replace(ANSI, "").split(/\r?\n/).filter((line) => /^warning:/i.test(line.trim())).map((line) => line.trim());
}

function findEnvelope(text) {
  if (!text) return null;
  const starts = [];
  if (text.trimStart().startsWith("{")) starts.push(text.indexOf("{"));
  for (let i = text.indexOf("\n{"); i !== -1; i = text.indexOf("\n{", i + 1)) starts.push(i + 1);
  for (const start of starts) {
    try {
      const parsed = JSON.parse(text.slice(start));
      if (parsed && typeof parsed === "object" && parsed.ok === false && parsed.error) {
        return { envelope: parsed, prefix: text.slice(0, start).trim() };
      }
    } catch {
      // not an envelope from here; try the next candidate
    }
  }
  return null;
}

// Returns { failure, exitCode, warnings }: the object to print, hey-axi's exit code,
// and diagnostic lines for stderr. `context` ({ path, usage, example }) names the command
// so the fix-it lines can be specific.
export function translateFailure(result, context = {}) {
  const { path } = context;
  const info = KINDS[result.status] || KINDS[1];
  const help = (kind = info) => kind.help || fixFor(context);
  if (result.error) {
    return { failure: { ok: false, error: result.error, kind: info.kind, help: help() }, exitCode: 1, warnings: [] };
  }
  for (const text of [result.stderr, result.stdout]) {
    const found = findEnvelope(text);
    if (!found) continue;
    const { envelope } = found;
    // A send HEY refused and kept as a draft: say it wasn't sent, and never "retry".
    if (envelope.code === "not_delivered") return { failure: notDelivered(envelope), exitCode: 1, warnings: warnings(found.prefix) };
    // Even HEY's own envelope is translated: one clean line, no stack frames or escapes.
    const code = envelope.code === undefined || envelope.code === null ? "" : String(envelope.code);
    // A refusal (HEY's 422 `validation`) carries HEY's own reasons, joined with "; ". They
    // are what an agent fixes, so they are kept whole (not cut at 200 characters) and listed.
    const refused = code === "validation";
    const failure = { ok: false, error: cleanLine(String(envelope.error), refused ? 2000 : 200) || info.message, kind: info.kind };
    if (refused && failure.error.includes("; ")) failure.reasons = failure.error.split("; ").map((reason) => reason.trim()).filter(Boolean);
    if (code && code !== "unknown" && HEY_CODE.test(code) && !LIBRARY.test(code)) failure.code = code;
    const meta = envelope.meta === undefined || envelope.meta === "" ? undefined : cleanMeta(envelope.meta);
    if (meta !== undefined) failure.meta = meta;
    const usage = USAGE_CODES.has(code) || /^usage: /i.test(String(envelope.error));
    if (usage) failure.kind = "usage";
    // hey-axi checked the command and flags against its catalog before HEY ran, so HEY
    // not knowing one means the installed HEY is older than that catalog (for example
    // v1.7.0 and `contact deliver` or `thread update`, which arrived in v1.8.0).
    const unknown = usage && path && failure.error.match(/^unknown (flag|shorthand flag|command)[:\s]+["']?([^"'\s]+)["']?/i);
    if (unknown) {
      const what = /command/i.test(unknown[1]) ? `the command \`${path}\`` : `${unknown[2]} for \`${path}\``;
      return {
        failure: {
          ok: false,
          kind: "hey_outdated",
          error: `the installed HEY CLI doesn't have ${what}${context.coverage ? `; hey-axi's catalog is HEY CLI ${context.coverage}` : ""}`,
          help: ["Run `hey-axi version` to see which HEY is installed", "Upgrade HEY with `hey-axi upgrade`; commands not in a HEY release yet need a HEY built from basecamp/hey-cli main"],
        },
        exitCode: 1,
        warnings: warnings(found.prefix),
      };
    }
    // HEY refused a recipient it would otherwise drop: name it and the fix.
    const badAddress = usage && failure.error.match(HEY_BAD_ADDRESS);
    if (badAddress) {
      const refusal = recipientRefusal(path, badAddress[1]);
      return { failure: { ...failure, sent: false, reason: refusal.reason, hint: refusal.hint, help: `Fix or remove that address, then run the command again` }, exitCode: 2, warnings: warnings(found.prefix) };
    }
    const hint = envelope.hint ? cleanLine(String(envelope.hint)) : "";
    if (hint && !/^Run 'hey(-axi)? --help'/.test(hint)) failure.hint = hint;
    failure.help = usage ? fixFor(context, { usageError: true }) : help();
    // hey app talks to the HEY app on this computer, not HEY's server: exit 6 is the
    // app's door shut, exit 3 nobody signed in to the app. HEY's hint says what to do;
    // the server-oriented next steps (network, auth login) would mislead.
    if (!usage && typeof path === "string" && (path === "app" || path.startsWith("app "))) {
      if (result.status === 6) {
        failure.error = failure.error.replace(/^couldn't reach HEY: /, "couldn't reach the HEY app: ");
        failure.help = [hint ? "Relay the hint to the user: the HEY app must be open, with \"Let Agents Use HEY\" on in its Settings" : "Open the HEY app on this computer, and turn on \"Let Agents Use HEY\" in its Settings (General)", "Then run the command again"];
      } else if (result.status === 3) {
        failure.error = failure.error === "not signed in to HEY" ? "nobody is signed in to the HEY app" : failure.error;
        failure.help = ["Sign in to HEY in the HEY app on this computer, then run the command again"];
      }
    }
    if (refused) failure.help = ["HEY refused the request for the reason(s) above: fix what they name, then run the command again", ...failure.help];
    return { failure, exitCode: usage ? 2 : axiExitCode(result.status, code), warnings: warnings(found.prefix) };
  }
  const detail = cleanLine(result.stderr) || cleanLine(result.stdout);
  const failure = { ok: false, error: detail ? `${info.message}: ${detail}` : info.message, kind: info.kind, help: help() };
  return { failure, exitCode: axiExitCode(result.status), warnings: [...warnings(result.stderr), ...warnings(result.stdout)] };
}

// Kept for callers that only need the object (the home view).
export function heyFailure(result) {
  return translateFailure(result).failure;
}
