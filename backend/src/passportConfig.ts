import passport from "passport";
import { Strategy as GoogleStrategy, Profile } from "passport-google-oauth20";
import UserModel from "./models/User";

// Use the Google OAuth 2.0 strategy
passport.use(
    new GoogleStrategy(
        {
            clientID: process.env.GOOGLE_CLIENT_ID!,
            clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
            callbackURL: "/auth/google/callback",
        },
        async (accessToken, refreshToken, profile: Profile, done) => {
            try {
                let user = await UserModel.findOne({ googleId: profile.id });

                if (!user) {
                    // Initialize new Google user with an empty file map
                    user = new UserModel({
                        username: profile.displayName,
                        googleId: profile.id,
                        email: profile.emails?.[0]?.value || undefined,
                        files: new Map(), // ✅ important for file-saving logic
                    });
                    await user.save();
                }

                done(null, user);
            } catch (err) {
                done(err as Error, undefined);
            }
        }
    )
);
