import { OpenApi } from "effect/http-api"
import { ClientApi } from "../src/client.js"
import { liftParameterDescriptions } from "./openapi-parameters.js"
import { stabilizeOpenApi } from "./openapi-stabilize.js"

export const schema = liftParameterDescriptions(stabilizeOpenApi(OpenApi.fromApi(ClientApi)))
