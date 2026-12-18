
import React, { useEffect, useMemo, useState } from "react";
import { auth, db } from "../firebase";

import {
  collection,
  getDocs,
} from "firebase/firestore";

import {
  onAuthStateChanged,
} from "firebase/auth";

import {
  useNavigate,
} from "react-router-dom";

import "../styles/AchievementsPage.css";

function AchievementsPage() {
  const navigate = useNavigate();

  const [student, setStudent] = useState(null);
  const [semesters, setSemesters] = useState([]);
  const [programmeSubjects, setProgrammeSubjects] = useState([]);

  const [modules, setModules] = useState([]);

  const [moduleData, setModuleData] = useState({
    moduleNumber: "",
    moduleName: "",
    gpaValue: "",
  });

  const [showModuleForm, setShowModuleForm] = useState(false);
  const [moduleSaving, setModuleSaving] = useState(false);

  const [modulePdfLoading, setModulePdfLoading] = useState(false);
  const [extractedModules, setExtractedModules] = useState([]);
  const [showImportPreview, setShowImportPreview] = useState(false);
  const [loading, setLoading] = useState(true);

  // Load the logged-in student's academic data.
  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        navigate("/login-register", { replace: true });
        return;
      }

      try {
        const [semesterSnapshot, subjectSnapshot] =
          await Promise.all([
            getDocs(
              collection(db, "users", user.uid, "semesters")
            ),
            getDocs(
              collection(db, "users", user.uid, "programmeSubjects")
            ),
          ]);

        if (!active) return;

        setStudent({
          name: user.displayName || "Student",
          email: user.email || "",
        });

        setSemesters(
          semesterSnapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );

        setProgrammeSubjects(
          subjectSnapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }))
        );

      } catch (error) {
        console.error("Achievement loading error:", error);
        if (active) {
          alert("Unable to load your achievements.");
        }
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [navigate]);

  // Collect all examination results.
  const allResults = useMemo(() => {
    return semesters.flatMap((semester) =>
      (semester.subjects || []).map((subject) => ({
        ...subject,
        semesterName: semester.semesterName,
        academicYear: semester.academicYear,
      }))
    );
  }, [semesters]);

  // Calculate GPA using the same unweighted average
  // used by the dashboard.

  // =====================================
  // UPDATED CUMULATIVE GPA
  // =====================================

  const currentGPA = useMemo(() => {

    if (!programmeSubjects.length || !allResults.length) {
      return 0;
    }

    let totalGradePoints = 0;
    let totalCredits = 0;

    allResults.forEach((item) => {

      const gradePoint = Number(item.gpaValue);
      const credits = Number(item.creditHours);

      if (
        Number.isFinite(gradePoint) &&
        Number.isFinite(credits) &&
        gradePoint >= 0 &&
        credits > 0
      ) {
        totalGradePoints += gradePoint * credits;
        totalCredits += credits;
      }

    });

    return totalCredits > 0
      ? totalGradePoints / totalCredits
      : 0;

  }, [allResults, programmeSubjects]);

  // Count unique subjects with saved results.
  const completedSubjects = useMemo(() => {
    return new Set(
      allResults
        .map((item) => item.subjectName?.trim().toLowerCase())
        .filter(Boolean)
    ).size;
  }, [allResults]);

  const totalSubjects = programmeSubjects.length;

  const progress = totalSubjects > 0
    ? Math.min(100, (completedSubjects / totalSubjects) * 100)
    : 0;

  const excellentGrades = allResults.filter((item) =>
    ["A+", "A"].includes(
      String(item.result || "").trim().toUpperCase()
    )
  ).length;

  // Define achievements based on actual academic data.
  const achievements = useMemo(() => {
    return [
      {
        id: 1,
        title: "First Steps",
        description: "Save your first examination result.",
        icon: "🌱",
        condition: allResults.length >= 1,
        requirement: "1 saved result",
      },
      {
        id: 2,
        title: "Learning in Motion",
        description: "Complete at least 5 different subjects.",
        icon: "📚",
        condition: completedSubjects >= 5,
        requirement: "5 completed subjects",
      },
      {
        id: 3,
        title: "Halfway Hero",
        description: "Complete at least half of your programme subjects.",
        icon: "🎯",
        condition: totalSubjects > 0 && progress >= 50,
        requirement: "50% programme progress",
      },
      {
        id: 4,
        title: "Dean's List",
        description: "Achieve an average GPA of 3.50 or higher.",
        icon: "🏅",
        condition: allResults.length > 0 && currentGPA >= 3.5,
        requirement: "Average GPA of 3.50",
      },
      {
        id: 5,
        title: "Top Performer",
        description: "Earn an A or A+ in an examination.",
        icon: "⭐",
        condition: excellentGrades >= 1,
        requirement: "At least one A or A+",
      },
      {
        id: 6,
        title: "Semester Champion",
        description: "Save examination results for 3 semesters.",
        icon: "🏆",
        condition: semesters.length >= 3,
        requirement: "3 semesters with saved results",
      },
    ];
  }, [
    allResults,
    completedSubjects,
    totalSubjects,
    progress,
    currentGPA,
    excellentGrades,
    semesters,
  ]);

  const earnedCount = achievements.filter(
    (item) => item.condition
  ).length;

  if (loading) {
    return (
      <div className="achievement-loading">
        Loading your achievements...
      </div>
    );
  }

  if (!student) return null;

  return (
    <div className="achievement-page">

      {/* TOP HEADER */}
      <header className="achievement-header">
        <div>
          <span className="achievement-label">
            YOUR ACADEMIC JOURNEY
          </span>

          <h1>My Achievements 🏆</h1>

          <p>
            Every milestone is a step towards your success.
            Keep learning and celebrate your progress!
          </p>
        </div>

        <button
          className="achievement-back-btn"
          onClick={() => navigate("/")}
        >
          ← Back to Dashboard
        </button>
      </header>

      {/* SUMMARY */}
      <section className="achievement-summary">

        <div className="achievement-summary-icon">
          🏆
        </div>

        <div className="achievement-summary-content">
          <h2>{earnedCount} / {achievements.length}</h2>
          <p>Achievements unlocked</p>

          <div className="achievement-progress-track">
            <div
              className="achievement-progress-fill"
              style={{
                width: `${(earnedCount / achievements.length) * 100
                  }%`,
              }}
            />
          </div>

          <span>
            {Math.round(
              (earnedCount / achievements.length) * 100
            )}% achievements completed
          </span>
        </div>

      </section>

      {/* ACADEMIC STATISTICS */}
      <section className="achievement-stats">

        <div className="achievement-stat-card">
          <span>📊</span>
          <h3>{currentGPA.toFixed(2)}</h3>
          <p>Average GPA</p>
        </div>

        <div className="achievement-stat-card">
          <span>📚</span>
          <h3>{completedSubjects}</h3>
          <p>Completed Subjects</p>
        </div>

        <div className="achievement-stat-card">
          <span>🎓</span>
          <h3>{semesters.length}</h3>
          <p>Recorded Semesters</p>
        </div>

        <div className="achievement-stat-card">
          <span>⭐</span>
          <h3>{excellentGrades}</h3>
          <p>A / A+ Results</p>
        </div>

      </section>

      {/* ACHIEVEMENT COLLECTION */}
      <section className="achievement-collection">

        <div className="achievement-section-heading">
          <div>
            <h2>Your Achievement Collection</h2>
            <p>
              Unlock achievements by reaching your academic goals.
            </p>
          </div>

          <span>
            {earnedCount} unlocked
          </span>
        </div>

        <div className="achievement-grid">

          {achievements.map((achievement) => (
            <article
              key={achievement.id}
              className={`achievement-card ${achievement.condition ? "earned" : "locked"
                }`}
            >

              <div className="achievement-card-top">
                <div className="achievement-icon">
                  {achievement.icon}
                </div>

                {achievement.condition ? (
                  <span className="achievement-status unlocked">
                    ✓ Unlocked
                  </span>
                ) : (
                  <span className="achievement-status locked-status">
                    🔒 Locked
                  </span>
                )}
              </div>

              <h3>{achievement.title}</h3>

              <p>{achievement.description}</p>

              <div className="achievement-requirement">
                <span>Requirement</span>
                <strong>{achievement.requirement}</strong>
              </div>

            </article>
          ))}

        </div>
      </section>

      {/* MOTIVATION */}
      <section className="achievement-motivation">
        <div>🚀</div>

        <div>
          <h2>Keep Moving Forward!</h2>
          <p>
            Your achievements reflect your progress.
            Continue adding your semester results and
            completing subjects to unlock more milestones.
          </p>
        </div>
      </section>

    </div>
  );
}

export default AchievementsPage;
