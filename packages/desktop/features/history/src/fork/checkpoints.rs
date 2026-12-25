//! Session checkpoints reuse the measured history overlay and the guarded rewind operation.
use super::*;
use opencode_ui::{
    palette::kit,
    widgets::{BODY, BODY_MED, button},
};
use rune_kit::ButtonVariant;
use session_view::turn_diff::{State, TurnDiffStatus};

fn l(ru: &'static str, en: &'static str) -> &'static str {
    if opencode_i18n::locale().id() == "ru" {
        ru
    } else {
        en
    }
}
pub fn title() -> &'static str {
    l("Контрольные точки", "Checkpoints")
}

pub(super) struct Panel {
    server: String,
    sid: String,
    points: Vec<ForkableMessage>,
    index: usize,
    preview: bool,
    revision: u64,
}
pub fn open_panel(host: &mut dyn ForkHost, sid: &str, point: Option<&str>, tx: &mut Tx) {
    if !host.is_session_open(sid) || host.fork().is_pending() {
        return;
    }
    let Some(t) = host.transcript(sid) else {
        return;
    };
    let revision = t.structural_rev();
    let points = messages(host);
    if points.is_empty() {
        return;
    }
    let index = point.and_then(|id| points.iter().position(|m| m.id == id));
    let panel = Panel {
        server: host.checkpoint_host().rewind_server().to_owned(),
        sid: sid.to_owned(),
        points,
        index: index.unwrap_or(0),
        preview: index.is_some(),
        revision,
    };
    if open(host, tx) {
        let f = host.fork_mut();
        f.search.focused = false;
        f.checkpoints = Some(panel);
    }
}
fn valid(host: &dyn ForkHost, c: &Panel) -> bool {
    let h = host.checkpoint_host();
    h.rewind_server() == c.server
        && host.is_session_open(&c.sid)
        && host
            .transcript(&c.sid)
            .is_some_and(|t| t.structural_rev() == c.revision)
        && !host.checkpoint_running(&c.sid)
        && !h.rewind().busy_on(&c.server, &c.sid)
}
fn restore(host: &mut dyn ForkHost, tx: &mut Tx) {
    let Some(c) = &host.fork().checkpoints else {
        return;
    };
    if !c.preview || !valid(host, c) {
        return;
    }
    let sid = c.sid.clone();
    let mid = c.points[c.index].id.clone();
    close_tx(host, false, tx);
    tx.animated();
    crate::rewind::rewind_to(host.checkpoint_mut(), &sid, &mid, tx);
}
fn select(host: &mut dyn ForkHost, index: usize, preview: bool, tx: &mut Tx) {
    let Some(c) = &mut host.fork_mut().checkpoints else {
        return;
    };
    if index >= c.points.len() {
        return;
    }
    c.index = index;
    c.preview = preview;
    tx.instant();
    if preview {
        tx.scroll_to_y("checkpoint-files", 0.0)
    } else {
        tx.scroll_into_view_in("checkpoint-list", format!("cp-{index}"))
    }
}
pub(super) fn key_event(host: &mut dyn ForkHost, ev: &KeyEvent, tx: &mut Tx) -> bool {
    let Some(c) = &host.fork().checkpoints else {
        return false;
    };
    let i = c.index;
    match ev.key {
        Key::Escape if c.preview => select(host, i, false, tx),
        Key::Escape => close_tx(host, true, tx),
        Key::Down if !c.preview => select(host, i + 1, false, tx),
        Key::Up if !c.preview => select(host, i.saturating_sub(1), false, tx),
        Key::Enter if !c.preview => select(host, i, true, tx),
        _ => return false,
    }
    true
}
fn preview(host: &dyn ForkHost, p: &Pal, c: &Panel) -> (Vec<El>, bool) {
    let mut files = std::collections::BTreeMap::new();
    let mut partial = c.index >= 12;
    for m in c.points[..=c.index].iter().rev().take(12) {
        match host.checkpoint_diff(&c.sid, &m.id) {
            State::Ready(items) => {
                for file in items {
                    let Some(path) = file.file.as_deref() else {
                        partial = true;
                        continue;
                    };
                    let status = match file.status {
                        Some(TurnDiffStatus::Added) => l("Создан", "Added"),
                        Some(TurnDiffStatus::Deleted) => l("Удалён", "Deleted"),
                        _ => l("Изменён", "Modified"),
                    };
                    files
                        .entry(path)
                        .and_modify(|v| *v = l("Несколько правок", "Multiple edits"))
                        .or_insert(status);
                }
            }
            _ => partial = true,
        }
    }
    let mut rows = Vec::new();
    for (i, (path, status)) in files.into_iter().enumerate() {
        rows.push(
            row()
                .key(format!("file-{i}"))
                .w_full()
                .h(dlg::COMPACT_ROW_H)
                .center_y()
                .gap(10.0)
                .px(10.0)
                .child(
                    text(path.to_owned())
                        .font(UI)
                        .color(p.text)
                        .grow(1.0)
                        .shrink()
                        .min_w(0.0)
                        .truncate(),
                )
                .child(text(status).font(BODY).color(p.muted)),
        );
    }
    if rows.is_empty() {
        rows.push(
            text(if partial {
                l("Список файлов недоступен", "File list unavailable")
            } else {
                l("Нет изменений в снимках", "No changes in snapshots")
            })
            .font(BODY)
            .color(p.muted)
            .px(10.0)
            .h(dlg::COMPACT_ROW_H),
        )
    }
    (rows, partial)
}
pub(super) fn render<H: ForkHost + 'static>(s: &H, p: &Pal, cx: &Cx<H>, c: &Panel) -> [El; 2] {
    let win = dialog_window(cx, s.zoom());
    let size = DialogSize::Large;
    let w = size.width(win[0]);
    let i = c.index;
    let detail = c.preview;
    let label = if detail {
        l("Вернуться к точке?", "Restore checkpoint?")
    } else {
        title()
    };
    let mut head = row()
        .key("cp-head")
        .w_full()
        .center_y()
        .gap(10.0)
        .px(16.0)
        .h(54.0);
    if detail {
        head = head.child(
            dlg::dialog_back_button(p, "cp-back")
                .on_press(move |s: &mut H, tx: &mut Tx| select(s, i, false, tx)),
        )
    }
    head = head
        .child(text(label).font(BODY_MED).color(p.text).grow(1.0))
        .child(
            dlg::dialog_close_button(p, "cp-close")
                .on_press(|s: &mut H, tx: &mut Tx| close_tx(s, true, tx)),
        );
    let (rows, partial) = if detail {
        preview(s, p, c)
    } else {
        (
            c.points
                .iter()
                .enumerate()
                .map(|(n, m)| {
                    dlg::compact_option_row(p, format!("cp-{n}"), m.text.clone(), n == i, 10.0)
                        .child(rune::icon(&ic::RESET, 14.0).color(if n == i {
                            p.accent
                        } else {
                            p.icon_muted
                        }))
                        .child(
                            text(m.text.clone())
                                .font(UI)
                                .color(p.text)
                                .truncate()
                                .grow(1.0)
                                .shrink()
                                .min_w(0.0),
                        )
                        .child(
                            text(m.time.clone())
                                .font(dlg::COMPACT_TIME_STYLE)
                                .color(p.muted),
                        )
                        .on_press(move |s: &mut H, tx: &mut Tx| select(s, n, true, tx))
                })
                .collect(),
            false,
        )
    };
    let height = dlg::compact_rows_height(rows.len())
        .min((size.height(win[1]) - if detail { 255.0 } else { 100.0 }).max(42.0));
    let scroll = dlg::compact_listbox_scroll::<H>(
        if detail {
            "checkpoint-files"
        } else {
            "checkpoint-list"
        },
        label,
        p,
        height,
        dlg::compact_results_col("cp-rows").children(rows),
    );
    let note = if detail {
        format!(
            "{} · {}",
            l("Изменения с запроса", "Changes since prompt"),
            c.points[i].text
        )
    } else {
        l(
            "Выберите запрос. Можно вернуться к состоянию перед ним.",
            "Select a prompt to return to the state before it.",
        )
        .to_owned()
    };
    let mut card = dlg::compact_list_surface(p, "fork-dialog", label)
        .w(w)
        .child(head)
        .child(
            text(note)
                .font(BODY)
                .color(p.muted)
                .truncate()
                .px(16.0)
                .pb(12.0),
        )
        .child(rune::hairline(p.border).w_full().mb(6.0))
        .child(scroll);
    if detail {
        let ok = valid(s, c);
        let info = if !ok {
            l(
                "Сессия активна или изменилась. Откройте точки заново после остановки.",
                "Session active or changed. Reopen after it stops.",
            )
        } else if partial {
            l(
                "Список неполный. Проверьте изменения вручную перед откатом.",
                "Partial list. Check the changes manually before restoring.",
            )
        } else {
            l(
                "Игнорируемые и новые файлы больше 2 МиБ могут остаться без изменений.",
                "Ignored files and new files over 2 MiB may be unchanged.",
            )
        };
        let action = button(l("Откатить", "Restore"), ButtonVariant::Neutral)
            .disabled(!ok)
            .on_press(|s: &mut H, tx: &mut Tx| restore(s, tx))
            .build(&kit(p));
        let cancel = button(l("Отмена", "Cancel"), ButtonVariant::Ghost)
            .on_press(|s: &mut H, tx: &mut Tx| close_tx(s, true, tx))
            .build(&kit(p));
        card=card.child(rune::hairline(p.border).w_full()).child(rune::col().px(16.0).py(12.0).gap(5.0).w_full()
            .child(text(l("Откат затронет чат и файлы с этого запроса. При конфликте он остановится.","Rewinds chat and files from this prompt. Conflicts stop the restore.")).font(BODY).color(p.text))
            .child(text(info).font(BODY).color(if partial||!ok{p.accent}else{p.muted})))
            .child(row().w_full().center_y().gap(8.0).px(14.0).pb(14.0).child(rune::el().grow(1.0)).child(cancel).child(action));
    }
    let dialog = card.modal_tx(true, |s: &mut H, tx: &mut Tx| close_tx(s, true, tx));
    let [scrim, card] = dlg::compact_modal_layer("fork-scrim", p, size, win, dialog);
    [scrim, card.raise()]
}
