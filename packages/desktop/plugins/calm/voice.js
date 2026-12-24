const ui = require("@opencode/ui")

module.exports = ({ ctx, tr, current, Composer, refresh, Dialog }) => {
  const Audio = ctx.GetService("Audio")
  const App = ctx.GetService("App")
  const Process = ctx.GetService("Process")
  const System = ctx.GetService("System")
  let active = null
  const report = (body) => Dialog.AlertAsync({ title: tr("Диктовка", "Dictation"), body })
  const cancel = (job) => {
    if (active !== job) return
    clearTimeout(job.timer)
    clearTimeout(job.tick)
    active = null
    if (job.capture && !job.busy) job.capture.Cancel()
    refresh()
  }
  const finish = async (job) => {
    if (active !== job || !job.capture || job.busy) return
    job.busy = true
    clearTimeout(job.timer)
    clearTimeout(job.tick)
    refresh()
    const file = "voice-" + System.RandomId() + ".wav"
    const temp = { temp: true }
    try {
      const wav = await job.capture.StopAsync()
      if (active !== job) return
      if (!wav || wav.length < 6400) return report(tr("Запись слишком короткая", "Recording too short"))
      const saved = await App.WriteDataFileAsync(file, wav, temp)
      if (active !== job) return
      if (!saved.ok) throw new Error("wav")
      const result = await Process.RunAsync({
        program: "calmcode-dictate", args: [App.TempDir() + "/" + file], timeout: 90000,
      })
      if (active !== job) return
      if (!result.ok) throw new Error("recognizer")
      const text = result.stdout.trim()
      if (!text) return report(tr("Не удалось разобрать речь", "No speech detected"))
      if (active === job && !job.insert(text)) {
        return report(tr("Чат сменился. Текст записи", "Chat changed. Transcript") + "\n\n" + text)
      }
    } catch (_) {
      if (active === job) return report(tr("Проверьте установку локальной модели и доступ к аудио.", "Check the local model installation and audio access."))
    } finally {
      try { await App.DeleteDataFileAsync(file, temp) } catch (_) {}
      if (active === job) active = null
      refresh()
    }
  }
  const start = async (id, insert) => {
    if (active) return
    const job = { id, insert }
    active = job
    refresh()
    try {
      const capture = await Audio.StartCaptureAsync({ format: "wav", channels: 1, sampleRate: 16000, maxSeconds: 120 })
      if (!capture) throw new Error("mic")
      if (active !== job) return capture.Cancel()
      job.capture = capture
      const since = Date.now()
      const tick = () => {
        if (job !== active || job.busy) return
        const elapsed = Math.floor((Date.now() - since) / 1000)
        job.time = Math.floor(elapsed / 60) + ":" + String(elapsed % 60).padStart(2, "0")
        job.tick = setTimeout(tick, 1000)
        refresh()
      }
      tick()
      job.timer = setTimeout(() => finish(job), 119000)
    } catch (_) {
      if (active !== job) return
      cancel(job)
      await report(tr("Микрофон недоступен. Проверьте разрешения Windows.", "Microphone unavailable. Check Windows permissions."))
    }
  }
  const button = (id, insert, key) => {
    const job = active
    const busy = job && (job.busy || !job.capture)
    const label = !job ? tr("Диктовка · автоопределение языка", "Dictation · auto-detect language")
      : job.busy ? tr("Распознаю…", "Transcribing…")
      : !job.capture ? tr("Запуск…", "Starting…") : tr("Завершить диктовку", "Finish dictation")
    const own = job && id === job.id
    const hint = job && !own ? tr("Другой чат · ", "Other chat · ") + label : label
    return ui.row({ key: key + "-group", align: "center", gap: 4, pl: 4, pr: 10 }, [
      ...(job ? [
        ui.text(busy ? label : job.time, {
          key: key + "-status", role: "status", size: 12, weight: "medium", color: "accent",
        }),
        ui.iconButton({
          key: key + "-cancel", icon: "close", variant: "ghost-muted", size: "small",
          label: tr("Отменить диктовку", "Cancel dictation"), help: tr("Отменить диктовку", "Cancel dictation"), onPress: () => cancel(job),
        }),
      ] : []),
      ui.iconButton({
        key, icon: job ? "calm-stop" : "calm-mic", size: "small", variant: job ? "danger" : "ghost-muted",
        label: hint, help: hint, disabled: !!busy, onPress: () => job ? finish(job) : start(id, insert),
      }),
    ])
  }
  ctx.AddSlot({
    id: "voice", at: "composer.toolbar", order: 90,
    render: (_, props) => {
      const target = () => JSON.stringify([current()?.serverId, current()?.id, Composer.Directory()])
      const id = target()
      return button(id, (text) => {
        if (target() !== id || !Composer.Active()) return false
        Composer.InsertText((Composer.Text() ? " " : "") + text)
        Composer.Focus()
        return true
      }, "main-dictate")
    },
  })
  return button
}
