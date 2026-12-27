import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Bell, FilePlus2, LayoutDashboard, LogOut, ReceiptText, Store } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import Logo from './Logo';
import { Avatar } from './ui';

const NAV = {
    BUYER: [
        { to: '/buyer/dashboard', label: 'My lots', icon: LayoutDashboard },
        { to: '/buyer/create-rfq', label: 'Create RFQ', icon: FilePlus2 },
    ],
    SUPPLIER: [
        { to: '/supplier/marketplace', label: 'Open lots', icon: Store },
        { to: '/supplier/my-quotes', label: 'My bids', icon: ReceiptText },
    ],
};

function Notifications() {
    const { notifications, unreadCount, markAllAsRead, clearNotifications } = useSocket();
    const [open, setOpen] = useState(false);
    const panelRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;
        const onClick = (e) => !panelRef.current?.contains(e.target) && setOpen(false);
        const onKey = (e) => e.key === 'Escape' && setOpen(false);
        document.addEventListener('mousedown', onClick);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onClick);
            document.removeEventListener('keydown', onKey);
        };
    }, [open]);

    return (
        <div className="relative" ref={panelRef}>
            <button
                type="button"
                onClick={() => {
                    if (!open) markAllAsRead();
                    setOpen(!open);
                }}
                className="btn btn-secondary btn-sm relative !px-2.5"
                aria-haspopup="true"
                aria-expanded={open}
                aria-label={unreadCount ? `Notifications, ${unreadCount} unread` : 'Notifications'}
            >
                <Bell className="w-4 h-4" aria-hidden="true" />
                {unreadCount > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-4.5 h-4.5 px-1 rounded-full bg-bad text-white text-[0.6875rem] font-bold leading-[1.125rem] text-center">
                        {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                )}
            </button>
            {open && (
                <div className="absolute right-0 mt-2 w-85 max-w-[calc(100vw-2rem)] pop z-50" role="region" aria-label="Notifications">
                    <div className="panel-head !py-3">
                        <span className="panel-title">Notifications</span>
                        {notifications.length > 0 && (
                            <button type="button" onClick={clearNotifications} className="text-xs font-semibold text-muted hover:text-bad">
                                Clear all
                            </button>
                        )}
                    </div>
                    <ul className="max-h-80 overflow-y-auto divide-y divide-line">
                        {notifications.length === 0 ? (
                            <li className="p-5 text-sm text-muted text-center">You are all caught up. New quotations and decisions show up here live.</li>
                        ) : (
                            notifications.map((n) => (
                                <li key={n.id} className="px-4 py-3 text-sm">
                                    <div className="flex justify-between gap-3">
                                        <span className="font-semibold">{n.title}</span>
                                        <span className="text-xs text-muted shrink-0">{n.time}</span>
                                    </div>
                                    <p className="text-ink-2 mt-0.5">{n.message}</p>
                                    {n.rfqId && <Link to={`/rfqs/${n.rfqId}`} onClick={() => setOpen(false)} className="link text-xs">Open RFQ</Link>}
                                </li>
                            ))
                        )}
                    </ul>
                </div>
            )}
        </div>
    );
}

export default function AppShell({ children }) {
    const { isAuthenticated, role, user, logout } = useAuth();
    const { pathname } = useLocation();
    const navigate = useNavigate();

    // Sign-in and register are full-page layouts of their own.
    if (pathname === '/login' || pathname === '/register') return children;

    return (
        <div className="min-h-screen flex flex-col">
            <a href="#main" className="skip-link">Skip to content</a>
            <header className="topbar">
                <div className="topbar-in">
                    <Link to="/" aria-label="MarketFlow RFQ home" className="py-3"><Logo light /></Link>

                    {isAuthenticated && (
                        <nav aria-label="Main" className="order-last w-full flex gap-6 overflow-x-auto sm:order-none sm:w-auto">
                            {NAV[role]?.map(({ to, label, icon: Icon }) => (
                                <NavLink key={to} to={to} className="nav-item">
                                    <Icon className="w-4 h-4" aria-hidden="true" />
                                    {label}
                                </NavLink>
                            ))}
                        </nav>
                    )}

                    <div className="ml-auto flex items-center gap-2 py-2">
                        {isAuthenticated ? (
                            <>
                                <Notifications />
                                <div className="hidden md:flex items-center gap-2.5 pl-2">
                                    <Avatar name={user?.companyName || user?.name} dark small />
                                    <div className="max-w-44 leading-tight">
                                        <p className="text-sm font-bold text-white truncate" title={user?.companyName}>{user?.companyName}</p>
                                        <p className="text-xs truncate" title={user?.email}>{role === 'BUYER' ? 'Buyer' : 'Supplier'}</p>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    className="btn btn-secondary btn-sm !px-2.5"
                                    aria-label="Sign out"
                                    title="Sign out"
                                    onClick={() => {
                                        logout();
                                        navigate('/login');
                                    }}
                                >
                                    <LogOut className="w-4 h-4" aria-hidden="true" />
                                </button>
                            </>
                        ) : (
                            <>
                                <Link to="/login" className="btn btn-secondary btn-sm">Sign in</Link>
                                <Link to="/register" className="btn btn-gold btn-sm">Register</Link>
                            </>
                        )}
                    </div>
                </div>
            </header>
            <main id="main" className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8">{children}</main>
        </div>
    );
}
