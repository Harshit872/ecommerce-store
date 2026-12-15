import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/auth', () => ({
  auth: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  default: vi.fn().mockResolvedValue({}),
}));

vi.mock('@/models/ChatHistory', () => ({
  default: {
    findOne: vi.fn(),
    findOneAndUpdate: vi.fn(),
  },
}));

import { auth } from '@/auth';
import ChatHistory from '@/models/ChatHistory';
import { GET, POST, DELETE } from '@/app/api/chat/history/route';

const USER_A_ID = '507f1f77bcf86cd799439011';
const USER_B_ID = '507f1f77bcf86cd799439022';

describe('/api/chat/history — per-account isolation, guest merge, and clearing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns 401 across GET, POST, and DELETE when unauthenticated', async () => {
    auth.mockResolvedValue(null);

    const getRes = await GET();
    const postRes = await POST(
      new Request('http://localhost/api/chat/history', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'replace',
          messages: [{ id: 'm1', role: 'user', content: 'Hi' }],
        }),
      })
    );
    const delRes = await DELETE();

    expect(getRes.status).toBe(401);
    expect(postRes.status).toBe(401);
    expect(delRes.status).toBe(401);
    expect(ChatHistory.findOne).not.toHaveBeenCalled();
  });

  it('loads chat history scoped strictly to the authenticated userId', async () => {
    auth.mockResolvedValueOnce({ user: { id: USER_A_ID } });
    ChatHistory.findOne.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValue({
        userId: USER_A_ID,
        messages: [{ id: 'a1', role: 'user', content: 'Shirts for User A' }],
      }),
    });

    const resA = await GET();
    const dataA = await resA.json();
    expect(resA.status).toBe(200);
    expect(ChatHistory.findOne).toHaveBeenCalledWith({ userId: USER_A_ID });
    expect(dataA.messages).toHaveLength(1);
    expect(dataA.messages[0].content).toBe('Shirts for User A');

    auth.mockResolvedValueOnce({ user: { id: USER_B_ID } });
    ChatHistory.findOne.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValue(null),
    });

    const resB = await GET();
    const dataB = await resB.json();
    expect(resB.status).toBe(200);
    expect(ChatHistory.findOne).toHaveBeenCalledWith({ userId: USER_B_ID });
    expect(dataB.messages).toEqual([]);
  });

  it('merges guest messages into existing account history without duplicating ids', async () => {
    auth.mockResolvedValueOnce({ user: { id: USER_A_ID } });
    ChatHistory.findOne.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValue({
        userId: USER_A_ID,
        messages: [
          { id: 'acct-1', role: 'user', content: 'Saved on phone 1' },
          { id: 'guest-1', role: 'user', content: 'Already merged' },
        ],
      }),
    });
    ChatHistory.findOneAndUpdate.mockResolvedValueOnce({});

    const req = new Request('http://localhost/api/chat/history', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mode: 'merge',
        messages: [
          { id: 'guest-1', role: 'user', content: 'Already merged' },
          { id: 'guest-2', role: 'user', content: 'New guest question' },
        ],
      }),
    });

    const res = await POST(req);
    const data = await res.json();

    expect(res.status).toBe(200);
    expect(data.messages.map((m) => m.id)).toEqual([
      'acct-1',
      'guest-1',
      'guest-2',
    ]);
    expect(ChatHistory.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: USER_A_ID },
      {
        $set: {
          messages: expect.arrayContaining([
            expect.objectContaining({ id: 'acct-1' }),
            expect.objectContaining({ id: 'guest-2' }),
          ]),
        },
      },
      { upsert: true, new: true }
    );
  });

  it('replaces account chat history and clears it on DELETE (+ New Chat)', async () => {
    auth.mockResolvedValueOnce({ user: { id: USER_A_ID } });
    ChatHistory.findOneAndUpdate.mockResolvedValueOnce({});

    const saveRes = await POST(
      new Request('http://localhost/api/chat/history', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          mode: 'replace',
          messages: [{ id: 'u1', role: 'user', content: 'Size M shirts' }],
        }),
      })
    );
    expect(saveRes.status).toBe(200);

    auth.mockResolvedValueOnce({ user: { id: USER_A_ID } });
    ChatHistory.findOneAndUpdate.mockResolvedValueOnce({});

    const delRes = await DELETE();
    const delData = await delRes.json();
    expect(delRes.status).toBe(200);
    expect(delData).toEqual({ ok: true, messages: [] });
    expect(ChatHistory.findOneAndUpdate).toHaveBeenLastCalledWith(
      { userId: USER_A_ID },
      { $set: { messages: [] } },
      { upsert: false }
    );
  });
});
