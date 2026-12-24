export * as SessionRevert from "./revert.js"

import { and, asc, eq, gt } from "drizzle-orm"
import { Effect } from "effect"
import { Database } from "../database/database.js"
import { Bus } from "../bus.js"
import { Instance } from "../instance/service.js"
import { RelativePath } from "../schema.js"
import { Snapshot } from "../snapshot.js"
import { SessionEvent } from "./event.js"
import { MessageNotFoundError } from "./error.js"
import { SessionMessage } from "./message.js"
import { SessionSchema } from "./schema.js"
import { SessionHistory } from "./history.js"
import { SessionMessageTable } from "./sql.js"

interface BoundaryInput {
  readonly sessionID: SessionSchema.ID
  readonly messageID: SessionMessage.ID
  readonly files?: boolean
  readonly expected?: Map<RelativePath, Snapshot.ID>
}

export const stage = Effect.fn("SessionRevert.stage")(function* (input: {
  session: SessionSchema.Info
  messageID: SessionMessage.ID
  files?: boolean
  /** Runs after validating `messageID` and before capturing or restoring files. */
  beforeRestore?: Effect.Effect<void>
}) {
  const instances = yield* Instance.Service
  const database = yield* Database.Service
  const bus = yield* Bus.Service

  return yield* Effect.gen(function* () {
    const revertFiles = input.files !== false
    const expected = new Map<RelativePath, Snapshot.ID>()
    const next = yield* plan(database.db, {
      sessionID: input.session.id,
      messageID: input.messageID,
      files: revertFiles,
      expected,
    })
    if (input.beforeRestore !== undefined) yield* input.beforeRestore
    const snapshot = yield* Snapshot.Service
    const previous = input.session.revert?.snapshot
    const current = revertFiles || previous ? yield* snapshot.capture() : undefined
    const original = previous ?? current
    const restore = new Map<RelativePath, Snapshot.ID>()
    if (original) {
      for (const file of input.session.revert?.files ?? []) restore.set(RelativePath.make(file.file), original)
    }
    if (revertFiles) for (const [file, tree] of next) restore.set(file, tree)
    if (restore.size) {
      if (previous) {
        const staged = yield* plan(database.db, {
          sessionID: input.session.id,
          messageID: input.session.revert!.messageID,
        })
        for (const [file, tree] of staged) expected.set(file, tree)
      }
      yield* verify(snapshot, current, expected, restore)
      yield* snapshot.restore({ files: restore })
    }
    const files =
      revertFiles && original
        ? yield* snapshot.diff({
            from: original,
            to: (yield* snapshot.capture()) ?? original,
            paths: Array.from(next.keys()),
          })
        : []
    const revert = {
      messageID: input.messageID,
      snapshot: revertFiles ? original : undefined,
      files,
    } satisfies SessionSchema.Info["revert"]
    yield* bus.publish(SessionEvent.RevertEvent.Staged, {
      sessionID: input.session.id,
      revert,
    })
    return revert
  }).pipe(instances.provide(input.session))
})

export const clear = Effect.fn("SessionRevert.clear")(function* (session: SessionSchema.Info) {
  const instances = yield* Instance.Service
  const bus = yield* Bus.Service
  const database = yield* Database.Service
  yield* Effect.gen(function* () {
    const snapshot = yield* Snapshot.Service
    if (!session.revert) return
    const original = session.revert.snapshot
    if (original && session.revert.files?.length) {
      const files = new Map(session.revert.files.map((file) => [RelativePath.make(file.file), original]))
      const expected = yield* plan(database.db, { sessionID: session.id, messageID: session.revert.messageID }).pipe(
        Effect.mapError(() => new Snapshot.Error({ operation: "restore", message: "Missing rewind boundary. No files restored." })),
      )
      yield* verify(snapshot, yield* snapshot.capture(), expected, files)
      yield* snapshot.restore({ files })
    }
    yield* bus.publish(SessionEvent.RevertEvent.Cleared, {
      sessionID: session.id,
    })
  }).pipe(instances.provide(session))
})

export const commit = Effect.fn("SessionRevert.commit")(function* (bus: Bus.Interface, session: SessionSchema.Info) {
  if (!session.revert) return
  yield* bus.publish(SessionEvent.RevertEvent.Committed, {
    sessionID: session.id,
    to: session.revert.messageID,
  })
})

// Check the entire restore set before writing. Unrelated paths may have changed.
const verify = Effect.fn("SessionRevert.verify")(function* (
  snapshot: Snapshot.Interface,
  current: Snapshot.ID | undefined,
  expected: ReadonlyMap<RelativePath, Snapshot.ID>,
  restore: ReadonlyMap<RelativePath, Snapshot.ID>,
) {
  if (!current) return yield* new Snapshot.Error({ operation: "restore", message: "Cannot verify current files. No files restored." })
  const groups = new Map<Snapshot.ID, Set<RelativePath>>()
  for (const file of restore.keys()) {
    const tree = expected.get(file)
    if (!tree) return yield* new Snapshot.Error({ operation: "restore", message: `Missing checkpoint for ${file}. No files restored.` })
    if (tree === current) continue
    const paths = groups.get(tree) ?? new Set<RelativePath>()
    paths.add(file)
    groups.set(tree, paths)
  }
  for (const [from, paths] of groups) {
    const conflict = (yield* snapshot.files({ from, to: current })).find((file) => paths.has(file))
    if (conflict) return yield* new Snapshot.Error({
      operation: "restore",
      message: `Local edits in ${conflict}. No files restored. Save your changes separately before retrying.`,
    })
  }
})

const plan = Effect.fn("SessionRevert.plan")(function* (db: Database.Interface["db"], input: BoundaryInput) {
  const boundary = yield* db
    .select({ seq: SessionMessageTable.seq })
    .from(SessionMessageTable)
    .where(and(eq(SessionMessageTable.session_id, input.sessionID), eq(SessionMessageTable.id, input.messageID)))
    .get()
    .pipe(Effect.orDie)
  if (!boundary) return yield* new MessageNotFoundError(input)
  if (input.files === false) return new Map<RelativePath, Snapshot.ID>()
  const rows = yield* db
    .select()
    .from(SessionMessageTable)
    .where(
      and(
        eq(SessionMessageTable.session_id, input.sessionID),
        eq(SessionMessageTable.type, "assistant"),
        gt(SessionMessageTable.seq, boundary.seq),
      ),
    )
    .orderBy(asc(SessionMessageTable.seq))
    .all()
    .pipe(Effect.orDie)
  const files = new Map<RelativePath, Snapshot.ID>()
  const gaps = new Map<Snapshot.ID, Map<RelativePath, Snapshot.ID>>()
  const snapshot = yield* Snapshot.Service
  for (const row of rows) {
    const message = SessionHistory.decodeMessageRowSync(row)
    if (message.type !== "assistant" || !message.snapshot?.start) continue
    for (const file of message.snapshot.files ?? []) {
      if (!files.has(file)) files.set(file, message.snapshot.start)
      const prior = input.expected?.get(file)
      if (prior && prior !== message.snapshot.start) {
        const paths = gaps.get(message.snapshot.start) ?? new Map<RelativePath, Snapshot.ID>()
        paths.set(file, prior)
        gaps.set(message.snapshot.start, paths)
      }
      if (message.snapshot.end) input.expected?.set(file, message.snapshot.end)
      else input.expected?.delete(file)
    }
  }
  for (const [current, paths] of gaps) yield* verify(snapshot, current, paths, paths)
  return files
})
