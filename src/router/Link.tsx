import type { ComponentProps } from 'react';
import { shouldIntercept } from './clicks';
import { useRouter } from './RouterProvider';

type LinkProps = ComponentProps<'a'> & { href: string };

export function Link({ href, onClick, children, ...rest }: LinkProps) {
  const { navigate } = useRouter();
  return (
    <a
      href={href}
      {...rest}
      onClick={(event) => {
        onClick?.(event);
        if (!shouldIntercept(event, event.currentTarget, window.location)) return;
        event.preventDefault();
        navigate(href);
      }}
    >
      {children}
    </a>
  );
}
