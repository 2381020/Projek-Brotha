import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { DashboardPage } from './pages/DashboardPage';
import { RegisterPage } from './pages/RegisterPage';
import { SetupPage } from './pages/SetupPage';

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <div key={location.pathname} className="page-route-enter">
      <Routes location={location}>
        <Route path="/" element={<RegisterPage />} />
        <Route path="/Halaman1.html" element={<RegisterPage />} />
        <Route path="/setup" element={<SetupPage />} />
        <Route path="/Halaman2.html" element={<SetupPage />} />
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/Halaman3.html" element={<DashboardPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AnimatedRoutes />
    </BrowserRouter>
  );
}

export default App;
