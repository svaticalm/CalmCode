//! Desktop host adapter for `opencode-feature-timeline-extras::auto_accept`
//! (`features/timeline-extras`).

pub use opencode_feature_timeline_extras::auto_accept::*;

use std::borrow::Cow;

use opencode_kit::model::Pending;
use rune::Tx;

use crate::{App, Route};
use opencode_kit::servers::ServerKey;
use crate::popup::{self, Item, Menu, MenuButton as _};
use rune::{El, row, icon, text};
use rune_theme_opencode::icons as ic;
use opencode_ui::palette::Pal;

type AccessMap = std::collections::BTreeMap<(ServerKey, bool, String), bool>;
pub(super) static CHAT_ACCESS: opencode_kernel::Slot<AccessMap> = opencode_kernel::Slot::new();
const KEY: &str = "calm-chat-access";

fn tr(ru: &'static str, en: &'static str) -> &'static str {
    if opencode_i18n::locale().id() == "ru" { ru } else { en }
}

#[inline]
fn active_scope_str(s: &App) -> &str {
    let key = crate::servers::runtime::active(s);
    if key.is_sidecar() { opencode_kit::servers::ServerScope::LOCAL } else { key.as_str() }
}

impl AutoAcceptHost for App {
    fn session_override(&self, session: &str) -> Option<bool> {
        if self.kernel.slots.get(&CHAT_ACCESS).is_empty() { return None; }
        self.kernel.slots.get(&CHAT_ACCESS).get(&(self.checkout.active_untracked().clone(), false, session.to_owned())).copied()
    }

    fn auto_accept_default(&self) -> bool {
        self.settings.auto_accept
    }

    fn project_auto_accept(&self, scope: &str, project_id: &str) -> Option<bool> {
        self.settings.project_auto_accept_for(scope, project_id)
    }

    fn set_auto_accept_default(&mut self, on: bool) {
        self.change_settings(|s| s.auto_accept = on);
    }

    fn set_project_auto_accept_override(&mut self, scope: &str, project_id: &str, on: Option<bool>) {
        let scope = scope.to_owned();
        let project = project_id.to_owned();
        self.change_settings(|s| s.set_project_auto_accept_for(&scope, &project, on));
    }

    fn session_scope(&self, _session_id: &str) -> Cow<'_, str> {
        // `self.pending`, `self.session()`, and `self.project_for_session()` all belong to the
        // window's active checked-out server, so scope must match `active(self)` (never the first
        // tab sharing a bare session ID across servers). Borrowed slice avoids any `Arc`/`String`
        // allocation on hot dock and status polls; also compiles on `wasm32`.
        Cow::Borrowed(active_scope_str(self))
    }

    fn active_scope(&self) -> Cow<'_, str> {
        Cow::Borrowed(active_scope_str(self))
    }

    fn project_id_for_session(&self, session_id: &str) -> Option<&str> {
        self.session_untracked(session_id)
            .and_then(|i| self.project_for_session(i))
            .map(|p| p.id.as_str())
    }

    fn pending(&self) -> &[Pending] {
        &self.pending
    }

    fn reply_permission(&mut self, id: &str, decision: &str) {
        App::reply_permission(self, id, decision);
    }
}

impl App {
    pub fn set_auto_accept(&mut self, on: bool) {
        opencode_feature_timeline_extras::auto_accept::set_auto_accept(self, on);
    }

    pub fn set_project_auto_accept(&mut self, project: &str, on: Option<bool>) {
        opencode_feature_timeline_extras::auto_accept::set_project_auto_accept(self, project, on);
    }

    pub fn auto_accepts(&self, session: &str) -> bool {
        opencode_feature_timeline_extras::auto_accept::auto_accepts(self, session)
    }

    pub(crate) fn auto_accepting(&self) -> bool {
        opencode_feature_timeline_extras::auto_accept::auto_accepting(self)
    }

    pub fn toggle_auto_accept(&mut self, tx: &mut Tx) {
        if let Some(origin) = self.access_target() {
            self.show_chat_access(origin.clone(), origin, KEY.to_owned(), tx);
        } else {
            opencode_feature_timeline_extras::auto_accept::toggle_auto_accept(self, tx);
        }
    }

    pub(crate) fn auto_answer(&mut self, id: &str) {
        opencode_feature_timeline_extras::auto_accept::auto_answer(self, id);
    }
}

impl App {
    fn access_target(&self) -> Option<(ServerKey, bool, String)> {
        let server = self.checkout.active_untracked();
        match &*self.route {
            Route::Session { server: key, id } if key == server => Some((key.clone(), false, id.clone())),
            Route::Draft(id) => Some((server.clone(), true, id.clone())),
            _ => None,
        }
    }

    pub(crate) fn access_stamp(&self) -> (u64, bool) {
        (self.kernel.slots.version(&CHAT_ACCESS), self.auto_accepting())
    }

    pub(crate) fn move_chat_access(&mut self, server: &ServerKey, draft: &str, session: &str, rollback: bool) {
        let from = (server.clone(), !rollback, if rollback { session } else { draft }.to_owned());
        let to = (server.clone(), rollback, if rollback { draft } else { session }.to_owned());
        let map = self.kernel.slots.get_mut(&CHAT_ACCESS);
        if let Some(value) = map.remove(&from) { map.insert(to, value); }
    }

