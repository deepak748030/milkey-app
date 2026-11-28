const mongoose = require('mongoose');

// Unique _id serializes owner/code claims even when autoIndex is disabled.
const schema = new mongoose.Schema({
    _id: { type: String, required: true },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'PurchaseFarmer', required: true },
}, { versionKey: false, timestamps: true });
module.exports = mongoose.model('CollectionCodeReservation', schema);
