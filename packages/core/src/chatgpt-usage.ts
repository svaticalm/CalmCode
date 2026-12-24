// Only server-reported subscription windows. Never infer plan usage from API RPM or context.
type Window = { minutes: number | null; used: number; reset: number | null }
type Reading = { at: number; windows: Window[]; exhausted: boolean; retryAt: number | null }
const readings = new Map<string, Reading>()
export function observe(id: string, headers: Headers, now = Date.now()) {
  const windows: Window[] = []
  for (const name of ["primary", "secondary"]) {
    const field = (key: string) => {
      const raw = headers.get("x-codex-" + name + "-" + key)?.trim()
      return raw && /^\d+(?:\.\d+)?$/.test(raw) && Number.isFinite(Number(raw)) ? Number(raw) : null
    }
    const used = field("used-percent")
    if (used === null || used > 100) continue
    const reset = field("reset-at")
    windows.push({ used, minutes: field("window-minutes"), reset: reset && reset < 1e11 ? reset * 1000 : null })
  }
  if (windows.length) readings.set(id, { at: now, windows, exhausted: false, retryAt: null })
  else readings.delete(id)
}

export function exhausted(id: string, body: string, now = Date.now()) {
  let reset: number | null = null
  try {
    const err = JSON.parse(body)?.error
    if (Number.isSafeInteger(err?.resets_at) && err.resets_at > 0 && err.resets_at < 1e11) reset = err.resets_at * 1000
    else if (
      Number.isSafeInteger(err?.resets_in_seconds) &&
      err.resets_in_seconds > 0 &&
      err.resets_in_seconds < 31536000
    )
      reset = now + err.resets_in_seconds * 1000
  } catch {
    /* A non-JSON refusal gives no reliable reset. */
  }
  readings.set(id, { at: now, windows: [], exhausted: true, retryAt: reset })
}

export function current(id: string, now = Date.now()) {
  const r = readings.get(id)
  if (!r || (r.retryAt !== null && r.retryAt <= now)) return null
  if (r.exhausted && r.retryAt !== null) return r
  if (now - r.at > 900000) return null
  const windows = r.windows.filter((w) => w.reset === null || w.reset > now)
  return windows.length || r.exhausted ? { ...r, windows } : null
}
