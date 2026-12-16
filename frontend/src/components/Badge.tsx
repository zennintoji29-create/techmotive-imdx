import React from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  CheckCircle2,
  Clock,
  Globe,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Slash,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { RequestStatus, Sensitivity } from '../api/types';

const SENS_META: Record<
  Sensitivity,
  { icon: LucideIcon; label: string }
> = {
  public: { icon: Globe, label: 'Public' },
  internal: { icon: ShieldCheck, label: 'Internal' },
  personal: { icon: UserCheck, label: 'Personal' },
  restricted: { icon: ShieldAlert, label: 'Restricted' },
};

const STATUS_META: Record<
  RequestStatus,
  { icon: LucideIcon; label: string }
> = {
  pending: { icon: Clock, label: 'Pending' },
  approved: { icon: CheckCircle2, label: 'Approved' },
  denied: { icon: XCircle, label: 'Denied' },
  revoked: { icon: Slash, label: 'Revoked' },
  expired: { icon: Lock, label: 'Expired' },
};

export function SensitivityBadge({ sensitivity }: { sensitivity: Sensitivity }) {
  const meta = SENS_META[sensitivity] || SENS_META.internal;
  const Icon = meta.icon;
  return (
    <span className={`badge badge-${sensitivity}`}>
      <Icon size={12} aria-hidden />
      <span>{sensitivity}</span>
    </span>
  );
}

export function StatusBadge({ status }: { status: RequestStatus }) {
  const meta = STATUS_META[status] || STATUS_META.pending;
  const Icon = meta.icon;
  return (
    <span className={`badge badge-${status}`}>
      <Icon size={12} aria-hidden />
      <span>{status}</span>
    </span>
  );
}
