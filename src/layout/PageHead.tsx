import { useEffect } from 'react';

export function PageHead({ title }: { title: string }) {
  useEffect(() => {
    document.title = title;
  }, [title]);
  return null;
}
