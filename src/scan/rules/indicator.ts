import type { EvidenceKind, Severity } from '../findings';

export interface Source {
  title: string;
  url: string;
}

export interface Indicator {
  id: string;
  // missing: older than 2026-12-23
  added?: string;
  // before the context is taken into account
  severity: Severity;
  title: string;
  looksFor: string;
  why: string;
  // required, no rule without it
  legitimateUses: string;
  evidence: readonly EvidenceKind[];
  // matches of these in the same methods are listed with it
  combines?: readonly string[];
  // at least one; the docs of the method for calls
  sources: readonly Source[];
}
