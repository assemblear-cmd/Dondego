'use client';

import { useEffect, useState } from 'react';
import { Button, Field, Input } from '@/components/ui';
import { defaultLocale, type Locale } from '@/i18n/config';
import { getOrganizerCopy } from '@/i18n/organizer';

type UploadResponse = {
  error?: string;
  url?: string;
};

type CoverImageUploaderProps = {
  disabled?: boolean;
  onChange: (value: string) => void;
  onUploadingChange?: (uploading: boolean) => void;
  value: string;
  locale?: Locale;
};

const MAX_FILE_BYTES = 5 * 1024 * 1024;

export function CoverImageUploader({
  disabled = false,
  onChange,
  onUploadingChange,
  value,
  locale = defaultLocale,
}: CoverImageUploaderProps) {
  const t = getOrganizerCopy(locale).cover;
  const [localPreview, setLocalPreview] = useState('');
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const previewSrc = localPreview || value;

  useEffect(() => {
    return () => {
      if (localPreview.startsWith('blob:')) URL.revokeObjectURL(localPreview);
    };
  }, [localPreview]);

  function setUploadState(nextUploading: boolean) {
    setUploading(nextUploading);
    onUploadingChange?.(nextUploading);
  }

  function clearImage() {
    setError('');
    setUploadedFileName('');
    setLocalPreview('');
    onChange('');
  }

  async function uploadFile(file: File) {
    const previewUrl = URL.createObjectURL(file);
    setLocalPreview(previewUrl);
    setUploadedFileName(file.name);
    setError('');
    setUploadState(true);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/uploads/event-cover', {
        method: 'POST',
        body: formData,
      });
      const data = (await res.json().catch(() => ({}))) as UploadResponse;

      if (!res.ok || !data.url) {
        throw new Error(data.error ?? t.errUpload);
      }

      onChange(data.url);
      setLocalPreview('');
    } catch (err) {
      setError(err instanceof Error ? err.message : t.errUpload);
      onChange('');
    } finally {
      setUploadState(false);
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setError(t.errType);
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError(t.errSize);
      return;
    }

    void uploadFile(file);
  }

  function handleUrlChange(event: React.ChangeEvent<HTMLInputElement>) {
    setError('');
    setUploadedFileName('');
    setLocalPreview('');
    onChange(event.target.value);
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="space-y-4">
          <Field
            label={t.uploadLabel}
            htmlFor="coverUpload"
            hint={t.uploadHint}
            error={error || undefined}
          >
            <Input
              id="coverUpload"
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={disabled || uploading}
              onChange={handleFileChange}
              className="cursor-pointer file:mr-3 file:rounded-md file:border-0 file:bg-coral file:px-3 file:py-1.5 file:text-sm file:font-semibold file:text-white hover:file:bg-coral-dark"
            />
          </Field>

          <Field label={t.urlLabel} htmlFor="coverImage" hint={t.urlHint}>
            <Input
              id="coverImage"
              type="text"
              value={value}
              onChange={handleUrlChange}
              placeholder="https://example.com/image.jpg"
              disabled={disabled || uploading}
            />
          </Field>
        </div>

        <div className="overflow-hidden rounded-lg border border-ink/10 bg-surface dark:bg-white/5">
          {previewSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewSrc} alt={t.previewAlt} className="h-full min-h-[10rem] w-full object-cover" />
          ) : (
            <div className="grid min-h-[10rem] place-items-center px-4 text-center text-sm font-medium text-muted">
              {t.previewEmpty}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted" aria-live="polite">
          {uploading
            ? t.uploading
            : uploadedFileName
              ? t.uploaded(uploadedFileName)
              : value
                ? t.willBeUsed
                : t.defaultUsed}
        </p>

        {(value || localPreview) && (
          <Button type="button" variant="ghost" size="sm" onClick={clearImage} disabled={disabled || uploading}>
            {t.remove}
          </Button>
        )}
      </div>
    </div>
  );
}
