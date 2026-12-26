// Agent Trust Checker — deterministic conformance + trust scoring for
// Open Agentic Web MVP Profile 0.3 agent sites. Pure logic: runs in the
// browser and under Node for tests. No network, no LLM, no secrets here.

const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isStr = (v) => typeof v === "string" && v.trim().length > 0;

function check(id, category, label, status, detail, points, max) {
  return { id, category, label, status, detail, points, max };
}
// status: pass | warn | fail

export function validateManifest(manifest, manifestUrl = "") {
  const checks = [];
  let url = null;
  try { url = manifestUrl ? new URL(manifestUrl) : null; } catch { /* handled below */ }

  if (manifestUrl) {
    const local = url && ["localhost", "127.0.0.1"].includes(url.hostname);
    checks.push(url && (url.protocol === "https:" || local)
      ? check("transport", "Identity", "Manifest served over HTTPS", "pass", url.origin, 5, 5)
      : check("transport", "Identity", "Manifest served over HTTPS", "fail", "Production agent sites MUST use HTTPS (loopback HTTP is for local development only).", 0, 5));
  }

  if (!isObj(manifest)) {
    checks.push(check("manifest-json", "Conformance", "Manifest is a JSON object", "fail", "agent-manifest.json did not parse to an object.", 0, 10));
    return checks;
  }
  checks.push(check("manifest-json", "Conformance", "Manifest is a JSON object", "pass", "Parsed as a public machine-readable index.", 5, 5));

  const networks = Array.isArray(manifest.networks) ? manifest.networks : [];
  checks.push(networks.length > 0
    ? check("networks", "Conformance", "Publishes at least one network", "pass", `${networks.length} network(s) declared.`, 10, 10)
    : check("networks", "Conformance", "Publishes at least one network", "fail", "Manifest has no networks array entries.", 0, 10));

  const names = new Set();
  let dup = false, malformed = 0;
  for (const n of networks) {
    if (!isObj(n) || !isStr(n.name) || !isStr(n.front_man) || !isStr(n.hocon)) { malformed++; continue; }
    if (names.has(n.name)) dup = true;
    names.add(n.name);
  }
  checks.push(malformed === 0 && networks.length > 0
    ? check("network-entries", "Conformance", "Every network has name, front_man, hocon", "pass", [...names].join(", "), 10, 10)
    : check("network-entries", "Conformance", "Every network has name, front_man, hocon", "fail", `${malformed} entr${malformed === 1 ? "y" : "ies"} missing required fields.`, 0, 10));
  if (dup) checks.push(check("network-dup", "Conformance", "Network names are unique", "fail", "Duplicate network name; exact-name resolution is ambiguous.", 0, 5));

  // Peer policy
  const policy = isObj(manifest.peer_policy) ? manifest.peer_policy : null;
  const allowed = Array.isArray(manifest.allowed_peers) ? manifest.allowed_peers : null;
  if (policy && policy.mode === "closed") {
    checks.push(check("peer-policy", "Peer policy", "Peer policy is closed (deny by default)", "pass", "Only allowed_peers may be contacted, after visitor consent.", 15, 15));
  } else if (policy && policy.mode === "open") {
    checks.push(check("peer-policy", "Peer policy", "Peer policy is closed (deny by default)", "warn", "Mode is open: any peer origin may be contacted. Consent still required per origin.", 5, 15));
  } else {
    checks.push(check("peer-policy", "Peer policy", "Peer policy declared", "fail", "No peer_policy.mode declared; callers cannot tell which origins MAY be contacted.", 0, 15));
  }
  if (allowed) {
    const bad = allowed.filter((p) => { try { return new URL(p).protocol !== "https:"; } catch { return true; } });
    checks.push(bad.length === 0
      ? check("allowed-peers", "Peer policy", "allowed_peers are valid HTTPS origins", "pass", allowed.length ? allowed.join(", ") : "Empty allowlist.", 5, 5)
      : check("allowed-peers", "Peer policy", "allowed_peers are valid HTTPS origins", "fail", `Invalid/non-HTTPS entries: ${bad.join(", ")}`, 0, 5));
  } else {
    checks.push(check("allowed-peers", "Peer policy", "allowed_peers declared", "warn", "No allowed_peers list published.", 0, 5));
  }

  // Inference / BYOK
  const router = isObj(manifest.llm_router) ? manifest.llm_router : null;
  if (router && isStr(router.base_url)) {
    let ok = false; try { ok = new URL(router.base_url).protocol === "https:"; } catch { ok = false; }
    checks.push(ok
      ? check("router", "Inference", "Default LLM router declared over HTTPS", "pass", router.base_url, 5, 5)
      : check("router", "Inference", "Default LLM router declared over HTTPS", "fail", `Router base_url is not HTTPS: ${router.base_url}`, 0, 5));
    checks.push(isStr(router.byok_router) || router.byok === true
      ? check("byok", "Inference", "Visitor BYOK path offered", "pass", "Visitor key stays in the caller browser and goes only to the selected router.", 5, 5)
      : check("byok", "Inference", "Visitor BYOK path offered", "warn", "No BYOK router declared; visitors depend on the publisher-funded default.", 2, 5));
  } else {
    checks.push(check("router", "Inference", "LLM router metadata declared", "warn", "No llm_router metadata; a caller cannot tell how inference is funded.", 0, 10));
  }

  // Coded tools must carry SRI if declared
  const coded = manifest.coded_tools || manifest.coded_tool_bundle || null;
  if (coded) {
    const sri = isObj(coded) && (isStr(coded.integrity) || isStr(coded.sri));
    checks.push(sri
      ? check("coded-tools", "Safety", "Coded-tool bundle declares SRI digest", "pass", "Runtime can verify integrity before isolated execution.", 5, 5)
      : check("coded-tools", "Safety", "Coded-tool bundle declares SRI digest", "warn", "Coded tools declared without an SRI digest; treat as untrusted code.", 1, 5));
  }

  // Actions effect classification
  const actions = isObj(manifest.actions) && Array.isArray(manifest.actions.agentTools) ? manifest.actions.agentTools : null;
  if (actions) {
    checks.push(check("actions", "Safety", "Site actions are explicitly registered", "pass", `${actions.length} action(s): ${actions.join(", ")}`, 5, 5));
  }
  return checks;
}

