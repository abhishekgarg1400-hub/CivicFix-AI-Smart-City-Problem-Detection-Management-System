import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context";
import type { UserRole } from "../types";

export function roleHomePath(role: UserRole): string {
  if (role === "admin") return "/admin";
  if (role === "field_worker") return "/worker";
  return "/dashboard";
}

export function ProtectedRoute({
  children,
  allowedRoles,
}: {
  children: ReactNode;
  allowedRoles?: UserRole[];
}) {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-300 flex items-center justify-center">
        Loading session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={roleHomePath(user.role)} replace />;
  }

  return <>{children}</>;
}

