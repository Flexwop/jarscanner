import { useEffect, useState } from 'react';

const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

function slotOf({ target }: DragEvent): number | null {
  const box = target instanceof Element ? target.closest('[data-file-slot]') : null;
  return box ? Number(box.getAttribute('data-file-slot')) : null;
}

/**
 * Listens on the window, otherwise a missed drop opens or saves the file.
 * over: slot under the pointer, null for none, false if nothing is dragged
 */
export function useDrop(onDrop: (files: File[], slot: number | null) => void) {
  const [over, setOver] = useState<number | null | false>(false);

  useEffect(() => {
    function onDragOver(event: DragEvent) {
      if (!hasFiles(event)) return;
      event.preventDefault();
      setOver(slotOf(event));
    }
    function onDragLeave(event: DragEvent) {
      // null = left the window, not just an element
      if (event.relatedTarget === null) setOver(false);
    }
    function onDropped(event: DragEvent) {
      if (!event.dataTransfer || !hasFiles(event)) return;
      event.preventDefault();
      setOver(false);
      onDrop([...event.dataTransfer.files], slotOf(event));
    }
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDropped);
    return () => {
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDropped);
    };
  }, [onDrop]);

  return over;
}
