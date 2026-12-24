import { lazy, Suspense, useRef } from 'react';
import { FileField } from './FileField';
import { Intro } from './Intro';
import { ScanProgress } from './ScanProgress';
import { useScan } from './useScan';
import styles from './Scanner.module.css';

// long and below the fold, so not part of the first download
const About = lazy(() => import('./About'));

export function Scanner() {
  const { state, announcement, start, startMany, reset } = useScan();
  const input = useRef<HTMLInputElement>(null);

  const isMany = state.status === 'many';
  const isDone = state.status === 'done' || isMany;

  const focusInput = () => input.current?.focus();

  return (
    <>
      <h1 tabIndex={-1} className={isDone ? 'visually-hidden' : undefined}>
        {isDone ? 'Jar scanner' : 'See what a Minecraft mod can do before you install it'}
      </h1>
      {!isDone && (
        <p className={styles.lead}>
          Look inside a mod or plugin .jar for things harmful mods do, such as taking your account
          or downloading more code.
        </p>
      )}

      <FileField
        input={input}
        error={state.status === 'failed' ? state.message : null}
        isHidden={isDone}
        onFile={start}
        onMany={startMany}
      />
      <noscript>
        <p className="error">Error: The scan needs JavaScript, which is switched off.</p>
      </noscript>
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
      {state.status === 'scanning' && (
        <ScanProgress
          file={state.file}
          progress={state.progress}
          onCancel={() => {
            reset('cancelled');
            focusInput();
          }}
        />
      )}
      {state.status === 'collecting' && <p>Looking for files.</p>}
      {state.status === 'cancelled' && <p>Scan cancelled.</p>}
      {isMany && (
        <state.View
          picked={state.picked}
          scan={state.scan}
          onClose={() => {
            reset('idle');
            // the field is still hidden until the next render
            setTimeout(focusInput);
          }}
        />
      )}
      {state.status === 'done' && (
        <state.View
          file={state.file}
          result={state.result}
          contents={state.contents}
          onAnother={() => input.current?.click()}
        />
      )}

      {!isDone && <Intro />}
      <details className={styles.about}>
        <summary>About this scanner: what it does, what it does not do, and its limits</summary>
        <Suspense>
          <About />
        </Suspense>
      </details>
    </>
  );
}
