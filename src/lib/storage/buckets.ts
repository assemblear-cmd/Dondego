import { EVENT_COVER_MIME_EXTENSIONS, MAX_EVENT_COVER_BYTES } from '@/lib/cover-image';
import {
  MAX_VERIFICATION_DOC_BYTES,
  VERIFICATION_DOC_EXTENSIONS,
} from '@/lib/organizations/documents';

// How the two Supabase Storage buckets must be configured. The upload routes
// check size and type before they store anything; the buckets repeat the same
// limits so that the service key, if it ever leaks or is misused, still cannot
// turn either bucket into free hosting for arbitrary files.
//
// scripts/storage-buckets.ts applies this to a project.

export type BucketSpec = {
  id: string;
  public: boolean;
  fileSizeLimit: number;
  allowedMimeTypes: string[];
};

export function bucketSpecs(
  env: Record<string, string | undefined> = process.env
): BucketSpec[] {
  return [
    {
      // Posters: served to anyone straight from the bucket's public URL.
      id: env.SUPABASE_STORAGE_BUCKET || 'uploads',
      public: true,
      fileSizeLimit: MAX_EVENT_COVER_BYTES,
      allowedMimeTypes: Object.keys(EVENT_COVER_MIME_EXTENSIONS).sort(),
    },
    {
      // Verification documents: readable only with the service key or a
      // short-lived signed link.
      id: env.SUPABASE_PRIVATE_BUCKET || 'verification-documents',
      public: false,
      fileSizeLimit: MAX_VERIFICATION_DOC_BYTES,
      allowedMimeTypes: Object.keys(VERIFICATION_DOC_EXTENSIONS).sort(),
    },
  ];
}
