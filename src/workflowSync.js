import { fetchJsonWithTimeout } from './apiBase';

const PATIENTS_URL = '/api/v1/workflow/patients';

export async function workflowRequest(path, token, body) {
  const { response, data } = await fetchJsonWithTimeout(path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  }, 8000);
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : `Request failed (HTTP ${response.status})`);
  return data;
}

export function registerWorkflowPatient(token, record) {
  return workflowRequest(PATIENTS_URL, token, {
    patient_id: record.patientId,
    full_name: record.name || 'Sample Patient',
    age: Number(record.age) || null,
    gender: record.gender || null,
    village: record.village || 'Araku',
    mandal: record.mandal || null,
    district: record.district || null,
    phc_id: 'PHC-ARK-01',
    consent_status: 'RECORDED',
  });
}

// Registrations are saved on the device first. Send any the server does not
// have (saved offline, or lost by a server reset) so they can be assigned.
export async function loadWorkflowPatients(token, registrations = []) {
  const load = async () => (await workflowRequest(PATIENTS_URL, token)).patients || [];
  const patients = await load();
  const known = new Set(patients.map(p => p.patient_id));
  const missing = registrations.filter(r => r.consent === true && r.patientId && !known.has(r.patientId));
  if (!missing.length) return { patients, unsynced: 0 };
  const results = await Promise.allSettled(missing.map(r => registerWorkflowPatient(token, r)));
  const unsynced = results.filter(r => r.status === 'rejected').length;
  return { patients: unsynced === missing.length ? patients : await load(), unsynced };
}
