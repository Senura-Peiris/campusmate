import React, { useState } from "react";
import "../styles/LoginRegisterPage.css";
import { useNavigate } from "react-router-dom";

import { auth, db } from "../firebase";

import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  setPersistence,
  signInWithEmailAndPassword,
  signOut,
  reload,
} from "firebase/auth";


import {
  doc,
  setDoc,
  getDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";


function LoginRegisterPage() {
  const [isLogin, setIsLogin] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [errorType, setErrorType] = useState("");
  const [successType, setSuccessType] = useState("");
  const navigate = useNavigate();

  const [loginData, setLoginData] = useState({
    email: "",
    password: "",
    remember: false,
  });

  const [registerData, setRegisterData] = useState({
    fullName: "",
    email: "",
    university: "",
    studentId: "",
    courseCategory: "",
    programmeName: "",

    startYear: "",
    startMonth: "",
    finalYear: "",
    finalMonth: "",
    durationUnit: "years",

    numberOfSemesters: "",
    studentAim: "",
    otherAim: "",
    password: "",
    confirmPassword: "",
  });

  const monthOptions = [
    { value: "1", label: "January" },
    { value: "2", label: "February" },
    { value: "3", label: "March" },
    { value: "4", label: "April" },
    { value: "5", label: "May" },
    { value: "6", label: "June" },
    { value: "7", label: "July" },
    { value: "8", label: "August" },
    { value: "9", label: "September" },
    { value: "10", label: "October" },
    { value: "11", label: "November" },
    { value: "12", label: "December" },
  ];


  const startYear = Number(registerData.startYear);
  const finalYear = Number(registerData.finalYear);

  const startMonth = registerData.startMonth
    ? Number(registerData.startMonth)
    : null;

  const finalMonth = registerData.finalMonth
    ? Number(registerData.finalMonth)
    : null;

  const hasBothMonths =
    startMonth !== null && finalMonth !== null;

  const calculatedDurationMonths =
    registerData.startYear &&
      registerData.finalYear &&
      (
        finalYear > startYear ||
        (finalYear === startYear && hasBothMonths && finalMonth > startMonth)
      )
      ? hasBothMonths
        ? (finalYear - startYear) * 12 + (finalMonth - startMonth)
        : (finalYear - startYear) * 12
      : 0;

  const calculatedDurationYears = calculatedDurationMonths / 12;

  const formattedDuration =
    registerData.durationUnit === "months"
      ? `${calculatedDurationMonths} months`
      : `${Number(calculatedDurationYears.toFixed(2))} years`;

  const handleLoginChange = (e) => {
    const { name, value, checked, type } = e.target;

    setLoginData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));

    // Clear previous login error
    setErrorMessage("");
  };

  const handleRegisterChange = (e) => {
    const { name, value } = e.target;

    setRegisterData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };



  const handleLogin = async (e) => {
    e.preventDefault();

    if (isSubmitting) return;

    setIsSubmitting(true);

    setErrorMessage("");
    setSuccessMessage("");

    try {
      // Remember me functionality
      await setPersistence(
        auth,
        loginData.remember
          ? browserLocalPersistence
          : browserSessionPersistence
      );

      // Authenticate student
      const userCredential = await signInWithEmailAndPassword(
        auth,
        loginData.email.trim(),
        loginData.password
      );

      const user = userCredential.user;

      // Refresh email verification status
      await reload(user);

      if (!user.emailVerified) {
        try {
          await sendEmailVerification(user);
        } catch (emailError) {
          console.error(emailError);
        }

        await signOut(auth);

        setErrorType("verification");
        setErrorMessage(
          "Your email address is not verified. Please check your inbox and verify your email before logging in."
        );

        return;
      }

      // Refresh Firebase authentication token
      await user.getIdToken(true);

      // Retrieve student profile from Firestore
      const studentRef = doc(db, "users", user.uid);
      const studentSnapshot = await getDoc(studentRef);

      if (!studentSnapshot.exists()) {
        await signOut(auth);

        setErrorType("not-found");
        setErrorMessage(
          "Student profile not found. Please contact the administrator."
        );

        return;
      }

      // Update email verification information
      await updateDoc(studentRef, {
        emailVerified: true,
        emailVerifiedAt: serverTimestamp(),
      });

      // Login successful notification
      setErrorMessage("");
      setSuccessType("login");

      setSuccessMessage(
        "Login Successfully! Welcome back to CampusMate."
      );

      // Redirect after 2 seconds
      setTimeout(() => {
        navigate("/home", { replace: true });
      }, 2000);

    } catch (error) {
      console.error("Login error:", error);

      setSuccessMessage("");

      if (error.code === "auth/user-not-found") {
        setErrorType("not-found");

        setErrorMessage(
          "No CampusMate account was found with this email address. Please register first."
        );

      } else if (
        error.code === "auth/invalid-credential" ||
        error.code === "auth/wrong-password"
      ) {
        setErrorType("invalid");

        setErrorMessage(
          "Incorrect email address or password. Please check your credentials and try again."
        );

      } else if (error.code === "auth/invalid-email") {
        setErrorType("invalid");

        setErrorMessage(
          "Please enter a valid email address."
        );

      } else if (error.code === "auth/too-many-requests") {
        setErrorType("warning");

        setErrorMessage(
          "Too many unsuccessful login attempts. Please try again later."
        );

      } else if (error.code === "auth/network-request-failed") {
        setErrorType("warning");

        setErrorMessage(
          "Network connection failed. Please check your internet connection."
        );

      } else {
        setErrorType("invalid");

        setErrorMessage(
          "Unable to log in. Please try again."
        );
      }

    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();

    if (isSubmitting) return;

    const fullName = registerData.fullName.trim();
    const email = registerData.email.trim();

    if (!fullName || !registerData.university.trim() ||
      !registerData.studentId.trim() ||
      !registerData.courseCategory ||
      !registerData.programmeName.trim() ||
      !registerData.studentAim) {
      alert("Please complete all required student information.");
      return;
    }

    if (
      registerData.studentAim === "Other" &&
      !registerData.otherAim.trim()
    ) {
      alert("Please enter your academic aim.");
      return;
    }

    if (
      !registerData.startYear ||
      !registerData.finalYear ||
      !Number.isInteger(startYear) ||
      !Number.isInteger(finalYear) ||
      startYear < 2000 ||
      finalYear > 2100 ||
      calculatedDurationMonths <= 0 ||
      calculatedDurationMonths > 120
    ) {
      alert(
        "Please enter valid academic start and graduation years. Duration must be between 1 and 120 months."
      );
      return;
    }

    // Validate number of semesters (optional)
    if (registerData.numberOfSemesters !== "") {
      const semesterCount = Number(registerData.numberOfSemesters);

      if (
        !Number.isInteger(semesterCount) ||
        semesterCount < 1 ||
        semesterCount > 20
      ) {
        alert("Please enter a valid number of semesters (1-20).");
        return;
      }
    }

    if (registerData.password.length < 8) {
      alert("Your password must contain at least 8 characters.");
      return;
    }

    if (registerData.password !== registerData.confirmPassword) {
      alert("Passwords do not match!");
      return;
    }

    setIsSubmitting(true);

    let newlyCreatedUser = null;

    try {
      const userCredential = await createUserWithEmailAndPassword(
        auth,
        email,
        registerData.password
      );

      newlyCreatedUser = userCredential.user;
      // Send verification email immediately after account creation
      await sendEmailVerification(newlyCreatedUser);

      console.log("Verification email request sent successfully.");

      // Save complete student information in Firestore.
      await setDoc(doc(db, "users", newlyCreatedUser.uid), {
        uid: newlyCreatedUser.uid,

        // Personal information
        fullName,
        email: newlyCreatedUser.email,

        // Academic information
        university: registerData.university.trim(),
        studentId: registerData.studentId.trim(),
        courseCategory: registerData.courseCategory,
        programmeName: registerData.programmeName.trim(),

        // Academic start date
        startYear: Number(registerData.startYear),
        startMonth: registerData.startMonth
          ? Number(registerData.startMonth)
          : null,

        // Expected graduation date
        finalYear: Number(registerData.finalYear),
        finalMonth: registerData.finalMonth
          ? Number(registerData.finalMonth)
          : null,

        // Automatically calculated programme duration
        durationMonths: calculatedDurationMonths,
        durationYears: Number(calculatedDurationYears.toFixed(2)),
        durationUnit: registerData.durationUnit,

        // Number of semesters
        numberOfSemesters:
          registerData.numberOfSemesters === ""
            ? null
            : Number(registerData.numberOfSemesters),

        // Student academic aim
        studentAim:
          registerData.studentAim === "Other"
            ? registerData.otherAim.trim()
            : registerData.studentAim,

        // Account information
        role: "student",
        emailVerified: false,
        createdAt: serverTimestamp(),
      });

      // Send email verification.
      await sendEmailVerification(newlyCreatedUser);

      // Sign out after registration.
      await signOut(auth);

      // Clear registration form.
      setRegisterData({
        fullName: "",
        email: "",
        university: "",
        studentId: "",
        courseCategory: "",
        programmeName: "",
        startYear: "",
        startMonth: "",
        finalYear: "",
        finalMonth: "",
        durationUnit: "years",
        numberOfSemesters: "",
        studentAim: "",
        otherAim: "",
        password: "",
        confirmPassword: "",
      });

      // Automatically populate login email.
      setLoginData((prev) => ({
        ...prev,
        email,
        password: "",
      }));

      // Automatically switch to login.
      setIsLogin(true);
      setShowPassword(false);
      setShowConfirmPassword(false);

      // Show success notification at the top.
      // Show registration success notification
      setSuccessType("register");

      setSuccessMessage(
        `Registered Successfully! Your CampusMate account has been created. A verification email has been sent to ${email}. Please verify your email before logging in.`
      );
      // Hide notification after 6 seconds.
      window.setTimeout(() => {
        setSuccessMessage("");
      }, 6000);

    } catch (error) {
      console.error("Registration error:", error);

      if (
        newlyCreatedUser &&
        auth.currentUser &&
        auth.currentUser.uid === newlyCreatedUser.uid
      ) {
        try {
          await signOut(auth);
        } catch (signOutError) {
          console.error("Sign-out error:", signOutError);
        }
      }

      if (error.code === "auth/email-already-in-use") {
        alert("This email already has a CampusMate account.");
      } else if (error.code === "auth/weak-password") {
        alert("Please use a stronger password.");
      } else if (error.code === "auth/invalid-email") {
        alert("Please enter a valid email address.");
      } else {
        alert(
          `Registration failed: ${error.message}`
        );
      }

    } finally {
      setIsSubmitting(false);
    }
  };

  const switchToLogin = () => {
    setIsLogin(true);
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const switchToRegister = () => {
    setIsLogin(false);
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("campusmate-theme") || "light";
  });

  const toggleTheme = () => {
    setTheme((currentTheme) => {
      const newTheme = currentTheme === "light" ? "dark" : "light";

      localStorage.setItem("campusmate-theme", newTheme);

      return newTheme;
    });
  };

  return (
    <div className="auth-page" data-theme={theme}>
      <div className="auth-background-shape shape-one"></div>
      <div className="auth-background-shape shape-two"></div>


      {/* LOGIN / REGISTRATION SUCCESS NOTIFICATION */}
      {successMessage && (
        <div
          className={`success-toast ${successType === "login"
            ? "login-success-toast"
            : "register-success-toast"
            }`}
          role="alert"
        >
          <div className="success-toast-icon">
            ✓
          </div>

          <div className="success-toast-content">
            <strong>
              {successType === "login"
                ? "Login Successfully!"
                : "Registered Successfully!"}
            </strong>

            <p>{successMessage}</p>
          </div>

          <button
            type="button"
            className="success-toast-close"
            onClick={() => setSuccessMessage("")}
            aria-label="Close notification"
          >
            ×
          </button>
        </div>
      )}

      {/* LOGIN ERROR NOTIFICATION */}
      {errorMessage && (
        <div
          className={`error-toast ${errorType}`}
          role="alert"
        >
          <div className="error-toast-icon">
            !
          </div>

          <div className="error-toast-content">
            <strong>
              {errorType === "not-found"
                ? "User Not Found"
                : errorType === "verification"
                  ? "Email Not Verified"
                  : errorType === "warning"
                    ? "Login Warning"
                    : "Login Failed"}
            </strong>

            <p>{errorMessage}</p>
          </div>

          <button
            type="button"
            className="error-toast-close"
            onClick={() => setErrorMessage("")}
            aria-label="Close notification"
          >
            ×
          </button>
        </div>
      )}

      <div className={`auth-container ${isLogin ? "login-mode" : "register-mode"}`}>


        {/* LEFT IMAGE SECTION */}
        <div className="auth-image-section">
          <div className="image-overlay"></div>

          <div className="auth-image-content">
            <a href="/" className="auth-logo">
              <span className="logo-icon">C</span>
              CampusMate
            </a>

            <div className="image-text">
              <span className="image-label">YOUR FUTURE STARTS HERE</span>

              <h1>
                Learn Better.
                <br />
                Achieve More.
                <br />
                <span>Go Further.</span>
              </h1>

              <p>
                Your all-in-one academic companion. Track your progress,
                plan your goals, and build the future you dream of.
              </p>

              <div className="image-feature-list">
                <div className="image-feature">
                  <span>✓</span> Track your academic progress
                </div>
                <div className="image-feature">
                  <span>✓</span> Plan your academic goals
                </div>
                <div className="image-feature">
                  <span>✓</span> Discover learning opportunities
                </div>
              </div>
            </div>

            <div className="image-bottom">
              <span>Empowering students, one step at a time.</span>
              <div className="image-dots">
                <span></span>
                <span></span>
                <span></span>
              </div>
            </div>
          </div>
        </div>

        {/* RIGHT FORM SECTION */}
        <div className="auth-form-section">

          {/* THEME TOGGLE - TOP RIGHT CORNER */}
          <div className="auth-theme-row">
            <button
              type="button"
              className="auth-theme-toggle"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
              aria-pressed={theme === "dark"}
            >
              <span className="theme-icon">
                {theme === "light" ? "🌙" : "☀️"}
              </span>

              <span>
                {theme === "light" ? "Dark Mode" : "Light Mode"}
              </span>
            </button>
          </div>

          <div className="mobile-logo">
            <span className="logo-icon">C</span>
            CampusMate
          </div>

          <div className="auth-form-wrapper" key={isLogin ? "login" : "register"}>
            <div className="auth-heading">
              <span className="welcome-label">
                {isLogin ? "WELCOME BACK" : "GET STARTED"}
              </span>

              <h2>
                {isLogin ? "Welcome back!" : "Create your account"}
              </h2>

              <p>
                {isLogin
                  ? "Enter your details to access your student dashboard."
                  : "Join CampusMate and take control of your academic journey."}
              </p>
            </div>

            {/* LOGIN / REGISTER SWITCH */}
            <div className="auth-tabs">
              <button
                type="button"
                className={isLogin ? "active" : ""}
                onClick={switchToLogin}
              >
                Login
              </button>

              <button
                type="button"
                className={!isLogin ? "active" : ""}
                onClick={switchToRegister}
              >
                Register
              </button>

              <div className={`tab-indicator ${isLogin ? "left" : "right"}`}></div>
            </div>

            {/* LOGIN FORM */}
            {isLogin ? (
              <form className="auth-form" onSubmit={handleLogin}>
                <div className="form-group">
                  <label htmlFor="login-email">Email Address</label>

                  <div className="input-wrapper">
                    <span className="input-icon">✉</span>
                    <input
                      id="login-email"
                      type="email"
                      name="email"
                      placeholder="Enter your email address"
                      value={loginData.email}
                      onChange={handleLoginChange}
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="login-password">Password</label>

                  <div className="input-wrapper">
                    <span className="input-icon">🔒</span>
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="Enter your password"
                      value={loginData.password}
                      onChange={handleLoginChange}
                      autoComplete="current-password"
                      required
                    />

                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                <div className="form-options">
                  <label className="remember-option">
                    <input
                      type="checkbox"
                      name="remember"
                      checked={loginData.remember}
                      onChange={handleLoginChange}
                    />
                    <span>Remember me</span>
                  </label>

                  <a href="/forgot-password" className="forgot-link">
                    Forgot password?
                  </a>
                </div>

                <button
                  type="submit"
                  className="auth-submit-btn"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Please wait..." : "Sign In"} <span>→</span>
                </button>

                <div className="auth-switch-text">
                  Don't have an account?
                  <button type="button" onClick={switchToRegister}>
                    Create account
                  </button>
                </div>
              </form>
            ) : (
              /* REGISTER FORM */
              <form className="auth-form register-form" onSubmit={handleRegister}>
                <div className="form-group">
                  <label htmlFor="register-name">Full Name</label>

                  <div className="input-wrapper">
                    <span className="input-icon">♙</span>
                    <input
                      id="register-name"
                      type="text"
                      name="fullName"
                      placeholder="Enter your full name"
                      value={registerData.fullName}
                      onChange={handleRegisterChange}
                      autoComplete="name"
                      required
                    />
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="register-email">Email Address</label>

                  <div className="input-wrapper">
                    <span className="input-icon">✉</span>
                    <input
                      id="register-email"
                      type="email"
                      name="email"
                      placeholder="Enter your email address"
                      value={registerData.email}
                      onChange={handleRegisterChange}
                      autoComplete="email"
                      required
                    />
                  </div>
                </div>


                {/* UNIVERSITY */}
                <div className="form-group">
                  <label htmlFor="register-university">University / Campus</label>
                  <div className="input-wrapper">
                    <span className="input-icon">🎓</span>
                    <input
                      id="register-university"
                      type="text"
                      name="university"
                      placeholder="Enter your university"
                      value={registerData.university}
                      onChange={handleRegisterChange}
                      required
                    />
                  </div>
                </div>

                {/* STUDENT ID */}
                <div className="form-group">
                  <label htmlFor="register-student-id">Student ID</label>
                  <div className="input-wrapper">
                    <span className="input-icon">🪪</span>
                    <input
                      id="register-student-id"
                      type="text"
                      name="studentId"
                      placeholder="Enter your student ID"
                      value={registerData.studentId}
                      onChange={handleRegisterChange}
                      required
                    />
                  </div>
                </div>

                {/* COURSE CATEGORY */}
                <div className="form-group">
                  <label htmlFor="course-category">Course Category</label>
                  <div className="input-wrapper">
                    <span className="input-icon">📚</span>
                    <select
                      id="course-category"
                      name="courseCategory"
                      value={registerData.courseCategory}
                      onChange={handleRegisterChange}
                      required
                    >
                      <option value="">Select course category</option>
                      <option value="Course">Course</option>
                      <option value="Degree">Degree</option>
                      <option value="Top Up">Top Up</option>
                      <option value="Diploma">Diploma</option>
                    </select>
                  </div>
                </div>

                {/* PROGRAMME NAME */}
                <div className="form-group">
                  <label htmlFor="programme-name">Name of Programme</label>
                  <div className="input-wrapper">
                    <span className="input-icon">📖</span>
                    <input
                      id="programme-name"
                      type="text"
                      name="programmeName"
                      placeholder="e.g. BSc in Software Engineering"
                      value={registerData.programmeName}
                      onChange={handleRegisterChange}
                      required
                    />
                  </div>
                </div>

                {/* DEGREE DURATION */}

                {/* ACADEMIC START DATE */}
                <div className="form-group">
                  <label>Academic Start Date</label>

                  <div className="input-wrapper">
                    <span className="input-icon">📅</span>

                    <select
                      name="startMonth"
                      value={registerData.startMonth}
                      onChange={handleRegisterChange}
                    >
                      <option value="">Select month (Optional)</option>
                      {monthOptions.map((month) => (
                        <option key={month.value} value={month.value}>
                          {month.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="input-wrapper">
                    <span className="input-icon">📆</span>
                    <input
                      type="number"
                      name="startYear"
                      placeholder="Start year (e.g. 2024)"
                      min="2000"
                      max="2100"
                      value={registerData.startYear}
                      onChange={handleRegisterChange}
                      required
                    />
                  </div>
                </div>

                {/* FINAL / EXPECTED GRADUATION DATE */}
                <div className="form-group">
                  <label>Final / Expected Graduation Date</label>

                  <div className="input-wrapper">
                    <span className="input-icon">🎓</span>

                    <select
                      name="finalMonth"
                      value={registerData.finalMonth}
                      onChange={handleRegisterChange}
                    >
                      <option value="">Select month (Optional)</option>
                      {monthOptions.map((month) => (
                        <option key={month.value} value={month.value}>
                          {month.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="input-wrapper">
                    <span className="input-icon">📆</span>
                    <input
                      type="number"
                      name="finalYear"
                      placeholder="Final year (e.g. 2028)"
                      min="2000"
                      max="2100"
                      value={registerData.finalYear}
                      onChange={handleRegisterChange}
                      required
                    />
                  </div>
                </div>

                {/* AUTOMATIC DURATION */}
                <div className="form-group">
                  <label>Calculated Programme Duration</label>

                  <div className="input-wrapper">
                    <span className="input-icon">⏳</span>

                    <input
                      type="text"
                      value={
                        calculatedDurationMonths > 0
                          ? formattedDuration
                          : "Select start and final dates"
                      }
                      readOnly
                    />
                  </div>

                  <div className="duration-unit-switch">
                    <button
                      type="button"
                      className={
                        registerData.durationUnit === "years" ? "active" : ""
                      }
                      onClick={() =>
                        setRegisterData((prev) => ({
                          ...prev,
                          durationUnit: "years",
                        }))
                      }
                    >
                      Years
                    </button>

                    <button
                      type="button"
                      className={
                        registerData.durationUnit === "months" ? "active" : ""
                      }
                      onClick={() =>
                        setRegisterData((prev) => ({
                          ...prev,
                          durationUnit: "months",
                        }))
                      }
                    >
                      Months
                    </button>
                  </div>

                  <small className="form-hint">
                    Duration is calculated automatically from your selected dates.
                    Switch between years and months to change the display.
                  </small>
                </div>
                {/* NUMBER OF SEMESTERS - OPTIONAL */}

                <div className="form-group">
                  <label htmlFor="number-of-semesters">
                    Number of Semesters (Optional)
                  </label>

                  <div className="input-wrapper">
                    <span className="input-icon">📚</span>

                    <input
                      id="number-of-semesters"
                      type="number"
                      name="numberOfSemesters"
                      placeholder="e.g. 6, 8 or 10"
                      min="1"
                      max="20"
                      step="1"
                      value={registerData.numberOfSemesters}
                      onChange={handleRegisterChange}
                    />
                  </div>

                  <small className="form-hint">
                    Enter the total number of semesters in your programme.
                    You can leave this field empty.
                  </small>
                </div>
                {/* STUDENT AIM */}
                <div className="form-group">
                  <label htmlFor="student-aim">What is your main academic aim?</label>
                  <div className="input-wrapper">
                    <span className="input-icon">🎯</span>
                    <select
                      id="student-aim"
                      name="studentAim"
                      value={registerData.studentAim}
                      onChange={handleRegisterChange}
                      required
                    >
                      <option value="">Select your aim</option>
                      <option value="Improve my GPA">Improve my GPA</option>
                      <option value="Achieve a First Class / Second Upper">
                        Achieve a First Class / Second Upper
                      </option>
                      <option value="Pass all examinations">
                        Pass all examinations
                      </option>
                      <option value="Improve my academic performance">
                        Improve my academic performance
                      </option>
                      <option value="Prepare for my future career">
                        Prepare for my future career
                      </option>
                      <option value="Learn new skills">Learn new skills</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                {/* OTHER AIM */}
                {registerData.studentAim === "Other" && (
                  <div className="form-group">
                    <label htmlFor="other-aim">Enter your academic aim</label>
                    <div className="input-wrapper">
                      <span className="input-icon">✏️</span>
                      <input
                        id="other-aim"
                        type="text"
                        name="otherAim"
                        placeholder="Describe your academic aim"
                        value={registerData.otherAim}
                        onChange={handleRegisterChange}
                        required
                      />
                    </div>
                  </div>
                )}
                <div className="form-group">
                  <label htmlFor="register-password">Password</label>

                  <div className="input-wrapper">
                    <span className="input-icon">🔒</span>
                    <input
                      id="register-password"
                      type={showPassword ? "text" : "password"}
                      name="password"
                      placeholder="Create a password"
                      value={registerData.password}
                      onChange={handleRegisterChange}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />

                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                <div className="form-group">
                  <label htmlFor="confirm-password">Confirm Password</label>

                  <div className="input-wrapper">
                    <span className="input-icon">🔐</span>
                    <input
                      id="confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      name="confirmPassword"
                      placeholder="Confirm your password"
                      value={registerData.confirmPassword}
                      onChange={handleRegisterChange}
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />

                    <button
                      type="button"
                      className="password-toggle"
                      onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                      aria-label={
                        showConfirmPassword ? "Hide password" : "Show password"
                      }
                    >
                      {showConfirmPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  className="auth-submit-btn"
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Creating account..." : "Create Account"}{" "}
                  <span>→</span>
                </button>

                <div className="auth-switch-text">
                  Already have an account?
                  <button type="button" onClick={switchToLogin}>
                    Sign in
                  </button>
                </div>
              </form>
            )}

            <div className="auth-footer">
              © 2026 CampusMate. All rights reserved.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default LoginRegisterPage;
