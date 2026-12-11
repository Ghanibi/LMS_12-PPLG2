import React, { useState } from 'react';
import axios from 'axios';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Eye, EyeOff, GraduationCap, ShieldCheck } from 'lucide-react';

export default function Login() {
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showCredit, setShowCredit] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await axios.post('/api/auth/login', { email, password });
      const { token, user } = response.data;
      const role = String(user.Role || '').toUpperCase();
      const roleRoutes: Record<string, string> = {
        ADMIN: '/admin/dashboard', SUPER_ADMIN: '/super-admin/dashboard',
        TEACHER: '/teacher/dashboard', GURU: '/teacher/dashboard',
        STUDENT: '/student/dashboard', SISWA: '/student/dashboard',
        CURRICULUM: '/curriculum/dashboard', KURIKULUM: '/curriculum/dashboard',
        PRINCIPAL: '/principal/dashboard', KEPSEK: '/principal/dashboard',
        KEPALA_SEKOLAH: '/principal/dashboard',
      };
      const destination = roleRoutes[role];
      if (!destination) {
        setError(`Role akun (${user.Role || 'tidak diketahui'}) belum didukung.`);
        setLoading(false);
        return;
      }
      localStorage.setItem('token', token);
      localStorage.setItem('user', JSON.stringify(user));
      navigate(destination, { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.error || 'Email atau password tidak sesuai. Coba lagi.');
      setLoading(false);
    }
  };

  return (
    <main className="login-page min-h-screen px-4 py-6 sm:px-8 sm:py-10">
      <Link to="/" className="login-back mb-5 flex w-fit items-center gap-2 self-start rounded-full px-4 py-2 text-sm font-semibold transition hover:-translate-x-0.5">
        <ArrowLeft size={17} /> Kembali ke Dashboard
      </Link>

      <section className="login-card mx-auto grid min-h-[min(760px,calc(100dvh-108px))] w-full max-w-6xl overflow-hidden rounded-[30px] shadow-2xl lg:grid-cols-[0.92fr_1.08fr]">
        <div className="login-form-panel flex items-center justify-center px-6 py-10 sm:px-12 lg:px-14">
          <div className="w-full max-w-md">
            <div className="mb-8 flex items-center gap-3">
              <span className="login-brand-mark grid h-12 w-12 place-items-center rounded-2xl"><GraduationCap size={25} /></span>
              <div><p className="text-sm font-extrabold tracking-wide">SIAS</p><p className="text-xs opacity-70">Sistem Informasi Akademik Sekolah</p></div>
            </div>

            <p className="login-eyebrow mb-3 text-[11px] font-bold uppercase tracking-[0.2em]">Ruang belajar sekolah</p>
            <h1 className="mb-3 text-3xl font-extrabold tracking-tight sm:text-4xl">Selamat datang</h1>
            <p className="login-muted mb-8 text-sm leading-6">Masuk dengan akun sekolah untuk melanjutkan aktivitas belajar dan pengelolaan akademik.</p>

            {error && <div role="alert" className="mb-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

            <form onSubmit={handleLogin} className="space-y-5">
              <div>
                <label htmlFor="login-email" className="mb-2 block text-sm font-semibold">Email</label>
                <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="username" placeholder="nama@sekolah.sch.id" className="login-input w-full rounded-xl border px-4 py-3 text-sm outline-none transition" />
              </div>
              <div>
                <label htmlFor="login-password" className="mb-2 block text-sm font-semibold">Password</label>
                <div className="relative">
                  <input id="login-password" type={showPassword ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" placeholder="Masukkan password" className="login-input w-full rounded-xl border px-4 py-3 pr-12 text-sm outline-none transition" />
                  <button type="button" onClick={() => setShowPassword((value) => !value)} className="login-muted absolute inset-y-0 right-0 grid w-12 place-items-center" aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}>
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>
              <button type="submit" disabled={loading} className="login-submit w-full rounded-xl px-5 py-3.5 text-sm font-bold text-white shadow-lg transition hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-60">
                {loading ? 'Memproses...' : 'Masuk ke SIAS'}
              </button>
            </form>

            <p className="login-muted mt-6 text-center text-sm">Belum punya akun?{' '}
              <a href="https://wa.me/6285773044321" target="_blank" rel="noreferrer" className="login-link font-bold underline decoration-current/40 underline-offset-4 hover:decoration-current">hubungi admin kami</a>.
            </p>

            <div className="login-security mt-8 flex items-center gap-3 rounded-2xl border px-4 py-3">
              <ShieldCheck size={19} className="shrink-0" />
              <p className="text-xs leading-5">Akun dan akses disediakan oleh pihak sekolah sesuai peran masing-masing.</p>
            </div>
          </div>
        </div>

        <button type="button" onClick={() => setShowCredit((value) => !value)} onBlur={() => setShowCredit(false)} className="login-photo group relative min-h-72 overflow-hidden text-left sm:min-h-96 lg:min-h-full" aria-label="Tampilkan kredit foto">
          <img src="/login-desert.jpg" alt="Pohon kering di tengah gurun dengan langit biru" className="absolute inset-0 h-full w-full object-cover object-center transition duration-700 group-hover:scale-[1.03]" />
          <div className="login-photo-shade absolute inset-0" />
          <div className="absolute inset-x-0 bottom-0 p-7 text-white sm:p-10">
            <span className="mb-4 inline-flex rounded-full border border-white/25 bg-black/20 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.2em] backdrop-blur">Belajar, bertumbuh, terhubung</span>
            <p className="max-w-md text-2xl font-bold leading-tight sm:text-3xl">Satu ruang untuk perjalanan belajar yang lebih terarah.</p>
            <p className="mt-3 max-w-sm text-sm leading-6 text-white/80">Materi, tugas, jadwal, dan komunikasi kelas dalam satu platform sekolah.</p>
          </div>
          <span className={`login-photo-credit absolute right-5 top-5 rounded-full border border-white/20 bg-black/45 px-3 py-2 text-xs font-medium text-white backdrop-blur transition duration-200 ${showCredit ? 'translate-y-0 opacity-100' : 'pointer-events-none -translate-y-1 opacity-0'} group-hover:pointer-events-auto group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:pointer-events-auto group-focus-visible:translate-y-0 group-focus-visible:opacity-100`}>Foto: rudi_va_denel</span>
        </button>
      </section>
    </main>
  );
}
