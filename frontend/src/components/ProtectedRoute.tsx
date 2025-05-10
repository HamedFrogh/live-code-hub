import React from 'react';
import { Navigate } from 'react-router-dom';
import { getToken } from '../utils/authUtils';

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const token = getToken();
  return token ? <>{children}</> : <Navigate to="/login" />;
};

export default ProtectedRoute;
