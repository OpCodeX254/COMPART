import { ReactNode, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { apiBaseUrl, authHeaders, decodeToken, getAccessToken, isTokenExpired } from "../../utils/authUtil";

/** Renders children only for a logged-in admin with a valid token. */
function ProtectedRoute({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<"checking" | "valid" | "invalid">("checking");

  useEffect(() => {
    const token = getAccessToken();
    const decoded = decodeToken(token);
    if (!token || !decoded || isTokenExpired(decoded.exp)) {
      localStorage.removeItem("accessToken");
      setStatus("invalid");
      return;
    }
    let active = true;
    fetch(`${apiBaseUrl}/users/me`, { headers: authHeaders() })
      .then((response) => {
        if (!active) return;
        if (response.ok) setStatus("valid");
        else {
          localStorage.removeItem("accessToken");
          setStatus("invalid");
        }
      })
      .catch(() => active && setStatus("invalid"));
    return () => {
      active = false;
    };
  }, []);

  if (status === "checking") {
    return <div className="text-center mt-8 text-gray-500">Checking your session...</div>;
  }
  return status === "valid" ? <>{children}</> : <Navigate to="/login" replace />;
}

export default ProtectedRoute;
