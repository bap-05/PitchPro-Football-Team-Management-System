const express = require('express');
const mongoose = require('mongoose');
const { Team, TacticTemplate, AuditLog } = require('../models');
const { authenticate, requireReadyUser, requireRole } = require('../middleware/auth');
const router = express.Router();
const roles = new Set(['GK', 'CB', 'LB', 'RB', 'LWB', 'RWB', 'DM', 'CM', 'AM', 'LW', 'RW', 'ST']);
const validTactic = ({ name, formation, slots }) => typeof name === 'string' && name.trim() && name.length <= 100 && typeof formation === 'string' && /^\d(?:-\d){1,4}$/.test(formation) && Array.isArray(slots) && slots.length === 11 && slots.filter((s) => s?.role === 'GK').length === 1 && slots.every((s) => roles.has(s?.role) && Number.isFinite(s.x) && s.x >= 0 && s.x <= 100 && Number.isFinite(s.y) && s.y >= 0 && s.y <= 100);
router.post('/', authenticate, requireReadyUser, requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  try {
    const { name, formation, slots } = req.body || {};
    if (!validTactic({ name, formation, slots })) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Mẫu chiến thuật không hợp lệ.' } });
    const team = await Team.findById(req.teamId);
    if (!team) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy đội bóng.' } });
    const session = await mongoose.startSession();
    let tactic;
    try {
      await session.withTransaction(async () => {
        tactic = new TacticTemplate({ teamId: team._id, name: name.trim(), formation, slots: slots.map(({ role, x, y }) => ({ role, x, y })), createdBy: req.user._id });
        await tactic.save({ session });
        await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'CREATE_TACTIC', entityType: 'TACTIC', entityId: tactic._id }).save({ session });
      });
    } finally { await session.endSession(); }
    return res.status(201).json({ tactic });
  } catch (error) { return next(error); }
});
router.patch('/:id', authenticate, requireReadyUser, requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { name, formation, slots, editRevision } = req.body || {};
  if (!mongoose.isValidObjectId(req.params.id) || !validTactic({ name, formation, slots }) || !Number.isInteger(editRevision) || editRevision < 0) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Mẫu chiến thuật hoặc phiên bản không hợp lệ.' } });
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const tactic = await TacticTemplate.findOne({ _id: req.params.id, teamId: req.teamId }).session(session);
      if (!tactic) throw Object.assign(new Error('Không tìm thấy mẫu chiến thuật.'), { status: 404 });
      if ((tactic.editRevision ?? 0) !== editRevision) throw Object.assign(new Error('Mẫu chiến thuật đã thay đổi. Hãy tải lại trang.'), { status: 409, code: 'TACTIC_VERSION_CONFLICT' });
      tactic.set({ name: name.trim(), formation, slots: slots.map(({ role, x, y }) => ({ role, x, y })), editRevision: editRevision + 1 });
      await tactic.save({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'UPDATE_TACTIC', entityType: 'TACTIC', entityId: tactic._id }).save({ session });
      result = tactic.toObject();
    });
    return res.json({ tactic: result });
  } catch (error) { return next(error); } finally { await session.endSession(); }
});
router.delete('/:id', authenticate, requireReadyUser, requireRole('ADMIN', 'MANAGER'), async (req, res, next) => {
  const { editRevision } = req.body || {};
  if (!mongoose.isValidObjectId(req.params.id) || !Number.isInteger(editRevision) || editRevision < 0) return res.status(400).json({ error: { code: 'VALIDATION_ERROR', message: 'Mẫu chiến thuật hoặc phiên bản không hợp lệ.' } });
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const tactic = await TacticTemplate.findOne({ _id: req.params.id, teamId: req.teamId }).session(session);
      if (!tactic) throw Object.assign(new Error('Không tìm thấy mẫu chiến thuật.'), { status: 404 });
      if ((tactic.editRevision ?? 0) !== editRevision) throw Object.assign(new Error('Mẫu chiến thuật đã thay đổi. Hãy tải lại trang.'), { status: 409, code: 'TACTIC_VERSION_CONFLICT' });
      await Team.updateOne({ _id: tactic.teamId }, { $inc: { version: 1 } }).session(session);
      if (await TacticTemplate.countDocuments({ teamId: tactic.teamId }).session(session) <= 1) throw Object.assign(new Error('Cần giữ lại ít nhất một mẫu chiến thuật.'), { status: 409 });
      await tactic.deleteOne({ session });
      await new AuditLog({ teamId: req.teamId, actorId: req.user._id, action: 'DELETE_TACTIC', entityType: 'TACTIC', entityId: tactic._id }).save({ session });
    });
    return res.status(204).end();
  } catch (error) { return next(error); } finally { await session.endSession(); }
});
module.exports = router;
