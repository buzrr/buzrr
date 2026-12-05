# ADR-016: Public quiz library — reviewed listing, likes, anyone can host

**Status:** Accepted (migration `20261205000001_public_quiz_library`)

## Context

`Quiz.isPublic` only fed the duel pool: making a quiz public sent its scored
questions to per-question moderation, and nothing else changed. We wanted
public quizzes to be a community library: browsable (in the app and on public,
indexable pages), likeable, shown on the landing page, and hostable by anyone
in one click. Content shown to strangers and on the landing page has to be
reviewed, and must not silently change after review. Superadmin-authored
quizzes should lead the library.

## Decision

1. **One owner toggle plus an admin-gated listing state.** `isPublic` stays
   the owner's single "make public" switch (it still submits scored questions
   for duel review). A separate `Quiz.listingStatus`
   (`none | pending | approved | rejected`) decides what is listed; only
   `approved` is public. Unpublishing resets it to `none`, so `approved`
   always implies `isPublic`. All transitions live in `QuizListingService`.
2. **Re-review on edit, unlisted meanwhile.** Creating or editing a question,
   or changing the title/description, bumps `Quiz.contentVersion` and moves an
   `approved` (or `rejected`) quiz back to `pending`; deleting or reordering
   questions does not. We chose unlisting over keeping the last approved
   version live, which would need versioned question snapshots and an engine
   that plays from them. The owner sees a notice before their first such edit
   per session.
3. **Optimistic concurrency for approval.** Approve carries the
   `contentVersion` the admin reviewed and is a conditional update; if the
   owner edited meanwhile it is a 409. `approvedVersion` lets an unchanged
   quiz go straight back to `approved` when republished; a rejection/takedown
   clears it so republishing can't bypass review. Approval can also approve
   the quiz's pending duel questions in the same transaction.
4. **Likes are a join table plus a denormalized counter.** `QuizLike` has a
   `(quizId, userId)` primary key (idempotent, race-safe across instances);
   `Quiz.likeCount` changes in the same transaction only when a row was
   actually inserted or deleted. The API sets state (`PUT`/`DELETE`) instead
   of toggling, so the client can debounce and send only the final state.
5. **Lists are viewer-independent keyset scans.** Explore's Top
   (`isOfficial, likeCount, id`) and New (`publishedAt, id`) sorts each have
   a composite index led by `listingStatus`; per-user liked state is a
   separate small lookup so list responses stay cacheable.
6. **Superadmin quizzes are pinned via a stored flag.** `Quiz.isOfficial` is
   recomputed from the author's role on every listing transition, rather than
   sorting through a join on `users`, which the index can't serve. Superadmin
   can't be granted through the API, so drift is limited to manual DB edits.
7. **Anyone can host an approved quiz.** `createRoom` accepts the host's own
   quiz or any approved one. Owners see only their own sessions/results for a
   quiz.
8. The Duel Portal becomes the **Review Hub** (`/admin/moderation`), with the
   quiz listing queue as its default tab next to the duel tools.

## Consequences

- The migration moves every already-public quiz to `pending`: the library
  starts empty until admins work the queue.
- An owner's edit hides a popular quiz until it is reapproved; hosts lose it
  meanwhile, but likes are kept.
- A hot quiz's `likeCount` row takes a write per like. Fine at current scale;
  if it becomes contention, buffer increments in Redis and flush them.
- Title search is a case-insensitive `contains`; add a `pg_trgm` index when
  search volume needs it.
- If the owner deletes a quiz while someone else is hosting it, the result
  is saved without the quiz but still in the host's history.
- `lib/public-quizzes.ts` (web, server-rendered pages) mirrors the Nest
  service's queries and cursor format and must be kept in step. Its caches
  are expired on demand by a signed ping from the API after any change to a
  listed quiz, so a takedown doesn't linger until the cache expires.
- Hosting someone else's approved quiz never returns its answers before the
  game (the lobby carries the title only). The host still sees each answer at
  reveal time, like any host.
- `isOfficial` stays in step with role changes through a DB trigger, since
  superadmin is only ever set by hand in SQL.

## Evidence

`packages/prisma/schema.prisma` (`QuizListingStatus`, `Quiz`, `QuizLike`),
the migration above, `apps/server/src/modules/public-quizzes/`,
`apps/server/src/modules/moderation/{quiz-review.service,quiz-moderation.controller}.ts`,
`apps/server/src/modules/game-sessions/game-sessions.service.ts` (`createRoom`),
`packages/contract/src/public-quizzes.ts`,
`apps/web/src/lib/{debounced-commit,public-quizzes,reapproval}.ts`,
`apps/web/src/components/{Explore,Admin/ReviewHub}/`.
