import mongoose, { Document, Schema } from 'mongoose';

interface IUser extends Document {
    username: string;
    email?: string;
    password?: string;
    googleId?: string;
    files: Map<string, { name: string; content: string }>;
}

const FileSchema = new Schema({
    name: { type: String },
    content: { type: String },
});

const UserSchema = new mongoose.Schema<IUser>({
    username: { type: String, required: true, unique: true },
    email: String,
    password: {
        type: String,
        required: function (this: IUser) {
            return !this.googleId;
        },
    },
    googleId: String,
    files: {
        type: Map,
        of: FileSchema,
        default: {},
    },
});

export default mongoose.model<IUser>('User', UserSchema);
