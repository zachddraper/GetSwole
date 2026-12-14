# GetSwole — project rules

Simple, fully customizable, offline-first workout tracker (Expo, iPhone, Android and web).
`SPEC.md` is the product and technical spec.

@AGENTS.md

## Before you start
- Module rules come from the `modular-design` skill (agent-toolkit); follow it for any feature,
  UI or architecture work. This app's catalog is `docs/module-catalog.md`: check it first and
  update it in the same change as any module change.
- Skills and global rules live only in the agent-toolkit repo. Don't add skill files here or
  save skills on claude.ai; to add or change a skill or rule, use the `agent-toolkit-change`
  skill, which opens an issue there (never a PR).

## Never
- Commit `.env` files, keys, signing files, backups or exported data (`*.getswole.json`, `*.csv`).
  This repo is public.
