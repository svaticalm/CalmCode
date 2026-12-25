import { createInterface } from "node:readline"
import { join } from "node:path"
import { catalog } from "./catalog"
import { Service, problem, type Input } from "./service"

const root = process.env.LOCALAPPDATA
if (!root) process.exit(1)
const service = new Service(join(root, "CalmCode", "Integrations"))
const input = createInterface({ input: process.stdin, crlfDelay: Infinity })
const controller = new AbortController()
let running = false
function send(out: unknown) {
  process.stdout.write(JSON.stringify(out) + "\n")
}
input.on("line", async (line) => {
  if (line === "cancel") {
    controller.abort()
    return
  }
  if (running) return
  running = true
  try {
    const req: Input = JSON.parse(line)
    const result =
      ["catalog", "catalogInstall", "catalogRemove"].includes(req.action) ? catalog(req) :
      req.action === "login"
        ? await service.login((device) => send({ device }), controller.signal)
        : await service.run(req)
    send({ result })
  } catch (e) {
    send({ error: controller.signal.aborted ? "cancelled" : problem(e) })
  } finally {
    input.close()
    service.db.close()
    process.stdin.pause()
  }
})
input.on("close", () => {
  if (!running) controller.abort()
})