export function validateNetwork(network, frontMan = "") {
  const checks = [];
  if (!isObj(network)) {
    return [check("network-json", "Conformance", "Network definition is a JSON object", "fail", "Resolved network definition did not parse to an object.", 0, 10)];
  }
  const tools = Array.isArray(network.tools) ? network.tools : [];
  checks.push(tools.length >= 2
    ? check("two-agents", "Conformance", "Network has at least two agents", "pass", `${tools.length} agents in the graph.`, 10, 10)
    : check("two-agents", "Conformance", "Network has at least two agents", "fail", `Only ${tools.length} agent(s); MVP interoperability check publishes a two-agent network.`, 0, 10));

  const names = new Set(); let dup = false;
  for (const t of tools) { if (isObj(t) && isStr(t.name)) { if (names.has(t.name)) dup = true; names.add(t.name); } }
  checks.push(!dup && names.size === tools.length
    ? check("agent-names", "Conformance", "Agent names unique and present", "pass", [...names].join(", "), 5, 5)
    : check("agent-names", "Conformance", "Agent names unique and present", "fail", "Duplicate or missing agent names.", 0, 5));

  if (frontMan) {
    checks.push(names.has(frontMan)
      ? check("front-man", "Conformance", "front_man exists in the graph", "pass", frontMan, 10, 10)
      : check("front-man", "Conformance", "front_man exists in the graph", "fail", `front_man "${frontMan}" is not one of the declared agents.`, 0, 10));
  }

  // References resolve; external refs are URLs
  let dangling = [], external = [];
  for (const t of tools) {
    if (!isObj(t) || !Array.isArray(t.tools)) continue;
    for (const ref of t.tools) {
      if (typeof ref === "string") {
        if (/^https?:\/\//.test(ref)) external.push(ref);
        else if (!names.has(ref)) dangling.push(`${t.name} -> ${ref}`);
      } else if (isObj(ref) && isStr(ref.url)) external.push(ref.url);
    }
  }
  checks.push(dangling.length === 0
    ? check("refs", "Conformance", "All internal agent references resolve", "pass", external.length ? `External refs: ${external.join(", ")}` : "No external references.", 10, 10)
    : check("refs", "Conformance", "All internal agent references resolve", "fail", `Dangling: ${dangling.join("; ")}`, 0, 10));

  const noInstr = tools.filter((t) => isObj(t) && !isStr(t.instructions) && !(isObj(t.function) && isStr(t.function.description)));
  checks.push(noInstr.length === 0 && tools.length > 0
    ? check("instructions", "Conformance", "Agents declare description/instructions", "pass", "Public instructions are inspectable by design.", 5, 5)
    : check("instructions", "Conformance", "Agents declare description/instructions", "warn", `${noInstr.length} agent(s) without description or instructions.`, 2, 5));

  // Private context deny-by-default
  const slyText = JSON.stringify(network).toLowerCase();
  const declaresSly = slyText.includes("sly_data") || slyText.includes("private_context") || slyText.includes("private-context");
  const denyDefault = /deny[-_ ]by[-_ ]default|deny_by_default/.test(slyText);
  if (declaresSly && denyDefault) {
    checks.push(check("private-context", "Privacy", "Private context (sly_data) deny-by-default", "pass", "Only explicitly named fields may cross network boundaries.", 15, 15));
  } else if (declaresSly) {
    checks.push(check("private-context", "Privacy", "Private context (sly_data) rules declared", "warn", "sly_data mentioned but deny-by-default not stated explicitly.", 7, 15));
  } else {
    checks.push(check("private-context", "Privacy", "Private context (sly_data) rules declared", "fail", "No private-context rules found; callers must assume nothing is filtered.", 0, 15));
  }

  // Finite execution limits
  const limits = network.execution_limits || network.limits || null;
  const maxSteps = tools.map((t) => (isObj(t) ? t.max_steps : null)).filter((v) => Number.isFinite(v));
  if (isObj(limits) && Object.values(limits).some((v) => Number.isFinite(v) && v > 0)) {
    checks.push(check("limits", "Safety", "Finite execution limits declared", "pass", JSON.stringify(limits), 10, 10));
  } else if (maxSteps.length > 0) {
    checks.push(check("limits", "Safety", "Finite execution limits declared", "pass", `Per-agent max_steps: ${maxSteps.join(", ")}`, 8, 10));
  } else {
    checks.push(check("limits", "Safety", "Finite execution limits declared", "fail", "No max_steps or execution_limits; a caller must impose its own budget.", 0, 10));
  }

  // No local includes / env substitutions in published artifact
  const raw = JSON.stringify(network);
  const leaky = /\$\{[^}]+\}|"include"\s*:/.test(raw);
  checks.push(!leaky
    ? check("resolved", "Conformance", "Published definition is fully resolved", "pass", "No local includes or environment substitutions.", 5, 5)
    : check("resolved", "Conformance", "Published definition is fully resolved", "fail", "Contains ${...} substitutions or includes; not portable as published.", 0, 5));

  return checks;
}

