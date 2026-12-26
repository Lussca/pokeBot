import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

/**
 * A IA gasta a chave do dono do site, então só funciona depois da senha (AI_PASSWORD).
 * A senha é conferida aqui, no servidor; o navegador guarda só um cookie assinado.
 */
const COOKIE = 'deckforge_ai';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 dias
const MIN_LENGTH = 12;

function password(): string | null {
  const value = process.env.AI_PASSWORD?.trim() ?? '';
  return value.length >= MIN_LENGTH ? value : null;
}

function sameText(a: string, b: string): boolean {
  const hash = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(hash(a), hash(b));
}

function sign(expires: string, secret: string): string {
  return createHmac('sha256', secret).update(`ai|${expires}`).digest('base64url');
}

/** Devolve a resposta de bloqueio, ou null se a pessoa pode usar a IA. */
export async function blockIfLocked(): Promise<NextResponse | null> {
  const secret = password();
  if (!secret) {
    // No computador, sem senha configurada, a IA fica liberada.
    if (process.env.NODE_ENV !== 'production' && !process.env.AI_PASSWORD) return null;
    return NextResponse.json(
      {
        error: 'missing_password',
        message: `IA desligada: configure AI_PASSWORD com pelo menos ${MIN_LENGTH} caracteres.`,
      },
      { status: 503 },
    );
  }

  const [expires = '', signature = ''] = ((await cookies()).get(COOKIE)?.value ?? '').split('.');
  if (Number(expires) > Date.now() && sameText(signature, sign(expires, secret))) return null;

  return NextResponse.json(
    { error: 'locked', message: 'A IA deste site é particular. Digite a senha para usar.' },
    { status: 401 },
  );
}

/** Confere a senha e, se estiver certa, libera a IA neste navegador. */
export async function unlock(attempt: string): Promise<boolean> {
  const secret = password();
  if (!secret || !sameText(attempt.trim(), secret)) return false;
  const expires = String(Date.now() + MAX_AGE * 1000);
  (await cookies()).set(COOKIE, `${expires}.${sign(expires, secret)}`, {
    httpOnly: true,
    sameSite: 'strict',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: MAX_AGE,
  });
  return true;
}
