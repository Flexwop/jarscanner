import type { ReactNode } from 'react';
import type { Contents } from './contentsClient';
import { ClassView, type ClassTarget } from './ClassView';
import { Toggle } from './Toggle';

interface CodeToggleProps {
  contents: Contents;
  target: ClassTarget;
  heading: 'h4' | 'h5';
  children: ReactNode;
}

export function CodeToggle({ contents, target, heading, children }: CodeToggleProps) {
  return (
    <Toggle
      view={(onClose) => (
        <ClassView contents={contents} target={target} heading={heading} onClose={onClose} />
      )}
    >
      {children}
    </Toggle>
  );
}
