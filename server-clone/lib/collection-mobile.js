const mongoose = require('mongoose');
const Farmer = require('../models/Farmer');
const PurchaseFarmer = require('../models/PurchaseFarmer');
const Reservation = require('../models/CollectionMobileReservation');
const { normalizeSellingMobile, sellingMobilePattern } = require('./selling-mobile');

const key = (owner, mobile) => `${String(owner)}:${mobile}`;
const conflict = () => Object.assign(new Error('This mobile number is already registered to another farmer in this dairy.'), { status: 409, code: 'COLLECTION_MOBILE_EXISTS' });
const invalid = () => Object.assign(new Error('Please enter a valid mobile number.'), { status: 400, code: 'INVALID_COLLECTION_MOBILE' });
const escapeRegExp = value => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let collectionReady;
async function inCollectionTransaction(work) {
    if (!collectionReady) {
        collectionReady = Reservation.createCollection().catch(error => {
            if (error.code !== 48 && error.codeName !== 'NamespaceExists') {
                collectionReady = null;
                throw error;
            }
        });
    }
    await collectionReady;
    const session = await mongoose.startSession();
    try {
        let result;
        await session.withTransaction(async () => { result = await work(session); });
        return result;
    } finally {
        await session.endSession();
    }
}

// Called in the same transaction as the farmer write. Blank numbers remain
// optional. Unchanged old numbers (including historical duplicates) can still
// be edited without silently modifying existing records.
async function changeMobile({ owner, farmerId, code, previous, next, session, isNew = false }) {
    const text = next == null ? '' : String(next).trim();
    const oldText = previous == null ? '' : String(previous).trim();
    const oldNumber = normalizeSellingMobile(oldText);
    const newNumber = normalizeSellingMobile(text);
    if (!isNew && (text === oldText || (oldNumber && newNumber && oldNumber === newNumber))) return;
    if (text && !newNumber) throw invalid();

    if (newNumber) {
        const pattern = sellingMobilePattern(newNumber);
        // A hard-deleted farmer or an out-of-band edit can leave a reservation.
        // Reclaim only after verifying the stored farmer no longer owns it;
        // delete and replacement are part of this same transaction.
        const reservation = await Reservation.findOne({ _id: key(owner, newNumber), owner }).session(session).lean();
        if (reservation) {
            const holder = await Farmer.findOne({ _id: reservation.farmer, owner, mobile: pattern }).session(session).lean();
            if (holder) throw conflict();
            await Reservation.deleteOne({ _id: key(owner, newNumber), owner, farmer: reservation.farmer }, { session });
        }
        try {
            await Reservation.create([{ _id: key(owner, newNumber), owner, farmer: farmerId }], { session });
        } catch (error) {
            if (error.code === 11000) throw conflict();
            throw error;
        }
        const legacyCode = new RegExp(`^\\s*${escapeRegExp(String(code || '').trim())}\\s*$`, 'i');
        // PurchaseFarmer contains old split-model data; same owner+code is the
        // companion of this Farmer, not a second customer. Search inactive too.
        const duplicate = await Farmer.findOne({ owner, _id: { $ne: farmerId }, mobile: pattern }).session(session).lean();
        const legacyDuplicate = await PurchaseFarmer.findOne({ owner, code: { $not: legacyCode }, mobile: pattern }).session(session).lean();
        if (duplicate || legacyDuplicate) throw conflict();
    }
    if (oldNumber) {
        await Reservation.deleteOne({ _id: key(owner, oldNumber), owner, farmer: farmerId }, { session });
    }
}

// Serialize code claims using the reservation collection's built-in unique _id,
// including deployments where Mongoose autoIndex is disabled. Inactive farmers
// retain their code. Only a verified orphan reservation can be reclaimed.
const codeKey = (owner, code) => `code:${String(owner)}:${String(code).trim().toUpperCase()}`;
const codeConflict = () => Object.assign(new Error('Farmer code already exists. Restore the inactive farmer instead of creating another.'), { status: 409, code: 'FARMER_CODE_EXISTS' });
async function claimCode({ owner, farmerId, code, session }) {
    const normalized = String(code || '').trim().toUpperCase();
    if (!normalized) throw Object.assign(new Error('Code is required'), { status: 400 });
    const pattern = new RegExp(`^\\s*${escapeRegExp(normalized)}\\s*$`, 'i');
    const id = codeKey(owner, normalized);
    const reserved = await Reservation.findOne({ _id: id, owner }).session(session).lean();
    if (reserved) {
        const holder = await Farmer.findOne({ _id: reserved.farmer, owner, code: pattern }).session(session).lean();
        if (holder) throw codeConflict();
        await Reservation.deleteOne({ _id: id, owner, farmer: reserved.farmer }, { session });
    }
    try { await Reservation.create([{ _id: id, owner, farmer: farmerId }], { session }); }
    catch (error) { if (error.code === 11000) throw codeConflict(); throw error; }
    if (await Farmer.findOne({ owner, code: pattern, _id: { $ne: farmerId } }).session(session).lean()) throw codeConflict();
}
async function changeCode({ owner, farmerId, previous, next, session }) {
    const oldCode = String(previous || '').trim().toUpperCase();
    const newCode = String(next || '').trim().toUpperCase();
    if (oldCode === newCode) return;
    await claimCode({ owner, farmerId, code: newCode, session });
    if (oldCode) await Reservation.deleteOne({ _id: codeKey(owner, oldCode), owner, farmer: farmerId }, { session });
}

module.exports = { inCollectionTransaction, changeMobile, claimCode, changeCode };
