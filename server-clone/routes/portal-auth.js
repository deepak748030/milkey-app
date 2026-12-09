const express = require('express');
const router = express.Router();
const { sendNinzaOtp, generate6DigitOtp } = require('../lib/ninzaSms');
const phoneOtp = require('../lib/phoneOtp');
const { normalizePhone, findPortalProfiles, publicPortalIdentity, portalDairyChoices, scopePortalIdentity } = require('../lib/portalIdentity');
const { signPortalToken, signPortalSelectionToken, verifyPortalSelectionToken } = require('../lib/portalToken');
const portalAuth = require('../middleware/portal-auth');

// OTP state lives in the database (lib/phoneOtp) so a code sent by one serverless
// instance can be verified by any other instance, and a correct code is not
// destroyed by a retry. Delivery is unchanged: NinzaSMS when configured, the test
// OTP otherwise.
const OTP_PURPOSE = phoneOtp.PORTAL_PURPOSE;
const TEST_OTP = process.env.TEST_OTP || '123456';
const ALLOW_TEST_OTP = process.env.ALLOW_TEST_OTP === 'true';
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

const OTP_VERIFY_ERRORS = {
    NOT_FOUND: 'OTP expired or not found. Please request a new OTP.',
    ALREADY_USED: 'This OTP has already been used. Please request a new OTP.',
    EXPIRED: 'OTP has expired. Please request a new OTP.',
    TOO_MANY_ATTEMPTS: 'Too many invalid attempts. Please request a new OTP.',
};

router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

const hasAnyModule = (identity) =>
    identity.availableModules.collection || identity.availableModules.selling;

// POST /api/portal/auth/send-otp
router.post('/send-otp', async (req, res) => {
    try {
        const phone = normalizePhone(req.body?.phone);
        const identity = await findPortalProfiles(phone);

        // No registration flow in portal mode: the mobile must already exist in
        // a dairy owner's selling customers or collection farmers.
        if (!hasAnyModule(identity)) {
            return res.status(404).json({
                success: false,
                message: 'This mobile number is not linked to any Collection farmer or Selling customer. Please contact your dairy owner.',
                code: 'PORTAL_PROFILE_NOT_FOUND',
            });
        }

        const allowed = await phoneOtp.checkSendAllowed(phone, OTP_PURPOSE);
        if (!allowed.ok) {
            const message = allowed.code === 'COOLDOWN'
                ? `Please wait ${allowed.retryAfterSeconds} seconds before requesting another OTP.`
                : 'Too many OTP requests. Please try again later.';
            return res.status(429).json({ success: false, message, code: 'OTP_RATE_LIMIT' });
        }

        const smsConfigured = !!(process.env.NINZASMS_API_KEY && process.env.NINZASMS_SENDER_ID);
        let otp = TEST_OTP;
        let delivery = 'test';
        let devOtp = TEST_OTP;

        if (!smsConfigured && IS_PRODUCTION && !ALLOW_TEST_OTP) {
            return res.status(503).json({
                success: false,
                message: 'OTP service is not configured. Please contact support.',
                code: 'OTP_NOT_CONFIGURED',
            });
        }

        if (smsConfigured && !ALLOW_TEST_OTP) {
            const generated = generate6DigitOtp();
            const sent = await sendNinzaOtp(phone, generated);
            if (sent.ok) {
                otp = generated;
                delivery = 'sms';
                devOtp = undefined;
            } else if (!IS_PRODUCTION) {
                // Local dev / preview remains usable without paid SMS credits.
                otp = TEST_OTP;
                delivery = 'test';
                devOtp = TEST_OTP;
                console.warn('[portal-auth] NinzaSMS failed, using development OTP:', sent.error || sent.msg);
            } else {
                return res.status(502).json({
                    success: false,
                    message: sent.error || sent.msg || 'Could not send OTP. Please try again.',
                    code: 'OTP_DELIVERY_FAILED',
                });
            }
        }

        await phoneOtp.saveCode(phone, otp, delivery, OTP_PURPOSE);

        return res.json({
            success: true,
            message: delivery === 'sms'
                ? `OTP sent to +91 ${phone}.`
                : `OTP ready for +91 ${phone}.`,
            response: {
                delivery,
                ...(devOtp ? { devOtp } : {}),
                availableModules: Object.keys(identity.availableModules).filter((key) => identity.availableModules[key]),
            },
        });
    } catch (error) {
        console.error('[portal-auth] send-otp error:', error);
        return res.status(error.message?.includes('mobile') ? 400 : 500).json({
            success: false,
            message: error.message || 'Failed to send OTP.',
        });
    }
});

