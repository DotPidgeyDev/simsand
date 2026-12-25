# Simsand — Persistent Fantasy World

**Status:** Early development — Milestone 11  
**Version:** 0.2.0  
**Last updated:** 2026-11-12

Simsand is a persistent, autonomous fantasy-world simulation designed to eventually support livestream participation.

The goal is to create a world that continues to exist and evolve independently of its viewers. Characters have their own identities, personalities, needs, ambitions, relationships and activities. They can work, explore, trade, fight, build communities and develop societies over time.

Viewers will eventually be able to participate by influencing the world through livestream chat, decisions and events, while the streamer acts as a world director capable of introducing blessings, disasters, quests and other interventions.

The project is being developed simulation-first, with gameplay systems and livestream integration added incrementally.

---

## Current overview

The project is currently at the simulation foundation stage.

The initial implementation consists of:

- **TypeScript monorepo:** Shared contracts and separate application packages.
- **Node.js server:** Hosts and manages the simulation.
- **Dedicated worker thread:** Owns and runs the authoritative simulation.
- **ECS architecture:** Uses bitECS to manage entities and their components.
- **Fixed simulation timestep:** Runs at 10 ticks per second (100ms per tick).
- **Seeded population:** Creates an initial population of 20 entities.
- **Movement system:** Entities move independently within the world boundaries.
- **WebSocket communication:** Sends initial world snapshots and incremental updates to connected clients.
- **PixiJS renderer:** Displays the world as a top-down tile map with moving coloured entity sprites.

The browser is currently a visual representation of the simulation. It does not own or modify authoritative simulation state.

### Current architecture

```text
                  Simsand
                     |
          +----------+----------+
          |                     |
      Node Server           Browser Client
          |                     |
    Worker Thread           PixiJS Renderer
          |                     |
    Simulation / ECS       World Visualization
          |
    World State
          |
    Snapshots / Deltas
          |
       WebSocket
          |
     Browser Client
```

### Technology stack

| Area | Technology |
|---|---|
| Language | TypeScript |
| Runtime | Node.js |
| Package manager | pnpm |
| Monorepo | pnpm workspaces |
| Entity Component System | bitECS |
| Simulation execution | Node.js worker_threads |
| Browser rendering | PixiJS |
| Development server | Vite |
| Communication | WebSockets (`ws`) |
| Testing | Vitest |
| Runtime validation | Zod (command input) |
| Persistence | SQLite with WAL (`node:sqlite`) |
| Admin / ops UI | Inspect `GET /dashboard` and `GET /admin` (localhost); browser `?streamer` |

---

## Project structure

```text
simsand/
├── apps/
│   ├── server/                 # Worker host, WS, commands, Twitch, SQLite, inspect
│   │   └── src/
│   │       ├── index.ts
│   │       ├── supervisor.ts
│   │       ├── worker.ts
│   │       ├── simulation-worker.ts
│   │       ├── websocket-server.ts
│   │       ├── command-gateway.ts / command-server.ts
│   │       ├── world-store.ts / backups.ts / restore.ts
│   │       ├── inspection-server.ts / admin-dashboard.html / admin-log.html
│   │       ├── chronicle-feed.ts / snapshot-cache.ts
│   │       └── twitch/
│   │
│   └── client/                 # PixiJS observer, chronicle feed, optional ?streamer
│       └── src/
│           ├── index.ts
│           ├── websocket.ts
│           ├── renderer.ts
│           ├── feed.ts
│           └── streamer-panel.ts
│
├── packages/
│   ├── shared/                 # Catalogs, snapshots, PersistedWorld, commands, log types
│   │   └── src/
│   │       └── index.ts
│   │
│   └── simulation/             # ECS, systems, director, economy, social, quests, storytelling
│       └── src/
│           ├── components/ / entities/ / systems/ / core/
│           ├── characters/ / social/ / economy/ / quests/
│           ├── director/ / storytelling/ / interventions/
│           ├── log/ / history/ / inspection/ / population/
│           └── commands/
│
├── docs/
│   ├── architecture/
│   ├── design/
│   └── roadmap/
├── package.json
├── pnpm-workspace.yaml
└── tsconfig.*.json
```

### Package responsibilities

