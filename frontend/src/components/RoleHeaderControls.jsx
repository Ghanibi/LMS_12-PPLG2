import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Camera, Check, ChevronDown, Moon, Sun, UserRound, X } from 'lucide-react';

function readSavedUser() {
  try { return JSON.parse(localStorage.getItem('user') || 'null') || {}; } catch { return {}; }
}

function normalizeUser(user, previous = {}) {
  return {
    ...previous,
    ID: user?.id ?? user?.ID ?? previous.ID,
    Name: user?.name ?? user?.Name ?? previous.Name ?? 'Pengguna',
    Email: user?.email ?? user?.Email ?? previous.Email ?? '',
    Role: user?.role ?? user?.Role ?? previous.Role ?? '',
    ProfilePhoto: user?.profile_photo ?? user?.ProfilePhoto ?? previous.ProfilePhoto ?? '',
  };
}

function initials(name) {
  return String(name || 'Pengguna').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('') || 'SI';
}

export default function RoleHeaderControls({ roleLabel, extraActions = [] }) {
  const [user, setUser] = useState(() => normalizeUser(readSavedUser()));
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('sias-theme') === 'dark');
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [form, setForm] = useState({ name: user.Name, email: user.Email });
  const [photo, setPhoto] = useState(user.ProfilePhoto || '');
  const [photoName, setPhotoName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fileRef = useRef(null);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    localStorage.setItem('sias-theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  useEffect(() => {
    axios.get('/api/auth/me', { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
      .then((response) => {
        const fresh = normalizeUser(response.data.user, readSavedUser());
        setUser(fresh);
        localStorage.setItem('user', JSON.stringify(fresh));
      })
      .catch(() => {});
  }, []);

  const openProfile = () => {
    setForm({ name: user.Name || '', email: user.Email || '' });
    setPhoto(user.ProfilePhoto || '');
    setPhotoName('');
    setError('');
    setMessage('');
    setMenuOpen(false);
    setProfileOpen(true);
  };

  const choosePhoto = (file) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Pilih foto JPG, PNG, atau WebP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Ukuran foto maksimal 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const image = new Image();
      image.onload = () => {
        const edge = 640;
        const scale = Math.min(1, edge / Math.max(image.width, image.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.width * scale));
        canvas.height = Math.max(1, Math.round(image.height * scale));
        canvas.getContext('2d')?.drawImage(image, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.82);
        if (compressed.length > 1_600_000) {
          setError('Foto masih terlalu besar setelah diproses. Coba foto lain.');
          return;
        }
        setPhoto(compressed);
        setPhotoName(file.name);
        setError('');
      };
      image.onerror = () => setError('Foto tidak dapat dibaca. Coba pilih gambar lain.');
      image.src = String(reader.result || '');
    };
    reader.onerror = () => setError('Foto tidak dapat dibaca. Coba pilih gambar lain.');
    reader.readAsDataURL(file);
  };

  const saveProfile = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    setMessage('');
    try {
      const response = await axios.put('/api/auth/profile', { ...form, profile_photo: photo }, { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
      const updated = normalizeUser(response.data.user, user);
      setUser(updated);
      localStorage.setItem('user', JSON.stringify(updated));
      window.dispatchEvent(new CustomEvent('sias-profile-updated', { detail: updated }));
      setMessage('Profil berhasil diperbarui.');
      window.setTimeout(() => setProfileOpen(false), 650);
    } catch (requestError) {
      setError(requestError.response?.data?.error || 'Profil gagal diperbarui. Coba lagi.');
    } finally {
      setSaving(false);
    }
  };

  return <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
    <button type="button" onClick={() => setDarkMode((value) => !value)} title={darkMode ? 'Pakai tema terang' : 'Pakai tema gelap'} aria-label={darkMode ? 'Pakai tema terang' : 'Pakai tema gelap'} aria-pressed={darkMode} className="theme-mode-button flex h-10 items-center justify-center gap-2 rounded-xl border px-2.5 text-xs font-semibold transition sm:px-3">
      {darkMode ? <Sun size={17}/> : <Moon size={17}/>}<span className="hidden sm:inline">{darkMode ? 'Mode terang' : 'Mode gelap'}</span>
    </button>
    <div className="relative">
      <button type="button" onClick={() => setMenuOpen((value) => !value)} aria-expanded={menuOpen} className="flex items-center gap-2 rounded-xl p-1.5 text-left transition hover:bg-gray-50 dark:hover:bg-slate-800 sm:gap-3">
        <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#1C4D8D] text-xs font-bold text-white shadow-sm">{user.ProfilePhoto ? <img src={user.ProfilePhoto} alt="" className="h-full w-full object-cover"/> : initials(user.Name)}</span>
        <span className="hidden min-w-0 sm:block"><span className="block max-w-36 truncate text-xs font-bold text-gray-800 dark:text-slate-100">{user.Name || 'Pengguna'}</span><span className="block max-w-36 truncate text-[10px] text-gray-400 dark:text-slate-400">{roleLabel}</span></span>
        <ChevronDown size={14} className="hidden text-gray-400 sm:block"/>
      </button>
      {menuOpen && <><button type="button" aria-label="Tutup menu profil" className="fixed inset-0 z-40 cursor-default" onClick={() => setMenuOpen(false)}/><div className="absolute right-0 top-full z-50 mt-2 w-60 rounded-2xl border border-gray-100 bg-white py-2 text-xs text-gray-700 shadow-xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"><div className="border-b border-gray-100 px-4 py-2.5 dark:border-slate-700"><p className="truncate font-bold text-gray-800 dark:text-slate-100">{user.Name}</p><p className="truncate text-[10px] text-gray-400 dark:text-slate-400">{user.Email}</p></div><button type="button" onClick={openProfile} className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-gray-600 transition hover:bg-gray-50 dark:text-slate-300 dark:hover:bg-slate-800"><UserRound size={15}/>Ubah profil & foto</button>{extraActions.map((action) => { const Icon = action.icon; return <button key={action.label} type="button" onClick={() => { setMenuOpen(false); action.onClick(); }} className="flex w-full items-center gap-2.5 px-4 py-3 text-left text-gray-600 transition hover:bg-gray-50 dark:text-slate-300 dark:hover:bg-slate-800"><Icon size={15}/>{action.label}</button>; })}</div></>}
    </div>

    {profileOpen && <div className="fixed inset-0 z-[80] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setProfileOpen(false); }}><section role="dialog" aria-modal="true" aria-labelledby="edit-profile-title" className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-gray-100 bg-white p-5 shadow-2xl sm:p-6 dark:border-slate-700 dark:bg-slate-900"><div className="flex items-start justify-between gap-3"><div><h2 id="edit-profile-title" className="font-bold text-gray-800 dark:text-slate-100">Ubah Profil</h2><p className="mt-1 text-xs text-gray-500 dark:text-slate-400">Perbarui informasi akun dan foto profil.</p></div><button type="button" disabled={saving} onClick={() => setProfileOpen(false)} aria-label="Tutup" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-800"><X size={18}/></button></div>
      <form onSubmit={saveProfile} className="mt-5 space-y-4"><div className="flex items-center gap-4"><span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-2xl bg-[#1C4D8D] text-lg font-bold text-white">{photo ? <img src={photo} alt="Pratinjau foto profil" className="h-full w-full object-cover"/> : initials(form.name)}</span><div className="min-w-0"><input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => choosePhoto(event.target.files?.[0])}/><button type="button" onClick={() => fileRef.current?.click()} className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"><Camera size={15}/>Pilih Foto</button><p className="mt-1.5 max-w-56 truncate text-[10px] text-gray-400">{photoName || 'JPG, PNG, WebP · maks. 5 MB'}</p>{photo && <button type="button" onClick={() => { setPhoto(''); setPhotoName(''); }} className="mt-1 text-[10px] font-medium text-red-500">Hapus foto</button>}</div></div>
        <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300">Nama<input required minLength={2} maxLength={100} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm font-normal text-gray-800 focus:border-[#1C4D8D] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"/></label>
        <label className="block text-xs font-semibold text-gray-600 dark:text-slate-300">Email<input required type="email" maxLength={150} value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3.5 py-2.5 text-sm font-normal text-gray-800 focus:border-[#1C4D8D] focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"/></label>
        {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-xs text-red-700 dark:bg-red-950/40 dark:text-red-200">{error}</p>}{message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-xs text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200">{message}</p>}
        <div className="flex justify-end gap-2 border-t border-gray-100 pt-4 dark:border-slate-700"><button type="button" disabled={saving} onClick={() => setProfileOpen(false)} className="rounded-xl px-4 py-2.5 text-xs font-semibold text-gray-500 hover:bg-gray-100 dark:text-slate-300 dark:hover:bg-slate-800">Batal</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-[#1C4D8D] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50"><Check size={15}/>{saving ? 'Menyimpan...' : 'Simpan Profil'}</button></div>
      </form></section></div>}
  </div>;
}
