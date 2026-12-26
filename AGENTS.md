# Project Agent Guidelines

## Knowledge Graph (Graphify)

This repository maintains a persistent knowledge graph in `graphify-out/graph.json` (with an architectural summary in `graphify-out/GRAPH_REPORT.md`).

- **Always query the graph first** for architectural questions, symbol lookups, dependency tracing, refactoring blast-radius analysis, or cross-file workflows before doing broad file searches or reading whole files.
- **CLI invocation:** run `graphify ...` (or `python3 -m graphify ...` if `~/.local/bin` is not on `PATH`).
- **Terse structural commands** (returns compact `file:line` references):
  - `graphify def NAME` — symbol definition
  - `graphify callers NAME [--depth 3]` / `graphify callees NAME` — incoming / outgoing call sites
  - `graphify chain FROM TO` — call path between two symbols
  - `graphify importers FILE_OR_MODULE` — files importing a target
  - `graphify tests NAME` — tests exercising a symbol
  - `graphify outline FILE` — symbols and line numbers in a file
- **Broad cross-file questions:** run `graphify query "<question>"`, then read only the specific files and line ranges it points to.
- **When to use plain text search (`rg`/grep) instead:** literal strings, error messages, config values, comments, and Flyway `.sql` migrations (unless `graphifyy[sql]` is installed).
- **Keeping the graph fresh:** git hooks (`post-commit`, `post-checkout`, `post-merge`, `post-rewrite`) automatically rebuild the AST graph on code changes. For changes to documentation or images, run `/graphify --update`.
