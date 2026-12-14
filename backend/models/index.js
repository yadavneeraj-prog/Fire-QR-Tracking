const mongoose = require('mongoose');
const { Schema } = mongoose;

const UserSchema = new Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  plant: { type: String, required: true },
  passwordHash: { type: String, required: true },
  failedAttempts: { type: Number, default: 0 },
  resetTokenHash: String,
  resetExpires: Date,
}, { timestamps: true });

const PersonSchema = new Schema({ name: { type: String, default: '' }, email: { type: String, default: '' } }, { _id: false });

const PlantSchema = new Schema({
  name: { type: String, required: true, unique: true },
  shops: [String],
  types: [String],
  caps: [String],
  locations: [{ _id: false, shop: String, name: String }],
  cleanedV2: { type: Boolean, default: false },              // starter lists removed once (v2)
  settings: {
    yellowAfter: { type: Number, default: 5 },   // green up to this day
    redAt: { type: Number, default: 10 },        // red + mail from this day
    plantHead: { type: PersonSchema, default: () => ({}) },
    ehs: { type: PersonSchema, default: () => ({}) },
    pinHash: { type: String, default: '' },      // password for the recipients panel
    typeIntervals: [{ _id: false, type: String, refill: String, hpt: String }], // default refill / HPT interval per type
  },
}, { timestamps: true });

// One cylinder = one QR. The QR travels with the cylinder; its location can change (spare interchange).
const EquipmentSchema = new Schema({
  eqId: { type: String, required: true, unique: true },      // e.g. AMB/U1/ABC/10/002
  plant: { type: String, required: true, index: true },
  type: { type: String, required: true },
  cap: { type: String, default: '' },
  shop: { type: String, required: true },
  location: { type: String, required: true },
  alloc: { type: String, enum: ['use', 'spare', 'refill'], default: 'use' },
  vacant: { type: Boolean, default: false },                 // sent for refill without a spare
  origShop: String,
  origLocation: String,
  resetAt: Date,                                             // timer restart (back from refill)
  refillDone: { type: String, default: '' },                 // YYYY-MM-DD
  refillInt: { type: String, default: '' },                  // 10d 15d 1m 3m 6m 1y 3y 5y custom
  refillCustom: { type: String, default: '' },
  hptDone: { type: String, default: '' },
  hptInt: { type: String, default: '' },
  hptCustom: { type: String, default: '' },
  prints: { type: Number, default: 1 },
  imported: { type: Boolean, default: false },
  createdBy: String,
}, { timestamps: true });                                    // createdAt = QR generated = timer start

const InspectionSchema = new Schema({
  eqId: { type: String, required: true, index: true },
  plant: { type: String, required: true, index: true },
  result: { type: String, enum: ['OK', 'NG'], required: true },
  remark: { type: String, default: '' },
  photo: { type: String, default: '' },                      // time-stamped JPEG data URL
  photoAt: Date,
  checkedBy: String,
  checkedAt: { type: Date, default: Date.now, index: true }, // = scan end
  startedAt: Date,                                           // scan start (details opened)
  durationSec: Number,                                       // time at the station
  gapDays: Number,
  first: Boolean,
  imported: { type: Boolean, default: false },
  snapshot: { type: { type: String }, cap: String, shop: String, location: String },
});

const MoveSchema = new Schema({
  plant: { type: String, index: true },
  action: String,             // 'Swap' | 'Sent for refill' | 'Back from refill'
  installed: String,          // cylinder put at the place
  removed: String,            // cylinder taken out
  place: String,              // shop · location
  movedTo: String,
  reason: String,
  by: String,
  at: { type: Date, default: Date.now },
});

const QrLogSchema = new Schema({
  eqId: String,
  plant: { type: String, index: true },
  action: { type: String, enum: ['Printed', 'Reprinted', 'Deleted'] },
  reason: String,
  by: String,
  at: { type: Date, default: Date.now },
});

const MailLogSchema = new Schema({
  plant: { type: String, index: true },
  type: String,
  key: String,
  items: [String],                                          // per-item alert keys already mailed
  to: [String],
  subject: String,
  body: String,
  status: { type: String, default: 'sent' },
  error: String,
  at: { type: Date, default: Date.now },
});
MailLogSchema.index({ plant: 1, key: 1 });
MailLogSchema.index({ plant: 1, items: 1 });

module.exports = {
  User: mongoose.model('User', UserSchema),
  Plant: mongoose.model('Plant', PlantSchema),
  Equipment: mongoose.model('Equipment', EquipmentSchema),
  Inspection: mongoose.model('Inspection', InspectionSchema),
  Move: mongoose.model('Move', MoveSchema),
  QrLog: mongoose.model('QrLog', QrLogSchema),
  MailLog: mongoose.model('MailLog', MailLogSchema),
};
