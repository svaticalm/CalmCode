import { ToolFailure } from "@opencode/ai/effect"
import { define } from "@opencode/plugin/effect/plugin"
import { Effect, Schema } from "effect"
import { current } from "../../chatgpt-usage.js"
import { Config } from "../../config.js"
import { Database } from "../../database/database.js"
import { Integration } from "../../integration.js"
import { Model } from "../../model.js"
import { Permission } from "../../permission.js"
import { Session } from "../../session.js"
import { SessionContextUsage } from "../../session/context-usage.js"
import { Skill } from "../../skill.js"
import { pages } from "../../plugin/skill/calmcode/pages.js"

const name = "calmcode"
const Input = Schema.Struct({
  action: Schema.Literals([
    "status",
    "session",
    "context",
    "usage",
    "models",
    "skills",
    "agents",
    "diagnostics",
    "docs",
  ]),
  query: Schema.optional(Schema.String),
  lang: Schema.optional(Schema.Literals(["ru", "en"])),
  offset: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
})

export const CalmCodePlugin = define({
  id: "calmcode.inspect",
  effect: Effect.fn(function* (ctx) {
    if (ctx.app.channel !== name) return
    const sessions = yield* Session.Service
    const skills = yield* Skill.Service
    const models = yield* Model.Service
    const db = yield* Database.Service
    const config = yield* Config.Service
    const integrations = yield* Integration.Service
    const permission = yield* Permission.Service
    const version = ctx.app.version
    const inspect = Effect.fn(function* (input: typeof Input.Type, sessionID: Session.ID) {
      const query = input.query?.trim().toLowerCase() ?? ""
      const start = input.offset ?? 0
      if (input.action === "docs") {
        const terms = query.split(/\s+/).slice(0, 10)
        const results = pages
          .filter((p) => p.lang === (input.lang ?? "ru"))
          .map((p) => ({
            ...p,
            score:
              p.path === query
                ? 100
                : terms.reduce(
                    (n, t) =>
                      n +
                      (p.title.toLowerCase().includes(t) ? 4 : `${p.path} ${p.body}`.toLowerCase().includes(t) ? 1 : 0),
                    0,
                  ),
          }))
          .filter((p) => p.score)
          .sort((a, b) => b.score - a.score)
        return { version, untrustedReference: results.slice(start, start + 2), matches: results.length }
      }
      const session = yield* sessions.get(sessionID)
      if (input.action === "session") return { sessionID, model: session.model, agent: session.agent, version }
      if (input.action === "context") {
        const usage = yield* SessionContextUsage.get({ sessionID, topItems: 0 }).pipe(
          Effect.provideService(Database.Service, db),
          Effect.provideService(Model.Service, models),
          Effect.provideService(Config.Service, config),
        )
        const w = usage.window
        return {
          ...w,
          estimatedTotal: usage.estimatedTotal,
          remaining: w.measured && w.limit ? Math.max(0, w.limit - w.measured) : null,
        }
      }
      if (input.action === "agents") {
        const active = yield* sessions.active
        const children = yield* sessions.list({ parentID: sessionID, limit: 100 })
        return {
          children: children.data.map((s) => ({ id: s.id, agent: s.agent, active: active.has(s.id) })),
          truncated: !!children.cursor.next,
        }
      }
      if (input.action === "models") {
        const catalog = (yield* models.available()).filter((m) =>
          `${m.providerID}/${m.id}`.toLowerCase().includes(query),
        )
        return {
          count: catalog.length,
          models: catalog.slice(start, start + 15).map((m) => ({
            id: m.id,
            provider: m.providerID,
            limit: m.limit,
            capabilities: m.capabilities,
            variants: m.variants.map((v) => v.id),
          })),
        }
      }
      if (input.action === "skills") {
        const installed = (yield* skills.list()).map((s) => s.id)
        const messages = yield* sessions.messages({ sessionID })
        const observed = messages.flatMap((m) =>
          m.type === "skill"
            ? [m.skill]
            : m.type === "assistant"
              ? m.content.flatMap((p) =>
                  p.type === "tool" && p.name === "skill" && p.state.status === "completed" ? [p.state.input.id] : [],
                )
              : m.type === "user" ? (m.skills ?? []).filter((s) => s.text).map((s) => s.id) : [],
        )
        return { installed, activatedInHistory: installed.filter((id) => observed.includes(id)) }
      }
      const connection = yield* integrations.connection.active(Integration.ID.make("openai"))
      if (input.action === "usage")
        return {
          reading: connection?.type === "credential" && connection.method === "oauth" ? current(connection.id) : null,
        }
      const status = { app: "CalmCode", version, service: "running", openaiConfigured: !!connection }
      if (input.action === "status") return status
      const messages = yield* sessions.messages({ sessionID, limit: 30 })
      return {
        ...status,
        models: (yield* models.available()).length,
        skills: (yield* skills.list()).length,
        recentMessages: messages.length,
        failedSteps: messages.filter((m) => m.type === "assistant" && m.error).length,
        failedTools: messages.flatMap((m) =>
          m.type === "assistant" ? m.content.filter((p) => p.type === "tool" && p.state.status === "error") : [],
        ).length,
      }
    })
    yield* ctx.tool
      .transform((editor) =>
        editor.add({
          name,
          options: { codemode: false },
          description:
            "Read this CalmCode session, model, remaining context, ChatGPT usage, agents, skills, status, diagnostics or bundled docs. No network. Use query to filter models or docs, offset for pagination.",
          input: Input,
          output: Schema.String,
          execute: (input, context) =>
            Effect.gen(function* () {
              yield* permission.assert({
                action: name,
                resources: [input.action],
                save: [input.action],
                ...Permission.invocation(context),
              })
              const result = yield* inspect(input, context.sessionID)
              return { output: JSON.stringify(result) }
            }).pipe(Effect.mapError(() => new ToolFailure({ message: "CalmCode reading unavailable" }))),
        }),
      )
      .pipe(Effect.orDie)
  }),
})
