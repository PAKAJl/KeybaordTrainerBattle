const mongoose = require('mongoose');

// Snapshot of a finished boss-battle session.
const roundSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    startedAt: { type: Date, required: true },
    finishedAt: { type: Date, default: Date.now },
    totalChars: { type: Number, default: 0 },
    totalDamage: { type: Number, default: 0 },
    participantsCount: { type: Number, default: 0 },
    avgCpm: { type: Number, default: 0 },
    avgAccuracy: { type: Number, default: 0 },
    boss: {
      name: { type: String, default: '' },
      image: { type: String, default: '' },
      maxHp: { type: Number, default: 0 },
      hp: { type: Number, default: 0 },
      regen: { type: Number, default: 0 },
      defeated: { type: Boolean, default: false }
    },
    participants: [
      {
        alias: { type: String, required: true },
        userId: { type: String, required: true },
        chars: { type: Number, default: 0 },
        damage: { type: Number, default: 0 },
        cpm: { type: Number, default: 0 },
        accuracy: { type: Number, default: 0 },
        crits: { type: Number, default: 0 },
        share: { type: Number, default: 0 }
      }
    ]
  },
  { versionKey: false }
);

roundSchema.index({ finishedAt: -1 });

module.exports = mongoose.model('Round', roundSchema);
