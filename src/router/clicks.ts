type ClickLike = Pick<
  MouseEvent,
  'button' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'defaultPrevented'
>;
type Here = Pick<Location, 'origin' | 'pathname' | 'search'>;

export function shouldIntercept(event: ClickLike, anchor: HTMLAnchorElement, here: Here): boolean {
  if (event.defaultPrevented || event.button !== 0) return false;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return false;
  if (anchor.target && anchor.target !== '_self') return false;
  if (anchor.hasAttribute('download')) return false;

  const to = new URL(anchor.href);
  if (to.origin !== here.origin) return false;
  // same-page jump, the browser handles it
  if (to.pathname === here.pathname && to.search === here.search && to.hash !== '') return false;
  return true;
}
