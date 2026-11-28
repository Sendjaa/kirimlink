'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function LoginForm() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const data = await response.json();
      if (!response.ok) {
        setError(data.error || 'Kata sandi yang Anda masukkan salah.');
        setLoading(false);
        return;
      }

      router.refresh();
    } catch {
      setError('Gagal terhubung ke server. Periksa koneksi Anda.');
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#FAFAFA] px-4 py-10 text-[#262626] antialiased selection:bg-[#E1306C]/15 selection:text-[#E1306C]">
      <div className="w-full max-w-[350px] space-y-2.5">
        {/* Kartu Utama Login ala Instagram */}
        <div className="border border-[#DBDBDB] bg-white px-8 pt-10 pb-8 sm:px-10">
          {/* Brand Header dengan Instagram Gradient Ring */}
          <div className="flex flex-col items-center text-center">
            <div className="rounded-2xl bg-gradient-to-tr from-[#F58529] via-[#DD2A7B] to-[#8134AF] p-[2.5px] shadow-xs">
              <div className="flex h-12 w-12 items-center justify-center rounded-[13.5px] bg-white text-[#262626]">
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <line x1="22" y1="2" x2="11" y2="13" />
                  <polygon points="22 2 15 22 11 13 2 9 22 2" />
                </svg>
              </div>
            </div>

            <h1 className="mt-4 text-2xl font-bold tracking-tight text-[#262626]">
              KirimLink
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-[#737373]">
              Masuk untuk mengelola automasi komentar &amp; Instagram Direct.
            </p>
          </div>

          {/* Form Login */}
          <form onSubmit={handleSubmit} className="mt-7 space-y-2.5">
            <div className="relative">
              <label htmlFor="admin-password" className="sr-only">
                Password Admin
              </label>
              <input
                id="admin-password"
                type={showPassword ? 'text' : 'password'}
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Kata sandi admin"
                className="w-full rounded-[3px] border border-[#DBDBDB] bg-[#FAFAFA] px-2.5 py-[9px] pr-16 text-xs text-[#262626] placeholder-[#737373] transition focus:border-[#A8A8A8] focus:bg-white focus:outline-none"
              />
              {password.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="absolute inset-y-0 right-2.5 flex items-center text-xs font-semibold text-[#262626] transition hover:opacity-60"
                >
                  {showPassword ? 'Sembunyikan' : 'Tampilkan'}
                </button>
              )}
            </div>

            <button
              type="submit"
              disabled={loading || !password}
              className="mt-3 w-full rounded-lg bg-[#0095F6] py-[7px] text-xs font-semibold text-white transition hover:bg-[#1877F2] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#0095F6]/45"
            >
              {loading ? 'Memeriksa...' : 'Masuk'}
            </button>

            {error && (
              <p className="pt-2 text-center text-xs leading-snug text-[#ED4956]">
                {error}
              </p>
            )}
          </form>

          {/* Pemisah "ATAU" khas Instagram */}
          <div className="my-5 flex items-center gap-4">
            <div className="h-[1px] flex-1 bg-[#DBDBDB]" />
            <span className="text-[11px] font-semibold tracking-wider text-[#737373] uppercase">
              Akses Lokal
            </span>
            <div className="h-[1px] flex-1 bg-[#DBDBDB]" />
          </div>

          <p className="text-center text-[11px] leading-relaxed text-[#737373]">
            Gunakan nilai{' '}
            <code className="rounded bg-[#EFEFEF] px-1.5 py-0.5 font-mono text-[10px] text-[#262626]">
              ADMIN_PASSWORD
            </code>{' '}
            yang dikonfigurasi pada berkas{' '}
            <code className="font-mono text-[10px] text-[#262626]">
              .env.local
            </code>
            .
          </p>
        </div>

        {/* Kartu Sekunder Bawah (mirip kotak "Don't have an account?" di IG) */}
        <div className="flex items-center justify-between border border-[#DBDBDB] bg-white px-6 py-4 text-xs">
          <span className="text-[#737373]">Status Endpoint</span>
          <a
            href="/api/health"
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-[#0095F6] transition hover:text-[#1877F2]"
          >
            Cek /api/health
          </a>
        </div>
      </div>
    </div>
  );
}