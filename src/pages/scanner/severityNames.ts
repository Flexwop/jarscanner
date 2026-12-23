import type { Severity } from '../../scan/findings';

export const severityNames: Record<Severity, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
  info: 'Info',
};
