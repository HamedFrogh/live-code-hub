import passport from "passport";
import { Strategy as GoogleStrategy, Profile, VerifyCallback } from "passport-google-oauth20";
import { findOrCreateGoogleUser } from "./googleAuth";

// Both Google buttons (sign in and sign up) do the same thing: sign in an
// existing Google user, or create the account first and then sign them in.
const verifyGoogleUser = async (
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback
) => {
    try {
        const result = await findOrCreateGoogleUser(profile);
        if ("error" in result) {
            return done(null, false, { message: result.error });
        }
        return done(null, result.user);
    } catch (err) {
        return done(err as Error, undefined);
    }
};

// Two strategies only because each button has its own callback URL
// registered with Google. They share the same logic.
passport.use(
    "google-signup",
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            callbackURL: process.env.GOOGLE_SIGNUP_CALLBACK_URL!,
        },
        verifyGoogleUser
    )
);

passport.use(
    "google-login",
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            callbackURL: process.env.GOOGLE_LOGIN_CALLBACK_URL!,
        },
        verifyGoogleUser
    )
);
