import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { Users, Plus, Search, Trash2, Edit, X, Eye, EyeOff, Upload, FileSpreadsheet } from 'lucide-react';
import FileDropzone from '../components/FileDropzone';
import { responseRecordId, uploadAttachments } from '../lib/attachments';

export default function AdminStudents() {
  const [students, setStudents] = useState<any[]>([]);
  const [classesList, setClassesList] = useState<any[]>([]);
  const [search, setSearch] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [importing, setImporting] = useState<boolean>(false);
  const [importMessage, setImportMessage] = useState<string>('');
  const [draggingCSV, setDraggingCSV] = useState<boolean>(false);

  const [isModalOpen, setIsModalOpen] = useState<boolean>(false);
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [currentId, setCurrentId] = useState<number | null>(null);
  const [formData, setFormData] = useState({
    Name: '', Email: '', Password: '', NIS: '', NISN: '', Gender: 'Laki-laki', ClassID: ''
  });
  
  // State error per field
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);

  const fetchStudents = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get('/api/students', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setStudents(response.data.data || response.data || []);
      setLoading(false);
    } catch (err) {
      setStudents([]);
      setLoading(false);
    }
  };

  const fetchClasses = async () => {
    try {
      const token = localStorage.getItem('token');
      const response = await axios.get('/api/classes', {
        headers: { Authorization: `Bearer ${token}` }
      });
      setClassesList(response.data.data || response.data || []);
    } catch (err) {}
  };

  useEffect(() => {
    fetchStudents();
    fetchClasses();
  }, []);

  const importStudents = async (file?: File) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.csv')) {
      setImportMessage('Pilih file dengan format .csv.');
      return;
    }
    setImporting(true);
    setImportMessage('');
    const body = new FormData();
    body.append('file', file);
    try {
      const token = localStorage.getItem('token');
      const response = await axios.post('/api/students/import', body, { headers: { Authorization: `Bearer ${token}` } });
      setImportMessage(response.data.message || 'Data siswa berhasil diimpor.');
      await fetchStudents();
    } catch (error: any) {
      const status = error.response?.status;
      const message = error.response?.data?.error;
      if (!error.response) setImportMessage('Backend SIAS tidak tersambung. Pastikan layanan API aktif, lalu coba impor lagi.');
      else if (status === 404) setImportMessage('Endpoint impor belum tersedia di backend. Restart backend dengan versi kode terbaru, lalu coba lagi.');
      else setImportMessage(message || `Impor gagal (HTTP ${status || 'tidak diketahui'}). Periksa format CSV.`);
    } finally {
      setImporting(false);
    }
  };

  const handleOpenAdd = () => {
    fetchClasses();
    setIsEditMode(false);
    setShowPassword(false);
    setFormErrors({});
    setFormData({ Name: '', Email: '', Password: '', NIS: '', NISN: '', Gender: 'Laki-laki', ClassID: '' });
    setAttachmentFiles([]);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (student: any) => {
    fetchClasses();
    setIsEditMode(true);
    setShowPassword(false);
    setFormErrors({});
    setCurrentId(student.id || student.ID);
    
    setFormData({ 
      Name: student.user?.Name || student.Name || '', 
      Email: student.user?.Email || student.Email || '',
      Password: '',
      NIS: student.nis || student.NIS || '',
      NISN: student.nisn || student.NISN || '',
      Gender: student.gender || student.Gender || 'Laki-laki',
      ClassID: student.class_id || student.ClassID ? String(student.class_id || student.ClassID) : ''
    });
    setAttachmentFiles([]);
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormErrors({});
    
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const payload: any = {
        name: formData.Name,
        email: formData.Email || `${formData.NIS}@school.com`,
        nis: formData.NIS,
        nisn: formData.NISN,
        gender: formData.Gender,
        class_id: Number(formData.ClassID)
      };

      if (formData.Password && formData.Password.trim() !== '') {
        payload.password = formData.Password;
      }

      let studentId = currentId;
      if (isEditMode) await axios.put(`/api/students/${currentId}`, payload, { headers });
      else studentId = responseRecordId(await axios.post('/api/students', payload, { headers }));
      if (studentId) await uploadAttachments('students', studentId, attachmentFiles, headers);

      setIsModalOpen(false);
      fetchStudents();
    } catch (err: any) {
      const errMsg = err.response?.data?.error || err.response?.data?.message || 'Gagal menyimpan data.';
      const lowerErr = errMsg.toLowerCase();
      const newErrors: Record<string, string> = {};

      if (lowerErr.includes('email')) {
        newErrors.Email = '(Email ini sudah terpakai)';
      } else if (lowerErr.includes('nisn')) {
        newErrors.NISN = '(NISN ini sudah terdaftar)';
      } else if (lowerErr.includes('nis')) {
        newErrors.NIS = '(NIS ini sudah terdaftar)';
      } else {
        newErrors.General = errMsg;
      }
      
      setFormErrors(newErrors);
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm('Apakah Anda yakin ingin menghapus data siswa ini?')) return;
    try {
      const token = localStorage.getItem('token');
      await axios.delete(`/api/students/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      fetchStudents();
    } catch (err) {}
  };

  const filteredStudents = students.filter(s => {
    const name = s.user?.Name || s.Name || '';
    const nis = s.nis || s.NIS || '';
    const nisn = s.nisn || s.NISN || '';
    const query = search.toLowerCase();
    return name.toLowerCase().includes(query) || nis.toLowerCase().includes(query) || nisn.toLowerCase().includes(query);
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-xl font-bold text-gray-800">Manajemen Siswa</h3>
          <p className="text-xs text-gray-400 mt-0.5">Kelola data seluruh siswa terdaftar di sekolah (TypeScript).</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => document.getElementById('student-csv-upload')?.click()} disabled={importing} className="flex shrink-0 items-center gap-2 rounded-xl border border-[#1C4D8D] bg-white px-4 py-2 text-sm font-medium text-[#1C4D8D] shadow-sm transition hover:bg-blue-50 disabled:opacity-50">
            <Upload size={17} /> {importing ? 'Mengimpor...' : 'Import CSV'}
          </button>
          <input id="student-csv-upload" type="file" accept=".csv,text/csv" className="hidden" onChange={(event) => { void importStudents(event.target.files?.[0]); event.currentTarget.value = ''; }} />
          <button onClick={handleOpenAdd} className="bg-[#1C4D8D] hover:bg-[#1C4D8D]/90 text-white px-4 py-2 rounded-xl text-sm font-medium flex items-center gap-2 transition shadow-sm">
            <Plus size={18} /> Tambah Siswa
          </button>
        </div>
      </div>

      <div onDragOver={(event) => { event.preventDefault(); setDraggingCSV(true); }} onDragLeave={() => setDraggingCSV(false)} onDrop={(event) => { event.preventDefault(); setDraggingCSV(false); void importStudents(event.dataTransfer.files?.[0]); }} className={`rounded-2xl border-2 border-dashed p-4 transition ${draggingCSV ? 'border-[#1C4D8D] bg-blue-50' : 'border-gray-200 bg-white'}`}>
        <div className="flex items-start gap-3">
          <span className="rounded-xl bg-blue-50 p-2 text-[#1C4D8D]"><FileSpreadsheet size={18} /></span>
          <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-gray-700">Import data siswa dari CSV</p><p className="mt-1 text-xs leading-5 text-gray-500">Drop file CSV di sini atau klik Import CSV. Maksimal 500 siswa per file; seluruh data diperiksa dahulu dan akan dibatalkan semua jika ada baris bermasalah. Kolom NIS dan NISN wajib diisi; isi kelas dengan nama yang terdaftar, password minimal 6 karakter, dan jenis kelamin Laki-laki atau Perempuan.</p>
            <a href="/templates/format_import_siswa.csv" download className="mt-1 inline-block text-xs font-semibold text-[#1C4D8D] hover:underline">Unduh format CSV kosong</a>
            {importMessage && <p role="status" className={`mt-2 text-xs font-semibold ${['gagal','tidak','duplikat','sudah','wajib','maksimal','harus','dibatalkan','bentrok','invalid','tidak ditemukan'].some((word) => importMessage.toLowerCase().includes(word)) ? 'text-red-600' : 'text-emerald-700'}`}>{importMessage}</p>}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden flex flex-col">
        <div className="p-4 border-b border-gray-100 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full max-w-xs">
            <span className="absolute inset-y-0 left-0 flex items-center pl-3 text-gray-400">
              <Search size={16} />
            </span>
            <input
              type="text"
              placeholder="Cari nama, NIS, atau NISN..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs focus:outline-none focus:border-[#1C4D8D]"
            />
          </div>
          <span className="text-xs text-gray-400 font-medium">Total: {students.length} Siswa</span>
        </div>

        <div className="overflow-x-auto w-full">
          <table className="w-full text-left border-collapse min-w-max">
            <thead>
              <tr className="bg-gray-50 text-[11px] font-bold text-gray-400 uppercase tracking-wider border-b border-gray-100">
                <th className="py-3 px-6 whitespace-nowrap">No</th>
                <th className="py-3 px-6 whitespace-nowrap">Nama Lengkap</th>
                <th className="py-3 px-6 whitespace-nowrap">Email</th>
                <th className="py-3 px-6 whitespace-nowrap">NIS</th>
                <th className="py-3 px-6 whitespace-nowrap">NISN</th>
                <th className="py-3 px-6 whitespace-nowrap">Kelas</th>
                <th className="py-3 px-6 whitespace-nowrap">Jenis Kelamin</th>
                <th className="py-3 px-6 text-center whitespace-nowrap">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-xs text-gray-700">
              {loading ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">Memuat data siswa...</td></tr>
              ) : filteredStudents.length === 0 ? (
                <tr><td colSpan={8} className="text-center py-8 text-gray-400">Tidak ada data siswa ditemukan.</td></tr>
              ) : (
                filteredStudents.map((student, index) => {
                  const studentName = student.user?.Name || student.Name || 'Tanpa Nama';
                  const studentEmail = student.user?.Email || student.Email || '-';
                  const studentNis = student.nis || student.NIS || '-';
                  const studentNisn = student.nisn || student.NISN || '-';
                  const studentClass = student.class?.Name || student.Class?.Name || 'Belum ada kelas';
                  const studentGender = student.gender || student.Gender || '-';
                  const rowKey = student.id || student.ID || index;

                  return (
                    <tr key={rowKey} className="hover:bg-gray-50/50 transition">
                      <td className="py-3.5 px-6 font-medium text-gray-400 whitespace-nowrap">{index + 1}</td>
                      <td className="py-3.5 px-6 font-bold text-gray-800 whitespace-nowrap">{studentName}</td>
                      <td className="py-3.5 px-6 text-gray-500 whitespace-nowrap">{studentEmail}</td>
                      <td className="py-3.5 px-6 text-gray-500 whitespace-nowrap">{studentNis}</td>
                      <td className="py-3.5 px-6 text-gray-500 whitespace-nowrap">{studentNisn}</td>
                      <td className="py-3.5 px-6 font-medium text-[#1C4D8D] whitespace-nowrap">{studentClass}</td>
                      <td className="py-3.5 px-6 text-gray-500 whitespace-nowrap">{studentGender}</td>
                      <td className="py-3.5 px-6 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-2">
                          <button onClick={() => handleOpenEdit(student)} className="p-1.5 rounded-lg bg-blue-50 text-blue-600 hover:bg-blue-100 transition" title="Edit">
                            <Edit size={14} />
                          </button>
                          <button onClick={() => handleDelete(student.id || student.ID)} className="p-1.5 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 transition" title="Hapus">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4">
          <div className="bg-white w-full max-w-md rounded-2xl shadow-xl overflow-hidden animate-in fade-in zoom-in duration-200">
            <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
              <h4 className="font-bold text-gray-800 text-base">
                {isEditMode ? 'Edit Data Siswa' : 'Tambah Siswa Baru'}
              </h4>
              <button onClick={() => setIsModalOpen(false)} className="text-gray-400 hover:text-gray-600 p-1 rounded-lg">
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
              {formErrors.General && (
                <div className="p-3 bg-red-50 border border-red-100 rounded-xl text-red-600 text-xs font-medium text-center">
                  {formErrors.General}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Nama Lengkap</label>
                <input
                  type="text" required value={formData.Name}
                  onChange={(e) => setFormData({ ...formData, Name: e.target.value })}
                  className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-[#1C4D8D]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Email / Username Login
                  {formErrors.Email && <span className="text-red-500 font-medium ml-1">{formErrors.Email}</span>}
                </label>
                <input
                  type="email" required value={formData.Email}
                  onChange={(e) => setFormData({ ...formData, Email: e.target.value })}
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#1C4D8D] ${formErrors.Email ? 'border-red-400 bg-red-50/30' : 'border-gray-200'}`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  Password {isEditMode && <span className="text-gray-400 font-normal ml-1">(Kosongkan jika tidak diubah)</span>}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    required={!isEditMode} value={formData.Password}
                    onChange={(e) => setFormData({ ...formData, Password: e.target.value })}
                    className="w-full px-3.5 py-2 pr-10 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-[#1C4D8D]"
                  />
                  <button
                    type="button" onClick={() => setShowPassword(!showPassword)}
                    className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  NIS
                  {formErrors.NIS && <span className="text-red-500 font-medium ml-1">{formErrors.NIS}</span>}
                </label>
                <input
                  type="text" required value={formData.NIS}
                  onChange={(e) => setFormData({ ...formData, NIS: e.target.value })}
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#1C4D8D] ${formErrors.NIS ? 'border-red-400 bg-red-50/30' : 'border-gray-200'}`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">
                  NISN
                  {formErrors.NISN && <span className="text-red-500 font-medium ml-1">{formErrors.NISN}</span>}
                </label>
                <input
                  type="text" required value={formData.NISN}
                  onChange={(e) => setFormData({ ...formData, NISN: e.target.value })}
                  className={`w-full px-3.5 py-2 border rounded-xl text-xs focus:outline-none focus:border-[#1C4D8D] ${formErrors.NISN ? 'border-red-400 bg-red-50/30' : 'border-gray-200'}`}
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Kelas</label>
                <select
                  required value={formData.ClassID}
                  onChange={(e) => setFormData({ ...formData, ClassID: e.target.value })}
                  className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-[#1C4D8D] bg-white"
                >
                  <option value="">-- Pilih Kelas --</option>
                  {classesList.map((cls) => (
                    <option key={cls.id || cls.ID} value={cls.id || cls.ID}>
                      {cls.Name || cls.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Jenis Kelamin</label>
                <select
                  value={formData.Gender}
                  onChange={(e) => setFormData({ ...formData, Gender: e.target.value })}
                  className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-xs focus:outline-none focus:border-[#1C4D8D] bg-white"
                >
                  <option value="Laki-laki">Laki-laki</option>
                  <option value="Perempuan">Perempuan</option>
                </select>
              </div>

              <FileDropzone files={attachmentFiles} onChange={setAttachmentFiles} label="Lampiran data siswa" resourceType="students" resourceId={isEditMode ? currentId : null} />

              <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
                <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-xl text-xs font-semibold text-gray-500 hover:bg-gray-100 transition">
                  Batal
                </button>
                <button type="submit" className="px-5 py-2 rounded-xl text-xs font-semibold bg-[#1C4D8D] text-white hover:bg-[#1C4D8D]/90 transition shadow-sm">
                  {isEditMode ? 'Simpan Perubahan' : 'Tambah Siswa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
