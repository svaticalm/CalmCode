//! A project's group header in either sort (Recent's `SectionHeading::Project`, Manual's Group by
//! Project): the + at its end that starts a session in the project, and its right-click menu
//! (New session, Mark all as read, Collapse or Expand, Hide all ▸ in Recent or Close all in
//! Manual, Edit project, Reveal, Close).

use std::rc::Rc;

use opencode_i18n::t;
use opencode_kit::model::{Project, SharedStr};
use opencode_kit::servers::ServerKey;
use opencode_ui::focus::FocusExt;
use opencode_ui::palette::Pal;
use opencode_ui::popup::{self, Item, Menu};
use rune::{El, PopupAnchor, Tx, icon, row};
use rune_theme_opencode::icons as ic;

use crate::App;

/// Where a group's new session starts.
#[derive(Clone)]
pub(crate) enum Place {
    /// A draft in the project's folder, on the group's server.
    Project(Project),
    /// A draft in a fresh scratch folder: the No project group on a server that allows one.
    Scratch,
}

/// How a group's sessions all leave the list: Recent hides them, Manual (its open tabs) closes them.
#[derive(Clone)]
pub(crate) enum Clear {
    Hide(Vec<(ServerKey, SharedStr)>),
    Close(Vec<String>),
}

/// What a project header's menu acts on, gathered when it opens.
#[derive(Clone)]
pub(crate) struct Group {
    pub server: ServerKey,
    pub name: String,
    pub place: Option<Place>,
    /// The group's unread sessions, shown or folded away.
    pub unread: Vec<(ServerKey, SharedStr)>,
    pub clear: Clear,
    pub collapsed: bool,
    /// Folds or unfolds the group in its own list.
    pub fold: Rc<dyn Fn(&mut App, &mut Tx)>,
}

/// A new session in `place` on `server`, as the project's own New session does.
pub(crate) fn new_session(s: &mut App, server: &ServerKey, place: &Place, tx: &mut Tx) {
    tx.instant();
    match place {
        Place::Project(pr) => crate::projects::ProjectsHost::open_draft_in(s, server, &pr.directory, tx),
        Place::Scratch => {
            if crate::servers::runtime::active(s) != server {
                crate::servers::runtime::switch(s, server);
            }
            s.start_scratch(crate::start_location::Scratch::New, tx);
        }
    }
}

/// The header's + button, `size` square: a new session in `place` on `server`.
pub(crate) fn new_button(p: &Pal, size: f32, server: ServerKey, place: Place) -> El {
    let label = match &place {
        Place::Project(pr) => format!("{}: {}", t!("command.session.new"), pr.name),
        Place::Scratch => t!("command.session.new").to_owned(),
    };
    row()
        .key("new")
        .role("button")
        .label(label)
        .help(t!("command.session.new"))
        .size(size, size)
        .center()
        .radius(4.0)
        .focus_inset(p)
        .hover(p.hover)
        .press(p.pressed)
        .on_press(move |s: &mut App, tx: &mut Tx| new_session(s, &server, &place, tx))
        .child(icon(&ic::PLUS, 14.0).color(p.icon_muted))
}

pub(crate) fn more_button(p: &Pal, id: &str, open: impl Fn(&mut App, PopupAnchor, &mut Tx) + 'static) -> El {
    use opencode_ui::popup::MenuButton as _;
    let key = format!("project-menu-{id}");
    let title = if opencode_i18n::locale().id() == "ru" { "Действия с проектом" } else { "Project actions" };
    let button = row().key(key.clone()).role("button").label(title).help(title)
        .size(22.0, 22.0).center().radius(7.0).focus_inset(p).hover(p.hover).press(p.pressed)
        .menu_button(key.clone(), move |s: &mut App, tx: &mut Tx| open(s, PopupAnchor::Key(key.clone()), tx))
        .child(icon(&ic::OUTLINE_DOTS, 15.0).color(p.icon_muted));
    if session_view::style::hover_none() { button } else { button.group_opacity(0.0, 1.0) }
}

/// Reveal only reaches this computer's folders: a project on the app's own server.
fn can_reveal(s: &App, server: &ServerKey) -> bool {
    crate::servers::runtime::active(s) == server && matches!(&*s.source, crate::Source::Live { server, .. } if server.is_local())
}

