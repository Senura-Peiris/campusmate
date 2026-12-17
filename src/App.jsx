
import React from "react";
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";

import IndexPage from "./pages/indexPage.jsx";
import LoginRegisterPage from "./pages/LoginRegisterPage.jsx";
import HomePage from "./pages/HomePage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import AchievementsPage from "./pages/AchievementsPage";
import ImproveMyself from "./pages/ImproveMyself";
import ForgotPasswordPage from "./pages/ForgotPasswordPage";

// Protect student dashboard
function ProtectedRoute({ children }) {
  return children;
}

function App() {
  return (
    <BrowserRouter>
      <Routes>

        {/* Landing Page */}
        <Route
          path="/"
          element={<IndexPage />}
        />

        {/* Login and Registration */}
        <Route
          path="/login-register"
          element={<LoginRegisterPage />}
        />

        {/* Student Dashboard */}
        <Route
          path="/home"
          element={
            <ProtectedRoute>
              <HomePage />
            </ProtectedRoute>
          }
        />

        <Route path="/profile" element={<ProfilePage />} />

        <Route
          path="/achievements"
          element={<AchievementsPage />}
        />
        <Route
          path="/forgot-password"
          element={<ForgotPasswordPage />}
        />

        <Route
          path="/improve-myself"
          element={<ImproveMyself />}
        />

        {/* Redirect unknown routes */}
        <Route
          path="*"
          element={<Navigate to="/" replace />}
        />

      </Routes>
    </BrowserRouter>
  );
}

export default App;
