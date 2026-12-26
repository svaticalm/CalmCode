const ui = require("@opencode/ui")

module.exports = ({ ctx, tr, current, Composer, Dialog }) => {
  const Audio = ctx.GetService("Audio")
  const App = ctx.GetService("App")
  const Process = ctx.GetService("Process")
  const System = ctx.GetService("System")
  const recording = ctx.CreateSignal()
  let active = null
  const report = (body) => Dialog.AlertAsync({ title: tr("Диктовка", "Dictation"), body })
  const cancel = (job) => {
    if (active !== job) return
    clearTimeout(job.timer)
    clearTimeout(job.tick)
    active = null
    if (job.capture && !job.busy) job.capture.Cancel()
    recording.Fire()
  }
  const finish = async (job) => {
    if (active !== job || !job.capture || job.busy) return
    job.busy = true
    clearTimeout(job.timer)
    clearTimeout(job.tick)
    recording.Fire()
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
      recording.Fire()
    }
  }
  const start = async (id, insert) => {
    if (active) return
    const job = { id, insert, time: "0:00" }
    active = job
    recording.Fire()
    try {
      const capture = await Audio.StartCaptureAsync({ format: "wav", channels: 1, sampleRate: 16000, maxSeconds: 120 })
      if (!capture) throw new Error("mic")
      if (active !== job) return capture.Cancel()
      job.capture = capture
      const since = Date.now()
      const tick = () => {
        if (job !== active || job.busy) return
        const ms = Math.max(0, Date.now() - since)
        const elapsed = Math.floor(ms / 1000)
        job.time = Math.floor(elapsed / 60) + ":" + String(elapsed % 60).padStart(2, "0")
        job.tick = setTimeout(tick, 1000 - ms % 1000)
        recording.Fire()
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
    recording.Version()
    const job = active?.id === id ? active : null
    const elsewhere = !!active && !job
    const busy = job && (job.busy || !job.capture)
    const label = !job ? tr("Диктовка · автоопределение языка", "Dictation · auto-detect language")
      : job.busy ? tr("Распознаю…", "Transcribing…")
      : !job.capture ? tr("Запуск…", "Starting…") : tr("Завершить диктовку", "Finish dictation")
    const hint = elsewhere ? tr("Диктовка в другом чате", "Dictation active in another chat") : label
    return ui.row({ key: key + "-group", align: "center", gap: 4, pl: 4, pr: 10 }, [
      ...(job ? [
        ui.text(job.busy ? label : job.capture ? job.time : label + "  " + job.time, {
          key: key + "-status", role: "status", size: 12, weight: "medium", color: "text-interactive",
        }),
        ui.iconButton({
          key: key + "-cancel", icon: "close", variant: "ghost-muted", size: "small",
          label: tr("Отменить диктовку", "Cancel dictation"), help: tr("Отменить диктовку", "Cancel dictation"), onPress: () => cancel(job),
        }),
      ] : []),
      ui.iconButton({
        key, icon: job ? "calm-stop" : "calm-mic", size: "small", variant: job ? "danger" : "ghost-muted",
        label: hint, help: hint, disabled: elsewhere || !!busy, onPress: () => job ? finish(job) : start(id, insert),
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
