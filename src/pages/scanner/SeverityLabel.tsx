import type { Severity } from '../../scan/findings';
import { severityNames } from './severityNames';

export function SeverityLabel({ severity }: { severity: Severity }) {
  return (
    <span className="severity-label" data-severity={severity}>
      {severityNames[severity]}
    </span>
  );
}
