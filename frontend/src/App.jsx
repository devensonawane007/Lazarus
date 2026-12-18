import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";

import LandingPage from "./pages/LandingPage";
import Login from "./pages/Login";
import ProtectedRoute from "./components/ProtectedRoute";

// Route-level code splitting for fast initial mobile & desktop loads
const CreatorStudio = lazy(() => import("./pages/CreatorStudio"));
const BrandStudio = lazy(() => import("./pages/BrandStudio"));
const AdminStudio = lazy(() => import("./pages/AdminStudio"));
const CollaborationWorkspace = lazy(() => import("./pages/CollaborationWorkspace"));
const PublicMediaKit = lazy(() => import("./pages/PublicMediaKit"));

function RouteFallback() {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "var(--bg-canvas, #f8fafc)",
        color: "var(--text-secondary, #475569)",
        fontSize: "14px",
        fontWeight: 500
      }}
    >
      Loading workspace...
    </div>
  );
}

function App() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <Routes>
        {/* =====================
            Public Marketing & Auth Routes
        ====================== */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<Login />} />
        <Route path="/media-kit/:id" element={<PublicMediaKit />} />

        {/* =====================
            Creator Studio
        ====================== */}
        <Route
          path="/creator"
          element={
            <ProtectedRoute role="CREATOR">
              <CreatorStudio />
            </ProtectedRoute>
          }
        />

        {/* =====================
            Brand Studio
        ====================== */}
        <Route
          path="/brand"
          element={
            <ProtectedRoute role="BRAND">
              <BrandStudio />
            </ProtectedRoute>
          }
        />

        {/* =====================
            Admin Console
        ====================== */}
        <Route
          path="/admin"
          element={
            <ProtectedRoute role="ADMIN">
              <AdminStudio />
            </ProtectedRoute>
          }
        />

        {/* =====================
            Collaboration Deal Room
        ====================== */}
        <Route
          path="/collaborations/:id"
          element={
            <ProtectedRoute>
              <CollaborationWorkspace />
            </ProtectedRoute>
          }
        />

        {/* =====================
            Legacy Route Compatibility Redirects
        ====================== */}
        <Route path="/home" element={<Navigate to="/creator" replace />} />
        <Route path="/creator-profile" element={<Navigate to="/creator" replace />} />
        <Route path="/brand/campaign" element={<Navigate to="/brand" replace />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default App;
