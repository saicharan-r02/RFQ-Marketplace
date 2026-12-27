import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { SOCKET_URL } from '../api/api';
import { useAuth } from './AuthContext';

const SocketContext = createContext(null);
const MAX_NOTIFICATIONS = 50;

export const SocketProvider = ({ children }) => {
    const { token, user } = useAuth();
    const [socket, setSocket] = useState(null);
    const [notifications, setNotifications] = useState([]);

    const addNotification = useCallback((notification) => {
        setNotifications((prev) =>
            [
                {
                    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                    time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    read: false,
                    ...notification,
                },
                ...prev,
            ].slice(0, MAX_NOTIFICATIONS),
        );
    }, []);

    useEffect(() => {
        if (!token || !user) {
            setSocket(null);
            setNotifications([]);
            return undefined;
        }

        // The server authenticates the socket from this token and puts it in
        // its own user and role rooms, so there is nothing to join here.
        const next = io(SOCKET_URL, { auth: { token }, reconnectionDelayMax: 10000 });

        next.on('new_quotation', (data) =>
            addNotification({
                title: 'New quotation',
                message: data.message || 'A supplier sent a quotation on one of your RFQs.',
                rfqId: data.rfqId,
            }),
        );
        next.on('quotation_status_updated', (data) =>
            addNotification({
                title: data.status === 'ACCEPTED' ? 'Quotation accepted' : 'Quotation not selected',
                message: data.message || 'The status of your quotation changed.',
                rfqId: data.rfqId,
            }),
        );
        next.on('rfq_created', (data) =>
            addNotification({
                title: 'New RFQ posted',
                message: data.message || 'A new request is open for quotations.',
                rfqId: data.rfq?.id ?? data.rfqId,
            }),
        );

        setSocket(next);
        return () => {
            next.removeAllListeners();
            next.disconnect();
        };
    }, [token, user, addNotification]);

    const markAllAsRead = useCallback(() => setNotifications((prev) => prev.map((n) => ({ ...n, read: true }))), []);
    const clearNotifications = useCallback(() => setNotifications([]), []);

    const value = useMemo(
        () => ({
            socket,
            notifications,
            unreadCount: notifications.filter((n) => !n.read).length,
            markAllAsRead,
            clearNotifications,
        }),
        [socket, notifications, markAllAsRead, clearNotifications],
    );

    return <SocketContext.Provider value={value}>{children}</SocketContext.Provider>;
};

const FALLBACK = {
    socket: null,
    notifications: [],
    unreadCount: 0,
    markAllAsRead: () => {},
    clearNotifications: () => {},
};

export const useSocket = () => useContext(SocketContext) ?? FALLBACK;
