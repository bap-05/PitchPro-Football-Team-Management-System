const express = require('express');
const mongoose = require('mongoose');
const { Notification, TrainingSession, Match, Season } = require('../models');
const { authenticate, requireReadyUser } = require('../middleware/auth');
const router = express.Router();
router.use(authenticate, requireReadyUser);

router.get('/', async (req, res, next) => {
  try {
    // Include existing unfinished results as well as new ones, without creating
    // duplicates or marking a previously read reminder unread on each poll.
    if (['ADMIN', 'MANAGER'].includes(req.user.role) && !req.query.before) {
      const drafts = await Match.find({ teamId: req.teamId, status: 'COMPLETED', resultState: 'DRAFT' }).select('_id opponent').lean();
      if (drafts.length) await Notification.bulkWrite(drafts.map((match) => ({
        updateOne: {
          filter: { teamId: req.teamId, recipientId: req.user._id, deduplicationKey: `result-draft:${match._id}` },
          update: { $setOnInsert: { type: 'MATCH_RESULT_DRAFT', entityType: 'MATCH', entityId: match._id, title: `Kết quả trận gặp ${match.opponent} cần xác nhận`, content: 'Trận đã kết thúc nhưng kết quả chưa được xác nhận nên chưa được tính vào thống kê.', readAt: null } },
          upsert: true,
        },
      })));
    }
    const query = { teamId: req.teamId, recipientId: req.user._id };
    if (req.query.before) {
      if (!mongoose.isValidObjectId(req.query.before)) return res.status(400).json({ error: { code: 'INVALID_CURSOR', message: 'Trang thông báo không hợp lệ.' } });
      const anchor = await Notification.findOne({ _id: req.query.before, teamId: req.teamId, recipientId: req.user._id }).select('createdAt').lean();
      if (!anchor) return res.status(404).json({ error: { code: 'INVALID_CURSOR', message: 'Không tìm thấy trang thông báo.' } });
      query.$or = [{ createdAt: { $lt: anchor.createdAt } }, { createdAt: anchor.createdAt, _id: { $lt: anchor._id } }];
    }
    const [items, unreadCount] = await Promise.all([Notification.find(query).sort({ createdAt: -1, _id: -1 }).limit(51).lean(), Notification.countDocuments({ teamId: req.teamId, recipientId: req.user._id, readAt: null })]);
    const notifications = items.slice(0, 50);
    res.json({ notifications, unreadCount, nextCursor: items.length > 50 ? String(notifications[notifications.length - 1]._id) : null });
  } catch (error) { next(error); }
});
router.get('/:id/training', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy thông báo.' } });
    const notice = await Notification.findOne({ _id: req.params.id, teamId: req.teamId, recipientId: req.user._id, entityType: 'TRAINING', type: { $in: ['TRAINING_UPDATED', 'TRAINING_CANCELLED'] } }).lean();
    if (!notice) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy thông báo.' } });
    const training = await TrainingSession.findById(notice.entityId).select('title startsAt endsAt venue status seasonId').lean();
    if (!training || !await Season.exists({ _id: training.seasonId, teamId: req.teamId })) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy buổi tập.' } });
    return res.json({ training });
  } catch (error) { return next(error); }
});
router.patch('/read-all', async (req, res, next) => {
  try {
    const result = await Notification.updateMany({ teamId: req.teamId, recipientId: req.user._id, readAt: null }, { $set: { readAt: new Date() } });
    res.json({ updated: result.modifiedCount });
  } catch (error) { next(error); }
});
router.patch('/:id/read', async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy thông báo.' } });
    const notification = await Notification.findOneAndUpdate({ _id: req.params.id, teamId: req.teamId, recipientId: req.user._id, readAt: null }, { $set: { readAt: new Date() } }, { returnDocument: 'after' }).lean();
    if (notification) return res.json({ notification });
    const existing = await Notification.findOne({ _id: req.params.id, teamId: req.teamId, recipientId: req.user._id }).lean();
    if (!existing) return res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Không tìm thấy thông báo.' } });
    return res.json({ notification: existing });
  } catch (error) { return next(error); }
});
module.exports = router;
