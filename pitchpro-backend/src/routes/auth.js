const express = require('express');
const { User, RefreshSession } = require('../models');
const { COOKIE_NAME, COOKIE_PATH, cookieOptions, readCookie, hash, publicUser, makeAccessToken, createSession, authenticate } = require('../middleware/auth');
const router = express.Router();
const unauthorized = (res) => res.status(401).json({ error: { code: 'INVALID_CREDENTIALS', message: 'Email hoặc mật khẩu không chính xác.' } });
const fail = (res, message) => res.status(400).json({ error: { code: 'VALIDATION_ERROR', message } });

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) return unauthorized(res);
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user || user.status !== 'ACTIVE' || !(await user.comparePassword(password))) return unauthorized(res);
    const { token, session } = await createSession(user);
    res.cookie(COOKIE_NAME, token, cookieOptions());
    return res.json({ accessToken: makeAccessToken(user, session), user: publicUser(user) });
  } catch (error) { return next(error); }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const token = readCookie(req);
    if (!token) return unauthorized(res);
    const oldSession = await RefreshSession.findOneAndUpdate({ tokenHash: hash(token), revokedAt: null, expiresAt: { $gt: new Date() } }, { $set: { revokedAt: new Date() } }, { returnDocument: 'after' });
    if (!oldSession) return unauthorized(res);
    const user = await User.findById(oldSession.userId);
    if (!user || user.status !== 'ACTIVE' || (user.authVersion || 0) !== (oldSession.authVersion || 0)) return unauthorized(res);
    const nextSession = await createSession(user);
    res.cookie(COOKIE_NAME, nextSession.token, cookieOptions());
    return res.json({ accessToken: makeAccessToken(user, nextSession.session), user: publicUser(user) });
  } catch (error) { return next(error); }
});

router.get('/me', authenticate, (req, res) => res.json({ user: publicUser(req.user) }));
router.post('/logout', async (req, res, next) => {
  try {
    const token = readCookie(req);
    if (token) await RefreshSession.updateOne({ tokenHash: hash(token), revokedAt: null }, { $set: { revokedAt: new Date() } });
    res.clearCookie(COOKIE_NAME, { path: COOKIE_PATH, httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' });
    return res.status(204).end();
  } catch (error) { return next(error); }
});
router.post('/change-password', authenticate, async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 10 || Buffer.byteLength(newPassword, 'utf8') > 72 || Buffer.byteLength(currentPassword, 'utf8') > 72) return fail(res, 'Mật khẩu mới phải có ít nhất 10 ký tự và không vượt quá 72 byte UTF-8.');
    if (!(await req.user.comparePassword(currentPassword))) return fail(res, 'Mật khẩu hiện tại không chính xác.');
    req.user.passwordHash = await User.hashPassword(newPassword);
    req.user.mustChangePassword = false;
    req.user.authVersion = (req.user.authVersion || 0) + 1;
    await req.user.save();
    await RefreshSession.updateMany({ userId: req.user._id, revokedAt: null }, { $set: { revokedAt: new Date() } });
    res.clearCookie(COOKIE_NAME, { path: COOKIE_PATH, httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' });
    return res.json({ message: 'Đã đổi mật khẩu. Vui lòng đăng nhập lại.' });
  } catch (error) { return next(error); }
});
module.exports = router;
