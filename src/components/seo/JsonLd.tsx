import { serializeJsonLd } from '@/lib/structured-data';

/** One schema.org description of the page, for search engines to read. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return (
    <script
      type="application/ld+json"
      // Escaped by serializeJsonLd, which is the only thing that writes here.
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }}
    />
  );
}
