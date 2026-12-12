import React from 'react';
import { Navigate } from 'react-router-dom';
import { getToken, isTokenExpired, removeToken } from '../utils/authUtils';

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const token = getToken();
  if (!token || isTokenExpired(token)) {
    // An expired token would make saving files and the AI assistant fail, so log in again.
    if (token) {
      removeToken();
      localStorage.removeItem("username");
    }
    return <Navigate to="/login" replace />;
  }
  return <>{children}</>;
};

export default ProtectedRoute;
