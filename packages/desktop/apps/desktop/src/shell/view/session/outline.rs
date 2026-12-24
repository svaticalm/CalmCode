use super::*;
use opencode_kit::model::{Message, Part};

const MARK: rune::Icon = rune::Icon {
    name: "calm-bookmark", view: 24.0,
    body: r#"<path d="M6 4Q6 3 8 3H16Q18 3 18 5V21L12 17L6 21Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>"#,
};

pub(super) fn button(s: &App, p: &Pal, sid: &str, mid: &str) -> El {
    let pin = format!("{sid}/{mid}");
    let pinned = s.settings.calm_bookmarks.contains(&pin);
    let title = match (opencode_i18n::locale().id() == "ru", pinned) {
        (true, false) => "Закрепить сообщение",
        (true, true) => "Открепить сообщение",
        (false, false) => "Pin message",
        (false, true) => "Unpin message",
    };
    session_view::timeline::user_action_button(p, format!("calm-pin-{mid}"), title)
        .child(icon(&MARK, 14.0).color(if pinned { p.accent } else { p.icon_muted }))
        .on_press(move |s: &mut App, _: &mut Tx| toggle(s, &pin))
}

fn toggle(s: &mut App, pin: &str) {
    s.change_settings(|settings| {
        if !settings.calm_bookmarks.remove(pin) { settings.calm_bookmarks.insert(pin.to_owned()); }
    });
}

fn show_pins(s: &mut App, sid: &str, tx: &mut Tx) {
    use crate::popup::{Menu, Item, PopupAnchor};
    let ru = opencode_i18n::locale().id() == "ru";
    let mut entries = Vec::new();
    let prefix = format!("{sid}/");
    for key in s.settings.calm_bookmarks.range(prefix.clone()..).take_while(|k| k.starts_with(&prefix)) {
        let mid = &key[prefix.len()..];
        let caption = crate::popup::context::message_role_and_text(s, sid, mid)
            .map(|(role, body)| {
                let author = match (role, ru) { ("user", true) => "Вы", ("user", false) => "You", _ => "CalmCode" };
                format!("{author}  ·  {}", snippet(&body, 72))
            }).unwrap_or_else(|| mid.to_owned());
        entries.push((mid.to_owned(), caption));
    }
    let session = sid.to_owned();
    let placeholder = if ru { "Поиск по закреплённым" } else { "Search pinned messages" };
    let rows = move |_: &App, query: &str| {
        let query = query.trim().to_lowercase();
        let mut menu = Menu::new(if ru { "Закреплённые сообщения" } else { "Pinned messages" }).min_width(320.0);
        for (mid, caption) in &entries {
            if query.is_empty() || caption.to_lowercase().contains(&query) {
                menu = menu.item(Item::new(mid.clone(), caption.clone()));
            }
        }
        menu
    };
    crate::popup::open_searchable(s, placeholder, rows, PopupAnchor::Key("calm-pins".into()), tx, move |s: &mut App, picked, tx| {
        if let Some(mid) = picked {
            let server = crate::servers::runtime::active(s).clone();
            crate::plugin_host::services::timeline::scroll_to_message(s, server, session.clone(), mid.to_owned(), true, tx);
        }
    });
}

fn snippet(value: &str, max: usize) -> String {
    let line: String = value.chars().take(max * 2).collect();
    let mut result = line.replace("**", "").replace('`', "").split_whitespace().collect::<Vec<_>>().join(" ");
    if let Some((at, _)) = result.char_indices().nth(max) {
        result.truncate(at);
        result.push('…');
    }
    result
}

