---
description: Scan project structure and generate token-lean architecture codemaps.
origin: ECC
---

# Update Codemaps

Analyze the codebase structure and generate token-lean architecture documentation.

Arguments: $ARGUMENTS (optional target directory or subsystem name)

## Step 1: Scan Project Structure

1. Identify the project type (monorepo, single app, library, microservice)
2. Find all source directories (`src/`, `lib/`, `app/`, `packages/`)
3. Map entry points (`main.ts`, `index.ts`, `app.py`, `main.go`, etc.)
4. Read `AGENTS.md` and any existing docs first so the codemap matches declared architecture

## Step 2: Generate Codemaps

Create or update codemaps in `docs/CODEMAPS/`:

| File | Contents |
|------|----------|
| `architecture.md` | High-level system diagram, service boundaries, data flow |
| `backend.md` | API routes, middleware chain, service → repository mapping |
| `frontend.md` | Page tree, component hierarchy, state management flow |
| `data.md` | Database tables, relationships, migration history |
| `dependencies.md` | External services, third-party integrations, shared libraries |

Only write the rows that apply to this project. An empty codemap is worse than no codemap.

### Codemap Format

Each codemap should be token-lean — optimized for AI context consumption:

```markdown
# Backend Architecture

## Routes
POST /api/users → UserController.create → UserService.create → UserRepo.insert
GET  /api/users/:id → UserController.get → UserService.findById → UserRepo.findById

## Key Files
src/services/user.ts (business logic, 120 lines)
src/repos/user.ts (database access, 80 lines)

## Dependencies
- PostgreSQL (primary data store)
- Redis (session cache, rate limiting)
- Stripe (payment processing)
```

## Step 3: Diff Detection

1. If previous codemaps exist, calculate the diff percentage
2. If changes > 30%, show the diff and request user approval before overwriting
3. If changes <= 30%, update in place

## Step 4: Add Metadata

Add a freshness header to each codemap:

```markdown
<!-- Generated: YYYY-MM-DD | Files scanned: N | Token estimate: ~N -->
```

## Step 5: Summarize

Report in the conversation (do not write a separate report file unless asked):
- Files added/removed/modified since the last scan
- New dependencies detected
- Architecture changes (new routes, new services)
- Staleness warnings for docs not regenerated in 90+ days

## Tips

- Focus on **high-level structure**, not implementation details
- Prefer **file paths and function signatures** over full code blocks
- Keep each codemap under **1000 tokens** for efficient context loading
- Use ASCII diagrams for data flow instead of verbose descriptions
- Run after major feature additions or refactoring sessions
- For a symbol-level index rather than prose maps, use the `codebase-memory` skill; this command produces human-readable overviews
