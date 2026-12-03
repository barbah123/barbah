import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import EmployeeProfile from './pages/EmployeeProfile';
import LeaveRequest from './pages/LeaveRequest';
import Employees from './pages/Employees';
import AddEmployee from './pages/AddEmployee';
import Settings from './pages/settings/Settings';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="calisanlar" element={<Employees />} />
        <Route path="calisanlar/yeni" element={<AddEmployee />} />
        <Route path="calisanlar/:id" element={<EmployeeProfile />} />
        <Route path="izinler" element={<LeaveRequest />} />
        <Route path="ayarlar" element={<Settings />} />
        <Route path="ayarlar/:section" element={<Settings />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
