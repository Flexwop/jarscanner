import { useEffect, useRef, useState } from 'react';
import type { Descriptor } from '../../../scan/metadata/descriptor';
import styles from '../lookup/Lookup.module.css';
import { AnswerView } from './AnswerView';
import { askModrinth, type Answer } from './askModrinth';
import { declaredNames } from './declaredNames';

interface ModrinthPanelProps {
  file: File;
  descriptors: readonly Descriptor[];
}

export function ModrinthPanel({ file, descriptors }: ModrinthPanelProps) {
  const [answer, setAnswer] = useState<Answer | 'asking' | null>(null);
  const running = useRef<AbortController>(undefined);
  useEffect(() => () => running.current?.abort(), []);
  const names = declaredNames(descriptors);

  async function ask() {
    if (answer === 'asking') return;
    const controller = new AbortController();
    running.current = controller;
    setAnswer('asking');
    try {
      setAnswer(await askModrinth(file, names, controller.signal));
    } catch {
      // closed in the meantime
    }
  }

  return (
    <>
      <p>
        Modrinth is a site where mods and plugins are published. It can tell whether one of its
        files is the same as this one, to the last byte.
      </p>
      <div className={styles.buttons}>
        <button
          type="button"
          aria-disabled={answer === 'asking'}
          aria-describedby="modrinth-sends"
          onClick={() => void ask()}
        >
          {answer === 'asking' ? 'Asking Modrinth' : 'Ask Modrinth'}
        </button>
      </div>
      <p className="hint" id="modrinth-sends">
        The button sends the SHA-512 of this file to the server of this site, which passes it on to
        api.modrinth.com and does not store it.{' '}
        {names.length > 0 && (
          <>
            If no file matches, {names.length > 1 ? 'these names go' : 'this name goes'} the same
            way, made from the id and name the file declares: {names.join(', ')}.{' '}
          </>
        )}
        The file is not sent.{' '}
        <a href="/privacy/" target="_blank" rel="noopener">
          Privacy
        </a>{' '}
        (opens in a new tab).
      </p>
      <div role="status" className={styles.reply}>
        {answer !== null && answer !== 'asking' && <AnswerView answer={answer} file={file} />}
      </div>
    </>
  );
}