export function scoreReport(checks) {
  const max = checks.reduce((s, c) => s + c.max, 0);
  const points = checks.reduce((s, c) => s + c.points, 0);
  const score = max ? Math.round((points / max) * 100) : 0;
  const grade = score >= 85 ? "Trusted" : score >= 65 ? "Mostly conforming" : score >= 40 ? "Risky" : "Do not load";
  const verdict = score >= 85
    ? "Safe to load after normal per-origin consent."
    : score >= 65 ? "Loadable with consent; review the warnings first."
    : score >= 40 ? "Significant gaps. Load only in a sandbox with tight budgets."
    : "Fail closed: do not load this peer network.";
  return { score, grade, verdict, points, max,
    passed: checks.filter((c) => c.status === "pass").length,
    warned: checks.filter((c) => c.status === "warn").length,
    failed: checks.filter((c) => c.status === "fail").length };
}

export function buildReport({ manifest, manifestUrl = "", network = null, networkName = "" }) {
  const entry = isObj(manifest) && Array.isArray(manifest.networks)
    ? (manifest.networks.find((n) => n && n.name === networkName) || manifest.networks[0]) : null;
  const checks = validateManifest(manifest, manifestUrl);
  if (network) checks.push(...validateNetwork(network, entry ? entry.front_man : ""));
  else checks.push(check("network-fetch", "Conformance", "Network definition fetched and validated", "warn", "Network definition not checked (fetch it to complete the audit).", 0, 10));
  return { target: manifestUrl || "(pasted manifest)", network: entry ? entry.name : null,
    front_man: entry ? entry.front_man : null, ...scoreReport(checks), checks };
}
