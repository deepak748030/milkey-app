const { verifyPortalToken } = require('../lib/portalToken');
const { findPortalProfiles, portalDairyChoices, scopePortalIdentity } = require('../lib/portalIdentity');

/** Portal tokens are separate from owner tokens; every request rechecks linkage. */
module.exports = async function portalAuth(req, res, next) {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
        return res.status(401).json({ success: false, message: 'Portal session required.', code: 'PORTAL_SESSION_REQUIRED' });
    }
    let payload;
    try {
        payload = verifyPortalToken(header.slice(7).trim());
    } catch {
        return res.status(401).json({ success: false, message: 'Invalid or expired portal session. Please login again.', code: 'INVALID_PORTAL_SESSION' });
    }
    try {
        const identity = await findPortalProfiles(payload.phone);
        const choices = portalDairyChoices(identity);
        // Older tokens had no dairy selection. Continue only if unambiguous;
        // multi-dairy users must verify OTP again to select a dairy.
        const owner = payload.owner || (choices.length === 1 ? choices[0].id : '');
        const scoped = scopePortalIdentity(identity, owner);
        if (!scoped) {
            return res.status(401).json({ success: false, message: 'Please login again and select your dairy.', code: 'INVALID_PORTAL_SESSION' });
        }
        req.portalPhone = payload.phone;
        req.portalTokenPayload = payload;
        req.portalIdentity = scoped;
        return next();
    } catch (error) {
        console.error('[portal-auth] identity lookup error:', error);
        return res.status(500).json({ success: false, message: 'Could not verify your dairy access. Please try again.' });
    }
};
