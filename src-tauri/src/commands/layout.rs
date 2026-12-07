//! Layout persistence commands (D-82).
// Tauri injects `State` by value.
#![allow(clippy::needless_pass_by_value)]

use tauri::State;

use crate::error::Result;
use crate::storage::Storage;

#[tauri::command]
pub fn layout_load(
    db: State<'_, Storage>,
    workspace: &str,
    profile: &str,
) -> Result<Option<String>> {
    db.layout_load(workspace, profile)
}

#[tauri::command]
pub fn layout_save(
    db: State<'_, Storage>,
    workspace: &str,
    profile: &str,
    state: &str,
) -> Result<()> {
    db.layout_save(workspace, profile, state)
}

#[tauri::command]
pub fn layout_reset(db: State<'_, Storage>, workspace: &str, profile: &str) -> Result<()> {
    db.layout_reset(workspace, profile)
}
