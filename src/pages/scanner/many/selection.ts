export interface Selection {
  files: readonly File[];
  entries: readonly FileSystemEntry[];
}

/** call this inside the drop event, the DataTransfer is empty afterwards */
export function droppedSelection({ files, items }: DataTransfer): Selection {
  const entries = [...(items ?? [])].flatMap((item) => item.webkitGetAsEntry?.() ?? []);
  return { files: [...files], entries: entries.some((entry) => entry.isDirectory) ? entries : [] };
}

export const isSingleFile = ({ files, entries }: Selection) =>
  files.length === 1 && entries.length === 0;
