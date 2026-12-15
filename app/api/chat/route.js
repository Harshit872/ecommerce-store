import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runShoppingAssistant } from '@/lib/groqChat';
import { checkRateLimit, extractClientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

const CHAT_LIMIT = 20;
const CHAT_WINDOW_MS = 10 * 60 * 1000;

const chatMessageSchema = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('user'),
    content: z
      .string({ error: 'Message content must be text' })
      .trim()
      .min(1, { error: 'Message cannot be empty' })
      .max(1000, { error: 'Message must be 1000 characters or fewer' }),
  }),
  z.object({
    role: z.literal('assistant'),
    content: z
      .string({ error: 'Message content must be text' })
      .trim()
      .min(1, { error: 'Message cannot be empty' })
      .max(4000, { error: 'Assistant history turn is too long' }),
  }),
]);

const chatRequestSchema = z.object({
  messages: z
    .array(chatMessageSchema, { error: 'Messages array is required' })
    .min(1, { error: 'At least one message is required' })
    .max(20, { error: 'Too many messages in request' }),
});

export async function POST(request) {
  try {
    let rawBody;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json(
        { error: 'Invalid JSON request body' },
        { status: 400 }
      );
    }

    const parsed = chatRequestSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues?.[0]?.message;
      return NextResponse.json(
        { error: firstIssue || 'Invalid chat request payload.' },
        { status: 400 }
      );
    }

    const { messages } = parsed.data;
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== 'user') {
      return NextResponse.json(
        { error: 'The latest message must come from the user.' },
        { status: 400 }
      );
    }

    const ip = extractClientIp(request);
    const rateLimit = await checkRateLimit({
      key: `chat:${ip}`,
      limit: CHAT_LIMIT,
      windowMs: CHAT_WINDOW_MS,
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          error: 'Message limit reached (20 requests per 10 minutes).',
          retryAfterSeconds: rateLimit.retryAfterSeconds,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateLimit.retryAfterSeconds),
          },
        }
      );
    }

    const recentTurns = messages.slice(-10);
    const result = await runShoppingAssistant({ historyMessages: recentTurns });

    return NextResponse.json(result, { status: result.ok ? 200 : 503 });
  } catch (error) {
    console.error('POST /api/chat error:', error?.message || error);
    return NextResponse.json(
      {
        ok: false,
        code: 'CHAT_ERROR',
        reply:
          'Unable to reach the assistant right now. Click Retry Request below, or browse all live inventory in Shop All.',
        products: [],
        disambiguation: null,
        actions: [],
      },
      { status: 500 }
    );
  }
}
