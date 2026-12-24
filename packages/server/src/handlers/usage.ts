import * as ChatGPTUsage from "@opencode/core/chatgpt-usage"
import { Credential } from "@opencode/core/credential"
import { Integration } from "@opencode/core/integration"
import { UsageLimits } from "@opencode/core/usage-limits"
import { ServiceUnavailableError } from "@opencode/protocol/errors"
import { Effect } from "effect"
import { HttpApiBuilder } from "effect/http-api"
import { Api } from "../api"
import { response } from "../location"

export const UsageHandler = HttpApiBuilder.group(Api, "server.usage", (handlers) =>
  Effect.gen(function* () {
    return handlers
      .handle("usage.chatgpt", () =>
        response(
          Effect.gen(function* () {
            const integrations = yield* Integration.Service
            const connection = yield* integrations.connection.active(Integration.ID.make("openai"))
            if (connection?.type !== "credential" || connection.method !== "oauth") return null
            const credentials = yield* Credential.Service
            const value = (yield* credentials.get(connection.id))?.value
            if (value?.type !== "oauth" || value.methodID !== "chatgpt-token-sharing") return null
            return { reading: ChatGPTUsage.current(connection.id) }
          }),
        ),
      )
      .handle(
        "usage.limits",
        Effect.fn("server.usage.limits")(function* () {
          const limits = yield* UsageLimits.Service
          return yield* response(
            limits.get().pipe(
              Effect.map((info) => info ?? null),
              Effect.mapError((error) => new ServiceUnavailableError({ message: error.message, service: "opencode" })),
            ),
          )
        }),
      )
  }),
)
