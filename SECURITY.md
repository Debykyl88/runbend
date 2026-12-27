# Security and privacy

Runbend reads timing metadata and YAML. It does not execute workflow code or download job logs. YAML expressions are treated as text. Public URL imports use GitHub's API. The browser viewer has no credential field, telemetry endpoint or backend.

The CLI only uses environment credentials with `--auth`. The GitHub Action uses the token supplied by the runner for the current repository. Grant Actions read and Contents read access. When using `workflow_run`, keep the analysis separate from untrusted code, artifacts and caches.

**Treat exported reports as project data.** Job names, step labels and URLs can expose internal details. Review JSON, Markdown, HTML and PNG exports before sharing them. A report can contain an interactive script. Open HTML only from trusted sources.

For a potential vulnerability, use the repository's [Security tab](https://github.com/chidori31/runbend/security) to report privately when available. If a private channel is unavailable, open a minimal issue asking for one, without sensitive details or exploit instructions. Never paste credentials into an issue.