- `apps/server`: Hosts the simulation worker (`SimulationSupervisor`), WebSockets, command gateway, Twitch `!join`, SQLite persistence/backups, and the localhost inspection API (`/admin`).
- `apps/client`: Connects over WebSocket and renders the world with PixiJS; shows chronicle feed and optional streamer panel (`?streamer`).
- `packages/simulation`: Authoritative ECS world, systems, domain stores (economy, social, quests, director), log, and storytelling helpers.
- `packages/shared`: Shared catalogs and contracts (`WorldSnapshot`, `PersistedWorld`, commands, log/chronicle types). No runtime world state.

---

## Installation

### Prerequisites

Install the following before setting up the project:

| Requirement | Version |
|---|---|
| Node.js | 24.x recommended |
| pnpm | 12.18.0 |
| Git | Latest stable |

The project is currently developed using Ubuntu 22.04 under WSL2.

Check your installed versions:

```bash
node --version
npm --version
pnpm --version
```

### 1. Clone the repository

Clone the repository and enter the project directory:

```bash
git clone <repository-url>
cd simsand
```

Replace `<repository-url>` with the actual Git repository URL.

### 2. Install dependencies

From the project root:

```bash
pnpm install
```

This installs dependencies for the root project and all workspace packages.

### 3. Start the applications

The server and browser client run as separate applications.

**Terminal 1 — Start the simulation server:**

```bash
pnpm --filter @simsand/server dev
```

The server should start the simulation worker and report that the simulation is ready.

It also starts the WebSocket server on port `8766`.

**Terminal 2 — Start the browser client:**

```bash
pnpm --filter @simsand/client dev
```

Vite will display the local development URL, normally:

```text
http://localhost:5173
```

Open that URL in your browser. Add `?streamer` for the intervention panel (cooldowns, bounty marks, director controls); the default page is the stream view only. Locally the Vite proxy forwards `/streamer` to the command API with no token.

For a production client build that talks to the command API directly:

```bash
VITE_SIMSAND_COMMAND_URL=https://commands.example pnpm --filter @simsand/client build
```

On the server set `SIMSAND_STREAMER_TOKEN`, bind with `SIMSAND_COMMAND_HOST` if needed, and set `SIMSAND_COMMAND_CORS_ORIGIN` to the page origin. Open the panel with `?streamer&token=<same secret>` once; the client stores the token in `sessionStorage` and strips it from the address bar.

You should see a tile map of grass, dirt, ponds, rock and gold camps with 20 coloured characters moving around independently. Each character is a square, a diamond or a triangle, depending on its sprite. A resting character is a circle. A character who has stopped to eat or drink has a ring around them. A character working at a camp has a gold square around them. A dead character is an X.

The server saves the world to `apps/server/data/simsand.sqlite` every 30 seconds and when stopped with Ctrl-C, then resumes from that save on the next start. Delete the `apps/server/data` directory to start a new world.

Characters die of old age. While fewer than 20 are alive, a newcomer arrives about once a simulated minute, so a world left running does not empty out.

Every 6 hours the server also copies the database into `apps/server/data/backups`, keeping the newest 8. To go back to one, stop the server and run:

```bash
pnpm --filter @simsand/server restore            # the newest backup
pnpm --filter @simsand/server restore <file>     # a particular one
```

The database it replaces is kept beside it with a `.pre-restore-<time>` suffix. Start the server again to resume the restored world.

While the project is pre-1.0, **prefer restore/rollback** (this CLI, or an older build with a matching backup) over expecting every ancient save format to upgrade forever. At 1.0 the project will declare a minimum supported save version. See `docs/architecture/persistence.md`.

If the simulation worker crashes, the server restarts it from the latest save, waiting 1 second and then twice as long after each further crash. After more than 5 crashes in 10 minutes it stops trying and reports itself failing.

### 4. Inspect the running simulation

The server logs a status line every minute with the tick, population, connected browsers, tick timing and last save. It warns if the simulation falls behind and drops ticks.

A read-only inspection API listens on `http://127.0.0.1:8767` (local connections only). The dashboard at `/dashboard` is the overview for the running iteration:

```bash
curl 127.0.0.1:8767/status                       # server and simulation status, tick timing
curl 127.0.0.1:8767/health                       # ok, degraded or failing, with each check; 503 when failing
curl 127.0.0.1:8767/metrics                      # Prometheus metrics: tick, living, save and backup age, worker restarts
curl 127.0.0.1:8767/entities                     # every entity's ID and position
curl 127.0.0.1:8767/entities/character-0001      # one entity, including velocity, the tile under it, its profile and relationships
curl 127.0.0.1:8767/entities/character-0001/history  # events that involved that character
curl '127.0.0.1:8767/events?limit=50'            # world-wide log, newest first; pass next as before for the next page
curl '127.0.0.1:8767/events?type=character.died&participant=character-0001'
open http://127.0.0.1:8767/dashboard             # inspection overview: timer, save version, characters, graphs
open http://127.0.0.1:8767/admin                 # page over that log (type and participant filters)
```

