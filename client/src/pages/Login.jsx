import { useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../api/api';
import AuthLayout from '../components/AuthLayout';

export default function Login() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const { login } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const from = location.state?.from?.pathname;

    const handleSubmit = async (e) => {
        e.preventDefault();
        setError('');
        setSubmitting(true);
        try {
            const user = await login(email.trim(), password);
            navigate(from || (user.role === 'BUYER' ? '/buyer/dashboard' : '/supplier/marketplace'), { replace: true });
        } catch (err) {
            setError(errorMessage(err, 'Could not sign in. Please try again.'));
            setSubmitting(false);
        }
    };

    return (
        <AuthLayout
            title="Welcome back"
            subtitle="Sign in to manage your requests and quotations."
            footer={<>New to MarketFlow RFQ? <Link to="/register" className="link">Create an account</Link></>}
        >
            <form onSubmit={handleSubmit} className="panel panel-body space-y-4" noValidate>
                {error && <div className="alert alert-bad" role="alert">{error}</div>}
                <div>
                    <label htmlFor="email" className="label">Work email</label>
                    <input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} className="input" />
                </div>
                <div>
                    <label htmlFor="password" className="label">Password</label>
                    <input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className="input" />
                </div>
                <button type="submit" disabled={submitting || !email || !password} className="btn btn-primary btn-block !py-2.5">
                    {submitting ? 'Signing in…' : 'Sign in'}
                </button>
            </form>
        </AuthLayout>
    );
}
