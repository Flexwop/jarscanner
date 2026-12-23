/** https://docs.virustotal.com/docs/most-recent-report */
export function VirusTotalLink({ sha256 }: { sha256: string }) {
  return (
    <a
      href={`https://www.virustotal.com/gui/file/${sha256}/detection`}
      target="_blank"
      rel="noopener noreferrer"
      title="Sends the hash to virustotal.com, never the file"
    >
      Look up on VirusTotal (new tab)
    </a>
  );
}
