
import React, { useEffect, useState } from "react";
import { auth, db } from "../firebase";

import {
  doc,
  getDoc,
  updateDoc,
  collection,
  getDocs,
  writeBatch,
  deleteDoc,
  serverTimestamp,
} from "firebase/firestore";

import {
  onAuthStateChanged,
  signOut,
  EmailAuthProvider,
  reauthenticateWithCredential,
  deleteUser,
} from "firebase/auth";

import { useNavigate } from "react-router-dom";
import "../styles/ProfilePage.css";

function ProfilePage() {
  const navigate = useNavigate();

  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const [password, setPassword] = useState("");
  const [showDeleteForm, setShowDeleteForm] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        navigate("/login-register", { replace: true });
        setLoading(false);
        return;
      }

      setUser(currentUser);

      try {
        const snapshot = await getDoc(
          doc(db, "users", currentUser.uid)
        );

        if (snapshot.exists()) {
          setProfile(snapshot.data());
        } else {
          alert("Student profile not found.");
          navigate("/login-register", { replace: true });
        }
      } catch (error) {
        console.error(error);
        alert("Unable to load profile.");
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [navigate]);

  const handleChange = (e) => {
    const { name, value } = e.target;

    setProfile((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  // Upload profile image to Cloudinary.
  const handleImageUpload = async (e) => {
    const file = e.target.files?.[0];

    if (!file || !user) return;

    if (!file.type.startsWith("image/")) {
      alert("Please select an image file.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("Image must be smaller than 5 MB.");
      return;
    }

    const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME;
    const uploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET;

    if (!cloudName || !uploadPreset) {
      alert("Please configure your Cloudinary environment variables.");
      return;
    }

    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("upload_preset", uploadPreset);
      formData.append("folder", "campusmate/profiles");

      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        {
          method: "POST",
          body: formData,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error?.message || "Image upload failed.");
      }

      const imageUrl = data.secure_url;

      await updateDoc(doc(db, "users", user.uid), {
        profileImage: imageUrl,
      });

      setProfile((prev) => ({
        ...prev,
        profileImage: imageUrl,
      }));

      alert("Profile image updated successfully!");

    } catch (error) {
      console.error(error);
      alert(error.message || "Unable to upload profile image.");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  };

  // Update student information.
  const handleSaveProfile = async (e) => {
    e.preventDefault();

    if (!user || saving) return;

    if (!profile.fullName?.trim() ||
      !profile.university?.trim() ||
      !profile.studentId?.trim() ||
      !profile.programmeName?.trim()) {
      alert("Please complete all required fields.");
      return;
    }

    setSaving(true);

    try {
      await updateDoc(doc(db, "users", user.uid), {
        fullName: profile.fullName.trim(),
        university: profile.university.trim(),
        studentId: profile.studentId.trim(),
        programmeName: profile.programmeName.trim(),
        studentAim: profile.studentAim || "",
        updatedAt: serverTimestamp(),
      });

      alert("Your profile has been updated successfully!");

    } catch (error) {
      console.error(error);
      alert("Unable to update profile.");
    } finally {
      setSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate("/login-register", { replace: true });
    } catch (error) {
      console.error(error);
      alert("Logout failed.");
    }
  };

  // Reauthenticate and delete the account.
  const handleDeleteAccount = async (e) => {
    e.preventDefault();

    if (!user || !password) {
      alert("Please enter your current password.");
      return;
    }

    const confirmed = window.confirm(
      "Are you sure you want to permanently delete your CampusMate account and academic records? This cannot be undone."
    );

    if (!confirmed) return;

    setSaving(true);

    try {
      const credential = EmailAuthProvider.credential(
        user.email,
        password
      );

      await reauthenticateWithCredential(user, credential);

      // Remove student subcollection documents in batches.
      for (const subcollection of ["semesters", "programmeSubjects"]) {
        const snapshot = await getDocs(
          collection(db, "users", user.uid, subcollection)
        );

        for (let i = 0; i < snapshot.docs.length; i += 450) {
          const batch = writeBatch(db);

          snapshot.docs.slice(i, i + 450).forEach((item) => {
            batch.delete(item.ref);
          });

          await batch.commit();
        }
      }

      // Delete Firestore profile.
      const { deleteDoc } = await import("firebase/firestore");
      await deleteDoc(doc(db, "users", user.uid));

      // Delete Firebase Authentication account.
      await deleteUser(user);

      alert("Your CampusMate account has been deleted.");
      navigate("/", { replace: true });

    } catch (error) {
      console.error(error);

      if (error.code === "auth/wrong-password" ||
        error.code === "auth/invalid-credential") {
        alert("Incorrect password. Please try again.");
      } else {
        alert(error.message || "Unable to delete account.");
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="profile-loading">Loading profile...</div>;
  }

  if (!user || !profile.fullName) return null;

  const avatar =
    profile.profileImage ||
    `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.fullName)}&background=5365a9&color=fff`;

  return (
    <div className="cm-profile-page">

      <header className="cm-profile-header">
        <button
          className="cm-profile-brand"
          onClick={() => navigate("/home")}
        >
          <span>C</span> CampusMate
        </button>

        <button
          className="cm-back-dashboard"
          onClick={() => navigate("/home")}
        >
          ← Back to Dashboard
        </button>
      </header>

      <main className="cm-profile-content">

        <div className="cm-profile-title">
          <span>ACCOUNT SETTINGS</span>
          <h1>My Profile</h1>
          <p>Manage your personal details and academic information.</p>
        </div>

        {/* PROFILE IMAGE */}
        <section className="cm-profile-card cm-profile-image-card">

          <div className="cm-profile-picture">
            <img src={avatar} alt="Student profile" />

            <label htmlFor="profile-image-input" className="cm-image-edit">
              ✎
            </label>

            <input
              id="profile-image-input"
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              hidden
            />
          </div>

          <div className="cm-profile-picture-info">
            <h2>{profile.fullName}</h2>
            <p>{profile.programmeName}</p>
            <span>{profile.university}</span>

            <label
              htmlFor="profile-image-input"
              className="cm-upload-btn"
            >
              {uploading ? "Uploading..." : "Change Profile Picture"}
            </label>
            <small>JPG, PNG or WEBP. Maximum 5 MB.</small>
          </div>

        </section>

        {/* PERSONAL DETAILS */}
        <form onSubmit={handleSaveProfile}>

          <section className="cm-profile-card">
            <div className="cm-profile-section-heading">
              <h2>Personal Information</h2>
              <p>Update your personal details.</p>
            </div>

            <div className="cm-profile-form-grid">

              <div>
                <label>Full Name</label>
                <input
                  name="fullName"
                  value={profile.fullName || ""}
                  onChange={handleChange}
                  required
                />
              </div>

              <div>
                <label>Email Address</label>
                <input value={profile.email || user.email} disabled />
              </div>

              <div>
                <label>Student ID</label>
                <input
                  name="studentId"
                  value={profile.studentId || ""}
                  onChange={handleChange}
                  required
                />
              </div>

              <div>
                <label>University / Campus</label>
                <input
                  name="university"
                  value={profile.university || ""}
                  onChange={handleChange}
                  required
                />
              </div>

            </div>
          </section>

          {/* ACADEMIC DETAILS */}
          <section className="cm-profile-card">
            <div className="cm-profile-section-heading">
              <h2>Academic Information</h2>
              <p>Your current programme details.</p>
            </div>

            <div className="cm-profile-form-grid">

              <div>
                <label>Course Category</label>
                <input value={profile.courseCategory || ""} disabled />
              </div>

              <div>
                <label>Programme Name</label>
                <input
                  name="programmeName"
                  value={profile.programmeName || ""}
                  onChange={handleChange}
                  required
                />
              </div>

              <div>
                <label>Study Duration</label>
                <input
                  value={`${profile.durationYears || ""} Years`}
                  disabled
                />
              </div>

              <div>
                <label>Academic Aim</label>
                <select
                  name="studentAim"
                  value={profile.studentAim || ""}
                  onChange={handleChange}
                >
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

            <div className="cm-profile-actions">
              <button
                type="submit"
                className="cm-profile-save"
                disabled={saving}
              >
                {saving ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </section>

        </form>

        {/* ACCOUNT ACTIONS */}
        <section className="cm-profile-card cm-danger-card">

          <div className="cm-profile-section-heading">
            <h2>Account Management</h2>
            <p>Manage your CampusMate account.</p>
          </div>

          <div className="cm-account-action">
            <div>
              <h3>Log Out</h3>
              <p>Sign out of your CampusMate account.</p>
            </div>
            <button onClick={handleLogout} className="cm-logout-btn">
              Log Out
            </button>
          </div>

          <div className="cm-account-action">
            <div>
              <h3>Delete Account</h3>
              <p>Permanently delete your account and academic records.</p>
            </div>
            <button
              onClick={() => setShowDeleteForm(!showDeleteForm)}
              className="cm-delete-btn"
            >
              Delete Account
            </button>
          </div>

          {showDeleteForm && (
            <form className="cm-delete-form" onSubmit={handleDeleteAccount}>
              <label>Confirm your current password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                required
              />
              <p>This action is permanent and cannot be undone.</p>

              <button type="submit" disabled={saving}>
                {saving ? "Deleting..." : "Confirm Permanent Deletion"}
              </button>
            </form>
          )}

        </section>

      </main>
    </div>
  );
}

export default ProfilePage;
