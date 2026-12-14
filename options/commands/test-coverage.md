---
description: Analyze test coverage, identify gaps, and generate missing tests toward the 80% threshold across jest, vitest, pytest, cargo, go, and mvn projects.
origin: ECC
---

# Test Coverage

Analyze test coverage, identify gaps, and generate missing tests to reach 80%+ coverage.

Arguments: $ARGUMENTS (optional paths or module to scope the run)

## Step 1: Detect Test Framework

| Indicator | Coverage Command |
|-----------|-----------------|
| `jest.config.*` or jest in `package.json` | `npx jest --coverage --coverageReporters=json-summary` |
| `vitest.config.*` | `npx vitest run --coverage` |
| `pytest.ini` / pytest in `pyproject.toml` | `pytest --cov=src --cov-report=json` |
| `Cargo.toml` | `cargo llvm-cov --json` |
| `pom.xml` with JaCoCo | `mvn test jacoco:report` |
| `go.mod` | `go test -coverprofile=coverage.out ./...` |

Prefer the project's own script (`npm run test:coverage`) over a synthesized command when one exists.

## Step 2: Analyze Coverage Report

1. Run the coverage command and read the full output and exit code
2. Parse the report (`coverage/coverage-summary.json`, `lcov.info`, `coverage.xml`, or terminal output)
3. List files **below 80% coverage**, sorted worst-first
4. For each under-covered file, identify:
   - untested functions or methods
   - missing branch coverage (if/else, switch, error paths)
   - dead code that inflates the denominator — flag it for `@refactor-cleaner` instead of testing it

## Step 3: Generate Missing Tests

For each under-covered file, generate tests in this priority order:

1. **Happy path** — core functionality with valid inputs
2. **Error handling** — invalid inputs, missing data, network failures
3. **Edge cases** — empty arrays, null/undefined, boundary values (0, -1, MAX_INT)
4. **Branch coverage** — each if/else, switch case, ternary

### Test Generation Rules

- Place tests adjacent to source (`foo.ts` → `foo.test.ts`) or follow the project's existing layout — never invent a new convention
- Reuse existing test patterns: import style, assertion library, mocking approach
- Mock external dependencies (database, APIs, file system); never hit real services from a unit test
- Each test independent — no shared mutable state between tests
- Name tests descriptively: `test_create_user_with_duplicate_email_returns_409`
- Assert behavior, not implementation; a test that only proves "it did not throw" does not count toward the gap

## Step 4: Verify

1. Run the full test suite — all tests must pass
2. Re-run coverage — verify improvement with real numbers
3. If still below 80%, repeat Step 3 for remaining gaps
4. Never claim an improvement without the second run's output

## Step 5: Report

Show before/after comparison:

```
Coverage Report
──────────────────────────────
File                      Before  After
src/services/auth.ts      45%     88%
src/utils/validation.ts   32%     82%
──────────────────────────────
Overall:                  67%     84%   PASS
```

Include new test files added, tests that failed and were fixed, and any area deliberately left uncovered with the reason.

## Focus Areas

- Functions with complex branching (high cyclomatic complexity)
- Error handlers and catch blocks (`@silent-failure-hunter` finds these by pattern)
- Utility functions used across the codebase
- API endpoint handlers (request → response flow)
- Edge cases: null, undefined, empty string, empty array, zero, negative numbers

## Related

- `@pr-test-analyzer` reviews whether an existing diff's tests cover changed behavior
- `@test-engineer` for test strategy beyond coverage numbers
- `/tdd` when the code does not exist yet