    pub(crate) fn forget_chat_access(&mut self, server: &ServerKey, draft: bool, id: &str) {
        self.kernel.slots.get_mut(&CHAT_ACCESS).remove(&(server.clone(), draft, id.to_owned()));
    }

    pub(crate) fn chat_access_button(&self, p: &Pal) -> Option<El> {
        self.access_control(p, self.access_target()?, KEY.to_owned(), session_view::style::dock_w() >= 620.0)
    }

    pub(crate) fn peer_access_control(&self, p: &Pal, id: &str, wide: bool) -> Option<El> {
        let session = self.session_untracked(id)?;
        if session.parent.is_some() { return None; }
        let target = (self.checkout.active_untracked().clone(), false, id.to_owned());
        self.access_control(p, target, format!("peer-access-{id}"), wide)
    }

    fn access_control(&self, p: &Pal, key: (ServerKey, bool, String), anchor: String, wide: bool) -> Option<El> {
        let origin = self.access_target()?;
        let choice = self.kernel.slots.get(&CHAT_ACCESS).get(&key).copied();
        let full = choice.unwrap_or_else(|| if key.1 { self.auto_accepting() } else { self.auto_accepts(&key.2) });
        let label = if full { tr("Полный доступ", "Full access") }
            else if choice.is_none() { tr("По проекту", "Project") }
            else { tr("Спрашивать", "Ask first") };
        let ink = if full { p.warning } else { p.muted };
        let mut button = row().key(anchor.clone()).role("button").label(label).help(label)
            .h(26.0).px(6.0).gap(5.0).center_y().radius(7.0)
            .fill(ink.alpha(if full { 0.13 } else { 0.06 })).hover(p.hover).press(p.pressed)
            .child(icon(&ic::LOCK, 14.0).color(ink));
        if wide {
            button = button.child(text(label).font(rune::TextStyle::new(12.0, 500.0)).color(ink));
        }
        Some(button.child(icon(&ic::CHEVRON_DOWN, 12.0).color(ink))
            .menu_button(anchor.clone(), move |s: &mut App, tx: &mut Tx| {
                s.show_chat_access(origin.clone(), key.clone(), anchor.clone(), tx);
            }))
    }

    fn access_valid(&self, origin: &(ServerKey, bool, String), target: &(ServerKey, bool, String)) -> bool {
        self.access_target().as_ref() == Some(origin) && origin.0 == target.0 &&
            (origin == target || (!target.1 && self.session_untracked(&target.2).is_some()))
    }

    fn show_chat_access(&mut self, origin: (ServerKey, bool, String), target: (ServerKey, bool, String), anchor: String, tx: &mut Tx) {
        if !self.access_valid(&origin, &target) { return; }
        let choice = self.kernel.slots.get(&CHAT_ACCESS).get(&target).copied();
        let title = tr("Разрешения этого чата", "Approvals for this chat");
        let menu = Menu::new(title).min_width(256.0).gap(6.0).group(title)
            .item(Item::new("ask", tr("Спрашивать перед действием", "Ask for approval")).checked(choice == Some(false)))
            .item(Item::new("default", tr("По настройкам проекта", "Use project settings")).checked(choice.is_none()))
            .separator()
            .item(Item::new("full", tr("Полный доступ…", "Full access…")).danger(true).checked(choice == Some(true)));
        popup::open_drawn(self, menu, anchor.clone(), tx, move |s: &mut App, picked, tx| {
            if !s.access_valid(&origin, &target) { return; }
            match picked {
                Some("ask") => { s.kernel.slots.get_mut(&CHAT_ACCESS).insert(target.clone(), false); }
                Some("default") => { s.kernel.slots.get_mut(&CHAT_ACCESS).remove(&target); }
                Some("full") => {
                    let warning = tr("Файлы, команды и сеть без запроса", "Files, commands and network without asking");
                    let confirm = Menu::new(warning).min_width(288.0).group(warning)
                        .item(Item::new("cancel", tr("Отмена", "Cancel")))
                        .item(Item::new("allow", tr("Разрешить в этом чате", "Allow for this chat")).danger(true));
                    popup::open_drawn(s, confirm, anchor.clone(), tx, move |s: &mut App, picked, tx| {
                        if picked != Some("allow") || !s.access_valid(&origin, &target) { return; }
                        s.kernel.slots.get_mut(&CHAT_ACCESS).insert(target.clone(), true);
                        if !target.1 { s.answer_chat_requests(&target.2); }
                        tx.instant();
                    });
                    return;
                }
                _ => return,
            }
            if !target.1 { s.answer_chat_requests(&target.2); }
            tx.instant();
        });
    }

    fn answer_chat_requests(&mut self, id: &str) {
        if !self.auto_accepts(id) { return; }
        let pending: Vec<_> = self.pending.iter().filter_map(|p| match p {
            Pending::Permission { id: request, session, required: false, .. } if session == id => Some(request.clone()),
            _ => None,
        }).collect();
        for request in pending { self.auto_answer(&request); }
    }
}