### Server configuration

| Variable | Default | Purpose |
|---|---|---|
| `SIMSAND_DB_PATH` | `apps/server/data/simsand.sqlite` | SQLite database file |
| `SIMSAND_SAVE_INTERVAL_MS` | `30000` | Time between periodic saves |
| `SIMSAND_STATUS_INTERVAL_MS` | `60000` | Time between status log lines |
| `SIMSAND_LOG_LEVEL` | `info` | `debug`, `info`, `warn` or `error` |
| `SIMSAND_WS_PORT` | `8766` | Browser WebSocket port |
| `SIMSAND_INSPECT_PORT` | `8767` | Inspection API port |
| `SIMSAND_COMMAND_PORT` | `8768` | Command API port |
| `SIMSAND_COMMAND_HOST` | `127.0.0.1` | Command API bind address. Use a wider bind only with a streamer token |
| `SIMSAND_STREAMER_TOKEN` | unset | When set, `/streamer/*` requires `Authorization: Bearer <token>` |
| `SIMSAND_COMMAND_CORS_ORIGIN` | unset | When set, command responses allow that browser origin |
| `SIMSAND_BACKUP_DIR` | `backups` beside the database | Where scheduled backups go |
| `SIMSAND_BACKUP_INTERVAL_MS` | `21600000` | Time between backups. `0` turns them off |
| `SIMSAND_BACKUP_KEEP` | `8` | Backups kept; older ones are deleted |
| `SIMSAND_POPULATION_FLOOR` | `20` | A newcomer arrives while fewer are alive. `0` turns this off |
| `SIMSAND_ARRIVAL_SECONDS` | `60` | Shortest simulated time between two arrivals |
| `SIMSAND_LIFESPAN_PER_CONSTITUTION_SECONDS` | `21600` | Seconds of life for each constitution point. `600` is a 10-minute life |
| `SIMSAND_CORPSE_SECONDS` | `600` | How long a dead body stays on the map before it is removed. `0` removes it on the death tick |
| `SIMSAND_HUNGER_GAIN_PER_SECOND` | `0.0032` | Hunger added each second while not eating |
| `SIMSAND_HUNGER_RECOVERY_PER_SECOND` | `0.02` | Hunger removed each second while eating |
| `SIMSAND_THIRST_GAIN_PER_SECOND` | `0.0032` | Thirst added each second while not drinking |
| `SIMSAND_THIRST_RECOVERY_PER_SECOND` | `0.02` | Thirst removed each second while drinking |
| `SIMSAND_FATIGUE_GAIN_PER_SECOND` | `0.015` | Fatigue added each second at constitution 1. Higher constitution tires more slowly |
| `SIMSAND_FATIGUE_RECOVERY_PER_SECOND` | `0.025` | Fatigue removed each second while resting |
| `SIMSAND_DIRECTOR` | on | `off` stops the world director |
| `SIMSAND_DIRECTOR_RULES` | `mercy,scarcity,kindness,hubris` | Comma-separated rules the director may use |
| `SIMSAND_DIRECTOR_CHECK_SECONDS` | `5` | Simulated seconds between director checks |
| `SIMSAND_DIRECTOR_ACT_SECONDS` | `60` | Shortest gap between any two director acts |
| `SIMSAND_DIRECTOR_TARGET_SECONDS` | `300` | Shortest gap between director acts on the same character |
| `SIMSAND_DIRECTOR_MERCY_AFTER_SECONDS` | `60` | How long a character goes hungry without food before mercy |
| `SIMSAND_DIRECTOR_MERCY_RADIUS` | `8` | Tiles within which a neighbour holding food rules out mercy |
| `SIMSAND_DIRECTOR_KINDNESS_WINDOW_SECONDS` | `300` | Window in which kind acts are counted |
| `SIMSAND_DIRECTOR_KINDNESS_ACTS` | `3` | Kind acts within the window that earn a blessing |
| `SIMSAND_DIRECTOR_HOARD_MIN_ITEMS` | `12` | Fewest items held before hubris applies |
| `SIMSAND_DIRECTOR_HOARD_FACTOR` | `3` | How many times everyone else's average a hoard must be |
| `SIMSAND_DIRECTOR_SCARCITY_BOUNTY` | `3` | Material in a pile the scarcity rule brings back |

