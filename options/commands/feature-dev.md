---
description: Guided feature development with codebase understanding and architecture focus
origin: ECC
---

A structured feature-development workflow that emphasizes understanding existing code before writing new code.

Arguments: $ARGUMENTS (the feature to build)

## Phases

### 1. Discovery

- read the feature request carefully
- identify requirements, constraints, and acceptance criteria
- ask clarifying questions if the request is ambiguous

### 2. Codebase Exploration

- use `@code-explorer` to analyze the relevant existing code
- trace execution paths and architecture layers
- understand integration points and conventions
- check `AGENTS.md` and the project's own docs for established patterns before inventing new ones

### 3. Clarifying Questions

- present findings from exploration
- ask targeted design and edge-case questions
- wait for user response before proceeding

### 4. Architecture Design

- use `@architect` to design the feature
- provide the implementation blueprint
- for a non-trivial feature, save the plan with `/plan` so it survives context loss
- wait for approval before implementing

### 5. Implementation

- implement the feature following the approved design
- prefer TDD where appropriate (`@tdd-guide`, `/tdd`)
- keep commits small and focused

### 6. Quality Review

- use `@code-reviewer` to review the implementation
- add `@silent-failure-hunter` for error-handling paths and `@pr-test-analyzer` for coverage of the diff
- address critical and important issues
- verify test coverage with `/test-coverage`

### 7. Summary

- summarize what was built
- list follow-up items or limitations
- provide testing instructions with the exact commands and their observed results

## Rules

- No implementation claim without fresh verification output (build, tests, lint)
- Do not skip phases 2 and 3 on unfamiliar code — exploration is the point of this workflow
- If scope changes mid-flight, re-enter phase 3 instead of silently expanding
