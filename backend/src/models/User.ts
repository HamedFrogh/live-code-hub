import mongoose from 'mongoose';

const UserSchema = new mongoose.Schema({
    username: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    files: {
        type: Map,
        of: new mongoose.Schema({
            name: {type: String},
            content: {type: String},
        }),
        default: {},
    },
});

export default mongoose.model('User', UserSchema);
