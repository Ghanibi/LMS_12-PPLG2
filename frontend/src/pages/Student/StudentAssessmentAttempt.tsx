import React, { useContext, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertTriangle, Check, ChevronLeft, ChevronRight, Clock3, ListOrdered, X } from 'lucide-react';
import { StudentAssessmentHeaderContext } from '../../components/StudentLayout';

type Question = { id: number; question: string; options: Record<string, string>; order: number };
type Payload = {
  exam: { id: number; title: string; type: string; description: string; subject: string; duration: number; max_score: number };
  attempt: { id: number; score: number; max_score: number; submitted_at?: string; current_question?: number; updated_at?: string };
  deadline: string;
  questions: Question[];
  answers?: Record<number, string>;
  unsure?: number[];
};
type SubmissionResult = { score: number; max_score: number };
const headers = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

export default function StudentAssessmentAttempt() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { setAssessmentHeader } = useContext(StudentAssessmentHeaderContext);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [answers, setAnswers] = useState<Record<number, string>>({});
  const [unsure, setUnsure] = useState<number[]>([]);
  const [activeIndex, setActiveIndex] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [result, setResult] = useState<SubmissionResult | null>(null);
  const [timeExpired, setTimeExpired] = useState(false);
  const [draftLoaded, setDraftLoaded] = useState(false);
  const [questionListOpen, setQuestionListOpen] = useState(false);
  const automaticSubmitStarted = useRef(false);

  useEffect(() => {
    let alive = true;
    automaticSubmitStarted.current = false;
    axios.get(`/api/student/me/assessments/${id}`, { headers: headers() })
      .then((response) => {
        if (!alive) return;
        const data = response.data.data as Payload;
        let savedLocal: { answers?: Record<number, string>; unsure?: number[]; current_question?: number; saved_at?: number } | null = null;
        try { savedLocal = JSON.parse(localStorage.getItem(`sias-assessment-draft-${data.attempt.id}`) || 'null'); } catch { savedLocal = null; }
        const localIsNewer = Boolean(savedLocal && (savedLocal.saved_at || 0) > (Date.parse(data.attempt.updated_at || '') || 0));
        setPayload(data);
        setAnswers(localIsNewer ? (savedLocal?.answers || {}) : (data.answers || {}));
        setUnsure(localIsNewer ? (savedLocal?.unsure || []) : (data.unsure || []));
        setActiveIndex(Math.min(Math.max(localIsNewer ? (savedLocal?.current_question || 0) : (data.attempt.current_question || 0), 0), Math.max(data.questions.length - 1, 0)));
        setSeconds(Math.max(0, Math.ceil((new Date(data.deadline).getTime() - Date.now()) / 1000)));
        if (data.attempt.submitted_at) setResult({ score: data.attempt.score, max_score: data.attempt.max_score });
        setDraftLoaded(true);
      })
      .catch((requestError: any) => { if (alive) setError(requestError.response?.data?.error || 'Gagal membuka penilaian.'); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [id]);

  useEffect(() => {
    if (!payload || !draftLoaded || result) return undefined;
    const draftKey = `sias-assessment-draft-${payload.attempt.id}`;
    try { localStorage.setItem(draftKey, JSON.stringify({ answers, unsure, current_question: activeIndex, saved_at: Date.now() })); } catch { /* ignore */ }
    const timeout = window.setTimeout(() => {
      void axios.put(`/api/student/me/assessments/${id}/draft`, {
        answers: Object.entries(answers).map(([question_id, answer]) => ({ question_id: Number(question_id), answer })),
        unsure,
        current_question: activeIndex,
      }, { headers: headers() }).catch(() => {});
    }, 250);
    return () => window.clearTimeout(timeout);
  }, [payload, draftLoaded, answers, unsure, activeIndex, result, id]);

  useEffect(() => {
    if (!payload || result) return undefined;
    const timer = window.setInterval(() => {
      setSeconds(Math.max(0, Math.ceil((new Date(payload.deadline).getTime() - Date.now()) / 1000)));
    }, 250);
    return () => window.clearInterval(timer);
  }, [payload, result]);

  const submitAnswers = async (automatic = false) => {
    if (!payload || busy || result) return;
    if (!automatic) {
      if (unsure.length > 0) {
        setWarning('Masih ada yang ragu ragu nih.., cek lagi yaa!');
        setQuestionListOpen(true);
        return;
      }
      const unansweredCount = payload.questions.filter((question) => !answers[question.id]).length;
      if (unansweredCount > 0) {
        setWarning('Masih ada yang belum di jawab nih.., cek lagi yaa!');
        setQuestionListOpen(true);
        return;
      }
      if (!window.confirm('Kirim semua jawaban sekarang? Jawaban tidak bisa diubah setelah dikirim.')) return;
    }

    setBusy(true);
    setError('');
    setWarning('');
    if (automatic) setTimeExpired(true);
    try {
      const response = await axios.post(`/api/student/me/assessments/${id}/submit`, {
        answers: Object.entries(answers).map(([question_id, answer]) => ({ question_id: Number(question_id), answer })),
        unsure,
        auto_submit: automatic,
      }, { headers: headers() });
      setResult(response.data.data);
      try { localStorage.removeItem(`sias-assessment-draft-${payload.attempt.id}`); } catch { /* ignore */ }
    } catch (requestError: any) {
      setError(requestError.response?.data?.error || (automatic ? 'Pengiriman otomatis gagal. Periksa koneksi internet.' : 'Jawaban gagal dikirim.'));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (payload && !result && seconds <= 0 && !automaticSubmitStarted.current) {
      automaticSubmitStarted.current = true;
      void submitAnswers(true);
    }
  }, [seconds, payload, result, busy, answers, unsure]);

  const questions = payload?.questions || [];
  const totalAnswered = Object.keys(answers).length;
  const isQuiz = payload?.exam.type === 'QUIZ';
  const exitPath = isQuiz ? '/student/assignments' : '/student/exams';
  const exitLabel = isQuiz ? 'Keluar Kuis' : 'Keluar Ujian';
  const clock = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  useEffect(() => {
    if (!payload) return;
    setAssessmentHeader({ subject: payload.exam.subject, type: payload.exam.type, title: payload.exam.title, answered: totalAnswered, total: questions.length, seconds, clock });
  }, [payload, totalAnswered, seconds, clock, questions.length, setAssessmentHeader]);

  if (loading) return <div className="rounded-2xl bg-white p-8 text-center text-sm text-gray-500">Memuat soal...</div>;
  if (!payload) return <div className="mx-auto max-w-3xl rounded-2xl border border-red-100 bg-white p-8 text-center"><p className="text-red-700">{error || 'Soal tidak dapat dimuat.'}</p><button onClick={() => navigate(-1)} className="mt-4 rounded-xl bg-[#1C4D8D] px-4 py-2 text-sm font-semibold text-white">Kembali</button></div>;

  const question = questions[activeIndex];
  const questionStatus = (item: Question) => {
    if (unsure.includes(item.id)) return 'border-amber-400 bg-amber-300 text-amber-950';
    if (answers[item.id]) return 'border-emerald-600 bg-emerald-600 text-white';
    return 'border-gray-300 bg-white text-gray-700 hover:border-[#1C4D8D]';
  };
  const toggleUnsure = () => {
    if (!question) return;
    setWarning('');
    setUnsure((current) => current.includes(question.id) ? current.filter((questionId) => questionId !== question.id) : [...current, question.id]);
  };

  return <div className="mx-auto flex min-h-[calc(100dvh-7rem)] max-w-4xl flex-col gap-4 pb-2">
    {warning && <div role="alert" className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-800"><AlertTriangle size={18} className="mt-0.5 shrink-0"/>{warning}</div>}
    {error && <div role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

    {timeExpired ? <section className="my-auto rounded-2xl border border-amber-100 bg-white p-7 text-center shadow-sm sm:p-10">
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-amber-50 text-amber-600"><Clock3 size={27}/></div>
      <h2 className="mt-4 text-xl font-bold text-gray-800">Yahh.. waktunya habis, lain kali kerjakan lebih cepat yaa!</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-gray-500">{result ? `Jawaban yang sudah kamu pilih berhasil dikirim otomatis dengan nilai ${result.score} dari ${result.max_score}.` : busy ? 'Jawaban yang sudah kamu pilih sedang dikirim otomatis.' : error ? 'Pengiriman otomatis belum berhasil. Coba kirim lagi sebelum keluar.' : 'Jawaban yang sudah kamu pilih akan dikirim otomatis.'}</p>
      {!result && error && <button disabled={busy} onClick={() => { automaticSubmitStarted.current = false; void submitAnswers(true); }} className="mt-4 rounded-xl border border-[#1C4D8D] px-4 py-2 text-sm font-semibold text-[#1C4D8D] disabled:opacity-50">{busy ? 'Menyimpan...' : 'Coba kirim lagi'}</button>}
      <div><button onClick={() => navigate(exitPath)} className="mt-5 rounded-xl bg-[#1C4D8D] px-5 py-2.5 text-sm font-semibold text-white">{exitLabel}</button></div>
    </section> : result ? <section className="my-auto rounded-2xl border border-emerald-100 bg-white p-8 text-center shadow-sm"><div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-50 text-emerald-600"><Check size={27}/></div><h2 className="mt-4 text-xl font-bold text-gray-800">Jawaban terkirim</h2><p className="mt-2 text-gray-600">Nilai kamu</p><p className="mt-1 text-3xl font-bold text-[#1C4D8D]">{result.score} <span className="text-lg text-gray-400">/ {result.max_score}</span></p><button onClick={() => navigate(exitPath)} className="mt-5 rounded-xl bg-[#1C4D8D] px-4 py-2.5 text-sm font-semibold text-white">{exitLabel}</button></section> : question ? <>
      {payload.exam.description && <p className="rounded-xl bg-blue-50 p-4 text-sm text-blue-900">{payload.exam.description}</p>}
      <article className="flex-1 rounded-2xl border border-gray-100 bg-white p-5 shadow-sm sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="rounded-full bg-[#EAF1FA] px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-[#1C4D8D]">Soal {activeIndex + 1} dari {questions.length}</p><button type="button" aria-pressed={unsure.includes(question.id)} onClick={toggleUnsure} className={`rounded-full border px-4 py-2 text-xs font-semibold shadow-sm transition ${unsure.includes(question.id) ? 'border-amber-300 bg-amber-300 text-amber-950 shadow-amber-100' : 'border-gray-200 bg-white text-gray-600 hover:border-amber-300 hover:bg-amber-50'}`}>{unsure.includes(question.id) ? 'Ragu-ragu · aktif' : 'Tandai ragu-ragu'}</button></div>
        <h2 className="mt-5 whitespace-pre-wrap text-base font-semibold leading-7 text-gray-800 sm:text-lg">{question.question}</h2>
        <div className="mt-5 space-y-3">{Object.entries(question.options).map(([key, value]) => <label key={key} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-sm transition sm:text-base ${answers[question.id] === key ? 'border-[#1C4D8D] bg-blue-50' : 'border-gray-200 hover:bg-gray-50'}`}><input type="radio" name={`question-${question.id}`} value={key} checked={answers[question.id] === key} onChange={() => { setAnswers((current) => ({ ...current, [question.id]: key })); setWarning(''); }} className="mt-1 accent-[#1C4D8D]"/><span className="font-bold text-[#1C4D8D]">{key}.</span><span className="whitespace-pre-wrap text-gray-700">{value}</span></label>)}</div>
      </article>

      <footer className="sticky bottom-0 z-20 flex items-center justify-between gap-2 rounded-2xl border border-gray-100 bg-white/95 p-3 shadow-lg backdrop-blur sm:p-4">
        <button type="button" onClick={() => { setActiveIndex((current) => Math.max(0, current - 1)); setWarning(''); }} disabled={activeIndex === 0} className="inline-flex items-center gap-1 rounded-xl px-2 py-2 text-sm font-semibold text-[#1C4D8D] hover:bg-blue-50 disabled:invisible sm:px-3"><ChevronLeft size={19}/><span className="hidden sm:inline">Sebelumnya</span></button>
        <button type="button" onClick={() => setQuestionListOpen(true)} className="inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-100"><ListOrdered size={19}/><span>Daftar Soal</span></button>
        {activeIndex < questions.length - 1 ? <button type="button" onClick={() => { setActiveIndex((current) => Math.min(questions.length - 1, current + 1)); setWarning(''); }} className="inline-flex items-center gap-1 rounded-xl bg-[#1C4D8D] px-3 py-2 text-sm font-semibold text-white hover:bg-[#163e73] sm:px-4"><span className="hidden sm:inline">Selanjutnya</span><ChevronRight size={19}/></button> : <button type="button" disabled={busy} onClick={() => void submitAnswers(false)} className="rounded-xl bg-[#1C4D8D] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#163e73] disabled:opacity-50 sm:px-5">{busy ? 'Mengirim...' : 'Kirim Jawaban'}</button>}
      </footer>
    </> : <section className="rounded-2xl bg-white p-8 text-center text-sm text-gray-500">Tidak ada soal dalam kuis/ujian ini.</section>}

    {questionListOpen && !timeExpired && !result && <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center sm:p-5" onMouseDown={(event) => { if (event.target === event.currentTarget) setQuestionListOpen(false); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="question-list-title" className="max-h-[85dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3"><div><h2 id="question-list-title" className="text-lg font-bold text-gray-800">Daftar Soal</h2><p className="mt-1 text-sm text-gray-500">Pilih nomor untuk menuju soal.</p></div><button type="button" onClick={() => setQuestionListOpen(false)} aria-label="Tutup daftar soal" className="rounded-lg p-2 text-gray-500 hover:bg-gray-100"><X size={18}/></button></div>
        {warning && <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-medium text-amber-800">{warning}</p>}
        <div className="mx-auto mt-5 grid max-w-max grid-cols-6 gap-2 sm:grid-cols-7">{questions.map((item, index) => <button key={item.id} type="button" onClick={() => { setActiveIndex(index); setQuestionListOpen(false); setWarning(''); }} aria-label={`Soal ${index + 1}${unsure.includes(item.id) && answers[item.id] ? ', ragu-ragu' : answers[item.id] ? ', sudah dijawab' : ', belum dijawab'}`} className={`grid h-10 w-10 place-items-center rounded-lg border text-sm font-semibold transition ${questionStatus(item)} ${index === activeIndex ? 'ring-2 ring-[#1C4D8D]/35 ring-offset-1' : ''}`}>{index + 1}</button>)}</div>
        <div className="mt-6 flex flex-wrap justify-center gap-2 text-xs text-gray-600 sm:gap-3"><span className="inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-2.5 py-2"><i className="h-3.5 w-3.5 rounded border border-gray-300 bg-white"/>Belum dijawab</span><span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-2"><i className="h-3.5 w-3.5 rounded bg-emerald-500"/>Sudah dijawab</span><span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2"><i className="h-3.5 w-3.5 rounded bg-amber-300"/>Ragu-ragu</span></div>
      </section>
    </div>}
  </div>;
}
