import React from 'react';
import { StitchStaffLoginView } from './PortalLoginShared';

export default function WorkerLogin({ role, roles, form }) {
  return (
    <StitchStaffLoginView
      role={role}
      roles={roles}
      form={form}
      emailLabel="Worker username"
      placeholder="e.g. anm.paderu or 9848012345"
    />
  );
}
