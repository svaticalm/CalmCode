//! CalmCode project folders. Uploaded images always take precedence.

use opencode_kit::model::Project;
use project_icon::{Finish, Look, Palette, Style};
use rune::{Cx, El, el};

use crate::App;
use crate::palette::Pal;

#[cfg(all(not(target_arch = "wasm32"), feature = "stories"))]
mod stories;

pub fn palette(p: &Pal) -> Palette {
    Palette {
        dark: p.dark,
        forced: p.forced,
        avatars: p.avatars,
        fg: p.avatar_fg,
        ink: p.text,
        bg: p.bg_base,
        tile: p.layer3,
        ring: if p.forced { p.q.border_strong } else { p.ring },
    }
}

/// Before a frame: images and SVGs rasterize for the screen and zoom, in soft candy.
pub fn prepare(s: &App, cx: &Cx<App>) {
    s.appearance_state.icons.set_scale(cx.env().scale);
    s.appearance_state.icons.set_look(Look::style(Style::Desktop));
    s.appearance_state.icons.set_finish(Finish::Dome);
}

static FOLDERS: [rune::Icon; 4] = [
    rune::Icon { name: "calm-folder-0", view: 24.0, body: r#"<path d="M2.5 7a2.5 2.5 0 0 1 2.5-2.5h4l3 3h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 17Z M10 15h4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>"# },
    rune::Icon { name: "calm-folder-1", view: 24.0, body: r#"<path d="M2.5 7a2.5 2.5 0 0 1 2.5-2.5h4l3 3h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 17Z M12 13v4m-2-2h4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>"# },
    rune::Icon { name: "calm-folder-2", view: 24.0, body: r#"<path d="M2.5 7a2.5 2.5 0 0 1 2.5-2.5h4l3 3h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 17Z M10 17l4-4" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>"# },
    rune::Icon { name: "calm-folder-3", view: 24.0, body: r#"<path d="M2.5 7a2.5 2.5 0 0 1 2.5-2.5h4l3 3h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5H5A2.5 2.5 0 0 1 2.5 17Z M10 14h.1m3.9 2h.1" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"/>"# }
];

fn folder(p: &Pal, project: Option<&Project>, name: &str, size: f32) -> Option<El> {
    if project.is_some_and(|x| !x.icon.override_url.is_empty()) {
        return None;
    }
    let seed = project.map_or(name, |x| x.name.as_str()).bytes()
        .fold(0usize, |n, b| n.wrapping_mul(31).wrapping_add(b as usize));
    let custom = project.and_then(|x| {
        let (dark, light) = match x.icon.color.as_str() {
            "orange" => ("#efb18a", "#995020"), "yellow" => ("#e6cd86", "#835c0d"),
            "cyan" => ("#87cfda", "#14697c"), "green" => ("#8ed2ae", "#226b4b"),
            "red" => ("#faa099", "#a93138"), "pink" => ("#ffadcb", "#96365f"),
            "blue" => ("#9cbffa", "#355ea6"), "purple" => ("#c5acf5", "#7045a2"),
            "gray" => ("#b9bac4", "#535766"), _ => return None,
        };
        rune::color::hex(if p.dark { dark } else { light })
    });
    let ink = if p.forced { p.text } else { custom.unwrap_or(if seed % 3 == 0 { p.muted } else { p.accent }) };
    Some(rune::icon(&FOLDERS[seed % FOLDERS.len()], size).color(ink))
}

/// Shared project badge for the picker, sidebar, tab strip and settings.
pub fn badge(s: &App, p: &Pal, project: Option<&Project>, name: &str) -> El {
    badge_at(s, p, project, name, 16.0)
}

/// [`badge`] at `size` pt.
pub fn badge_at(s: &App, p: &Pal, project: Option<&Project>, name: &str, size: f32) -> El {
    if let Some(icon) = folder(p, project, name, size) { return icon; }
    let pal = palette(p);
    match project {
        Some(x) => s.appearance_state.icons.view(&pal, x, size),
        None => s.appearance_state.icons.view(&pal, project_icon::Project::named(name), size),
    }
}

/// [`badge`] for a tab avatar, with an optional `1..=9` shortcut number revealed while Mod is held (#63089).
pub fn tab_badge(s: &App, p: &Pal, project: Option<&Project>, name: &str, shortcut: Option<usize>, show_hints: bool) -> El {
    let pal = palette(p);
    if !show_hints || shortcut.is_none() { return badge(s, p, project, name); }
    let label = shortcut.map(|n| n.to_string());
    match project {
        Some(x) => s.appearance_state.icons.view_with_label(&pal, x, 16.0, label.as_deref(), show_hints),
        None => s.appearance_state.icons.view_with_label(&pal, project_icon::Project::named(name), 16.0, label.as_deref(), show_hints),
    }
}

/// Crisp `1..=9` shortcut keycap for tabs without a project (such as unsent drafts) while Mod is held.
pub fn shortcut_badge(p: &Pal, shortcut: usize) -> El {
    project_icon::shortcut(&palette(p), &shortcut.to_string(), 16.0)
}

/// A session row's avatar (`SessionTabAvatarView`): the project's badge, the open-tab bar 6 before
/// it when `open`, and the unread dot on its corner when `unread`, cut clear of the badge.
pub fn session_avatar(s: &App, p: &Pal, project: Option<&Project>, name: &str, open: bool, unread: bool) -> El {
    let face = if unread && folder(p, project, name, 16.0).is_none() {
        let project = project.map(Into::into).unwrap_or_else(|| project_icon::Project::named(name));
        s.appearance_state.icons.unread_face(&palette(p), project)
    } else { badge(s, p, project, name) };
    let mut avatar = el().key("badge").size(16.0, 16.0).a11y_hidden().child(face);
    if open {
        // `h-3 w-0.5 rounded-[2px] bg-v2-background-bg-layer-04`, 6 before the avatar, centred.
        avatar = avatar.child(el().key("open").absolute(-6.0, 2.0).size(2.0, 12.0).radius(2.0).fill(p.q.layer4));
    }
    if unread {
        // `project-avatar.css:122-133`: a 6 pt `bg-accent` dot centred on the corner.
        // The corner is the physical top right in either direction, as the cutout's.
        avatar = avatar.child(el().key("unread").absolute(13.0, -3.0).size(6.0, 6.0).radius(3.0).fill(p.bg_accent).unmirrored());
    }
    avatar
}
