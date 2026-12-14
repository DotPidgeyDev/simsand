# Contributing to Simsand

This document describes the development conventions, architectural boundaries and testing expectations for Simsand.

The project is in early development. These conventions are intended to keep the codebase consistent and maintainable as new simulation systems are introduced.

---

## 1. Development environment

### Requirements

- Node.js 24.x
- pnpm 12.18.0
- Git
- TypeScript

### Initial setup

```bash
git clone <repository-url>
cd simsand
pnpm install
```

### Running the project

Start the server:

```bash
pnpm --filter @simsand/server dev
```

Start the browser client in a separate terminal:

```bash
pnpm --filter @simsand/client dev
```

---

## 2. Project structure

The project uses a pnpm monorepo.

```text
simsand/
├── apps/
│   ├── client/
│   └── server/
│
├── packages/
│   ├── shared/
│   └── simulation/
│
└── ...
```

### Package responsibilities

| Package | Responsibility |
|---|---|
| `apps/client` | PixiJS observer, chronicle feed, optional `?streamer` panel |
| `apps/server` | Worker host (`SimulationSupervisor`), WebSockets, commands/Twitch, SQLite, localhost inspect/`/admin` |
| `packages/simulation` | ECS, systems, domain stores, log, director, storytelling |
| `packages/shared` | Catalogs and typed contracts (`WorldSnapshot`, `PersistedWorld`, commands, log types) |

### Architectural boundaries

These boundaries are important:

- Simulation logic must not depend on PixiJS, browser APIs or presentation code.
- The browser must not directly modify authoritative simulation state.
- The server coordinates the simulation but should not become the home of gameplay logic.
- Shared packages should contain contracts and common definitions, not implementation-specific ECS internals.
- New functionality should be added to the package that owns that responsibility.

Avoid introducing dependencies between packages unless there is a clear architectural reason.

---

## 3. TypeScript conventions

- Use TypeScript for application and simulation code.
- Enable strict type checking.
- Prefer explicit interfaces for public contracts.
- Use `import type` for type-only imports.
- Use ES modules.
- Keep functions focused on a single responsibility.
- Avoid `any` unless there is no accurate type.

---

## 4. Closing a milestone

Follow `docs/roadmap/closeout.md`. Add or extend tests in
`packages/simulation/src/regression.test.ts` so the milestone's
behaviour cannot regress quietly, run `pnpm typecheck` and `pnpm test`,
and write notes for the next milestone under `docs/roadmap/notes/`.