pub(super) fn rail(s: &App, p: &Pal, sid: &str) -> Option<El> {
    let t = s.transcripts.get(sid)?;
    let [_, _, width, height] = rune::memo::layout_with("timeline-stack", |r| r).unwrap_or([0., 0., 800., 480.]);
    if width < 555.0 || height < 180.0 { return None; }
    let limit = (((height - 178.0) / 17.0) as usize).clamp(2, 36);
    let ru = opencode_i18n::locale().id() == "ru";
    let pins = &s.settings.calm_bookmarks;
    // Refresh a streamed preview until its visible prefix fills up.
    let tail = match t.messages.last() {
        Some(Message::Assistant(a)) => a.parts.iter().rev().find_map(|part| match part {
            Part::Text { text } => Some((a.parts.len(), text.len().min(832), text.is_settled())),
            _ => None,
        }),
        _ => None,
    };
    let version = (sid, t.structural_rev(), (t.messages.len(), tail), limit, p.dark, p.theme, p.generation, ru, rune::Tracked::version(&s.settings));
    Some(rune::memo("calm-outline", version, || {
        // Keep only visible rows. Most sessions have no pins, so avoid per-turn strings.
        let prefix = format!("{sid}/");
        let has_pins = pins.range(prefix.clone()..).next().is_some_and(|k| k.starts_with(&prefix));
        let mut selected = Vec::with_capacity(limit);
        let mut recent = Vec::with_capacity(limit);
        let mut end = t.messages.len();
        let mut count = 0usize;
        for (index, msg) in t.messages.iter().enumerate().rev() {
            if let Message::User { id, .. } = msg {
                let row = (count, index, end, id);
                if has_pins && selected.len() < limit && pins.contains(&format!("{prefix}{id}")) {
                    selected.push(row);
                } else if recent.len() < limit {
                    recent.push(row);
                }
                count += 1;
                end = index;
            }
        }
        selected.extend(recent.into_iter().take(limit - selected.len()));
        selected.sort_unstable_by_key(|row| std::cmp::Reverse(row.0));
        let mut rail = col().key("calm-outline").absolute(2.0, 68.0).w(22.0).paint_order(6);
        if has_pins {
            let session = sid.to_owned();
            let title = if ru { "Закреплённые сообщения" } else { "Pinned messages" };
            rail = rail.child(row().key("calm-pins").role("button").label(title).help(title).size(22.0, 22.0).center()
                .child(icon(&MARK, 15.0).color(p.accent))
                .on_press(move |s: &mut App, tx: &mut Tx| show_pins(s, &session, tx)));
        }
        for (reverse, idx, end, id) in selected {
            let n = count - 1 - reverse;
            let bookmark = format!("{prefix}{id}");
            let Message::User { text: prompt, .. } = &t.messages[idx] else { continue };
            let pinned = pins.contains(&bookmark);
            let latest = n + 1 == count;
            let name = snippet(&prompt.as_cow(), 68);
            let answer = t.messages[idx + 1..end].iter().rev().find_map(|m| match m {
                Message::Assistant(a) => a.parts.iter().rev().find_map(|part| match part {
                    Part::Text { text } => Some(snippet(&text.as_cow(), 104)),
                    _ => None,
                }),
                _ => None,
            }).unwrap_or_default();
            let action = match (ru, pinned) {
                (true, true) => "ПКМ · Снять закладку",
                (true, false) => "ПКМ · В закладки",
                (false, true) => "Right-click to unpin",
                (false, false) => "Right-click to bookmark",
            };
            let preview = col().key("preview").absolute(26.0, if n > 3 { -70.0 } else { -10.0 })
                .w(290.0).padding(13.0).gap(6.0).radius(13.0).fill(p.layer2)
                .box_shadow(Pal::ring_in(p.border)).inert().a11y_hidden().group_opacity(0.0, 1.0)
                .child(text(format!("{} / {}    {}", n + 1, count, action)).font(TextStyle::new(11.0, 500.0)).color(p.accent))
                .child(text(name.clone()).font(UI_MED).color(p.text).w_full().truncate_fade())
                .child(text(answer).font(UI).color(p.muted).w_full().wrap());
            let target = id.clone();
            let session = sid.to_owned();
            let pin = bookmark.clone();
            rail = rail.child(row().key(format!("calm-turn-{n}")).role("button").label(format!("{} · {name} · {action}", n+1))
                .size(22.0, 17.0).center().hover_group_focus().focus_inset(p)
                .child(el().size(if pinned { 15.0 } else if latest { 12.0 } else { 7.0 }, if pinned { 4.0 } else { 2.0 })
                    .radius(2.0).fill(if pinned { p.accent } else if latest { p.muted } else { p.faint.alpha(0.48) }))
                .child(preview)
                .on_press(move |s: &mut App, tx: &mut Tx| { crate::message_nav::jump_to(s, &session, &target, tx); })
                .on_secondary_press(move |s: &mut App, _: rune::PointerPress, _: &mut Tx| {
                    toggle(s, &pin);
                }));
        }
        if count == 0 { return rail; }
        let label = if ru { "Сообщения этого чата" } else { "Messages in this chat" };
        rail.child(row().key("calm-all").role("button").label(label).help(label).size(22.0, 22.0).center()
            .child(icon(&ic::MAGNIFYING_GLASS, 13.0).color(p.faint))
            .on_press(|s: &mut App, tx: &mut Tx| { s.open_jump_dialog(tx); }))
    }))
}
