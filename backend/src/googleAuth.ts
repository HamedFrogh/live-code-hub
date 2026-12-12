import { Profile } from "passport-google-oauth20";
import UserModel from "./models/User";

// The small part of the User model this file needs, so tests can pass a fake.
export interface GoogleUserStore {
    findOne(filter: Record<string, unknown>): PromiseLike<any> | any;
    create(doc: Record<string, unknown>): PromiseLike<any> | any;
}

export type GoogleAuthResult =
    | { user: any }
    | { error: "email_in_use" | "google_failed" };

const isDuplicateKeyError = (err: unknown) =>
    typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;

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
export async function findOrCreateGoogleUser(
    profile: Profile,
    store: GoogleUserStore = UserModel
): Promise<GoogleAuthResult> {
    if (!profile?.id) {
        return { error: "google_failed" };
    }

    const existing = await store.findOne({ googleId: profile.id });
    if (existing) {
        return { user: existing };
    }

    const email = profile.emails?.[0]?.value?.trim().toLowerCase() || undefined;
    let username = email || `google-${profile.id}`;

    const taken = await store.findOne({ username });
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
        const user = await store.create({
            username,
            email,
            googleId: profile.id,
            files: new Map(),
        });
        return { user };
    } catch (err) {
        if (isDuplicateKeyError(err)) {
            // Two sign-ins raced each other; use the account the other one made.
            const user = await store.findOne({ googleId: profile.id });
            if (user) {
                return { user };
            }
        }
        throw err;
    }
}
