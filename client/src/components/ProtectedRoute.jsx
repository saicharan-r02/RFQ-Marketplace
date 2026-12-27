import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function PageLoading({ label = 'Loading' }) {
    return (
        <p className="py-16 text-center text-sm text-muted" role="status">
            {label}…
        </p>
    );
}

export default function ProtectedRoute({ children, allowedRoles }) {
    const { user, loading, isAuthenticated } = useAuth();
    const location = useLocation();
    if (loading) return <PageLoading />;
    if (!isAuthenticated) return <Navigate to="/login" state={{ from: location }} replace />;
    if (allowedRoles && !allowedRoles.includes(user?.role)) {
        return <Navigate to={user?.role === 'BUYER' ? '/buyer/dashboard' : '/supplier/marketplace'} replace />;
    }
    return children;
}
