import { Server as SocketIOServer } from 'socket.io';
import { verifyToken } from '../middleware/auth.js';

/**
 * Real-time updates. Only signed-in users can connect; each one joins a room
 * for their own id and one for their role, and events are sent to rooms, never
 * to everyone, unless the payload is safe for any signed-in user.
 */
export function createRealtime({ httpServer, config, prisma, logger }) {
    const io = new SocketIOServer(httpServer, {
        cors: {
            origin: (origin, callback) => callback(null, !origin || config.clientOrigins.includes(origin)),
            methods: ['GET', 'POST'],
        },
        maxHttpBufferSize: 10_000,
    });

    io.use(async (socket, next) => {
        const token = socket.handshake.auth?.token;
        if (!token) return next(new Error('Authentication error'));
        try {
            const claims = verifyToken(token, config.auth);
            const user = await prisma.user.findUnique({ where: { id: claims.id }, select: { id: true, role: true } });
            if (!user) return next(new Error('Authentication error'));
            socket.data.user = user;
            return next();
        } catch {
            return next(new Error('Authentication error'));
        }
    });

    io.on('connection', (socket) => {
        const { id, role } = socket.data.user;
        socket.join(`user_${id}`);
        socket.join(`role_${role}`);
        logger.debug('socket connected', { user_id: id, role });
        socket.on('disconnect', (reason) => logger.debug('socket disconnected', { user_id: id, reason }));
    });

    return {
        io,
        sendToUser: (userId, event, data) => io.to(`user_${userId}`).emit(event, data),
        broadcastRole: (role, event, data) => io.to(`role_${role}`).emit(event, data),
        broadcastAll: (event, data) => io.emit(event, data),
        close: () =>
            new Promise((resolve) => {
                io.close(() => resolve());
            }),
    };
}
