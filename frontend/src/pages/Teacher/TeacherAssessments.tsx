import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { CloudUpload, FileText, RefreshCw, Trash2 } from 'lucide-react';

type ClassItem = { class_subject_id: number; class_name: string; subject_name: string };
type Assessment = { id: number; title: string; type: string; class_name: string; subject_name: string; duration: number; start_time: string; end_time: string; max_score: number; question_count: number; is_published: boolean };
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });
const localDateTime = (date: Date) => { const offset = date.getTimezoneOffset(); return new Date(date.getTime() - offset * 60000).toISOString().slice(0, 16); };

export default function TeacherAssessments() {
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [items, setItems] = useState<Assessment[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  const [form, setForm] = useState({ class_subject_ids: [] as string[], type: 'QUIZ', title: '', description: '', duration: 30, start_time: localDateTime(new Date(Date.now() + 60000)), end_time: localDateTime(new Date(Date.now() + 86400000)), is_published: true });
  const load = async () => {
    try {
      const [classResult, assessmentResult] = await Promise.all([axios.get('/api/teacher/me/classes', { headers: headers() }), axios.get('/api/assessments', { headers: headers() })]);
      setClasses(classResult.data.data || []); setItems(assessmentResult.data.data || []);
    } catch (e: any) { setError(e.response?.data?.error || 'Gagal memuat data kuis dan ujian.'); }
  };
  useEffect(() => { load(); }, []);
  const importFile = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setMessage('');
    if (!file) { setError('Pilih file DOCX berisi soal terlebih dahulu.'); return; }
    if (!form.class_subject_ids.length) { setError('Pilih minimal satu kelas dan mata pelajaran.'); return; }
    const body = new FormData(); body.append('file', file); form.class_subject_ids.forEach((id) => body.append('class_subject_ids', id)); Object.entries(form).filter(([key]) => key !== 'class_subject_ids').forEach(([key, value]) => { const normalized = key === 'start_time' || key === 'end_time' ? new Date(String(value)).toISOString() : String(value); body.append(key, normalized); });
    setBusy(true);
    try { const result = await axios.post('/api/assessments/import', body, { headers: headers() }); setMessage(result.data.message || 'Soal berhasil diimpor.'); setFile(null); if (inputRef.current) inputRef.current.value = ''; await load(); }
    catch (e: any) { setError(e.response?.data?.error || 'Impor soal gagal.'); }
    finally { setBusy(false); }
  };
  const togglePublish = async (item: Assessment) => {
    setError(''); try { await axios.patch(`/api/assessments/${item.id}/publish`, { is_published: !item.is_published }, { headers: headers() }); await load(); }
    catch (e: any) { setError(e.response?.data?.error || 'Status publikasi gagal diubah.'); }
  };
  const deleteAssessment = async (item: Assessment) => {
    if (!window.confirm(`Hapus "${item.title}" untuk ${item.class_name} · ${item.subject_name}? Seluruh soal, jawaban, dan nilai kuis/ujian ini akan ikut dihapus.`)) return;
    setDeletingId(item.id); setError('');
    try { await axios.delete(`/api/assessments/${item.id}`, { headers: headers() }); setItems((current) => current.filter((entry) => entry.id !== item.id)); setMessage(`"${item.title}" untuk ${item.class_name} berhasil dihapus.`); }
    catch (e: any) { setError(e.response?.data?.error || 'Kuis/ujian gagal dihapus.'); }
    finally { setDeletingId(null); }
  };
  return <div className="mx-auto max-w-5xl space-y-5">
    <header><h1 className="text-xl font-bold text-gray-800">Kuis & Ujian</h1><p className="mt-1 text-sm text-gray-500">Impor semua soal sekaligus dari DOCX, lalu publikasikan agar siswa dapat mengerjakannya secara online.</p></header>
    <form onSubmit={importFile} className="space-y-4 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="font-bold text-gray-800">Buat kuis atau ujian dari file</h2>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}{message && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">{message}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <fieldset className="rounded-xl border border-gray-200 p-3 sm:col-span-2"><legend className="px-1 text-xs font-semibold text-gray-600">Kelas & mata pelajaran <span className="font-normal text-gray-400">(pilih satu atau lebih)</span></legend><div className="mt-1 grid max-h-48 gap-2 overflow-y-auto sm:grid-cols-2">{classes.map(c=><label key={c.class_subject_id} className="flex cursor-pointer items-center gap-2 rounded-lg bg-gray-50 px-3 py-2.5 text-sm text-gray-700 hover:bg-blue-50"><input type="checkbox" checked={form.class_subject_ids.includes(String(c.class_subject_id))} onChange={e=>setForm(current=>({...current,class_subject_ids:e.target.checked?[...current.class_subject_ids,String(c.class_subject_id)]:current.class_subject_ids.filter(id=>id!==String(c.class_subject_id))}))} className="accent-[#1C4D8D]"/><span>{c.class_name} · {c.subject_name}</span></label>)}</div><p className="mt-2 text-xs text-gray-400">Soal, jadwal, durasi, dan nilai yang sama akan dibuat untuk setiap pilihan.</p></fieldset>
        <label className="text-xs font-semibold text-gray-600">Jenis<select value={form.type} onChange={e=>setForm({...form,type:e.target.value})} className="mt-1.5 w-full rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm"><option value="QUIZ">Kuis</option><option value="EXAM">Ujian</option></select></label>
        <label className="text-xs font-semibold text-gray-600 sm:col-span-2">Judul<input required maxLength={150} value={form.title} onChange={e=>setForm({...form,title:e.target.value})} placeholder="Contoh: Kuis Basis Data Bab 1" className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
        <label className="text-xs font-semibold text-gray-600 sm:col-span-2">Petunjuk<textarea rows={2} value={form.description} onChange={e=>setForm({...form,description:e.target.value})} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
        <label className="text-xs font-semibold text-gray-600">Durasi (menit)<input required type="number" min={1} max={300} value={form.duration} onChange={e=>setForm({...form,duration:Number(e.target.value)})} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
        <label className="flex items-center gap-2 self-end rounded-xl border border-gray-200 p-3 text-sm text-gray-700"><input type="checkbox" checked={form.is_published} onChange={e=>setForm({...form,is_published:e.target.checked})} className="accent-[#1C4D8D]"/>Langsung publikasikan setelah impor</label>
        <label className="text-xs font-semibold text-gray-600">Mulai<input required type="datetime-local" value={form.start_time} onChange={e=>setForm({...form,start_time:e.target.value})} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
        <label className="text-xs font-semibold text-gray-600">Batas akhir<input required type="datetime-local" value={form.end_time} onChange={e=>setForm({...form,end_time:e.target.value})} className="mt-1.5 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm" /></label>
      </div>
      <input ref={inputRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" className="hidden" onChange={e=>setFile(e.target.files?.[0]||null)} />
      <button type="button" onClick={()=>inputRef.current?.click()} onDragOver={e=>{e.preventDefault();setDragging(true)}} onDragLeave={()=>setDragging(false)} onDrop={e=>{e.preventDefault();setDragging(false);const chosen=e.dataTransfer.files?.[0];if(chosen)setFile(chosen)}} className={`flex w-full flex-col items-center gap-2 rounded-xl border border-dashed p-5 text-center ${dragging?'border-[#1C4D8D] bg-blue-50':'border-gray-300 bg-gray-50 hover:bg-blue-50/40'}`}><CloudUpload className="text-[#1C4D8D]"/><span className="text-sm font-semibold text-gray-700">{file?.name || 'Pilih file DOCX atau tarik ke area ini'}</span><span className="text-xs text-gray-400">Format dokumen contoh SIAS · Maksimal 10 MB</span></button>
      <button disabled={busy||!classes.length||!form.class_subject_ids.length} className="inline-flex items-center gap-2 rounded-xl bg-[#1C4D8D] px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><FileText size={16}/>{busy?'Mengimpor semua soal...':'Impor Soal'}</button>
    </form>
    <section className="rounded-2xl border border-gray-100 bg-white shadow-sm"><div className="flex items-center justify-between border-b p-5"><div><h2 className="font-bold text-gray-800">Daftar Kuis & Ujian</h2><p className="mt-1 text-xs text-gray-500">{items.length} penilaian · tiap kelas ditampilkan sebagai baris tersendiri</p></div><button onClick={load} className="rounded-lg p-2 text-gray-500 hover:bg-gray-100" aria-label="Muat ulang"><RefreshCw size={17}/></button></div>{items.length?<div className="divide-y divide-gray-100">{items.map(item=><article key={item.id} className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"><div><p className="text-xs font-semibold text-[#1C4D8D]">{item.type==='QUIZ'?'Kuis':'Ujian'} · {item.class_name} · {item.subject_name}</p><h3 className="mt-1 font-bold text-gray-800">{item.title}</h3><p className="mt-1 text-xs text-gray-500">{item.question_count} soal · {item.duration} menit · Nilai maks. {item.max_score}</p><p className="mt-1 text-xs text-gray-400">{new Date(item.start_time).toLocaleString('id-ID')} – {new Date(item.end_time).toLocaleString('id-ID')}</p></div><div className="flex items-center gap-2"><button onClick={()=>togglePublish(item)} className={`rounded-xl px-3 py-2 text-xs font-semibold ${item.is_published?'bg-emerald-50 text-emerald-700':'bg-gray-100 text-gray-600'}`}>{item.is_published?'Terbit · tarik publikasi':'Draft · publikasikan'}</button><button onClick={()=>deleteAssessment(item)} disabled={deletingId===item.id} aria-label={`Hapus ${item.title}`} title="Hapus kuis/ujian" className="rounded-xl bg-red-50 p-2 text-red-600 hover:bg-red-100 disabled:opacity-50"><Trash2 size={16}/></button></div></article>)}</div>:<p className="p-8 text-center text-sm text-gray-400">Belum ada kuis atau ujian yang dibuat.</p>}</section>
  </div>;
}
