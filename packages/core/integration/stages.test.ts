import { expect, test } from "bun:test"

const launch = require("../../desktop/plugins/calm/launch.js")

for (const allow of [false, true]) {
  test("review in the task worktree with approval " + allow, async () => {
    let saved: unknown
    let usage: unknown
    const events: string[] = []
    const calls: any[] = []
    const plugin = launch({
      ctx: {
        GetService: () => ({ Value: () => ({ Get: () => saved, Set: (v: unknown) => (saved = v) }) }),
        Disposing: { Connect() {} },
      },
      Server: {
        IsLocal: () => true,
        CanWrite: () => true,
        async RequestAsync(method: string, path: string, body: unknown) {
          calls.push({ method, path, body })
          const report = { text: "Review", acceptance: [{ text: "Check", required: true, method: "human", result: "pending" }] }
          const data = path.includes("/message?")
            ? [{ type: "assistant", outcome: "succeeded", content: [{ type: "text", text: JSON.stringify(report) }] }]
            : { id: "sid", tokens: { input: 5, output: 4, reasoning: 3, cache: { read: 2, write: 1 } }, cost: 0.02 }
          return { ok: true, json: { data } }
        },
      },
      Dialog: { ConfirmAsync: async () => allow },
      tr: (_: string, en: string) => en,
      async rpc(_: string, request: any) {
        events.push(request.event)
        usage = request.args.usage
        if (request.event === "poll" && request.args.stages === 1)
          return {
            id: 1, state: "queued", mode: "read", model: "test/model", folder: "base", directory: "review-tree",
            ref: "CD-1", title: "Task", flow: { step: 2, total: 2, role: "reviewer", worktree: true },
          }
        return { state: request.event === "accept" ? "starting" : "running" }
      },
    })
    await plugin.tick(true)
    expect(events).toEqual(allow ? ["poll", "accept", "started", "done"] : ["poll", "stopped"])
    if (!allow) return expect(calls).toHaveLength(0)
    expect(usage).toEqual({ tokens: 15, usd: 0.02 })
    expect(calls[0].body.location.directory).toBe("review-tree")
    expect(calls[0].body.title).toContain("2/2 · reviewer")
    expect(calls[0].body.permissions.map((p: any) => p.action)).toEqual(["*", "read", "glob", "grep"])
    expect(calls[0].body.permissions[0].effect).toBe("deny")
  })
}
