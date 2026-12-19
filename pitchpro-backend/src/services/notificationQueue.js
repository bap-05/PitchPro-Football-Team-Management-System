const { Notification, NotificationJob } = require('../models');
const { teamRecipients } = require('./teamMembers');

async function enqueueNotification(session, { teamId, recipients, type, entityType, entityId, title, content }) {
  if (!teamId) throw new Error('Notification requires a team');
  if (!recipients.length) return;
  await new NotificationJob({ teamId, recipientIds: recipients.map((u) => u._id), type, entityType, entityId, title, content }).save({ session });
}

async function processNotificationJobs() {
  // Recover claims abandoned by a stopped worker. Upserts make replay safe.
  const expired = new Date(Date.now() - 5 * 60 * 1000);
  await NotificationJob.updateMany({ status: 'PROCESSING', updatedAt: { $lt: expired } }, { $set: { status: 'PENDING', nextAttemptAt: new Date() } });
  for (let i = 0; i < 50; i += 1) {
    const job = await NotificationJob.findOneAndUpdate(
      { status: { $in: ['PENDING', 'FAILED'] }, nextAttemptAt: { $lte: new Date() } },
      { $set: { status: 'PROCESSING' }, $inc: { attempts: 1 } },
      { sort: { createdAt: 1 }, returnDocument: 'after' }
    );
    if (!job) break;
    try {
      const recipients = await teamRecipients(job.teamId, { userId: { $in: job.recipientIds } });
      for (const { _id: recipientId } of recipients) {
        const deduplicationKey = `job:${job._id}`;
        await Notification.updateOne({ teamId: job.teamId, recipientId, deduplicationKey }, { $setOnInsert: {
          recipientId, deduplicationKey, type: job.type, entityType: job.entityType,
          entityId: job.entityId, title: job.title, content: job.content,
        } }, { upsert: true });
      }
      await NotificationJob.updateOne({ _id: job._id, status: 'PROCESSING' }, { $set: { status: 'SENT' } });
    } catch (error) {
      const delay = Math.min(60 * 60 * 1000, 5000 * 2 ** Math.min(job.attempts, 9));
      await NotificationJob.updateOne({ _id: job._id, status: 'PROCESSING' }, { $set: { status: 'FAILED', nextAttemptAt: new Date(Date.now() + delay) } });
      console.error('[Notification worker]', error.message);
    }
  }
}

function startNotificationWorker() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try { await processNotificationJobs(); } catch (error) { console.error('[Notification worker]', error.message); }
    finally { running = false; }
  };
  tick();
  const timer = setInterval(tick, 5000);
  timer.unref();
  return () => clearInterval(timer);
}
module.exports = { enqueueNotification, processNotificationJobs, startNotificationWorker };
