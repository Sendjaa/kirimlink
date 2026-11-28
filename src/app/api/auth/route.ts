import { NextRequest, NextResponse } from 'next/server';
import {
  SESSION_COOKIE_NAME,
  generateSessionCookieValue,
  verifyAdminPassword,
} from '@/lib/auth';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const password = String(body?.password ?? '');

    if (!verifyAdminPassword(password)) {
      return NextResponse.json(
        { error: 'Password dashboard salah.' },
        { status: 401 }
      );
    }

    const response = NextResponse.json({ ok: true });
    response.cookies.set(SESSION_COOKIE_NAME, generateSessionCookieValue(), {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24 * 7, // 7 hari
    });

    return response;
  } catch {
    return NextResponse.json({ error: 'Request tidak valid.' }, { status: 400 });
  }
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE_NAME);
  return response;
}
