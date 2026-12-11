import React from 'react';
import { School, Users } from 'lucide-react';
import { LeadershipState, useLeadershipOverview } from './useLeadershipOverview';

export default function PrincipalClasses() {
  const { data, loading, error } = useLeadershipOverview();
  const rows = data?.classes || [];
  return <LeadershipState loading={loading} error={error}><div className="space-y-5">
    <div><h1 className="text-xl font-bold text-gray-800">Monitoring Kelas</h1><p className="mt-1 text-sm text-gray-500">Ringkasan rombongan belajar, jumlah siswa, dan wali kelas.</p></div>
    <div className="grid gap-3 sm:grid-cols-2"><article className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4"><School className="text-[#1C4D8D]"/><div><p className="text-xl font-bold text-gray-800">{rows.length}</p><p className="text-xs text-gray-500">Kelas terdaftar</p></div></article><article className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4"><Users className="text-[#1C4D8D]"/><div><p className="text-xl font-bold text-gray-800">{data?.stats?.students || 0}</p><p className="text-xs text-gray-500">Siswa aktif terdaftar</p></div></article></div>
    <section className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm"><div className="border-b border-gray-100 p-4"><h2 className="font-bold text-gray-800">Daftar kelas dan wali kelas</h2></div>{rows.length ? <div className="divide-y divide-gray-100">{rows.map((row:any)=><article key={row.ID} className="grid gap-3 p-4 sm:grid-cols-[1.3fr_1fr_1fr] sm:items-center"><div><p className="font-semibold text-gray-800">{row.Name}</p><p className="mt-1 text-xs text-gray-500">Tingkat {row.Grade}{row.Major?` · ${row.Major}`:''}</p></div><div><p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Wali kelas</p><p className="mt-1 text-sm text-gray-700">{row.HomeroomTeacher}</p></div><div><p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Jumlah siswa</p><p className="mt-1 text-sm font-semibold text-[#1C4D8D]">{row.Students} siswa</p></div></article>)}</div> : <p className="p-8 text-center text-sm text-gray-400">Belum ada kelas terdaftar.</p>}</section>
  </div></LeadershipState>;
}
