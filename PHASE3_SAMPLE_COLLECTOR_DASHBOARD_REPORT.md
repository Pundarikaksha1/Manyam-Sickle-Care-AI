# PHASE 3 — Sample Collector Dashboard & Chain-of-Custody Report

> **Data & Clinical Integrity Statement:** Zero fabricated patients, samples, collection counts, or laboratory transfers are pre-populated or hardcoded. All dashboard counters, queues, QR tokens, transfers, and notifications query SQLite (`backend/manyam_reports.db`) directly, and every workflow step obeys strict RBAC and lifecycle transition validation.

---

## 1. Architecture & UI Design System

Preserved the existing **React + Vite** architecture and integrated the Sample Collector role cleanly into `src/auth.jsx`, `src/main.jsx`, `src/CollectorLogin.jsx`, and `src/CollectorWorkspace.jsx`:
- **Design Aesthetic:** White cards (`#ffffff`) on crisp neutral canvas (`#f8faf9`), **forest-green primary palette** (`#14532d` / `#166534`), and **subtle red alert states** (`#dc2626` on `#fef2f2` / `#fee2e2`) with clean borders and zero noisy gradients or cluttered action buttons.
- **GSAP Usage:** Used purposefully once (`gsap.context` + `prefers-reduced-motion` guard) for subtle summary-card entrance stagger on Dashboard mount (`src/CollectorWorkspace.jsx`).
- **Login Portal (`/#/login/collector`):** Dedicated government healthcare portal (`src/CollectorLogin.jsx` / `src/collector-login.css`) linked via `PortalRoleLinks` alongside existing portals.

### 8 Navigation Sections
Implemented inside `collectorNav` (`src/main.jsx`) and `CollectorWorkspace.jsx`:
1. **Dashboard** (`/dashboard`) — 5 live database summary counters (`Assigned Collections`, `Pending Collections`, `Collected Samples`, `Samples Transferred`, `Rejected Samples`) + recent custody event feed.
2. **Assigned Patients** (`/assigned-patients`) — Assignment-scoped table (`Patient ID`, `Patient name`, `Village`, `PHC`, `Collection status`, `Assigned date`, `Priority`) with live search and status/priority filters.
3. **New Sample Collection** (`/collect`) — 9-step guided workflow:
   1. Verify patient identity (`Demographic match`, visual photo ID check, or ASHA witness).
   2. Confirm recorded consent (read-only check requiring `consent_status === "RECORDED"`).
   3. Verify collection assignment (persisted via `POST /api/v1/collector/assignments/{assignment_id}/verify`).
   4. Record collection date and time + collection location.
   5. Record collection details & sample condition (`sample_type`, `volume_ml`, `GOOD`/`ADEQUATE`/`LOW_VOLUME`/`HEMOLYZED_RISK`/`CLOTTED_RISK`, notes).
   6. Generate unique `Sample ID` (`MSC-SMP-XXXXXXXX`, verified distinct from `patient_id`).
   7. Preview non-PII `QRCodeSVG` (`MSC-QR:<sample_id>:<hmac_12>`) + barcode strip.
   8. Save collection record (`POST /api/v1/collector/collections` with `idempotency_key` duplicate prevention).
   9. Prepare handover to laboratory (prints label / transitions straight to `/sample-transfer`).
4. **Sample Identification** (`/sample-identification`) — Printable identification sheet showing `Sample ID`, `Patient ID`, `Collection date and time`, `Collection location`, `Collector ID`, `Sample status`, barcode strip, and `QRCodeSVG` carrying strictly non-PII signed reference (`MSC-QR:...`).
5. **Collection History** (`/collection-history`) — Personal collector ledger displaying `Sample ID`, `Patient ID`, `Collection date`, `Village`, `Laboratory`, and `Current status`, backed by server-side search (`q`), filters (`status`, `village`, `date_from`, `date_to`), and pagination (`page`, `page_size`).
6. **Sample Transfer** (`/sample-transfer`) — Selects receiving laboratory (`LAB-*`) and authorized lab technician (`USR-LAB-*`), records transfer timestamp and handover notes, confirms handover (`COLLECTED -> TRANSFERRED`), and renders the **Auditable Chain of Custody** timeline showing receipt acknowledgement state (`PENDING_RECEIPT` vs `ACKNOWLEDGED` vs `ACCEPTED`/`REJECTED`).
7. **Notifications** (`/notifications`) — Live notifications (task assignments, lab receipt confirmations, acceptance/rejection alerts) with read marking.
8. **Profile** (`/profile`) — Authenticated staff details, assigned PHC/zone, and explicit permitted vs. blocked RBAC boundary display.

