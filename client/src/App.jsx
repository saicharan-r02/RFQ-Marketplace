import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SocketProvider } from './context/SocketContext';
import AppShell from './components/AppShell';
import ProtectedRoute, { PageLoading } from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import BuyerDashboard from './pages/BuyerDashboard';
import CreateRfq from './pages/CreateRfq';
import SupplierMarketplace from './pages/SupplierMarketplace';
import SupplierQuotes from './pages/SupplierQuotes';
import RfqDetails from './pages/RfqDetails';

function HomeRedirect() {
  const { user, isAuthenticated, loading } = useAuth();
  if (loading) return <PageLoading />;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  return <Navigate to={user?.role === 'BUYER' ? '/buyer/dashboard' : '/supplier/marketplace'} replace />;
}

const buyerOnly = (page) => <ProtectedRoute allowedRoles={['BUYER']}>{page}</ProtectedRoute>;
const supplierOnly = (page) => <ProtectedRoute allowedRoles={['SUPPLIER']}>{page}</ProtectedRoute>;

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <SocketProvider>
          <AppShell>
            <Routes>
              <Route path="/" element={<HomeRedirect />} />
              <Route path="/login" element={<Login />} />
              <Route path="/register" element={<Register />} />
              <Route path="/rfqs/:id" element={<RfqDetails />} />
              <Route path="/buyer/dashboard" element={buyerOnly(<BuyerDashboard />)} />
              <Route path="/buyer/create-rfq" element={buyerOnly(<CreateRfq />)} />
              <Route path="/supplier/marketplace" element={supplierOnly(<SupplierMarketplace />)} />
              <Route path="/supplier/my-quotes" element={supplierOnly(<SupplierQuotes />)} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </AppShell>
        </SocketProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
