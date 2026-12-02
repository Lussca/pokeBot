'use client';

import { useEffect, useState } from 'react';

/**
 * Imagem de carta com fallback de formato e placeholder.
 * Algumas artes do TCGdex não têm `low.webp`, só `low.png`.
 */
export function CardImage({
  src,
  alt = '',
  className = 'h-full w-full object-cover',
}: {
  src: string | null;
  alt?: string;
  className?: string;
}) {
  const [value, setValue] = useState<string | null>(src);

  useEffect(() => {
    setValue(src);
  }, [src]);

  if (!value) {
    return (
      <div className="flex h-full w-full items-center justify-center text-sm text-neutral-600" aria-hidden="true">
        🃏
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={value}
      alt={alt}
      loading="lazy"
      decoding="async"
      className={className}
      onError={() =>
        setValue((current) =>
          current && current.endsWith('/low.webp')
            ? current.replace(/\/low\.webp$/, '/low.png')
            : null,
        )
      }
    />
  );
}
