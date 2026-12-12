"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.findOrCreateGoogleUser = findOrCreateGoogleUser;
const User_1 = __importDefault(require("./models/User"));
const isDuplicateKeyError = (err) => typeof err === "object" && err !== null && err.code === 11000;
/**
 * Used by both "Sign in with Google" and "Sign up with Google".
 *
 * - A Google account we have seen before is signed in.
 * - A new Google account gets a new user and is signed in straight away.
 * - If the email is already the username of an account made with a password,
 *   we do NOT attach Google to it. Anyone can register any email as a username
 *   without proving they own it, so linking automatically could hand that
 *   account to the wrong person. The user is asked to sign in with their password.
 */
function findOrCreateGoogleUser(profile_1) {
    return __awaiter(this, arguments, void 0, function* (profile, store = User_1.default) {
        var _a, _b, _c;
        if (!(profile === null || profile === void 0 ? void 0 : profile.id)) {
            return { error: "google_failed" };
        }
        const existing = yield store.findOne({ googleId: profile.id });
        if (existing) {
            return { user: existing };
        }
        const email = ((_c = (_b = (_a = profile.emails) === null || _a === void 0 ? void 0 : _a[0]) === null || _b === void 0 ? void 0 : _b.value) === null || _c === void 0 ? void 0 : _c.trim().toLowerCase()) || undefined;
        let username = email || `google-${profile.id}`;
        const taken = yield store.findOne({ username });
        if (taken) {
            if (!taken.googleId) {
                // A username/password account already uses this email.
                return { error: "email_in_use" };
            }
            // Another Google account already uses this email as its username
            // (for example the email moved between Google accounts). Keep both
            // accounts apart by giving the new one a unique username.
            username = `${username}-${profile.id.slice(-6)}`;
        }
        try {
            const user = yield store.create({
                username,
                email,
                googleId: profile.id,
                files: new Map(),
            });
            return { user };
        }
        catch (err) {
            if (isDuplicateKeyError(err)) {
                // Two sign-ins raced each other; use the account the other one made.
                const user = yield store.findOne({ googleId: profile.id });
                if (user) {
                    return { user };
                }
            }
            throw err;
        }
    });
}
