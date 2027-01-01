// @vitest-environment node
import { ApiError } from '@/lib/api-error';
import type { NextRequest } from 'next/server';

const phone = vi.hoisted(() => ({
  isStoryPhone: vi.fn(),
  countStoryDrafts: vi.fn(),
  claimStoryDraft: vi.fn(),
  reportStoryDraft: vi.fn(),
  connectStoryPhone: vi.fn(),
  disconnectStoryPhone: vi.fn(),
}));
const requireAdmin = vi.hoisted(() => vi.fn());
vi.mock('@/lib/instagram/story-phone', () => phone);
vi.mock('@/lib/authz', () => ({ requireAdmin }));

import { DELETE, POST as connect } from '@/app/api/admin/story-phone/route';
import { POST as claim } from '@/app/api/v1/story-phone/claim/route';
import { POST as report } from '@/app/api/v1/story-phone/drafts/[id]/route';

const request = (body: unknown) =>
  new Request('https://dondego.test/', {
    method: 'POST',
    headers: { authorization: 'Bearer KEY_EXAMPLE' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }) as unknown as NextRequest;
const on = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  vi.resetAllMocks();
  phone.isStoryPhone.mockResolvedValue(true);
  requireAdmin.mockResolvedValue({ id: 'admin_1', role: 'admin' });
});

describe('the phone that publishes stories', () => {
  it('is turned away without its key, before anything is read or changed', async () => {
    phone.isStoryPhone.mockResolvedValue(false);
    expect((await claim(request({ take: true }))).status).toBe(401);
    expect((await report(request({ result: 'sharing' }), on('d1'))).status).toBe(401);
    expect(phone.isStoryPhone).toHaveBeenCalledWith('Bearer KEY_EXAMPLE');
    expect(phone.claimStoryDraft).not.toHaveBeenCalled();
    expect(phone.reportStoryDraft).not.toHaveBeenCalled();
  });

  it('can ask how much is waiting without taking it', async () => {
    phone.countStoryDrafts.mockResolvedValue(2);
    expect(await (await claim(request({ take: false }))).json()).toEqual({ waiting: 2 });
    expect(phone.claimStoryDraft).not.toHaveBeenCalled();
  });

  it('takes a draft, or learns that there is none', async () => {
    phone.claimStoryDraft.mockResolvedValueOnce({ id: 'd1' }).mockResolvedValueOnce(null);
    expect(await (await claim(request({ take: true }))).json()).toEqual({ draft: { id: 'd1' } });
    expect(await (await claim(request({ take: true }))).json()).toEqual({ draft: null });
  });

  it('is told not to share a draft that is no longer its own', async () => {
    phone.reportStoryDraft.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    expect((await report(request({ result: 'sharing' }), on('d1'))).status).toBe(200);
    expect(phone.reportStoryDraft).toHaveBeenCalledWith('d1', { result: 'sharing' });
    expect((await report(request({ result: 'sharing' }), on('d1'))).status).toBe(409);
  });

  it.each(['not json', {}, { result: 'posted' }, { result: 'failed' }, { result: 'failed', error: 'x'.repeat(501) }])(
    'does not take %j for a report',
    async (body) => {
      expect((await report(request(body), on('d1'))).status).toBe(400);
      expect(phone.reportStoryDraft).not.toHaveBeenCalled();
    }
  );
});

describe('connecting the phone', () => {
  it('gives an admin a key that no cache keeps', async () => {
    phone.connectStoryPhone.mockResolvedValue('KEY_EXAMPLE');
    const response = await connect();
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ token: 'KEY_EXAMPLE' });
  });

  it('is for admins only', async () => {
    requireAdmin.mockRejectedValue(new ApiError(403, 'Admin access required.'));
    expect((await connect()).status).toBe(403);
    expect((await DELETE()).status).toBe(403);
    expect(phone.connectStoryPhone).not.toHaveBeenCalled();
    expect(phone.disconnectStoryPhone).not.toHaveBeenCalled();
  });
});
