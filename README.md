# Manyam SickleCare AI

React + Vite prototype for community screening and care coordination, with a private server endpoint for optional Gemini draft writing.

Run `npm install`, then `npm run dev`. `npm run build` builds the frontend and a self-contained Worker at `dist/server/index.js`, with compressed public assets embedded. `npm run preview` serves that production Worker locally at `http://127.0.0.1:4173`. The deployment archive includes `dist/.openai/hosting.json`; it preserves the existing private Site.

For a Render web service, set the build command to `yarn build` and the start command to `yarn start`. The start script serves the built Worker on Render's `PORT` and binds to `0.0.0.0`.

The prototype includes synthetic records, scan-assisted local registration, local sample drafts, optional Gemini-written report explanations, symptom referral guidance, fixed simulated microscopy outputs, report downloads, a simplified HbA/HbS inheritance calculator, a schematic village map, care timelines, camp planning and accessibility settings. Clinical services, patient authentication, prescriptions, emergency dispatch and diagnostic AI are not connected. Enter synthetic details only.

Illustrations use lightweight CSS and SVG. The Leaflet map uses a schematic offline overlay; the optional Three.js / React Three Fiber views have lightweight 2D alternatives. IndexedDB stores synthetic sample drafts. The production service worker precaches the application shell, route chunks, fonts and educational audio after the first online visit. Storage is browser-local and unencrypted; no production clinical workflow is provided.

English and Telugu are available through the language selector on the landing page, role logins and workspace, including mobile. The selection persists on this device. Shared translations live in `src/locales/te.js` and `src/locales/community-te.js` and use the locale context in `src/i18n.jsx`. Form values, patient IDs and credentials remain stable when language changes. Telugu fonts and community-module prerecorded instructions are bundled locally. Older education speech features use installed device voices and show an explicit message when unavailable. Names, IDs, email addresses and clinical abbreviations remain unchanged.

## Role logins

Open `/#/login` to go directly to the ASHA worker split-screen login. Use the role switcher on the login form to open another role's login; there is no intermediate role-selection page. Each role has a separate login page, tailored dashboard and navigation. The sample password for all accounts is `CareAccess!2026`. Each login page has a **Fill login details** button.

The ASHA worker login follows the supplied village-health reference: an illustrative rural health-worker photograph, teal community-care panel, curved accents and a white login card. It accepts the worker email or `ASHA-001` with the existing sample password. **Remember Me** stores only the username on this device; passwords and authentication sessions are not persisted by that checkbox. The biometric, password-assistance and support controls display clear guidance; no biometric authentication, password reset or outgoing support request is performed. Source: `src/WorkerLogin.jsx`, `src/worker-login.css`; artwork: `public/login/asha-village.webp`.

The other role logins retain equal desktop split panels: a dark role-specific preview on the left and a focused form on the right. Doctors see a care-record preview, laboratory technicians a simulated cell view, patients an appointment card, and administrators programme charts. The role switcher opens the corresponding page and clears entered credentials, except that the ASHA username can be restored when explicitly remembered. On mobile the panels stack vertically. English and Telugu layouts are supported throughout; previews use synthetic data.

| Role | Login page | Sample identity | Available tools |
| --- | --- | --- | --- |
| ASHA worker | `/#/login/asha` | `asha@manyam.example` or `ASHA-001` | Registration, screening, monitoring, village map and camps |
| Doctor | `/#/login/doctor` | `doctor@manyam.example` | Screening, analysis, reports, monitoring and village map |
| Laboratory technician | `/#/login/lab` | `lab@manyam.example` | Analysis studio and laboratory reports |
| Patient | `/#/login/patient` | `MS-2041` | Personal report and care overview |
| Administrator | `/#/login/admin` | `admin@manyam.example` | Programme oversight and sample modules except patient registration |

Workspace Patient Registration is exclusive to ASHA workers. Its dashboard action, sidebar entry and related workspace links are hidden for other roles, and direct visits to `/#/registration` show an access message. The separate public kiosk sample retains its assisted registration workflow.

## Patient registration

