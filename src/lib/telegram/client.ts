// Thin Telegram Bot API client for the poster agent.
//
// The bot token is a credential and it lives in the request URL
// (`/bot<token>/sendPhoto`), so no code path here may put a URL into an error,
// a log line or a thrown message. Failures are reported from the API's own
// `description` field only.

import { fetchPublicImage } from '@/lib/net/public-image';

const API_ORIGIN = 'https://api.telegram.org';

/** Telegram's own limits. A caption over the limit is rejected outright. */
export const PHOTO_CAPTION_LIMIT = 1024;
export const MESSAGE_TEXT_LIMIT = 4096;

/** Posting target when the environment does not name one. */
export const DEFAULT_CHANNEL = '@dondego_santiago';

/** Poster downloads over this are not worth pushing through the function. */
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const DOWNLOAD_TIMEOUT_MS = 15_000;

export type TelegramCredentials = {
  token: string;
  chatId: string;
};

export class TelegramConfigError extends Error {}

export class TelegramApiError extends Error {
  constructor(
    readonly method: string,
    readonly errorCode: number | null,
    description: string
  ) {
    // `description` is Telegram's text ("chat not found", "wrong file
    // identifier"). It never contains the token.
    super(`Telegram ${method} failed: ${description}`);
    this.name = 'TelegramApiError';
  }
}

export function readTelegramCredentials(env: NodeJS.ProcessEnv = process.env): TelegramCredentials {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) {
    throw new TelegramConfigError(
      'TELEGRAM_BOT_TOKEN is not set. Add it to the environment before posting.'
    );
  }
  const chatId = env.TELEGRAM_CHANNEL_ID?.trim() || DEFAULT_CHANNEL;
  return { token, chatId };
}

type ApiResponse<T> = {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
};

async function callApi<T>(
  token: string,
  method: string,
  body: BodyInit,
  headers: HeadersInit = {}
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/bot${token}/${method}`, {
      method: 'POST',
      headers,
      body,
      cache: 'no-store',
    });
  } catch {
    // A transport failure (DNS, TLS, timeout) — the caught error can carry the
    // request URL, so it is deliberately not attached.
    throw new TelegramApiError(method, null, 'network request failed');
  }

  let payload: ApiResponse<T>;
  try {
    payload = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new TelegramApiError(method, response.status, `unreadable response (HTTP ${response.status})`);
  }

  if (!payload.ok || payload.result === undefined) {
    throw new TelegramApiError(
      method,
      payload.error_code ?? response.status,
      payload.description ?? `HTTP ${response.status}`
    );
  }

  return payload.result;
}

function jsonBody(value: unknown): [BodyInit, HeadersInit] {
  return [JSON.stringify(value), { 'content-type': 'application/json' }];
}

export type BotIdentity = { id: number; username?: string; first_name: string };

export async function getMe(credentials: TelegramCredentials): Promise<BotIdentity> {
  return callApi<BotIdentity>(credentials.token, 'getMe', ...jsonBody({}));
}

export type ChatInfo = { id: number; title?: string; type: string; username?: string };

/** Confirms the bot can see the channel at all — the usual first failure. */
export async function getChat(credentials: TelegramCredentials): Promise<ChatInfo> {
  return callApi<ChatInfo>(
    credentials.token,
    'getChat',
    ...jsonBody({ chat_id: credentials.chatId })
  );
}

type SentMessage = { message_id: number };

/**
 * How the poster actually reached the channel. Scraped poster URLs come from
 * venue sites that sometimes block Telegram's fetcher or serve images past its
 * size limits, so a single strategy is not enough.
 */
export type DeliveryMode = 'photo-url' | 'photo-upload' | 'text';

export type PostResult = {
  messageId: number;
  mode: DeliveryMode;
  /** Non-fatal problems worth surfacing in the run log. */
  warnings: string[];
};

async function sendPhotoByUrl(
  credentials: TelegramCredentials,
  imageUrl: string,
  caption: string
): Promise<SentMessage> {
  return callApi<SentMessage>(
    credentials.token,
    'sendPhoto',
    ...jsonBody({
      chat_id: credentials.chatId,
      photo: imageUrl,
      caption,
      parse_mode: 'HTML',
    })
  );
}

const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

// The poster address comes from a scraped page or an organizer, and this runs
// on our own runner, so it goes through fetchPublicImage: public https hosts
// only, every redirect checked, size, time and type capped.
async function downloadImage(imageUrl: string): Promise<{ blob: Blob; filename: string }> {
  const image = await fetchPublicImage(imageUrl, {
    maxBytes: MAX_UPLOAD_BYTES,
    timeoutMs: DOWNLOAD_TIMEOUT_MS,
    // Some venue CDNs answer a bare fetch with a 403 and a browser UA with the
    // real image.
    userAgent: 'Mozilla/5.0 (compatible; DondeGOBot/1.0; +https://dondego.cl)',
  });
  return {
    blob: new Blob([new Uint8Array(image.bytes)], { type: image.contentType }),
    filename: `poster.${EXTENSIONS[image.contentType] ?? 'jpg'}`,
  };
}

async function sendPhotoByUpload(
  credentials: TelegramCredentials,
  imageUrl: string,
  caption: string
): Promise<SentMessage> {
  const { blob, filename } = await downloadImage(imageUrl);
  const form = new FormData();
  form.set('chat_id', credentials.chatId);
  form.set('caption', caption);
  form.set('parse_mode', 'HTML');
  form.set('photo', blob, filename);
  // fetch sets the multipart boundary itself; passing content-type breaks it.
  return callApi<SentMessage>(credentials.token, 'sendPhoto', form);
}

export async function sendTextMessage(
  credentials: TelegramCredentials,
  text: string
): Promise<SentMessage> {
  return callApi<SentMessage>(
    credentials.token,
    'sendMessage',
    ...jsonBody({
      chat_id: credentials.chatId,
      text,
      parse_mode: 'HTML',
    })
  );
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Publishes one poster, degrading rather than dropping the post: hand Telegram
 * the image URL, else upload the bytes ourselves, else post the text with a
 * link preview. Only a text send that also fails throws.
 */
export async function publishPoster(
  credentials: TelegramCredentials,
  poster: { imageUrl: string | null; caption: string; fallbackText: string }
): Promise<PostResult> {
  const warnings: string[] = [];

  if (poster.imageUrl) {
    try {
      const sent = await sendPhotoByUrl(credentials, poster.imageUrl, poster.caption);
      return { messageId: sent.message_id, mode: 'photo-url', warnings };
    } catch (error) {
      warnings.push(`sendPhoto by URL failed (${describe(error)}); retrying as an upload`);
    }

    try {
      const sent = await sendPhotoByUpload(credentials, poster.imageUrl, poster.caption);
      return { messageId: sent.message_id, mode: 'photo-upload', warnings };
    } catch (error) {
      warnings.push(`poster upload failed (${describe(error)}); posting text only`);
    }
  } else {
    warnings.push('event has no poster image; posting text only');
  }

  const sent = await sendTextMessage(credentials, poster.fallbackText);
  return { messageId: sent.message_id, mode: 'text', warnings };
}
