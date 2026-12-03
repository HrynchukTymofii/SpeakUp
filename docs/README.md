# SpeakUp documentation

Start here. Each document has one job; link to it instead of repeating it. Docs describe the
system as it is now. Unbuilt work is listed only in `SPEC.md` §12, and the reasons behind past
choices live in the decision log (`SPEC.md` §14) and [`adr/`](./adr/README.md).

**Understand the product and the system**

| Document                               | What's in it                                                                                   |
| -------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [`features.md`](./features.md)         | What the product does today, page by page; plans and limits                                    |
| [`architecture.md`](./architecture.md) | How web, API, worker, database, queue and storage fit together; the main flows (with diagrams) |
| [`api.md`](./api.md)                   | Every endpoint: auth, request/response shapes, error codes, rate limits                        |
| [`analytics.md`](./analytics.md)       | Product analytics (Amplitude): identity, event catalog, the funnel chart, web → app handoff    |
| [`adr/`](./adr/README.md)              | Decision records: why things are built the way they are (e.g. 0011, admin login without Clerk) |
| [`../SPEC.md`](../SPEC.md)             | The product spec: scope, plans, analysis rules, security rules, what's not built, decision log |

**Build and operate**

| Document                                             | What's in it                                                                                    |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [`../README.md`](../README.md)                       | Repo layout, local setup, scripts, environment variables, first-time deploy                     |
| [`runbook.md`](./runbook.md)                         | Production: deploy, migrations, rollback, logs, rotating secrets, admin access, common problems |
| [`../CLAUDE.md`](../CLAUDE.md)                       | Working rules: definition of done, git workflow, code and UI rules                              |
| [`agent-pipeline.md`](./agent-pipeline.md)           | `/pipeline`: the planner, implementer, verifier and reviewer agents and how they run            |
| [`testing.md`](./testing.md)                         | How each package is tested, component tests, testing rules                                      |
| [`load-testing.md`](./load-testing.md)               | How we load-test (k6, fake AI providers, throwaway AWS stack) and the raw results               |
| [`scaling.md`](./scaling.md)                         | Where the system breaks under load, why, and the fixes in order                                 |
| [`design-system.md`](./design-system.md)             | Web UI: color tokens, fonts, components, the mascot, third-party theming                        |
| [`illustrations.md`](./illustrations.md)             | Web pictures (path nodes, celebration, streak, try again): the contract and how to replace one  |
| [`funnel-reference.md`](./funnel-reference.md)       | How the reference (Holy Hush) funnel works and what SpeakUp does differently                    |
| [`unmuted-v1-funnel.md`](./unmuted-v1-funnel.md)     | The Unmuted v1 funnel spec: screens, paywall and integrations (epic #92)                        |
| [`funnel-blocks.md`](./funnel-blocks.md)             | Funnel block screens: schemas, renderer and player, displayer app, v1 coverage                  |
| [`apps/funnel`](../apps/funnel/README.md)            | The hand-coded Unmuted funnels app: routes, setup, Stripe prices; `docs/` inside                |
| [`../apps/admin/README.md`](../apps/admin/README.md) | The admin app: its sign-in, how it calls the API, its code                                      |

**Kept outside the repo**

Some project material lives in a `SpeakUp Project/` folder next to the repo on the owner's machine,
not in git: it is too heavy, not ours to publish, or personal.

| Folder                  | What's in it                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| `videos/`               | Remotion project for marketing videos (e.g. the funnel filler-words video, served from S3)         |
| `resources/photos/`     | Photos of a published workbook used as direction for lesson content; copyrighted, never commit     |
| `logs/`                 | Scratch logs from local dev runs; safe to delete                                                   |
| `interview-prep/`       | The owner's interview notes (formerly `LEARNING_NOTES.md`); personal, so not in the repo           |
| `funnel-source-images/` | Source files (PNG/JPEG) of the funnel's committed `.webp` pictures, drafts and celebrity photos    |
| `old-docs/`             | Superseded planning docs (architecture and screen snapshots, the builder brief, the first v1 spec) |
