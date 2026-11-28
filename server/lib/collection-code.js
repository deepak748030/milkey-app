const mongoose = require('mongoose');
const PurchaseFarmer = require('../models/PurchaseFarmer');
const Reservation = require('../models/CollectionCodeReservation');

const conflict = () => Object.assign(new Error('Farmer code already exists. Restore the inactive farmer instead of creating another.'), { status: 409 });
const escape = text => String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let ready;
async function inCodeTransaction(work) {
    if (!ready) ready = Reservation.createCollection().catch(error => {
        if (error.code !== 48 && error.codeName !== 'NamespaceExists') { ready = null; throw error; }
    });
    await ready;
    const session = await mongoose.startSession();
    try { let result; await session.withTransaction(async () => { result = await work(session); }); return result; }
    finally { await session.endSession(); }
}
async function claimCode(owner, farmerId, code, session) {
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) throw Object.assign(new Error('Code is required'), { status: 400 });
    const pattern = new RegExp(`^\\s*${escape(normalized)}\\s*$`, 'i');
    const _id = `${String(owner)}:${normalized}`;
    const reservation = await Reservation.findOne({ _id, owner }).session(session).lean();
    if (reservation) {
        const holder = await PurchaseFarmer.findOne({ _id: reservation.farmer, owner, code: pattern }).session(session).lean();
        if (holder) throw conflict();
        await Reservation.deleteOne({ _id, owner, farmer: reservation.farmer }, { session });
    }
    try { await Reservation.create([{ _id, owner, farmer: farmerId }], { session }); }
    catch (error) { if (error.code === 11000) throw conflict(); throw error; }
    if (await PurchaseFarmer.findOne({ owner, code: pattern, _id: { $ne: farmerId } }).session(session).lean()) throw conflict();
}
module.exports = { inCodeTransaction, claimCode };