---

## Development commands

Run these commands from the project root.

| Command | Purpose |
|---|---|
| `pnpm install` | Install workspace dependencies |
| `pnpm dev` | Start the application development servers in parallel |
| `pnpm build` | Build workspace packages |
| `pnpm typecheck` | Run TypeScript checks |
| `pnpm test` | Run workspace tests |

Individual package commands are also available:

```bash
pnpm --filter @simsand/server dev
pnpm --filter @simsand/client dev

pnpm --filter @simsand/simulation typecheck
pnpm --filter @simsand/client typecheck
```

Note: Build and test scripts are still being established across the workspace. Individual package commands may be more useful while development is underway.

---

## Current implementation details

### Simulation

The simulation runs independently of the browser.

- The server creates a dedicated worker thread.
- The worker initializes the ECS world.
- A seeded population of 20 entities is created.
- The simulation advances using a fixed 100ms timestep.
- Movement systems update entity positions.
- The worker periodically generates incremental world updates.

### Communication

The server and worker communicate through typed messages.

The browser communicates with the server using WebSockets.

The current communication flow supports:

- Initial world snapshots.
- Incremental entity updates.
- Multiple simultaneous browser clients.
- Sending the latest cached snapshot to newly connected clients.

This allows the simulation to continue running even when no browser clients are connected. An end-to-end test (`apps/server/src/headless.e2e.test.ts`) starts the real server with no browser, connects and disconnects a WebSocket client, and checks that the tick keeps advancing throughout.

### Rendering

PixiJS currently renders:

- A 64×64 tile map of grass, dirt, water, rock and camp, generated from the world seed and received from the server.
- Grid lines.
- Coloured placeholder shapes for entities: a square (`wanderer`), a diamond (`scout`) or a triangle (`keeper`). A resting entity is drawn as a circle. An entity who is eating or drinking has a ring around them. A dead entity is an X.
- Entity positions updated through incoming snapshots and deltas.

Terrain is drawn as flat colours. Characters can cross grass, dirt and water. Rock blocks them. The current renderer is deliberately simple. Terrain tile art, character sprites, animations, camera controls and visual effects will be introduced later.

---

## Development roadmap

| Milestone | Description | Status |
|---|---|---|
| 01 | Simulation foundation | Complete |
| 02 | Character foundation | Complete |
| 03 | Autonomous behaviour | Complete |
| 04 | Interaction and social behaviour | Complete |
| 05 | Inventory and basic economy | Complete |
| 06 | Durable world | Complete |
| 07 | Viewer participation | Complete |
| 08 | World director and storytelling | Complete |
| 09 | Society and world depth | Active |
| 10 | Production readiness and expanded presentation | Planned |
| 11 | Review | Planned |

These milestones are an evolving implementation plan, not a fixed feature commitment.

---

## Architecture documentation

The architecture documentation remains the reference for the project's longer-term technical direction.

### Start here

- [Architecture overview](architecture/overview.md)
- [Simulation architecture](architecture/simulation.md)
- [Communication architecture](architecture/communication.md)
- [Persistence architecture](architecture/persistence.md)
- [Viewer identity and character ownership](architecture/viewer-identity.md)
- [Architecture decisions](architecture/decisions/README.md)
- [Implementation roadmap](roadmap/milestones.md)

### Design documents

- [Character simulation](design/character-simulation.md)
- [World simulation](design/world-simulation.md)
- [World director and storytelling](design/storytelling.md)

---

## Development principles

A few principles guide implementation:

1. **Simulation first:** The world must function independently of its renderer and livestream integrations.
2. **One authoritative world:** The server owns the simulation state. Clients are observers and eventual sources of permitted commands.
3. **Incremental development:** Build small, working systems and verify them before expanding.
4. **Modular architecture:** Keep package boundaries clear without prematurely introducing microservices.
5. **Deterministic foundations:** Prefer predictable, testable simulation logic and seeded randomness where practical.
6. **Persistence matters:** The eventual world should survive server restarts and continue evolving over time.
7. **Characters are autonomous:** Viewers influence the world, but characters should have their own agency.

The immediate priority is to develop a reliable world simulation before introducing the more complex gameplay, social and livestream systems.