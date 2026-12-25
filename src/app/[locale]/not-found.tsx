import { NotFoundContent } from '@/components/layout/NotFoundContent';

// Every 404 under the site's own layout: an event that is gone, a day that
// never had a page, an address nobody claims. The status stays 404 and Next
// adds `noindex` by itself; only what the reader sees is ours.
export default function NotFound() {
  return <NotFoundContent />;
}
