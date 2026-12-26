// Registered local site actions (MVP Profile 0.3 §3.1).
// Read-only, same-origin handlers. Arguments are validated by the runtime
// before dispatch; no write or irreversible effect exists on this site.
import { buildReport } from "./trust.js";

export const actions = [
  {
    name: "check_manifest",
    purpose: "Score a peer agent-manifest.json (and its network definition) for conformance and trust.",
    effect: "read",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["manifest"],
      properties: {
        manifest: { type: "object" },
        manifest_url: { type: "string" },
        network: { type: ["object", "null"] },
      },
    },
    handler: ({ manifest, manifest_url = "", network = null }) =>
      buildReport({ manifest, manifestUrl: manifest_url, network }),
  },
  {
    name: "explain_score",
    purpose: "Explain a trust report in plain language, check by check.",
    effect: "read",
    inputSchema: {
      type: "object", additionalProperties: false, required: ["report"],
      properties: { report: { type: "object" } },
    },
    handler: ({ report }) => ({
      summary: `${report.score}/100 — ${report.grade}. ${report.verdict}`,
      problems: report.checks.filter((c) => c.status !== "pass")
        .map((c) => `[${c.status}] ${c.label}: ${c.detail}`),
    }),
  },
];
