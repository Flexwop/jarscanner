import { severityNames } from '../severityNames';
import type { Worst } from './overview';

export const worstNames: Record<Worst, string> = {
  ...severityNames,
  none: 'No match',
  unread: 'Not checked',
};