Both the ASHA workspace and assisted kiosk registration offer **Aadhaar scan** and **Manual entry**. Workspace registration remains exclusive to ASHA workers. Manual entry requires a patient name, date of birth or whole-number reported age (0–120), gender and village. Mobile number, mandal, district, state, PIN code and address are optional; supplied mobile numbers and PIN codes are validated. Age-only entries do not invent a birth date or birth year. The medical-history and review/consent steps are shared by both methods. Manually entered records explicitly retain an unverified `manual-entry` identity source.

For Aadhaar scanning, obtain scan consent, use **Scan with camera** or **Upload Aadhaar image**, review the read-only extracted demographics, add optional clinical notes, and confirm the review/registration consent. Incorrect or missing extracted identity fields require a clearer scan. The address side can be scanned to add address fields; another name or conflicting birth date is rejected. A synthetic sample card exercises the same image-decoding path through **Try a synthetic sample scan**. Switching methods stops camera/OCR work and clears review/consent while preserving the separate input values. Drafts preserve their entry method; earlier scanned version-2 drafts remain readable. Restored drafts always need fresh review and consent.

On the **Medical history** step, **Fill sample medical history** fills empty screening, family history, conditions, laboratory and symptom notes with editable synthetic examples in the selected interface language. Existing notes remain intact, and the examples follow the normal draft and registration saving flow.

The browser first tries a legacy `PrintLetterBarcodeData` demographic QR and then uses bundled Tesseract.js 7 English OCR for the printed card text. English names, dates of birth (or birth year), gender and available address fields populate automatically; missing address fields remain explicitly unavailable. Year-only birth details produce an estimated age. The English and Telugu interface shares the same extraction data. Use clear JPG/PNG/WebP card images up to 10 MB; PDFs are not accepted.