// POST /api/portal/auth/verify-otp
router.post('/verify-otp', async (req, res) => {
    try {
        const phone = normalizePhone(req.body?.phone);
        const otp = String(req.body?.otp || '').trim();
        if (!/^\d{6}$/.test(otp)) {
            return res.status(400).json({ success: false, message: 'Please enter a valid 6-digit OTP.' });
        }

        const result = await phoneOtp.verifyCode(phone, otp, OTP_PURPOSE);
        if (!result.ok) {
            const status = result.code === 'TOO_MANY_ATTEMPTS' ? 429 : 400;
            const message = result.code === 'INVALID'
                ? 'Invalid OTP. Please try again.'
                : (OTP_VERIFY_ERRORS[result.code] || 'OTP verification failed. Please request a new OTP.');
            return res.status(status).json({ success: false, message, code: result.code });
        }
        const identity = await findPortalProfiles(phone);
        if (!hasAnyModule(identity)) {
            return res.status(403).json({
                success: false,
                message: 'This mobile number is no longer linked to any dairy records.',
                code: 'PORTAL_PROFILE_NOT_FOUND',
            });
        }

        const choices = portalDairyChoices(identity);
        if (choices.length > 1) {
            return res.json({
                success: true,
                message: 'Select your dairy.',
                response: { selectionToken: signPortalSelectionToken(phone), dairies: choices },
            });
        }
        const scoped = choices.length === 1 && scopePortalIdentity(identity, choices[0].id);
        if (!scoped) return res.status(403).json({ success: false, code: 'PORTAL_PROFILE_NOT_FOUND', message: 'No linked dairy is available.' });
        return res.json({
            success: true,
            message: 'Login successful.',
            response: { token: signPortalToken(phone, choices[0].id), user: publicPortalIdentity(scoped) },
        });
    } catch (error) {
        console.error('[portal-auth] verify-otp error:', error);
        return res.status(error.message?.includes('mobile') ? 400 : 500).json({
            success: false,
            message: error.message || 'Failed to verify OTP.',
        });
    }
});

// The short-lived OTP-verified token permits only choosing a currently linked dairy.
router.post('/select-dairy', async (req, res) => {
    let selection;
    try {
        selection = verifyPortalSelectionToken(String(req.body?.selectionToken || ''));
    } catch {
        return res.status(401).json({ success: false, code: 'INVALID_SELECTION', message: 'Dairy selection expired. Please verify OTP again.' });
    }
    try {
        const identity = await findPortalProfiles(selection.phone);
        const owner = String(req.body?.dairyId || '');
        const scoped = scopePortalIdentity(identity, owner);
        if (!scoped) return res.status(403).json({ success: false, code: 'DAIRY_NOT_LINKED', message: 'This dairy is no longer linked to your number.' });
        return res.json({ success: true, message: 'Login successful.', response: {
            token: signPortalToken(selection.phone, owner), user: publicPortalIdentity(scoped),
        } });
    } catch (error) {
        console.error('[portal-auth] select-dairy error:', error);
        return res.status(500).json({ success: false, message: 'Could not select the dairy. Please try again.' });
    }
});

// GET /api/portal/auth/session
router.get('/session', portalAuth, async (req, res) => {
    try {
        const identity = req.portalIdentity;
        if (!hasAnyModule(identity)) {
            return res.status(403).json({
                success: false,
                message: 'This mobile number is no longer linked to any dairy records.',
                code: 'PORTAL_PROFILE_NOT_FOUND',
            });
        }
        return res.json({
            success: true,
            response: { user: publicPortalIdentity(identity) },
        });
    } catch (error) {
        console.error('[portal-auth] session error:', error);
        return res.status(500).json({ success: false, message: 'Failed to load portal session.' });
    }
});

// POST /api/portal/auth/logout
router.post('/logout', (req, res) => {
    // Portal JWTs are stateless; the app clears its local session.
    return res.json({ success: true, message: 'Logged out.', response: { loggedOut: true } });
});

module.exports = router;
