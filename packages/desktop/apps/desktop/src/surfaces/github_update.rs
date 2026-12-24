//! Windows updates for CalmCode. All network and file verification work runs off the UI thread.
#[path = "github_release.rs"]
mod release;
use super::UpdateButton;
use crate::{
    App,
    status_toast::{self, DesktopToastAction, Entry, ToastButton},
};
use rune::Tx;
use std::{
    cell::RefCell,
    path::PathBuf,
    sync::atomic::{AtomicBool, Ordering},
    time::{Duration, Instant},
};

pub(crate) fn enabled() -> bool {
    option_env!("OPENCODE_RUNE_BUNDLE_ID") == Some("com.calmcode.desktop")
}
pub(crate) fn tr(ru: &'static str, en: &'static str) -> &'static str {
    if opencode_i18n::locale().id() == "ru" {
        ru
    } else {
        en
    }
}
fn interactive(s: &App) -> bool {
    s.persists()
        && !crate::dirs::rooted()
        && !crate::flag("--offline")
        && !std::env::var("OPENCODE_DISABLE_AUTOUPDATE")
            .is_ok_and(|s| s == "1" || s.eq_ignore_ascii_case("true"))
}
fn auto() -> bool {
    crate::plugin_host::stores::text("updater", "plugin.updater", "autoCheck")
        .and_then(|v| super::parse_bool_pref(&v))
        .unwrap_or(true)
}
thread_local! {
    static NEXT:RefCell<Option<Instant>>=const{RefCell::new(None)};
    static LAST:RefCell<String>=const{RefCell::new(String::new())};
    static PROMPT:RefCell<Option<(String,u64,release::Release,Option<PathBuf>)>>=const{RefCell::new(None)};
}
static BUSY: AtomicBool = AtomicBool::new(false);
struct Work;
impl Drop for Work {
    fn drop(&mut self) {
        BUSY.store(false, Ordering::Release)
    }
}
fn acquire() -> Option<Work> {
    if BUSY.swap(true, Ordering::AcqRel) {
        None
    } else {
        Some(Work)
    }
}

// Let a scheduled check run even when the shell would skip an otherwise idle tick.
pub(super) fn due() -> bool {
    NEXT.with_borrow(|next| next.is_none_or(|at| Instant::now() >= at))
}

pub(super) fn schedule(s: &mut App, tx: &mut Tx) {
    let now = Instant::now();
    let due = NEXT.with_borrow_mut(|n| *n.get_or_insert(now + Duration::from_secs(12)));
    if now < due {
        tx.wake_after(due - now);
        return;
    }
    let delay = Duration::from_secs(6 * 3600);
    NEXT.set(Some(now + delay));
    tx.wake_after(delay);
    if interactive(s) && auto() {
        check(s, false)
    }
}
fn show(s: &mut App, id: Option<u64>, entry: Entry, ttl: Option<f64>) -> u64 {
    if let Some(i) = id
        && status_toast::update_id(s, i, entry.clone(), ttl)
    {
        return i;
    }
    status_toast::show(s, entry, ttl)
}
fn note(s: &mut App, id: Option<u64>, text: &str) {
    show(
        s,
        id,
        Entry::new(text.to_owned(), None, false),
        Some(status_toast::DURATION),
    );
}
fn failure(s: &mut App, id: Option<u64>, reason: &str) {
    let detail = match reason {
        "network" => tr(
            "Проверьте подключение к GitHub.",
            "Check your connection to GitHub.",
        ),
        "disk" => tr(
            "Проверьте место на диске и доступ к папке.",
            "Check available disk space and folder permissions.",
        ),
        _ => tr(
            "Не удалось проверить подлинность обновления. Установка отменена.",
            "Could not verify the update. Installation cancelled.",
        ),
    };
    let mut entry = Entry::new(
        tr("Ошибка обновления", "Update failed").to_owned(),
        Some(detail.to_owned()),
        true,
    );
    entry.buttons = vec![
        ToastButton::primary(
            tr("Повторить", "Retry").to_owned(),
            DesktopToastAction::Updater(UpdateButton::Retry),
        )
        .with_key("toast-update-retry"),
    ];
    show(s, id, entry, None);
}
fn loading(title: &str, progress: Option<f32>) -> Entry {
    Entry {
        loading: true,
        progress,
        ..Entry::new(title.to_owned(), None, true)
    }
}
fn offer(s: &mut App, id: Option<u64>, r: release::Release, path: Option<PathBuf>) {
    let (label, action, detail) = if path.is_some() {
        (
            tr("Перезапустить", "Restart"),
            UpdateButton::Restart,
            tr(
                "Сохраните работу. После установки CalmCode откроется снова.",
                "Save your work. CalmCode will reopen after installation.",
            )
            .to_owned(),
        )
    } else {
        (
            tr("Скачать", "Download"),
            UpdateButton::Download,
            format!(
                "GitHub · {} {} · Windows x64",
                r.size / 1_000_000,
                tr("МБ", "MB")
            ),
        )
    };
    let mut entry = Entry::new(
        format!(
            "{} CalmCode {}",
            tr("Обновление", "Update available ·"),
            r.version
        ),
        Some(detail),
        true,
    );
    entry.buttons = vec![
        ToastButton::primary(label.to_owned(), DesktopToastAction::Updater(action))
            .with_key("toast-update-accept"),
        ToastButton::secondary(
            tr("Позже", "Later").to_owned(),
            DesktopToastAction::Updater(UpdateButton::Later),
        )
        .with_key("toast-update-later"),
    ];
    let toast = show(s, id, entry, None);
    PROMPT.set(Some((s.window.id.to_string(), toast, r, path)));
}
pub(crate) fn check(s: &mut App, manual: bool) {
    if !interactive(s) {
        if manual {
            note(
                s,
                None,
                tr(
                    "Обновления отключены для этого запуска",
                    "Updates are disabled for this run",
                ),
            )
        }
        return;
    }
    let Some(app) = s.app_handle() else { return };
    let Some(work) = acquire() else {
        if manual {
            note(
                s,
                None,
                tr(
                    "Обновление уже выполняется",
                    "An update is already in progress",
                ),
            )
        }
        return;
    };
    let old = PROMPT.with_borrow(|p| p.as_ref().filter(|v| v.0 == s.window.id).map(|v| v.1));
    let id = manual.then(|| {
        show(
            s,
            old,
            loading(tr("Проверяем GitHub…", "Checking GitHub…"), None),
            None,
        )
    });
    std::thread::spawn(move || {
        let result = release::check(super::build_version());
        app.update(move |s, _| {
            drop(work);
            if !manual && !auto() {
                return;
            }
            match result {
                Ok(Some(r)) => {
                    if manual || LAST.with_borrow(|v| v != &r.version) {
                        LAST.set(r.version.clone());
                        offer(s, id.or(old), r, None);
                    }
                }
                Ok(None) if manual => note(
                    s,
                    id,
                    &format!(
                        "CalmCode {} · {}",
                        super::build_version(),
                        tr("Установлена последняя версия", "Up to date")
                    ),
                ),
                Err(err) if manual => failure(s, id, err),
                _ => {}
            }
        });
    });
}

