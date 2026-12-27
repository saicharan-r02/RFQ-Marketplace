import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import API from '../api/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(null);
    const [token, setToken] = useState(() => localStorage.getItem('token'));
    const [loading, setLoading] = useState(true);

    const logout = useCallback(() => {
        localStorage.removeItem('token');
        setToken(null);
        setUser(null);
    }, []);

    // Load the signed-in user whenever the token changes (page load, sign-in).
    useEffect(() => {
        let cancelled = false;
        const load = async () => {
            if (!token) {
                setLoading(false);
                return;
            }
            try {
                const res = await API.get('/auth/me');
                if (!cancelled) setUser(res.data.data.user);
            } catch (err) {
                // Only a rejected token ends the session. A network blip or a
                // 503 should not sign someone out of a page they are using.
                if (!cancelled && err.response?.status === 401) logout();
            } finally {
                if (!cancelled) setLoading(false);
            }
        };
        load();
        return () => {
            cancelled = true;
        };
    }, [token, logout]);

    // The API client raises this when any request comes back 401.
    useEffect(() => {
        window.addEventListener('auth:expired', logout);
        return () => window.removeEventListener('auth:expired', logout);
    }, [logout]);

    const accept = useCallback((data) => {
        localStorage.setItem('token', data.token);
        setUser(data.user);
        setToken(data.token);
        return data.user;
    }, []);

    const login = useCallback(async (email, password) => accept((await API.post('/auth/login', { email, password })).data.data), [accept]);
    const register = useCallback(async (details) => accept((await API.post('/auth/register', details)).data.data), [accept]);

    const value = useMemo(
        () => ({ user, token, role: user?.role, login, register, logout, loading, isAuthenticated: !!user }),
        [user, token, login, register, logout, loading],
    );
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

// eslint-disable-next-line react-refresh/only-export-components
export const useAuth = () => useContext(AuthContext);
