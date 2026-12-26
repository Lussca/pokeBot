import { NextResponse } from 'next/server';
import { unlock } from '@/lib/ai-access';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(request: Request): Promise<NextResponse> {
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const attempt = typeof body?.password === 'string' ? body.password.slice(0, 200) : '';
  if (await unlock(attempt)) return NextResponse.json({ ok: true });

  await new Promise((done) => setTimeout(done, 1000)); // atrasa quem tenta adivinhar
  return NextResponse.json({ message: 'Senha incorreta.' }, { status: 401 });
}
