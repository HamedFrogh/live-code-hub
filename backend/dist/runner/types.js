"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RunnerError = void 0;
// Thrown for problems the user should see as they are, with an HTTP status.
class RunnerError extends Error {
    constructor(message, status = 502) {
        super(message);
        this.status = status;
    }
}
exports.RunnerError = RunnerError;
