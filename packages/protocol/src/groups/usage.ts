import { Location } from "@opencode/schema/location"
import { UsageLimits } from "@opencode/schema/usage-limits"
import { Schema } from "effect"
import { HttpApiEndpoint, HttpApiGroup, OpenApi } from "effect/http-api"
import { ServiceUnavailableError } from "../errors.js"
import { LocationQuery, locationQueryOpenApi } from "./location.js"

export const UsageGroup = HttpApiGroup.make("server.usage")
  .add(
    HttpApiEndpoint.get("usage.chatgpt", "/api/experimental/usage/chatgpt", {
      query: LocationQuery,
      success: Location.response(
        Schema.NullOr(
          Schema.Struct({
            reading: Schema.NullOr(
              Schema.Struct({
                at: Schema.Finite,
                exhausted: Schema.Boolean,
                retryAt: Schema.NullOr(Schema.Finite),
                windows: Schema.Array(
                  Schema.Struct({
                    minutes: Schema.NullOr(Schema.Finite),
                    used: Schema.Finite,
                    reset: Schema.NullOr(Schema.Finite),
                  }),
                ),
              }),
            ),
          }),
        ),
      ),
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({ identifier: "experimental.usage.chatgpt", summary: "Last reported ChatGPT plan usage" }),
      ),
    HttpApiEndpoint.get("usage.limits", "/api/experimental/usage/limits", {
      query: LocationQuery,
      success: Location.response(Schema.NullOr(UsageLimits.Info)),
      error: ServiceUnavailableError,
    })
      .annotateMerge(locationQueryOpenApi)
      .annotateMerge(
        OpenApi.annotations({
          identifier: "experimental.usage.limits",
          summary: "Get usage limits",
          description:
            "Return the Console budgets of the OpenCode Console workspace the location is signed in to, or null when it isn't signed in.",
        }),
      ),
  )
  .annotateMerge(
    OpenApi.annotations({
      title: "usage",
      description: "Experimental usage limit routes.",
    }),
  )