---

## 2. Database Schema Integration (`backend/collector_store.py`)

Inspected existing SQLite tables in `backend/manyam_reports.db` (`analyses`, `analysis_records`, `analysis_images`, `model_predictions`, `review_records`, `review_comments`, `report_records`, `reports`, `users`, `sessions`, `audit_logs`, `model_versions`) and added **non-destructive relational workflow tables** via `CREATE TABLE IF NOT EXISTS`:
- `phc_facilities` & `laboratories` (reference facility directories)
- `collector_profiles` (links collector `users` to staff ID, PHC, zone)
- `patient_records` (patient demographics, PHC, `consent_status`, `consent_recorded_at`, `consent_recorded_by`)
- `collection_assignments` (assigned tasks linking `patient_id`, `collector_user_id`, `phc_id`, `priority`, `status`, verification flags)
- `sample_collections` (`sample_id` PK with `CHECK (sample_id != patient_id)`, `UNIQUE(idempotency_key)`, `UNIQUE(assignment_id)`, `UNIQUE(qr_token)`, collection timestamp/location/condition/status)
- `sample_transfers` (handover metadata, `transfer_status`, `receipt_acknowledged`, `receipt_acknowledged_by_user_id`, `lab_decision`, `lab_decision_reason`)
- `custody_events` (immutable ledger protected by `trg_custody_no_update` and `trg_custody_no_delete` SQLite triggers)
- `collector_notifications` (recipient-scoped alert stream)

### Explicit Sample Lifecycle & Validated Transitions
Enforced in `collector_store.py` (`VALID_STATUS_TRANSITIONS`):
- `ASSIGNED` → `IDENTITY_VERIFIED`
- `IDENTITY_VERIFIED` → `COLLECTED`
- `COLLECTED` → `TRANSFERRED`
- `TRANSFERRED` → `RECEIVED_BY_LAB`
- `RECEIVED_BY_LAB` → `ACCEPTED_BY_LAB` or `REJECTED_BY_LAB`
- `ACCEPTED_BY_LAB` → `IN_PROCESSING`

