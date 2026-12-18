import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      error:
        'Direct registration is disabled. Please verify your email at /register.',
    },
    { status: 410 }
  );
}
