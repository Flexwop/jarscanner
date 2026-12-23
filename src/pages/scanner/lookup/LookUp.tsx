import type { ScanResult } from '../../../scan/messages';
import { ModrinthPanel } from '../modrinth/ModrinthPanel';
import { VirusTotalPanel } from '../virustotal/VirusTotalPanel';
import styles from './Lookup.module.css';

interface LookUpProps {
  file: File;
  sha256: string;
  descriptors: ScanResult['descriptors'];
}

export function LookUp({ file, sha256, descriptors }: LookUpProps) {
  return (
    <>
      <section className={styles.service}>
        <h3>Is exactly this file on Modrinth?</h3>
        <ModrinthPanel file={file} descriptors={descriptors} />
      </section>
      <section className={styles.service}>
        <h3>What do the engines at VirusTotal say?</h3>
        <VirusTotalPanel sha256={sha256} />
      </section>
    </>
  );
}
