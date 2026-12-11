import React from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, CalendarDays, ClipboardList, Clock3, GraduationCap, LayoutDashboard, LogOut, Menu, MessageCircle, Users, X, FileQuestion } from 'lucide-react';
import RoleHeaderControls from './RoleHeaderControls.jsx';

const items = [
  { name: 'Dashboard', path: '/student/dashboard', icon: LayoutDashboard },
  { name: 'Materi Belajar', path: '/student/materials', icon: BookOpen },
  { name: 'Tugas', path: '/student/assignments', icon: ClipboardList },
  { name: 'Ujian', path: '/student/exams', icon: FileQuestion },
  { name: 'Nilai', path: '/student/grades', icon: GraduationCap },
  { name: 'Jadwal Pelajaran', path: '/student/timetable', icon: CalendarDays },
  { name: 'Kelas Saya', path: '/student/classroom', icon: Users },
];

export const StudentAssessmentHeaderContext = React.createContext({ setAssessmentHeader: () => {} });

export default function StudentLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [assessmentHeader, setAssessmentHeader] = React.useState(null);
  const isAssessmentPage = /^\/student\/(quiz|exam)\//.test(location.pathname);
  const logout = () => { localStorage.removeItem('token'); localStorage.removeItem('user'); navigate('/login', { replace: true }); };
  React.useEffect(() => {
    if (!/^\/student\/(quiz|exam)\//.test(location.pathname)) setAssessmentHeader(null);
  }, [location.pathname]);
  const nav = (mobile = false) => <nav className="space-y-1 px-3 py-2">{items.map(({ name: label, path, icon: Icon }) => <button key={path} type="button" onClick={() => { if (mobile) setMobileOpen(false); navigate(path); }} className={`flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm font-medium transition ${location.pathname === path ? 'bg-[#1C4D8D] text-white shadow-sm' : 'text-blue-100/75 hover:bg-white/10 hover:text-white'}`}><Icon size={18} />{label}</button>)}</nav>;
  return <StudentAssessmentHeaderContext.Provider value={{ setAssessmentHeader }}><div className="flex h-dvh overflow-hidden bg-gray-50 font-sans">
    <aside className="hidden w-64 shrink-0 flex-col justify-between bg-[#0F294A] text-white md:flex"><div><div className="flex items-center gap-3 p-6"><div className="rounded-xl bg-[#1C4D8D] p-2 text-sm font-bold">SI</div><div><h1 className="text-sm font-bold tracking-wide">SIAS Siswa</h1><p className="text-[10px] text-blue-100/55">Ruang Belajar</p></div></div><p className="px-6 pb-2 pt-3 text-[10px] font-semibold uppercase tracking-widest text-blue-100/45">Menu Siswa</p>{nav()}</div><button type="button" onClick={logout} className="m-4 flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-red-300 transition hover:bg-red-500/10"><LogOut size={18} />Keluar</button></aside>
    <div className="flex min-w-0 flex-1 flex-col overflow-hidden"><header className={`role-topbar relative z-40 flex flex-wrap shrink-0 items-center justify-between gap-2 border-b border-gray-100 bg-white px-3 shadow-sm sm:gap-4 sm:px-6 ${assessmentHeader ? 'min-h-16 py-2' : 'h-16'}`}><div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-4"><button type="button" onClick={() => setMobileOpen(!mobileOpen)} className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-gray-200 text-[#1C4D8D] md:hidden" aria-label={mobileOpen ? 'Tutup menu' : 'Buka menu'}>{mobileOpen ? <X size={19} /> : <Menu size={19} />}</button>{assessmentHeader ? <div className="min-w-0"><p className="truncate text-[10px] font-semibold text-[#1C4D8D] sm:text-xs">{assessmentHeader.subject} · {assessmentHeader.type === 'QUIZ' ? 'Kuis' : 'Ujian'}</p><p className="max-w-[34vw] truncate text-xs font-bold text-gray-800 sm:max-w-xs sm:text-sm">{assessmentHeader.title}</p></div> : !isAssessmentPage && <div className="hidden items-center gap-2 text-sm font-semibold text-gray-500 sm:flex"><CalendarDays size={17} className="text-[#1C4D8D]" />Tahun ajaran berjalan</div>}</div><div className="flex shrink-0 items-center gap-2 sm:gap-4">{assessmentHeader && <div className="flex items-center gap-1.5 sm:gap-2"><span className="rounded-lg bg-[#EAF1FA] px-2 py-1.5 text-[10px] font-semibold text-[#1C4D8D] sm:px-3 sm:text-xs">Terjawab {assessmentHeader.answered} dari {assessmentHeader.total}</span><span className={`flex items-center gap-1 rounded-lg px-2 py-1.5 font-mono text-[11px] font-bold sm:gap-1.5 sm:px-3 sm:text-sm ${assessmentHeader.seconds < 60 ? 'bg-red-50 text-red-700' : 'bg-gray-100 text-gray-700'}`}><Clock3 size={14}/>{assessmentHeader.clock}</span></div>}<RoleHeaderControls roleLabel="Siswa"/></div></header>
      {mobileOpen && <><button type="button" aria-label="Tutup menu" onClick={() => setMobileOpen(false)} className="fixed inset-x-0 bottom-0 top-16 z-40 bg-black/35 md:hidden"/><aside className="mobile-nav-enter fixed bottom-0 left-0 top-16 z-50 flex w-72 max-w-[85vw] flex-col justify-between overflow-y-auto bg-[#0F294A] text-white shadow-2xl md:hidden"><div><div className="border-b border-white/10 px-5 py-4"><p className="text-sm font-bold">SIAS Siswa</p><p className="mt-1 text-[10px] text-blue-100/55">Menu Siswa</p></div>{nav(true)}</div><button type="button" onClick={logout} className="m-3 flex items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium text-red-300 hover:bg-red-500/10"><LogOut size={18}/>Keluar</button></aside></>}
      <main key={location.pathname} className="role-page-enter min-h-0 flex-1 overflow-x-hidden overflow-y-auto bg-gray-50 p-3 sm:p-4 lg:p-6"><Outlet /></main>
    </div>
  </div></StudentAssessmentHeaderContext.Provider>;
}
