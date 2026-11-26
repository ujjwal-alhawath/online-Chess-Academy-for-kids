import { Socket } from 'socket.io';
import { config } from '../config/env';
import { verifyToken } from '../utils/jwt';
import { User, StudentProfile } from '../models';

export async function authenticateSocket(socket: Socket, next: (err?: Error) => void): Promise<void> {
  try {
    let token: string | undefined =
      typeof socket.handshake.auth?.token === 'string' ? socket.handshake.auth.token : undefined;

    // Check handshake headers authorization
    if (!token && socket.handshake.headers?.authorization?.startsWith('Bearer ')) {
      token = socket.handshake.headers.authorization.split(' ')[1];
    }

    // Check handshake query token fallback
    if (!token && socket.handshake.query?.token && typeof socket.handshake.query.token === 'string') {
      token = socket.handshake.query.token;
    }

    // Check cookie
    if (!token && socket.handshake.headers?.cookie) {
      const match = socket.handshake.headers.cookie.match(
        new RegExp(`(?:^|; )${config.cookieName}=([^;]*)`)
      );
      if (match) {
        token = decodeURIComponent(match[1]);
      }
    }

    if (!token) {
      return next(new Error('Authentication required. Missing token.'));
    }

    let decoded;
    try {
      decoded = verifyToken(token);
    } catch {
      return next(new Error('Invalid or expired authentication token.'));
    }

    if (!decoded || !decoded.userId) {
      return next(new Error('Malformed credentials in token.'));
    }

    const user = await User.findById(decoded.userId).select('-passwordHash');
    if (!user || !user.isActive) {
      return next(new Error('User account not found or deactivated.'));
    }

    let rating = 500;
    const student = await StudentProfile.findOne({ userId: user._id });
    if (student) {
      rating = student.chessRating;
    }

    // Store verified identity securely on socket.data
    socket.data.user = {
      id: user._id.toString(),
      username: user.username,
      role: user.role,
      rating,
    };

    next();
  } catch (err) {
    next(new Error(err instanceof Error ? err.message : 'Authentication failed'));
  }
}
