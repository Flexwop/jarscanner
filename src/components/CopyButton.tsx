import { useEffect, useRef, useState } from 'react';
import { copyText } from '../browser/clipboard';

const feedbackMs = 1500;

type Status = 'idle' | 'copied' | 'failed';

const visible: Record<Status, string> = {
  idle: 'Copy',
  copied: 'Copied',
  failed: 'Copy failed',
};
const announcement: Record<Status, string> = {
  idle: '',
  copied: 'Copied to clipboard',
  failed: 'Could not copy. Select the text and copy it by hand.',
};

interface CopyButtonProps {
  text: string;
  what: string;
  isNamed?: boolean;
}

export function CopyButton({ text, what, isNamed = false }: CopyButtonProps) {
  const [status, setStatus] = useState<Status>('idle');
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  async function copy() {
    const ok = await copyText(text);
    setStatus(ok ? 'copied' : 'failed');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setStatus('idle'), feedbackMs);
  }

  return (
    <>
      <button type="button" onClick={copy}>
        {visible[status]} <span className={isNamed ? undefined : 'visually-hidden'}>{what}</span>
      </button>
      <span className="visually-hidden" aria-live="polite">
        {announcement[status]}
      </span>
    </>
  );
}