/// Opens project group `g`'s menu at `at`.
pub(crate) fn open_menu(s: &mut App, g: Group, at: PopupAnchor, tx: &mut Tx) {
    let mut menu = Menu::new(g.name.clone()).min_width(192.0);
    let pin_key = match &g.place {
        Some(Place::Project(pr)) => Some(format!("project:{}\0{}", g.server.as_str(), pr.id)),
        _ => None,
    };
    if let Some(key) = &pin_key {
        let title = match (opencode_i18n::locale().id()=="ru", s.settings.new_navigation.calm_projects.contains(key)) {
            (true,false)=>"Закрепить проект", (true,true)=>"Открепить проект",
            (false,false)=>"Pin project", (false,true)=>"Unpin project",
        };
        menu = menu.item(Item::new("pin-project",title).icon(&crate::shell::navigation::row_actions::PIN));
    }
    if g.place.is_some() {
        menu = menu.item(Item::new("new", t!("command.session.new")).icon(&ic::PLUS)).separator();
    }
    if !g.unread.is_empty() {
        menu = menu.item(Item::new("read", t!("navigation.section.markAllRead")).icon(&ic::CHECK));
    }
    let fold = if g.collapsed { t!("rune.navigation.section.expand") } else { t!("rune.navigation.section.collapse") };
    menu = menu.item(Item::new("fold", fold).icon(&ic::CHEVRON_DOWN));
    match &g.clear {
        Clear::Hide(keys) if !keys.is_empty() => {
            let hide = t!("rune.navigation.section.hideAll");
            menu = menu.submenu("hide", hide, crate::shell::navigation::hide_menu(hide, false));
        }
        Clear::Close(uids) if !uids.is_empty() => {
            menu = menu.item(Item::new("close-all", opencode_i18n::plural!("rune.sections.closeAll", uids.len())));
        }
        _ => {}
    }
    if let Some(Place::Project(_)) = &g.place {
        menu = menu.separator().item(Item::new("edit", t!("dialog.project.edit.title")).icon(&ic::SETTINGS_GEAR));
        if can_reveal(s, &g.server) {
            menu = menu.item(Item::new("reveal", crate::view::location_card::reveal_label()).icon(&ic::FOLDER));
        }
        let ru = opencode_i18n::locale().id() == "ru";
        let remove = if ru { "Убрать из списка" } else { "Remove from list" };
        let detail = if ru { "Файлы и чаты сохранятся" } else { "Files and chats are kept" };
        let confirm = if ru { "Закрыть вкладки и убрать" } else { "Close tabs and remove" };
        let choices = Menu::new(remove)
            .item(Item::new("keep-data", detail).enabled(false))
            .item(Item::new("close", confirm).icon(&ic::XMARK_SMALL));
        menu = menu.separator().submenu_icon("remove-project", remove, &ic::XMARK_SMALL, choices);
    }
    tx.instant();
    popup::open(s, menu, at, tx, move |s: &mut App, picked, tx| {
        let Some(picked) = picked else { return };
        tx.instant();
        let before = (*s.route).clone();
        let project = match &g.place {
            Some(Place::Project(pr)) => Some(pr),
            _ => None,
        };
        match picked {
            "pin-project" => if let Some(key) = &pin_key {
                s.change_settings(|settings| {
                    let set = &mut settings.new_navigation.calm_projects;
                    if !set.remove(key) { set.insert(key.clone()); }
                });
            },
            "new" => {
                if let Some(place) = &g.place {
                    new_session(s, &g.server, place, tx);
                }
            }
            "read" => mark_read(s, &g.unread),
            "fold" => (g.fold)(s, tx),
            "edit" => {
                if let Some(pr) = project {
                    s.open_project_settings(&g.server, &pr.id, tx);
                }
            }
            "reveal" => {
                if let Some(pr) = project {
                    crate::view::location_card::reveal_project(s, pr);
                }
            }
            "close" => {
                if let Some(pr) = project {
                    s.close_project(&g.server, &pr.id, tx);
                }
            }
            "close-all" => {
                if let Clear::Close(uids) = &g.clear {
                    crate::tabs::sections::close_tabs(s, uids, tx);
                }
            }
            hide => {
                if let Clear::Hide(keys) = &g.clear {
                    hide_all(s, keys, hide, tx);
                }
            }
        }
        crate::shell::navigation::archive::animate_unless_switched(s, &before, tx);
    });
}

/// Hides each of `keys` for `picked`'s while (`hide:<choice>`); each comes back as Hide says.
pub(crate) fn hide_all(s: &mut App, keys: &[(ServerKey, SharedStr)], picked: &str, tx: &mut Tx) {
    let now = s.now_minute_ms();
    for (server, id) in keys {
        crate::shell::navigation::apply_hide(s, server, id, now, picked, tx);
    }
}

/// Marks each of `keys` read, here and on its server.
pub(crate) fn mark_read(s: &mut App, keys: &[(ServerKey, SharedStr)]) {
    for (server, id) in keys {
        let _ = crate::servers::runtime::with_server(s, server, |s| crate::session_menu::unread::read(s, id));
    }
}