const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { User, RefreshSession } = require('../models');

const COOKIE_NAME = 'pitchpro_refresh';
const COOKIE_PATH = '/api/v1/auth';
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const cookieOptions = () => ({ httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: COOKIE_PATH, maxAge: MAX_AGE_MS });
const readCookie = (req) => {
  const entry = (req.headers.cookie || '').split(';').map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE_NAME}=`));
  return entry ? entry.slice(COOKIE_NAME.length + 1) : null;
};
const publicUser = (user) => ({ _id: user._id, fullName: user.fullName || user.email, email: user.email, role: user.role, systemRole: user.systemRole || 'USER', playerId: user.playerId, status: user.status, mustChangePassword: user.mustChangePassword, version: user.version });
const makeAccessToken = (user, session) => {
  if (!process.env.JWT_ACCESS_SECRET) throw new Error('JWT_ACCESS_SECRET chưa được cấu hình');
  return jwt.sign({ sid: String(session._id), ver: user.authVersion || 0 }, process.env.JWT_ACCESS_SECRET, { subject: String(user._id), expiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m' });
};
async function createSession(user) {
  const token = crypto.randomBytes(48).toString('base64url');
  const session = await RefreshSession.create({ userId: user._id, authVersion: user.authVersion || 0, tokenHash: hash(token), expiresAt: new Date(Date.now() + MAX_AGE_MS) });
  return { token, session };
}
async function authenticate(req, res, next) {
  try {
    // Business routers share the identity verified at the API boundary.
    if (req.authenticatedIdentity) return next();
    const header = req.get('authorization') || '';
    if (!header.startsWith('Bearer ')) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Vui lòng đăng nhập.' } });
    const payload = jwt.verify(header.slice(7), process.env.JWT_ACCESS_SECRET);
    const [user, session] = await Promise.all([
      User.findById(payload.sub),
      RefreshSession.findOne({ _id: payload.sid, userId: payload.sub, revokedAt: null, expiresAt: { $gt: new Date() } }),
    ]);
    if (!user || user.status !== 'ACTIVE' || !session || (user.authVersion || 0) !== payload.ver || (session.authVersion || 0) !== payload.ver) return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Phiên đăng nhập không hợp lệ.' } });
    req.user = user;
    req.session = session;
    req.authenticatedIdentity = user;
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError' || error.name === 'CastError') return res.status(401).json({ error: { code: 'UNAUTHENTICATED', message: 'Phiên đăng nhập không hợp lệ.' } });
    next(error);
  }
}
const requireReadyUser = (req, res, next) => req.user.mustChangePassword
  ? res.status(403).json({ error: { code: 'PASSWORD_CHANGE_REQUIRED', message: 'Bạn cần đổi mật khẩu trước khi sử dụng chức năng này.' } })
  : next();
const requireRole = (...roles) => (req, res, next) => roles.includes(req.user.role)
  ? next()
  : res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Bạn không có quyền thực hiện thao tác này.' } });
const isSystemAdmin = (req) => (req.authenticatedIdentity || req.user)?.systemRole === 'ADMIN';
const requireSystemAdmin = (req, res, next) => isSystemAdmin(req) ? next() : res.status(403).json({ error: { code: 'FORBIDDEN', message: 'Chỉ quản trị viên hệ thống được thực hiện thao tác này.' } });
module.exports = { COOKIE_NAME, COOKIE_PATH, cookieOptions, readCookie, hash, publicUser, makeAccessToken, createSession, authenticate, requireReadyUser, requireRole, isSystemAdmin, requireSystemAdmin };
