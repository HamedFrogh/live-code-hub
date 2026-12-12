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
const passport_1 = __importDefault(require("passport"));
const passport_google_oauth20_1 = require("passport-google-oauth20");
const googleAuth_1 = require("./googleAuth");
// Both Google buttons (sign in and sign up) do the same thing: sign in an
// existing Google user, or create the account first and then sign them in.
const verifyGoogleUser = (_accessToken, _refreshToken, profile, done) => __awaiter(void 0, void 0, void 0, function* () {
    try {
        const result = yield (0, googleAuth_1.findOrCreateGoogleUser)(profile);
        if ("error" in result) {
            return done(null, false, { message: result.error });
        }
        return done(null, result.user);
    }
    catch (err) {
        return done(err, undefined);
    }
});
// Two strategies only because each button has its own callback URL
// registered with Google. They share the same logic.
passport_1.default.use("google-signup", new passport_google_oauth20_1.Strategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_SIGNUP_CALLBACK_URL,
}, verifyGoogleUser));
passport_1.default.use("google-login", new passport_google_oauth20_1.Strategy({
    clientID: process.env.GOOGLE_CLIENT_ID,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    callbackURL: process.env.GOOGLE_LOGIN_CALLBACK_URL,
}, verifyGoogleUser));
