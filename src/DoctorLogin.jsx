import React from 'react';
import { StitchStaffLoginView } from './PortalLoginShared';

export default function DoctorLogin({ role, roles, form }) {
  return (
    <StitchStaffLoginView
      role={role}
      roles={roles}
      form={form}
      emailLabel="Doctor username"
      placeholder="e.g. dr.narasimha or DOC-ASR-004"
    />
  );
}