**Extraction is not Aadhaar authentication.** Modern Secure QR signatures, UIDAI identity verification, e-KYC and government API access are not implemented. For those QR formats, scan the full card front so OCR can read printed text; a QR-only crop may not supply readable demographics. Follow [UIDAI's official QR reader guidance](https://uidai.gov.in/hi/qr-code-reader) for identity verification. The UI and stored records explicitly mark the extraction as unverified.

OCR workers, language model and core files are served locally from `public/ocr/`, with no document upload to an OCR service. Images, raw QR contents, Aadhaar numbers, biometrics and QR photographs are not saved in patient records or drafts. Only a whitelist of reviewed demographic fields and optional clinical notes enters the local synthetic registration queue. The original image and OCR text remain temporary browser memory; camera streams and OCR workers are stopped after reading, cancellation, navigation and kiosk reset. Registration queues use stable IDs to prevent double-click duplication. Drafts require a new review and consent after restoration; older manual-entry drafts cannot populate the new scan flow.

The production service worker also precaches the OCR runtime/model and sample card, enabling actual local OCR offline after the initial online installation. Browser storage remains a sample store and is not appropriate for real Aadhaar-linked medical records. Production registration requires secure record storage, server authorization and an appropriate UIDAI-supported verification integration.

OCR runtime: [Tesseract.js](https://github.com/naptha/tesseract.js), Tesseract.js Core 7.0.0; English fast model downloaded from `https://tessdata.projectnaptha.com/4.0.0_fast/eng.traineddata.gz`. Bundled license notices are in `public/ocr/`. `public/registration/demo-card.svg` is a code-generated synthetic test document, labelled as not a government document, with an invalid all-zero example ID inside its test QR; it is never presented as an Aadhaar identity.

All roles can access education, genetics, emergency information and their session settings. Education, genetics and emergency information are also accessible without signing in. Workspace URLs require a sample session, and unavailable pages show an access message. Sessions survive a reload in the same tab, expire after the selected duration and clear on sign-out. Patient views receive only the matching synthetic record.

These are browser-only sample checks. Credentials and synthetic data are included in the frontend bundle, and session storage can be edited by the user. This is not a security boundary for real patient data. Production use requires server authentication and authorization on every data request. No passwords are saved in browser storage.

Browser checks use local Chrome. Run `npm run dev` on port 5173, then `npm run build` and `npm run preview` on port 4173 in separate terminals. Run `npx playwright test` for the existing workflows, new modules, Telugu/mobile layouts and production offline tests.

## Blood report review

Open `/#/blood-report`, use **Upload blood report** on Laboratory Reports, or open **Use a blood report** in registration's Medical history step. The Analysis Studio also links to this workflow. Signed-in roles can review reports; patient accounts only receive their own synthetic patient selection. Registration access remains exclusive to ASHA workers. In kiosk registration, general report downloads are disabled.

Upload a consented synthetic PDF, JPG, PNG, WebP or TXT file (up to 10 MB; PDFs up to five pages). PDF.js 6.5 reads selectable PDF text locally. Scanned pages and images pass through bundled OpenCV.js 4.13.0 for grayscale conversion, noise reduction, adaptive thresholding and candidate text-region detection, then bundled English Tesseract OCR. The reader extracts supported CBC and haemoglobin-fraction rows, not arbitrary document diagnoses. A sample PDF exercises the same reading pipeline. Files and raw text are kept only in temporary browser memory and are not uploaded to a server or saved in IndexedDB.

OpenCV runs in a temporary browser worker and is available offline after the initial production shell installation. The UI shows the actual processing engine and candidate text-region count. If processing fails, it explicitly shows original-image OCR; unreadable enhanced images can be retried with the original. This is document enhancement and text-region recognition, not a validated cell classifier or diagnosis model. The separate Analysis Studio microscopy output remains simulated. OpenCV runtime and license are under `public/opencv/`.

Check/correct each result, unit and laboratory reference interval, remove conflicting duplicate results, and confirm both the values and patient match before generating. No reference limits are invented. Missing ranges remain unclassified, ambiguous comma-formatted numbers are not guessed, and invalid values or duplicate tests block generation. Editing inputs or selecting another patient clears the old generated draft. The patient's identity must be compared with the original document by the user; the app does not authenticate a laboratory or a patient from a report.

The **Generate diagnosis review draft** action creates a **Clinical interpretation report**, prominently marked **DRAFT — NOT A CONFIRMED DIAGNOSIS**. It compares reviewed values only with the supplied lab ranges, provides limited possible-anemia/HbS review notes, and explains that CBC alone does not determine sickle-cell disease, genotype or carrier status. No medication or treatment is generated. A sample doctor session may add separately labelled clinician-supplied draft notes; no signature or clinical verification is claimed. Guidance links to NHLBI's [anemia diagnosis](https://www.nhlbi.nih.gov/health/anemia/diagnosis), [sickle-cell diagnosis](https://www.nhlbi.nih.gov/health/sickle-cell-disease/diagnosis) and [urgent symptoms](https://www.nhlbi.nih.gov/health/sickle-cell-disease/symptoms).

Download PDF or text drafts in English or Telugu. PDFs render the local fonts into document sections so Telugu remains legible. The registration flow can copy an explicitly selected draft summary into Previous laboratory results notes; existing record saving and synthetic consent remain in place. The production service worker caches PDF.js's worker and the synthetic sample PDF for offline reading after shell installation. Browser checks cover text PDFs, scanned PDFs, image OCR, corrected/invalid/missing-range results, patient scoping, draft downloads, medical-history integration and Telugu/mobile layouts.

PDF.js assets and Apache license notices are under `public/pdf/`; generated sample documents are under `public/reports/`. Source modules: `src/community/BloodReportReview.jsx`, `blood-report-data.js`, `blood-report-read.js` and `blood-report.css`.

### Optional Gemini draft writing

The blood-report page offers local draft writing and optional Gemini explanations in English or Telugu. A separate consent checkbox is required before sending reviewed numeric results, units, reference intervals and interface language to Google. Patient names, IDs, Aadhaar details, raw documents, OCR text, filenames and clinical notes are excluded. The original lab table and deterministic range comparisons remain visible. Gemini wording is labelled unverified and requiring clinician review in the page and downloaded reports. A failed request preserves the reviewed values; local generation remains a separate explicit choice.

For local setup, copy `.env.example` to `.env.local`, set `GEMINI_API_KEY`, then restart `npm run dev` or `npm run preview`. Never use a `VITE_` variable for the key or place it in frontend code. Local environment files are ignored by Git. For the hosted private Site, set `GEMINI_API_KEY` as a secret runtime environment variable using Sites, then redeploy for the change to apply. `GEMINI_MODEL` optionally overrides the default `gemini-3.8-flash`. No key is included in this repository; without one the page explicitly disables Gemini. Model availability and project quota depend on the supplied Google account.

`GET /api/gemini/status` returns readiness and model name only. `POST /api/gemini/review` uses a server-held key and accepts a narrow numeric schema with explicit consent. The hosted endpoint requires the Sites platform identity; the local adapter accepts only loopback clients. Same-origin checks, input/output validation, a 30-second upstream timeout and a best-effort per-instance limit of ten requests per minute apply. This limit is not a billing cap. Use the hosted private app when access from another device is needed. The application does not persist request payloads or log keys, but consenting to Gemini transfers those lab values to Google under the provider's policies.

Run `node --test server/gemini.test.mjs` for backend validation and security checks. The browser suite exercises actual local OpenCV/OCR, offline processing, consent, cancellation and provider failures. Gemini browser responses and server upstream calls are mocked in tests; live Gemini generation remains unverified until a real server key is configured. The prototype's browser role checks remain sample-only and do not replace production clinical authorization.

## Community healthcare modules

The community modules retain their existing routes. Their sidebar group and floating Zero-Reading Mode control have been removed from the landing page, login pages and workspace.

| Module | Route | Implemented workflows |
| --- | --- | --- |
| Zero-Reading Mode | `/#/accessibility` | Eight picture cards, explicit confirmation, local English/Telugu audio, replay/stop/volume, optional browser speech recognition, regional guidance packs and existing-prescription reminder notes |
| Manyam LifeMap | `/#/lifemap` | Six synthetic village cohorts, searchable status filters, terrain/boundary/road/facility/camp layers, village statistics, charts, fullscreen, optional 3D and staff camp scheduling |
| Emergency Health Card | `/#/health-card` | Consented synthetic card generation, front/back preview, English/Telugu card formats, PNG/PDF/print, reference-only QR scanning, lost-card reporting and version regeneration |
| Interactive Pain Map | `/#/pain-map` | Front/back SVG maps, multiple regions, per-region scores, duration/frequency/notes, offline drafts, history charts, editable episodes, mock clinician review and summary downloads |
| Manyam Health Kiosk | `/#/health-kiosk` | Ten large service tiles, assisted registration, appointment requests/tokens/status, QR/card lookup, card printing, assistance requests, pain recording and education |

Kiosk subroutes include `/register`, `/appointments`, `/scan`, `/assistance`, `/status`, `/pain`, `/education` and `/emergency`. Kiosk identity uses the explicitly displayed **sample code `246810`**, never a real verification service. Staff assistance sign-in uses the same synthetic accounts above. After 180 seconds of inactivity (with a 30-second warning), ending a session or leaving kiosk mode, temporary identity, form state and staff sign-in clear. The next visitor cannot see the preceding session's card or drafts. Completed synthetic queues remain in IndexedDB for sample staff workflows.

Registration links to card generation; screening links to pain recording; monitoring embeds the selected patient's pain history; the existing village map links to LifeMap; LifeMap camps appear in the original camp management screen. Patient accounts remain scoped to their own synthetic record. Public visitors see a generic health-card layout and cannot export patient cards.

### Offline behavior and privacy

The `manyam-community-demo` IndexedDB database stores synthetic registrations, appointment requests, pain episodes, card versions, camps, statistics updates, guidance packs and reminder notes. IDs remain stable during submission retries. The pending indicator and manual retry perform **local mock synchronization only**; no backend receives these records. The original registration draft database remains intact.

Use the production build over HTTPS or localhost for service workers, camera access and fullscreen support. Wait for the initial online shell installation before disconnecting. Audio, fonts, schematic maps, route modules and card previews then work offline. The optional OpenStreetMap view needs a network and shows regional context only; synthetic village markers stay on the clearly labelled schematic. Browser storage limits, private browsing and denied permissions can prevent persistence or camera access; manual QR-reference entry and picture navigation remain available.

QR payloads use `MANYAM-SAMPLE:<synthetic-patient-id>:<card-version>` and contain no clinical details. Lost or superseded versions fail the sample scanner check. Sensitive card details require staff configuration plus explicit print consent. Kiosks display only the front card after a simulated identity step, and disable general patient-data downloads. This frontend is not suitable for real medical or genetic records; production use needs reviewed secure storage, server-side authentication/authorization, audit logging and clinical governance.

All bookings, referrals, review states, map updates, emergency/contact actions and card verification remain clearly labelled simulations. No healthcare worker is contacted, no medicine/dose is recommended, and no emergency dispatch occurs. Pain guidance links to the [NHLBI sickle-cell symptom guidance](https://www.nhlbi.nih.gov/health/sickle-cell-disease/symptoms) and directs users to their clinician's emergency plan; pain scores never generate a diagnosis.

### Audio and localization

`src/community/audio-transcripts.json` contains 13 short instruction scripts in English and Telugu, with 26 matching MP3 files under `public/audio/`. Static scripts were synthesized using Google Translate TTS during development; playback reads the bundled files and sends no patient text to a speech service. Regional packs support a local recording (up to 2 MB) and instructions; local speakers should review these before use. Regional packs change spoken guidance, while interface languages remain English/Telugu. Browser speech recognition is optional, permission-dependent and may use the browser vendor's network service. It only selects a service for confirmation.

Source modules live in `src/community/`; shared providers, cards, scanners, maps, touch components, session management and storage are reusable. `vite.config.js` generates the production service worker's asset list. Development mode intentionally does not register a service worker.

## Brand assets

The landing page follows the supplied dark healthcare reference, with a teal leaf/drop emblem, heart-and-village artwork, curved care photograph, feature links and section navigation. The care photo has no video/play overlay or caption. `src/ReferenceLanding.jsx` and `src/reference-landing.css` contain the responsive English/Telugu layout. Generated illustrative imagery is bundled under `public/landing/`. The Community Healthcare navigation group has been removed from the workspace sidebar; its existing routes remain available.

The workspace logo combines a teal blood-drop outline and a ruby crescent-shaped cell. `src/Brand.jsx` shares this emblem and accessible text wordmark across the workspace, health-card preview and all role logins. The browser favicon and installable-app icons use the same symbol.

Downloadable transparent files in `public/brand/`:

- `manyam-logo-primary.png` / `.svg`: navy wordmark for light backgrounds.
- `manyam-logo-white.png` / `.svg`: white wordmark for dark backgrounds.
- `manyam-emblem.png`: original generated symbol; `manyam-emblem.webp` is the lightweight website version.
- `manyam-icon-64.png`, `manyam-icon-192.png`, `manyam-icon-512.png`: favicon and app icons.

The SVG lockups embed the raster symbol with live text; they are not traced vector masters. The emblem was created with the built-in image generation tool. Exported sizes preserve transparency. Final generation prompt:

> Design one premium standalone healthcare brand emblem for Manyam SickleCare AI, a community sickle-cell screening and care platform serving tribal communities in India. Deliver ONLY the symbol, NO letters, NO words, NO typography. A highly refined flat vector-style emblem built from just two bold flowing shapes: a medical teal (#14B8A6) ribbon forms a clean upward-pointing blood droplet silhouette; a ruby red (#DC2626) crescent-shaped red blood cell is nested naturally within the lower interior of the droplet. Carefully balanced organic curves, generous clean negative space, calm trustworthy modern healthcare identity, distinctive compact silhouette, legible at favicon sizes. Think sophisticated medical research foundation logo, not a generic clipart blood drop. Two solid brand colors only, no gradients, no shadows, no 3D, no mockup, no badge container, no medical cross, no decorative circuitry. Square composition with emblem occupying about 85 percent of canvas and equal clean margins. True transparent background with alpha, suitable on navy and white websites.
