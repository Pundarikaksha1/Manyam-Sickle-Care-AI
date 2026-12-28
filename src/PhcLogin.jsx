import React from 'react';
import { StitchStaffLoginView } from './PortalLoginShared';

export default function PhcLogin({ role, roles, form }) {
  return (
    <StitchStaffLoginView
      role={role}
      roles={roles}
      form={form}
      emailLabel="Officer username"
      placeholder="e.g. mo.paderu or MO-ASR-002"
    />
  );
}
