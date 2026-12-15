import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { z } from 'zod';
import { auth } from '@/auth';
import dbConnect from '@/lib/db';
import ChatHistory from '@/models/ChatHistory';

export const dynamic = 'force-dynamic';

const MAX_STORED_MESSAGES = 40;

const storedMessageSchema = z.object({
  id: z.string().trim().min(1).max(120).optional(),
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
  products: z.array(z.any()).max(4).optional(),
  disambiguation: z.any().nullable().optional(),
  actions: z.array(z.any()).max(10).optional(),
  addedItems: z.array(z.any()).max(10).optional(),
  disambiguationAdded: z.any().nullable().optional(),
  createdAt: z.union([z.string(), z.date(), z.number()]).optional(),
});

const postHistorySchema = z.object({
  mode: z.enum(['replace', 'merge']).default('replace'),
  messages: z.array(storedMessageSchema).max(60),
});

function sanitizeStoredMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .map((m, idx) => ({
      id:
        String(m.id || '').trim() ||
        `msg_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
      role: m.role === 'assistant' ? 'assistant' : 'user',
      content: String(m.content || '').trim(),
      products: Array.isArray(m.products) ? m.products.slice(0, 4) : [],
      disambiguation: m.disambiguation ?? null,
      actions: Array.isArray(m.actions) ? m.actions.slice(0, 10) : [],
      addedItems: Array.isArray(m.addedItems) ? m.addedItems.slice(0, 10) : [],
      disambiguationAdded: m.disambiguationAdded ?? null,
      createdAt: m.createdAt ? new Date(m.createdAt) : new Date(),
    }))
    .filter((m) => m.content.length > 0)
    .slice(-MAX_STORED_MESSAGES);
}

function getAuthenticatedUserId(session) {
  const userId = session?.user?.id;
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    return null;
  }
  return userId;
}

export async function GET() {
  const session = await auth();
  const userId = getAuthenticatedUserId(session);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await dbConnect();
    const doc = await ChatHistory.findOne({ userId }).lean();
    return NextResponse.json(
      { messages: Array.isArray(doc?.messages) ? doc.messages : [] },
      { status: 200 }
    );
  } catch (err) {
    console.error('GET /api/chat/history error:', err);
    return NextResponse.json(
      { error: 'Failed to load chat history' },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  const session = await auth();
  const userId = getAuthenticatedUserId(session);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: 'Invalid JSON request body' },
      { status: 400 }
    );
  }

  const parsed = postHistorySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        error:
          parsed.error.issues?.[0]?.message || 'Invalid chat history payload',
      },
      { status: 400 }
    );
  }

  const incoming = sanitizeStoredMessages(parsed.data.messages);

  try {
    await dbConnect();

    if (parsed.data.mode === 'merge') {
      const existing = await ChatHistory.findOne({ userId }).lean();
      const existingMessages = sanitizeStoredMessages(existing?.messages || []);
      const seenIds = new Set(existingMessages.map((m) => m.id));
      const merged = [
        ...existingMessages,
        ...incoming.filter((m) => !seenIds.has(m.id)),
      ].slice(-MAX_STORED_MESSAGES);

      await ChatHistory.findOneAndUpdate(
        { userId },
        { $set: { messages: merged } },
        { upsert: true, new: true }
      );

      return NextResponse.json({ messages: merged }, { status: 200 });
    }

    await ChatHistory.findOneAndUpdate(
      { userId },
      { $set: { messages: incoming } },
      { upsert: true, new: true }
    );

    return NextResponse.json({ messages: incoming }, { status: 200 });
  } catch (err) {
    console.error('POST /api/chat/history error:', err);
    return NextResponse.json(
      { error: 'Failed to save chat history' },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  const session = await auth();
  const userId = getAuthenticatedUserId(session);
  if (!userId) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    await dbConnect();
    await ChatHistory.findOneAndUpdate(
      { userId },
      { $set: { messages: [] } },
      { upsert: false }
    );
    return NextResponse.json({ ok: true, messages: [] }, { status: 200 });
  } catch (err) {
    console.error('DELETE /api/chat/history error:', err);
    return NextResponse.json(
      { error: 'Failed to clear chat history' },
      { status: 500 }
    );
  }
}
