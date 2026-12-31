# Security

Entries are other people’s code. Treat them as hostile. Review changes to runners, manifests, dependencies and workflows before running a checkout. Use an isolated machine without credentials or personal files.

Rocket and autosave run entries in unaudited QuickJS sandboxes. Autosave lowers async functions with esbuild before execution. Its viewer receives only replay data. Bridge reads JSON data. Domino pages run JavaScript and load libraries from cdn.jsdelivr.net. Open them only in a throwaway browser profile. The reader launches Chrome with its sandbox enabled. Network filtering is not a security boundary.

Keep API keys out of files and command arguments. The runner sends OPENAI_API_KEY over https only, so a local server on http never receives it. Inspect replies for sensitive data before sharing them.
