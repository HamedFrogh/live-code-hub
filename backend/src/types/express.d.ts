import { JwtPayload } from 'jsonwebtoken'; // Adjust the path to your user type

declare global {
    namespace Express {
        interface Request {
            user?: JwtPayload; // Define the `user` property
        }
    }
}
