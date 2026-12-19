const mongoose = require('mongoose');

const teamSchema = new mongoose.Schema(
  {
    deletedAt: { type: Date, default: null },
    tenantSchemaVersion: { type: Number, default: 0 },
    name: {
      type: String,
      required: [true, 'Team name is required'],
      trim: true,
    },
    logoUrl: {
      type: String,
      default: null,
    },
    logoPublicId: {
      type: String,
      default: null,
    },
    timezone: {
      type: String,
      default: 'Asia/Ho_Chi_Minh',
      trim: true,
    },
    defaultVenue: {
      type: String,
      default: null,
      trim: true,
    },
    configRevision: { type: Number, default: 0, min: 0 },
  },
  {
    timestamps: true,
    versionKey: 'version',
  }
);

const Team = mongoose.model('Team', teamSchema);
module.exports = Team;

