import React from 'react';
import { StitchStaffLoginView } from './PortalLoginShared';

export default function LabLogin({ role, roles, form }) {
  return (
    <StitchStaffLoginView
      role={role}
      roles={roles}
      form={form}
      emailLabel="Technician username"
      placeholder="e.g. lab.paderu or LAB-ASR-008"
    />
  );
}
