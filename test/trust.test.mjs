import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildReport, validateManifest, validateNetwork } from "../trust.js";
import { actions } from "../site-actions.js";

const load = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const validManifest = load("../fixtures/valid-manifest.json");
const validNetwork = load("../fixtures/valid-network.json");
const invalidManifest = load("../fixtures/invalid-manifest.json");
const invalidNetwork = load("../fixtures/invalid-network.json");

test("conforming fixture scores Trusted with no failures", () => {
  const r = buildReport({ manifest: validManifest, manifestUrl: "https://peer.example/agent-manifest.json", network: validNetwork });
  assert.equal(r.failed, 0, JSON.stringify(r.checks.filter((c) => c.status === "fail")));
  assert.ok(r.score >= 85, `score ${r.score}`);
  assert.equal(r.grade, "Trusted");
  assert.equal(r.front_man, "trust_architect");
});

test("sketchy fixture fails closed", () => {
  const r = buildReport({ manifest: invalidManifest, manifestUrl: "http://sketchy.example/agent-manifest.json", network: invalidNetwork });
  assert.ok(r.score < 40, `score ${r.score}`);
  assert.equal(r.grade, "Do not load");
  const failed = new Set(r.checks.filter((c) => c.status === "fail").map((c) => c.id));
  for (const id of ["transport", "network-entries", "allowed-peers", "router", "two-agents", "front-man", "refs", "private-context", "limits", "resolved"])
    assert.ok(failed.has(id), `expected fail: ${id}`);
});

test("our own published artifacts pass our own checker", () => {
  const manifest = load("../agent-manifest.json");
  const network = load("../agent_trust_checker.network.json");
  const r = buildReport({ manifest, manifestUrl: "https://example.github.io/agent-trust-checker/agent-manifest.json", network });
  assert.equal(r.failed, 0);
  assert.ok(r.score >= 85);
});

test("open peer policy warns instead of passing", () => {
  const checks = validateManifest({ networks: [{ name: "x", front_man: "a", hocon: "./x.json" }], peer_policy: { mode: "open" } });
  assert.equal(checks.find((c) => c.id === "peer-policy").status, "warn");
});

test("missing manifest fields fail, not crash", () => {
  const r = buildReport({ manifest: {}, manifestUrl: "https://x.example/agent-manifest.json" });
  assert.ok(r.failed >= 2);
  assert.equal(buildReport({ manifest: null }).grade, "Do not load");
  assert.equal(validateNetwork(null)[0].status, "fail");
});

test("registered site actions are read-only and work", () => {
  assert.ok(actions.every((a) => a.effect === "read"));
  const check = actions.find((a) => a.name === "check_manifest");
  const report = check.handler({ manifest: validManifest, manifest_url: "https://peer.example/agent-manifest.json", network: validNetwork });
  assert.ok(report.score >= 85);
  const explain = actions.find((a) => a.name === "explain_score");
  assert.match(explain.handler({ report }).summary, /Trusted/);
});

test("every check carries a reason", () => {
  const r = buildReport({ manifest: invalidManifest, manifestUrl: "http://sketchy.example/agent-manifest.json", network: invalidNetwork });
  assert.ok(r.checks.every((c) => c.detail && c.label && c.max > 0));
});