Upstream & downstream UI integrations:
- **ASHA Worker** ([AadhaarRegistration.jsx](file:///c:/Users/ACER/Desktop/Manyam-sickle-care-AI-main/Manyam-sickle-care-AI-main/src/community/AadhaarRegistration.jsx), [AshaDashboard.jsx](file:///c:/Users/ACER/Desktop/Manyam-sickle-care-AI-main/Manyam-sickle-care-AI-main/src/AshaDashboard.jsx)): Syncs consented registrations to `/api/v1/workflow/patients` and assigns collection tasks via `/api/v1/workflow/assignments`.
- **Laboratory Technician** ([LabWorkspace.jsx](file:///c:/Users/ACER/Desktop/Manyam-sickle-care-AI-main/Manyam-sickle-care-AI-main/src/LabWorkspace.jsx)): Displays incoming collector transfers in `/#/samples` (`BloodSamples`) with buttons for **Acknowledge receipt**, **Accept**, **Reject** (reason required), and **Begin processing** (linking to `/#/analysis?sample=<sample_id>`).

---

## 3. Backend Role-Based Access Control (`backend/security_store.py` & `backend/main.py`)

Added `"collector"` to `VALID_ROLES` and seeded two accounts idempotently (`USR-COLL-001` `sample@ytc` and `USR-COLL-002` `collector2@ytc`). Enforced on every backend endpoint:
- **Collector allowed:** `/api/v1/collector/*`, `/api/v1/workflow/references`, scoped strictly to `collector_user_id == actor["user_id"]`.
- **Collector strictly denied (HTTP `403` + immutable `audit_logs` entry):**
  - Cross-collector patient/sample inspection, verification, collection, or transfer
  - Viewing unassigned/unrelated patients (`GET /api/v1/workflow/patients`)
  - Creating or altering consent (`POST /api/v1/workflow/patients/{patient_id}/consent`)
  - Self-acknowledging receipt or lab decisions (`/api/v1/lab/samples/*`)
  - AI inference, cell detection, human review, or reports (`/api/v1/analyze-smear`, `/api/v1/detect-rbc`, `/api/v1/analyses*`, `/api/v1/reports*`, `/api/v1/admin/*`)
  - Deleting audit or custody history (blocked by SQLite triggers `trg_audit_no_delete`, `trg_custody_no_delete`)

---

## 4. Verification Results

### 4.1 Backend Unit & Integration Suite
Executed `unittest` (`backend/test_collector_workflow.py`, `test_rbc_detection.py`, `test_prediction_integrity.py`, `test_smear_rejection.py`) using isolated temporary SQLite DB for Phase 3 workflow tests:
- **`Ran 26 tests in 17.332s — OK` (0 failures, 0 skipped)**
  - `test_01_collector_login_profile_and_invalid_auth`: Verified `sample@ytc` auth (`200`), invalid login (`401`), `/api/v1/auth/me` (`collector`), and `/api/v1/collector/profile` (`COL-001`).
  - `test_02_assignment_isolation_consent_gate_and_full_lifecycle`: Verified assignment scoping (`COL-001` sees only `MS-9001` & `MS-9002`, blocked `403` from `COL-002`), consent block (`409`), collector consent tamper block (`403`), pre-verify collection block (`409`), `MSC-SMP-XXXXXXXX != patient_id`, non-PII `MSC-QR:...` token, idempotency & duplicate assignment protection (`409`), collector self-receipt rejection (`403`), Lab Tech receipt acknowledgement + `ACCEPT` -> `IN_PROCESSING` + `REJECT` -> `REJECTED_BY_LAB`, live dashboard counts (`2, 0, 2, 2, 1`), paginated history filtering, and notifications.
  - `test_03_collector_blocked_from_ai_clinical_lab_and_audit_routes`: Verified HTTP `403` across all 9 restricted AI, doctor review, report, workflow patient list, admin, and lab endpoints, plus SQLite trigger failure on `DELETE FROM custody_events` and `DELETE FROM audit_logs`.
  - All 23 prior backend suites (`test_rbc_detection`, `test_prediction_integrity`, `test_smear_rejection`) passed.

### 4.2 Frontend Production Build & Playwright E2E Suite
Rebuilt bundle (`npx.cmd vite build --outDir backend/static --emptyOutDir` — `3461 modules transformed`), restarted unified server on `http://127.0.0.1:8000` (`task-2230`), and ran Playwright across `collector-dashboard.spec.js`, `lab-bbox-viewer.spec.js`, `auth.spec.js`, and `awareness.spec.js`:
- **`12 passed (17.0s)` (0 failures, 0 skipped)**
  - `tests/collector-dashboard.spec.js`:
    - Live collector sign-in (`/#/login/collector`), 8 sidebar links, 5 real DB summary cards, profile view (`Ramesh Naik`, `COL-001`), and `<AccessGate>` denial on `/#/analysis` and `/#/staff-management`.
    - Full 9-step guided collection workflow, `MSC-SMP-XXXXXXXX` format & `!= patient_id` check, non-PII QR rendering (`Step 9` & `Sample Identification`), `Sample Transfer` custody acknowledgement message, `Collection History` verification, and `390×844` mobile layout with zero horizontal overflow.
  - Regression specs (`tests/lab-bbox-viewer.spec.js` `3/3`, `tests/auth.spec.js` `5/5`, `tests/awareness.spec.js` `2/2`): All passed.
