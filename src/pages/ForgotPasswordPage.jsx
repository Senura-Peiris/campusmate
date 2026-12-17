
import React, { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { auth } from "../firebase";

import {
  sendPasswordResetEmail,
  verifyPasswordResetCode,
  confirmPasswordReset,
} from "firebase/auth";

import "../styles/ForgotPasswordPage.css";

function ForgotPasswordPage() {
  const navigate = useNavigate();

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("campusmate-theme") || "light";
  });

  const [email, setEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [isSubmitting, setIsSubmitting] = useState(false);

  const [pageMode, setPageMode] = useState("loading");

  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("");

  const [resetCode, setResetCode] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState("");

  // =====================================================
  // THEME MANAGEMENT
  // =====================================================

  const toggleTheme = () => {
    setTheme((currentTheme) => {
      const newTheme =
        currentTheme === "light" ? "dark" : "light";

      localStorage.setItem("campusmate-theme", newTheme);

      return newTheme;
    });
  };

  // =====================================================
  // CHECK FIREBASE PASSWORD RESET LINK
  // =====================================================

  useEffect(() => {
    const checkResetLink = async () => {
      const params = new URLSearchParams(window.location.search);

      const mode = params.get("mode");
      const oobCode = params.get("oobCode");

      if (mode === "resetPassword" && oobCode) {
        setPageMode("loading");

        try {
          // Verify the reset code with Firebase.
          const userEmail = await verifyPasswordResetCode(
            auth,
            oobCode
          );

          setResetCode(oobCode);
          setVerifiedEmail(userEmail);

          // Display new password form.
          setPageMode("reset");

        } catch (error) {
          console.error("Reset link verification error:", error);

          setMessage(
            "This password reset link is invalid or has expired. Please request a new password reset email."
          );

          setMessageType("error");
          setPageMode("invalid");
        }

      } else {
        setPageMode("request");
      }
    };

    checkResetLink();
  }, []);

  // =====================================================
  // SEND PASSWORD RESET EMAIL
  // =====================================================

  const handleSendResetEmail = async (e) => {
    e.preventDefault();

    if (isSubmitting) return;

    const trimmedEmail = email.trim();

    if (!trimmedEmail) {
      setMessage("Please enter your email address.");
      setMessageType("error");
      return;
    }

    setIsSubmitting(true);
    setMessage("");

    try {
      await sendPasswordResetEmail(auth, trimmedEmail);

      setPageMode("sent");

      setMessage(
        "If an account exists for this email address, a password reset link has been sent. Please check your inbox and spam folder."
      );

      setMessageType("success");

    } catch (error) {
      console.error("Password reset email error:", error);

      if (error.code === "auth/invalid-email") {
        setMessage("Please enter a valid email address.");

      } else if (error.code === "auth/too-many-requests") {
        setMessage(
          "Too many requests. Please wait a while before trying again."
        );

      } else {
        setMessage(
          "Unable to process your request. Please try again later."
        );
      }

      setMessageType("error");

    } finally {
      setIsSubmitting(false);
    }
  };

  // =====================================================
  // UPDATE PASSWORD
  // =====================================================

  const handleResetPassword = async (e) => {
    e.preventDefault();

    if (isSubmitting) return;

    if (newPassword.length < 8) {
      setMessage(
        "Your new password must contain at least 8 characters."
      );
      setMessageType("error");
      return;
    }

    if (newPassword !== confirmPassword) {
      setMessage("Your passwords do not match.");
      setMessageType("error");
      return;
    }

    setIsSubmitting(true);
    setMessage("");

    try {
      // Confirm the reset code and update Firebase password.
      await confirmPasswordReset(
        auth,
        resetCode,
        newPassword
      );

      setNewPassword("");
      setConfirmPassword("");

      setPageMode("success");

      setMessage(
        "Your CampusMate password has been successfully updated. You can now log in using your new password."
      );

      setMessageType("success");

    } catch (error) {
      console.error("Password update error:", error);

      if (
        error.code === "auth/expired-action-code" ||
        error.code === "auth/invalid-action-code"
      ) {
        setMessage(
          "Your password reset link has expired or is invalid. Please request a new link."
        );

        setPageMode("invalid");

      } else if (error.code === "auth/weak-password") {
        setMessage(
          "Your password is too weak. Please choose a stronger password."
        );

      } else {
        setMessage(
          "Unable to update your password. Please try again."
        );
      }

      setMessageType("error");

    } finally {
      setIsSubmitting(false);
    }
  };

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <div className="forgot-page" data-theme={theme}>

      <div className="forgot-background-shape forgot-shape-one"></div>
      <div className="forgot-background-shape forgot-shape-two"></div>

      <div className="forgot-container">

        {/* LEFT INFORMATION SECTION */}

        <div className="forgot-image-section">

          <div className="forgot-image-overlay"></div>

          <div className="forgot-image-content">

            <Link to="/" className="forgot-logo">
              <span className="forgot-logo-icon">C</span>
              CampusMate
            </Link>

            <div className="forgot-image-text">

              <span className="forgot-image-label">
                YOUR ACADEMIC JOURNEY MATTERS
              </span>

              <h1>
                Your Learning.
                <br />
                Your Goals.
                <br />
                <span>Your Future.</span>
              </h1>

              <p>
                Stay connected to your academic journey.
                Reset your password securely and get back
                to achieving your goals with CampusMate.
              </p>

              <div className="forgot-features">

                <div>
                  <span>✓</span>
                  Secure account protection
                </div>

                <div>
                  <span>✓</span>
                  Easy password recovery
                </div>

                <div>
                  <span>✓</span>
                  Continue your academic journey
                </div>

              </div>

            </div>

            <div className="forgot-image-footer">
              Empowering students, one step at a time.
            </div>

          </div>

        </div>

        {/* RIGHT FORM SECTION */}

        <div className="forgot-form-section">

          {/* THEME TOGGLE */}

          <div className="forgot-theme-row">

            <button
              type="button"
              className="forgot-theme-toggle"
              onClick={toggleTheme}
              aria-label={`Switch to ${
                theme === "light" ? "dark" : "light"
              } mode`}
            >
              <span>
                {theme === "light" ? "🌙" : "☀️"}
              </span>

              {theme === "light" ? "Dark Mode" : "Light Mode"}

            </button>

          </div>

          <div className="forgot-mobile-logo">
            <span className="forgot-logo-icon">C</span>
            CampusMate
          </div>

          <div className="forgot-form-wrapper">

            {/* LOADING */}

            {pageMode === "loading" && (

              <div className="forgot-status">

                <div className="forgot-spinner"></div>

                <h2>Verifying your link</h2>

                <p>
                  Please wait while we verify your password
                  reset request.
                </p>

              </div>

            )}

            {/* REQUEST PASSWORD RESET */}

            {pageMode === "request" && (

              <>
                <div className="forgot-heading">

                  <div className="forgot-main-icon">
                    ✉
                  </div>

                  <span className="forgot-welcome-label">
                    ACCOUNT RECOVERY
                  </span>

                  <h2>Forgot your password?</h2>

                  <p>
                    Don't worry! Enter the email address
                    associated with your CampusMate account.
                    We will send you a secure password reset link.
                  </p>

                </div>

                <form
                  className="forgot-form"
                  onSubmit={handleSendResetEmail}
                >

                  <div className="forgot-form-group">

                    <label htmlFor="forgot-email">
                      Email Address
                    </label>

                    <div className="forgot-input-wrapper">

                      <span className="forgot-input-icon">
                        ✉
                      </span>

                      <input
                        id="forgot-email"
                        type="email"
                        placeholder="Enter your registered email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        autoComplete="email"
                        required
                      />

                    </div>

                  </div>

                  {message && (
                    <div className={`forgot-alert ${messageType}`}>
                      <span>
                        {messageType === "success" ? "✓" : "!"}
                      </span>
                      {message}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="forgot-submit-btn"
                    disabled={isSubmitting}
                  >
                    {isSubmitting
                      ? "Sending email..."
                      : "Send Reset Link"}

                    {!isSubmitting && <span>→</span>}
                  </button>

                </form>

                <div className="forgot-back-link">

                  <Link to="/login">
                    <span>←</span> Back to Login
                  </Link>

                </div>

              </>
            )}

            {/* EMAIL SENT */}

            {pageMode === "sent" && (

              <div className="forgot-status">

                <div className="forgot-success-icon">
                  ✓
                </div>

                <span className="forgot-welcome-label">
                  EMAIL SENT
                </span>

                <h2>Check your inbox!</h2>

                <p>{message}</p>

                <div className="forgot-email-display">
                  <span>✉</span>
                  {email}
                </div>

                <p className="forgot-small-text">
                  If you don't see the email, check your spam
                  folder. The reset link may expire, so use it
                  promptly.
                </p>

                <button
                  type="button"
                  className="forgot-submit-btn"
                  onClick={() => {
                    setPageMode("request");
                    setMessage("");
                  }}
                >
                  Try Another Email
                  <span>→</span>
                </button>

                <div className="forgot-back-link">
                  <Link to="/login">
                    <span>←</span> Back to Login
                  </Link>
                </div>

              </div>

            )}

            {/* RESET PASSWORD FORM */}

            {pageMode === "reset" && (

              <>
                <div className="forgot-heading">

                  <div className="forgot-main-icon">
                    🔒
                  </div>

                  <span className="forgot-welcome-label">
                    SECURE YOUR ACCOUNT
                  </span>

                  <h2>Create a new password</h2>

                  <p>
                    Your email has been verified. Please
                    enter your new password below.
                  </p>

                  <div className="forgot-verified-email">
                    ✓ {verifiedEmail}
                  </div>

                </div>

                <form
                  className="forgot-form"
                  onSubmit={handleResetPassword}
                >

                  {/* NEW PASSWORD */}

                  <div className="forgot-form-group">

                    <label htmlFor="new-password">
                      New Password
                    </label>

                    <div className="forgot-input-wrapper">

                      <span className="forgot-input-icon">
                        🔒
                      </span>

                      <input
                        id="new-password"
                        type={showPassword ? "text" : "password"}
                        placeholder="Enter your new password"
                        value={newPassword}
                        onChange={(e) =>
                          setNewPassword(e.target.value)
                        }
                        autoComplete="new-password"
                        minLength={8}
                        required
                      />

                      <button
                        type="button"
                        className="forgot-password-toggle"
                        onClick={() =>
                          setShowPassword(!showPassword)
                        }
                      >
                        {showPassword ? "Hide" : "Show"}
                      </button>

                    </div>

                  </div>

                  {/* CONFIRM PASSWORD */}

                  <div className="forgot-form-group">

                    <label htmlFor="confirm-new-password">
                      Confirm New Password
                    </label>

                    <div className="forgot-input-wrapper">

                      <span className="forgot-input-icon">
                        🔐
                      </span>

                      <input
                        id="confirm-new-password"
                        type={
                          showConfirmPassword ? "text" : "password"
                        }
                        placeholder="Confirm your new password"
                        value={confirmPassword}
                        onChange={(e) =>
                          setConfirmPassword(e.target.value)
                        }
                        autoComplete="new-password"
                        minLength={8}
                        required
                      />

                      <button
                        type="button"
                        className="forgot-password-toggle"
                        onClick={() =>
                          setShowConfirmPassword(!showConfirmPassword)
                        }
                      >
                        {showConfirmPassword ? "Hide" : "Show"}
                      </button>

                    </div>

                  </div>

                  <div className="forgot-password-hint">
                    Password must contain at least 8 characters.
                  </div>

                  {message && (
                    <div className={`forgot-alert ${messageType}`}>
                      <span>!</span>
                      {message}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="forgot-submit-btn"
                    disabled={isSubmitting}
                  >
                    {isSubmitting
                      ? "Updating Password..."
                      : "Reset Password"}

                    {!isSubmitting && <span>→</span>}
                  </button>

                </form>

              </>

            )}

            {/* PASSWORD UPDATED */}

            {pageMode === "success" && (

              <div className="forgot-status">

                <div className="forgot-success-icon">
                  ✓
                </div>

                <span className="forgot-welcome-label">
                  PASSWORD UPDATED
                </span>

                <h2>Password reset successful!</h2>

                <p>{message}</p>

                <button
                  type="button"
                  className="forgot-submit-btn"
                  onClick={() => navigate("/login", { replace: true })}
                >
                  Continue to Login
                  <span>→</span>
                </button>

              </div>

            )}

            {/* INVALID / EXPIRED RESET LINK */}

            {pageMode === "invalid" && (

              <div className="forgot-status">

                <div className="forgot-error-icon">
                  !
                </div>

                <span className="forgot-welcome-label">
                  VERIFICATION FAILED
                </span>

                <h2>Reset link unavailable</h2>

                <p>{message}</p>

                <button
                  type="button"
                  className="forgot-submit-btn"
                  onClick={() => {
                    window.history.replaceState(
                      {},
                      document.title,
                      window.location.pathname
                    );

                    setPageMode("request");
                    setMessage("");
                    setResetCode("");
                  }}
                >
                  Request a New Link
                  <span>→</span>
                </button>

                <div className="forgot-back-link">
                  <Link to="/login">
                    <span>←</span> Back to Login
                  </Link>
                </div>

              </div>

            )}

            <div className="forgot-footer">
              © 2026 CampusMate. All rights reserved.
            </div>

          </div>

        </div>

      </div>

    </div>
  );
}

export default ForgotPasswordPage;