pub(super) fn pressed(s: &mut App, id: u64, button: UpdateButton, tx: &mut Tx) {
    status_toast::dismiss_id(s, id);
    tx.animated();
    if button == UpdateButton::Retry {
        return check(s, true);
    }
    let Some((_, _, r, path)) =
        PROMPT.with_borrow_mut(|p| p.take_if(|v| v.0 == s.window.id && v.1 == id))
    else {
        return;
    };
    if button == UpdateButton::Later {
        return;
    }
    let Some(app) = s.app_handle() else { return };
    let Some(work) = acquire() else { return };
    let Some(dir) = crate::dirs::updates() else {
        return failure(s, None, "disk");
    };
    let title = tr("Скачиваем CalmCode", "Downloading CalmCode");
    let toast = show(
        s,
        None,
        loading(
            if path.is_some() {
                tr("Проверяем установщик…", "Verifying installer…")
            } else {
                title
            },
            None,
        ),
        None,
    );
    std::thread::spawn(move || {
        if let Some(path) = path {
            let verified = release::verified(&path, &r);
            app.update(move |s, _| {
                let Ok(lock) = verified else {
                    return failure(s, Some(toast), "checksum");
                };
                status_toast::dismiss_id(s, toast);
                let Some(handle) = s.app_handle() else { return };
                let next = handle.clone();
                handle.request_quit_then(rune::QuitReason::Update, move |approved| {
                    if !approved {
                        return;
                    }
                    let started = run_setup(path);
                    drop(lock);
                    if started.is_ok() {
                        next.quit()
                    } else {
                        next.cancel_quit();
                        next.update(|s, _| failure(s, None, "disk"));
                    }
                    drop(work);
                });
            });
            return;
        }
        let mut last = 0;
        let result = release::download(&dir, &r, |done| {
            let percent = done * 100 / r.size;
            if percent == last {
                return;
            }
            last = percent;
            app.update(move |s, _| {
                status_toast::update_id(
                    s,
                    toast,
                    loading(
                        &format!("{title} · {percent}%"),
                        Some(percent as f32 / 100.0),
                    ),
                    None,
                );
            });
        });
        app.update(move |s, _| {
            drop(work);
            match result {
                Ok(file) => offer(s, Some(toast), r, Some(file)),
                Err(err) => failure(s, Some(toast), err),
            }
        });
    });
}

fn run_setup(path: PathBuf) -> std::io::Result<()> {
    use std::os::windows::process::CommandExt;
    let exe = std::env::current_exe()?;
    let folder = exe.parent().ok_or(std::io::ErrorKind::NotFound)?;
    if !folder.join("calmcode-cli.version").is_file() {
        return Err(std::io::ErrorKind::NotFound.into());
    }
    // NSIS requires /D to be the last, unquoted argument, even when it contains spaces.
    std::process::Command::new(path)
        .arg(format!("/UPDATEPID={}", std::process::id()))
        .raw_arg("/D=".to_owned() + folder.to_str().ok_or(std::io::ErrorKind::InvalidInput)?)
        .spawn()?;
    Ok(())
}
