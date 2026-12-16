import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useCustomerAuth } from '../context/CustomerAuthContext';

export default function ProtectedRoute({ children }) {
  const { isAuthenticated, hydrating } = useCustomerAuth();
  const location = useLocation();

  if (hydrating) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center bg-[#FDFBF7] pt-24">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-4 border-[#FF7900] border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm text-gray-600 font-medium">Verifying your session...</p>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  return children;
}
