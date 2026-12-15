// Future per-student progress feature (not implemented in MVP).
// Calls are already wired into the trainer flow, so enabling progress later
// only requires implementing this service and creating a `results` collection.

// eslint-disable-next-line no-unused-vars -- stub signature, implemented later
async function recordAttempt({ userId, textId, cpm, accuracy, typedChars, errors, duration }) {
  // no-op: individual progress storage is intentionally disabled for now
}

// eslint-disable-next-line no-unused-vars -- stub signature, implemented later
async function getHistory(userId) {
  return [];
}

module.exports = { recordAttempt, getHistory };
