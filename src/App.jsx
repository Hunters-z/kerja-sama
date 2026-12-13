import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/Login.jsx'
import ResetPassword from './pages/ResetPassword.jsx'
import Dashboard from './pages/Dashboard.jsx'
import Tasks from './pages/Tasks.jsx'
import Projects from './pages/Projects.jsx'
import Documents from './pages/Documents.jsx'
import Voting from './pages/Voting.jsx'
import Extras from './pages/Extras.jsx'
import Reports from './pages/Reports.jsx'
import Team from './pages/Team.jsx'
import Features from './pages/Features.jsx'
import Announcements from './pages/Announcements.jsx'
import AttendanceMod from './pages/AttendanceMod.jsx'
import InventoryMod from './pages/InventoryMod.jsx'
import ExpensesMod from './pages/ExpensesMod.jsx'
import Chat from './pages/Chat.jsx'
import Settings from './pages/Settings.jsx'
import Shell from './components/Shell.jsx'

import { currentUser } from './lib/db.js'

function Guard({children}) {
  // Satu sumber kebenaran: sesi di db (mode lokal) / cermin sesi Supabase.
  // Guard lama membaca mentah dua key localStorage yang bisa berbeda isinya:
  // bila key db terhapus tapi 'zona_kerja_session_v1' tersisa, Guard lolos
  // lalu Shell menerima user null dan halaman jadi BLANK tanpa redirect.
  const user = currentUser()
  return user ? children : <Navigate to="/login" replace/>
}
export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login/>}/>
      <Route path="/reset-password" element={<ResetPassword/>}/>
      <Route element={<Guard><Shell/></Guard>}>
        <Route path="/" element={<Dashboard/>}/>
        <Route path="/tugas" element={<Tasks/>}/>
        <Route path="/proyek" element={<Projects/>}/>
        <Route path="/dokumen" element={<Documents/>}/>
        <Route path="/voting" element={<Voting/>}/>
        <Route path="/lainnya" element={<Extras/>}/>
        <Route path="/laporan" element={<Reports/>}/>
        <Route path="/tim" element={<Team/>}/>
        <Route path="/fitur" element={<Features/>}/>
        <Route path="/pengumuman" element={<Announcements/>}/>
        <Route path="/absen" element={<AttendanceMod/>}/>
        <Route path="/inventori" element={<InventoryMod/>}/>
        <Route path="/pengeluaran" element={<ExpensesMod/>}/>
        <Route path="/chat" element={<Chat/>}/>
        <Route path="/pengaturan" element={<Settings/>}/>
      </Route>
    </Routes>
  )
}
