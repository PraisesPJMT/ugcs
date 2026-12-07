//! Drafts and transfers. A draft lives in memory, backed by the local
//! database once saved; an upload runs on its own thread, acknowledging one
//! item per step, and installs the mission on the vehicle when complete.

use std::collections::HashMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use std::time::Duration;

use tauri::{AppHandle, Emitter};

use super::{MissionDraft, MissionTransfer, TransferDirection, TransferState};
use crate::error::Result;
use crate::vehicle::service::{MissionEvent, VehicleService};
use crate::vehicle::types::MissionItem;

/// Upload pace of the simulated link: one item acknowledged per step.
const ITEM_STEP: Duration = Duration::from_millis(180);

#[derive(Clone, Default)]
pub struct PlanService {
    drafts: Arc<Mutex<HashMap<String, MissionDraft>>>,
    cancels: Arc<Mutex<HashMap<String, Arc<AtomicBool>>>>,
}

fn lock<T>(m: &Mutex<T>) -> std::sync::MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

impl PlanService {
    pub fn cached(&self, vehicle_id: &str) -> Option<MissionDraft> {
        lock(&self.drafts).get(vehicle_id).cloned()
    }

    pub fn put(&self, draft: MissionDraft) {
        lock(&self.drafts).insert(draft.vehicle_id.clone(), draft);
    }

    /// Starts an upload of `items`; progress goes out as `mission-transfer`,
    /// the installed mission as `mission`. A running upload is replaced.
    pub fn upload(
        &self,
        app: AppHandle,
        vehicles: VehicleService,
        vehicle_id: String,
        items: Vec<MissionItem>,
    ) {
        let cancel = Arc::new(AtomicBool::new(false));
        if let Some(prev) = lock(&self.cancels).insert(vehicle_id.clone(), cancel.clone()) {
            prev.store(true, Ordering::Relaxed);
        }
        let plan = self.clone();
        // A real vehicle runs the mission protocol; the simulator acknowledges per step.
        let job = vehicles
            .upload_job(&vehicle_id, items.clone())
            .ok()
            .flatten();
        std::thread::spawn(move || {
            let total = u32::try_from(items.len()).unwrap_or(u32::MAX);
            let send = |state, done, message: Option<String>| {
                let _ = app.emit(
                    "mission-transfer",
                    MissionTransfer {
                        vehicle_id: vehicle_id.clone(),
                        direction: TransferDirection::Upload,
                        state,
                        done,
                        total,
                        message,
                    },
                );
            };
            let outcome = if let Some(job) = job {
                send(TransferState::Running, 0, None);
                // Progress counts vehicle slots (ArduPilot adds home): report items.
                job(&|done, of| {
                    if !cancel.load(Ordering::Relaxed) {
                        let d = done.saturating_sub(of.saturating_sub(total));
                        send(TransferState::Running, d.min(total), None);
                    }
                })
            } else {
                for done in 0..total {
                    if cancel.load(Ordering::Relaxed) {
                        return;
                    }
                    send(TransferState::Running, done, None);
                    std::thread::sleep(ITEM_STEP);
                }
                vehicles
                    .load_mission(&vehicle_id, items.clone())
                    .map_err(|e| e.to_string())
            };
            if cancel.load(Ordering::Relaxed) {
                return;
            }
            match outcome {
                Ok(mission) => {
                    if let Some(mut d) = plan.cached(&vehicle_id) {
                        d.items.clone_from(&items);
                        d.uploaded = items;
                        plan.put(d);
                    }
                    let _ = app.emit(
                        "mission",
                        MissionEvent {
                            vehicle_id: vehicle_id.clone(),
                            mission,
                        },
                    );
                    send(TransferState::Done, total, None);
                }
                Err(e) => send(TransferState::Failed, 0, Some(e)),
            }
            lock(&plan.cancels).remove(&vehicle_id);
        });
    }

    /// Stops a running upload; the vehicle keeps its previous mission.
    pub fn cancel(&self, app: &AppHandle, vehicle_id: &str) -> Result<()> {
        if let Some(c) = lock(&self.cancels).remove(vehicle_id) {
            c.store(true, Ordering::Relaxed);
        }
        let _ = app.emit(
            "mission-transfer",
            MissionTransfer {
                vehicle_id: vehicle_id.to_owned(),
                direction: TransferDirection::Upload,
                state: TransferState::Cancelled,
                done: 0,
                total: 0,
                message: Some("Upload cancelled. The vehicle keeps its previous mission.".into()),
            },
        );
        Ok(())
    }
}
