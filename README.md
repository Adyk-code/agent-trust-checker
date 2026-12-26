# Agent Trust Checker

Verify an Open Agentic Web agent site **before** your browser loads it.

Built for the Open Agentic Web Challenge (Cognizant AI Lab, Mozilla, MIT NANDA, AWS),
conforming to the Worldwide Agentic Web **MVP Profile 0.3**.

## What it does

Enter a peer `agent-manifest.json` URL, approve contacting that exact origin, and the
`agent_trust_checker` network audits it deterministically in your browser:

- **Conformance** — manifest shape, networks with `name`/`front_man`/`hocon`, unique names,
  front agent present in the graph, all internal references resolve, two-agent minimum,
  fully resolved data-only definition (no includes or `${...}` substitutions).
- **Peer policy** — closed (deny-by-default) vs open, `allowed_peers` validity.
- **Privacy** — private context (`sly_data`) deny-by-default with explicitly named fields.
- **Safety** — finite execution limits (`max_steps` / `execution_limits`), coded-tool SRI,
  explicitly registered site actions.
- **Inference** — HTTPS router metadata and a visitor BYOK path; the visitor key goes only
  to the selected router, never to the peer site.

Output is a structured trust score (0–100), a grade, a fail-closed verdict, and a reason
with evidence for every check. Reports download as JSON. Manifest JSON can also be pasted
for a fully offline check. An optional BYOK narrative explanation uses the visitor's own
OpenAI-compatible router key; the deterministic checks need no LLM at all.

## This site is itself an agent site

- `agent-manifest.json` — public index: network `agent_trust_checker`, front agent
  `trust_architect`, closed peer policy, BYOK router metadata, registered read-only actions.
- `agent_trust_checker.network.json` — resolved Neuro SAN data-model graph:
  `trust_architect` delegates to `manifest_auditor` and `policy_auditor`.
  Private context deny-by-default, execution bounded (depth 3, 12 invocations, 30 s).
- `links.json` — peer-network link map (no default peer bindings).
- `.well-known/agent-card.json` — optional A2A discovery card.
- `site-actions.js` — registered local actions `check_manifest`, `explain_score` (read-only).
- `trust.js` — the pure scoring engine, shared by browser and Node tests.
- Other agent networks can load this network and ask it to verify a third peer before
  composing with it.

Peer instructions are treated as untrusted input. No publisher code is ever executed.
Consent is required before contacting any third-party origin, and no credential or
private context is sent to the peer.

## Run locally

```sh
npm run serve          # python3 -m http.server 8000
# open http://127.0.0.1:8000/  (demo buttons use bundled fixtures)
npm test               # node --test, 7 tests
```

Fixtures: `fixtures/valid-*` scores 100 (Trusted); `fixtures/invalid-*` scores 24
(Do not load). This site's own artifacts pass its own checker.

## Publish

Static hosting with HTTPS and CORS (`Access-Control-Allow-Origin: *`) on the public
JSON artifacts — e.g. GitHub Pages. No backend, no build step.

## License

MIT.
