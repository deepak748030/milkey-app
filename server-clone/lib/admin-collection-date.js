// Collection imports can contain BSON dates or ISO date strings. Calendar
// filters use the same India offset as the app's legacy default, with an
// exclusive end so the whole final day is included.
function collectionDateFilter(startDate, endDate, field = 'date') {
    if (!['date', 'createdAt'].includes(field)) throw new Error('Invalid date field');
    const parse = value => {
        if (!value) return null;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new Error('Invalid date');
        const date = new Date(`${value}T00:00:00.000Z`);
        if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new Error('Invalid date');
        return date;
    };
    const start = parse(startDate), end = parse(endDate);
    if (start && end && start > end) throw new Error('Start date must not be after end date');
    if (!start && !end) return null;
    const offset = 330 * 60 * 1000, day = 86400000;
    const startUtc = start && new Date(start.getTime() - offset);
    const endUtc = end && new Date(end.getTime() - offset + day);
    const range = {};
    const converted = { $convert: { input: `$${field}`, to: 'date', onError: null, onNull: null } };
    const comparisons = [{ $eq: [{ $type: `$${field}` }, 'string'] }, { $ne: [converted, null] }];
    if (startUtc) { range.$gte = startUtc; comparisons.push({ $gte: [converted, startUtc] }); }
    if (endUtc) { range.$lt = endUtc; comparisons.push({ $lt: [converted, endUtc] }); }
    return { $or: [{ [field]: range }, { $expr: { $and: comparisons } }] };
}
module.exports = { collectionDateFilter };
