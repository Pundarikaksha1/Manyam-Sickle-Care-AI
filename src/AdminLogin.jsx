import React from 'react';
import { StitchStaffLoginView } from './PortalLoginShared';

export default function AdminLogin({ role, roles, form }) {
  return (
    <StitchStaffLoginView
      role={role}
      roles={roles}
      form={form}
      emailLabel="Administrator username"
      placeholder="e.g. admin.asr or ADM-ASR-001"
    />
  );
}
