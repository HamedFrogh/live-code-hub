import passport from "passport";
import { Strategy as GoogleStrategy, Profile } from "passport-google-oauth20";
import UserModel from "./models/User";

// Use the Google OAuth 2.0 strategy
passport.use(
    "google-signup",
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            callbackURL: process.env.GOOGLE_SIGNUP_CALLBACK_URL!,
        },
        async (accessToken, refreshToken, profile: Profile, done) => {
            try {
                const existingUser = await UserModel.findOne({ googleId: profile.id });

                if (existingUser) {
                    return done(null, false, { message: "already_registered" });

                }
                const newUser = new UserModel({
                    username: profile.emails?.[0]?.value,
                    email: profile.emails?.[0]?.value,
                    googleId: profile.id,
                    files: new Map(),
                });


                await newUser.save();
                done(null, newUser);

            } catch (err) {
                done(err as Error, undefined);
            }
        }
    )
);

// Google Login Strategy
passport.use(
    "google-login",
    new GoogleStrategy({
            clientID: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            callbackURL: process.env.GOOGLE_LOGIN_CALLBACK_URL!,
        },
        async (accessToken, refreshToken, profile: Profile, done) => {
            try {
                const user = await UserModel.findOne({ googleId: profile.id });

                if (!user) {
                    return done(null, false, { message: "not_registered" });
                }

                done(null, user);
            } catch (error) {
                done(error as Error, undefined);
            }
        })
);
