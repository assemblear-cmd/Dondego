import clsx from 'clsx';
import type { ReactNode } from 'react';

export interface ContainerProps {
  children: ReactNode;
  /**
   * `wide` is the near-full-bleed measure the poster mosaic runs at — the
   * reference layout leaves only a slim gutter either side of the grid.
   */
  size?: 'default' | 'wide';
  className?: string;
}

export function Container({ children, size = 'default', className }: ContainerProps) {
  return (
    <div
      className={clsx(
        'mx-auto px-4 sm:px-6',
        size === 'wide' ? 'max-w-[1600px]' : 'max-w-[1200px]',
        className
      )}
    >
      {children}
    </div>
  );
}
