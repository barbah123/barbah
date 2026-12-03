import { Routes, Route, Navigate } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import EmployeeProfile from './pages/EmployeeProfile';
import LeaveRequest from './pages/LeaveRequest';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="calisanlar" element={<Navigate to="/calisanlar/1" replace />} />
        <Route path="calisanlar/:id" element={<EmployeeProfile />} />
        <Route path="izinler" element={<LeaveRequest />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
