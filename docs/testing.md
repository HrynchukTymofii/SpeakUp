# Testing

Every package uses **Vitest**. `pnpm test` at the repo root runs all of them (through Turborepo);
CI runs the same command on every push and pull request.

```bash
pnpm test                               # everything
pnpm --filter @speakup/api test         # one package
pnpm --filter @speakup/web exec vitest  # watch mode in one package
```

## What is tested where

| Package                    | Style                                                                                                                                                                                                                                 | Examples                                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `packages/shared`          | pure unit tests of the Zod contracts                                                                                                                                                                                                  | `queue.test.ts`, `funnel.test.ts`, `funnel-definition.test.ts`, `api/me.test.ts`                                     |
| `packages/db`              | seed data stays valid                                                                                                                                                                                                                 | `seed-data.test.ts`                                                                                                  |
| `apps/api`                 | HTTP-level tests: `buildTestServer()` + Fastify `app.inject()` with in-memory fakes for the DB, queue, S3, auth, payments and bot check (`src/testing/fakes.ts`) — no network, no Docker                                              | `routes/attempts.test.ts`, `routes/billing.test.ts` (webhook idempotency), `hardening.test.ts` (rate limits, errors) |
| `apps/worker`              | unit tests of the analysis pipeline with fake providers                                                                                                                                                                               | `metrics/metrics.test.ts`, `feedback/feedback.test.ts` (LLM output parsing), `pipeline.test.ts`                      |
| `apps/web`                 | funnel engine logic (Node) and UI components (jsdom + React Testing Library)                                                                                                                                                          | `funnel/funnel.test.ts`, `funnel/ui.test.tsx`, `funnel/templates/steps.test.tsx`, `components/mascot.test.tsx`       |
| `packages/funnel-renderer` | the pure core in Node (walk, graph, theme, inline markup); blocks, screen, player and custom blocks in jsdom + React Testing Library                                                                                                  | `core/walk.test.ts`, `screen/BlockScreen.test.tsx`, `player/Player.test.tsx`, `custom/unmuted/unmuted.test.tsx`      |
| `apps/admin`               | route handlers in Node (sign-in cookie and CSRF, the `/api/admin/*` proxy, `/api/assets/:id`) and the editor's graph model; pages, the funnel editor and the test run in jsdom + React Testing Library; no network; `fetch` is a stub | `funnels/[slug]/graph/model.test.ts`, `funnels/[slug]/try/try-funnel.test.tsx`, `lib/api.test.ts`                    |
| `apps/funnel-blocks`       | Node tests of pure logic and the block definition (it walks v1's answer sets; every asset it loads exists), jsdom for the system screens and the page                                                                                 | `funnels/unmuted-v1/flow.test.ts`, `funnels/unmuted-v1/definition.test.ts`, `system/paywall.test.tsx`                |
| `infra/cdk`                | CDK assertions on the synthesized CloudFormation template                                                                                                                                                                             | `test/stack.test.ts`                                                                                                 |

Schema limits in `packages/shared` are tested at the limit (passes) and one over (fails), with the
issue path checked, so a message points at the right field (e.g. `funnel-blocks.test.ts`). A new
content model also gets fixtures of real screens to show it covers them
(`funnel-blocks-unmuted.test.ts` rebuilds four Unmuted v1 screens as block screens).

The admin editor's tests load the whole Unmuted v1 block funnel from a copy,
`apps/admin/app/funnels/[slug]/graph/fixtures/unmuted-v1-blocks.json`, since the admin app never
imports another app. When `UNMUTED_V1` (`apps/funnel-blocks/src/funnels/unmuted-v1/definition.ts`)
changes, make the copy again: in a throwaway test in `apps/funnel-blocks`, write
`JSON.stringify(UNMUTED_V1, null, 2)` to that file, delete the test, then run prettier on the
file.

Env validation (`apps/api/src/env.test.ts`, `apps/worker/src/env.test.ts`) is tested in both
services: bad config must stop the process at boot.

**Load tests** are separate from `pnpm test` and not run in CI. They're k6 scenarios in
[`load-tests/`](../load-tests) that run against a live stack (local Docker or a throwaway AWS
stack) with simulated AI providers. The method and results are in
[`load-testing.md`](./load-testing.md), and what they mean for the architecture is in
[`scaling.md`](./scaling.md).

## Web: component tests

- Logic tests are `*.test.ts` and run in plain Node (fast).
- Component tests are `*.test.tsx` and start with `// @vitest-environment jsdom`.
- `apps/web/vitest.setup.ts` adds the DOM matchers (`toBeInTheDocument`, `toHaveAttribute`,
  `toBeDisabled`…) and unmounts components after each test.
- Query the way a user (or screen reader) finds things: `getByRole("button", { name: "Continue" })`
  before `getByText`, and test-ids only as a last resort.
- Drive interactions with `@testing-library/user-event` (real click/keyboard sequences), not
  `fireEvent`.
- Not covered yet: full pages that need Clerk or the API. Visual checks (375 px screenshots) are
  done by hand or by the agent with Playwright; see [`design-system.md`](./design-system.md) §8.

## Rules

1. New behavior → a test in the same commit.
2. Bug fix → first a test that fails because of the bug, then the fix (the test guards against the
   bug coming back). Example: the `Card` background regression in `funnel/ui.test.tsx`.
3. A new test should be seen failing once (break the code on purpose, run, restore) — a test that
   can't fail proves nothing.
4. Test behavior and contracts (what users and other services see), not implementation details.
5. No network in unit tests: inject fakes (the API's `buildTestServer`) instead of calling real
   Clerk, Deepgram, Anthropic, Paddle or AWS.
