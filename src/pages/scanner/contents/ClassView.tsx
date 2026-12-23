import { useState } from 'react';
import type { CallTarget, ClassItem, ContentsRequest } from '../../../scan/contents/protocol';
import { displayText } from '../displayText';
import { describeVersions } from '../javaVersion';
import { ClassMembers } from './ClassMembers';
import type { Contents } from './contentsClient';
import { MethodCode, type CallSite, type Mark } from './MethodCode';
import { useReply } from './useReply';
import { ViewFrame } from './ViewFrame';
import styles from './Contents.module.css';

export type ClassTarget =
  | { entry: number }
  | {
      path: string;
      method: string | null;
      offset: number | null;
      note?: string;
    };

type Step = { target: ClassTarget } | { call: CallTarget; from: number } | { site: CallSite };

interface ClassViewProps {
  contents: Contents;
  target: ClassTarget;
  heading: 'h4' | 'h5';
  onClose: () => void;
}

export function ClassView({ contents, target, heading, onClose }: ClassViewProps) {
  const [step, setStep] = useState<Step>({ target });
  const [sites, setSites] = useState<CallSite[]>([]);
  const last = sites.at(-1);
  return (
    <ClassStep
      key={JSON.stringify([sites.length, step])}
      {...{ contents, step, heading, onClose }}
      onFollow={(call, site) => {
        setSites([...sites, site]);
        setStep({ call, from: site.entry });
      }}
      back={
        last && {
          name: last.name,
          go: () => {
            setSites(sites.slice(0, -1));
            setStep({ site: last });
          },
        }
      }
    />
  );
}

function questionFor(step: Step): ContentsRequest & { type: 'class' } {
  if ('site' in step) return { type: 'class', entry: step.site.entry };
  if ('call' in step) return { type: 'class', ...step.call, from: step.from };
  const { target } = step;
  return 'entry' in target
    ? { type: 'class', entry: target.entry }
    : { type: 'class', path: target.path, method: target.method };
}

function markFor(step: Step): Mark | null {
  if ('site' in step) return { offset: step.site.offset, note: 'You came from here' };
  if ('call' in step || !('offset' in step.target) || step.target.offset === null) return null;
  return { offset: step.target.offset, note: step.target.note ?? 'Found here' };
}

interface ClassStepProps extends Omit<ClassViewProps, 'target'> {
  step: Step;
  onFollow: (call: CallTarget, site: CallSite) => void;
  back: { name: string; go: () => void } | undefined;
}

function ClassStep({ contents, step, heading, onClose, onFollow, back }: ClassStepProps) {
  const item = useReply(contents, questionFor(step));
  return (
    <ViewFrame
      title={(item ? displayText(item.name) : 'Class') + (contents.label ?? '')}
      what="class"
      // MethodCode focuses the marked instruction instead
      isReady={item !== undefined}
      {...{ heading, onClose }}
    >
      {back && (
        <p>
          <button type="button" className={styles.textButton} onClick={back.go}>
            Back to {displayText(back.name)}
          </button>
        </p>
      )}
      {item === undefined && <p>Reading the class.</p>}
      {item === null && (
        <p className="error">
          Error: This class could not be read. If the file was moved or changed, scan it again.
        </p>
      )}
      {item && (
        <ClassParts
          {...{ contents, item, onFollow }}
          first={'site' in step ? step.site.method : item.method}
          mark={markFor(step)}
        />
      )}
    </ViewFrame>
  );
}

interface ClassPartsProps extends Pick<ClassStepProps, 'contents' | 'onFollow'> {
  item: ClassItem;
  first: number | null;
  mark: Mark | null;
}

function ClassParts({ contents, item, first, mark, onFollow }: ClassPartsProps) {
  const [method, setMethod] = useState(first);
  return (
    <>
      <p className="hint">{describeClass(item)}</p>
      {method === null ? (
        <ClassMembers contents={contents} item={item} onMethod={setMethod} />
      ) : (
        <MethodCode
          key={method}
          {...{ contents, item, method, onFollow }}
          mark={method === first ? mark : null}
          onBack={() => setMethod(null)}
        />
      )}
    </>
  );
}

function describeClass({ kind, parent, interfaces, major, sourceFile, path }: ClassItem): string {
  const parts = [kind];
  if (parent !== null && parent !== 'java.lang.Object') parts.push(`extends ${parent}`);
  if (interfaces.length > 0) parts.push(`implements ${interfaces.join(', ')}`);
  const version = { major, minor: 0 };
  const compiled = `Compiled for ${describeVersions({ oldest: version, newest: version })}`;
  const from = sourceFile === null ? '' : ` from ${sourceFile}`;
  return displayText(`${parts.join(', ')}. ${compiled}${from}. In ${path}`);
}
