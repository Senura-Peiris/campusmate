import React, { useEffect, useMemo, useState } from "react";
import { auth, db, storage } from "../firebase";
import "../styles/HomePage.css";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

import {
  doc,
  getDoc,
  updateDoc,
  collection,
  getDocs,
  writeBatch,
  deleteDoc,
  serverTimestamp,
  addDoc,
  Timestamp,
  onSnapshot,
  setDoc
} from "firebase/firestore";

import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from "firebase/storage";

import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  useNavigate,
  useLocation
} from "react-router-dom";

const getSubjectSemesterId = (subject) => {
  if (subject.semesterId) {
    return subject.semesterId;
  }

  const semesterNumber = Number(subject.semesterNumber);

  if (Number.isInteger(semesterNumber) && semesterNumber > 0) {
    return `semester-${semesterNumber}`;
  }

  const match = String(subject.semesterName || "").match(/(\d+)/);

  return match ? `semester-${match[1]}` : "unassigned";
};

function HomePage() {
  const navigate = useNavigate();
  const location = useLocation();

  const incomingSubject =
    location.state?.improvementSubject || null;

  const [student, setStudent] = useState(null);
  // ==========================================
  // EXAM NOTIFICATION STATES
  // ==========================================

  const [notifications, setNotifications] = useState([]);

  const [showNotifications, setShowNotifications] = useState(false);


  const [selectedAnalyticsSemester, setSelectedAnalyticsSemester] =
    useState("all");

  const chartColors = [
    "#4385F5",
    "#20B99A",
    "#A477F5",
    "#F5A742",
    "#EC6B91",
    "#26B6D5",
    "#7C91AA",
    "#E18A45",
    "#55A66B",
    "#B56BCB"
  ];
  const unreadNotificationCount = notifications.filter(
    notification => !notification.read
  ).length;
  const [semesters, setSemesters] = useState([]);
  // Programme subject semester filter
  const [programmeSemesterFilter, setProgrammeSemesterFilter] =
    useState("all");

  // Examination results PDF import
  const [resultPdfLoading, setResultPdfLoading] = useState(false);
  const [resultPdfName, setResultPdfName] = useState("");
  const [resultPdfPreview, setResultPdfPreview] = useState([]);
  const [resultPdfSemester, setResultPdfSemester] = useState("");
  const [resultPdfAcademicYear, setResultPdfAcademicYear] = useState("");


  // IMPORTANT: Programme subjects state
  const [programmeSubjects, setProgrammeSubjects] = useState([]);

  // Subject and module search
  const [programmeSubjectSearch, setProgrammeSubjectSearch] = useState("");
  const [subjectModuleSearch, setSubjectModuleSearch] = useState("");
  const [detectedProgrammeSemesterCount, setDetectedProgrammeSemesterCount] =
    useState(0);

  // Semester filter
  const [selectedSemesterFilter, setSelectedSemesterFilter] = useState("all");
  // Generate semester options using the registered semester count.

  const semesterOptions = useMemo(() => {
    const registeredCount = Number(
      student?.numberOfSemesters || 0
    );

    const savedSubjectCount = Math.max(
      0,
      ...programmeSubjects.map((subject) =>
        Number(
          subject.semesterNumber ||
          subject.semesterId?.match(/semester-(\d+)/)?.[1] ||
          0
        )
      )
    );

    const count = Math.max(
      registeredCount,
      detectedProgrammeSemesterCount,
      savedSubjectCount
    );

    if (!Number.isInteger(count) || count < 1) {
      return [];
    }

    return Array.from({ length: count }, (_, index) => ({
      id: `semester-${index + 1}`,
      semesterName: `Semester ${index + 1}`,
    }));

  }, [
    student?.numberOfSemesters,
    programmeSubjects,
    detectedProgrammeSemesterCount,
  ]);

  const [loading, setLoading] = useState(true);
  const [showSemesterForm, setShowSemesterForm] = useState(false);
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  // Editing states
  const [editingSubjectId, setEditingSubjectId] = useState(null);

  // Multiple programme subject selection
  const [selectedProgrammeSubjectIds, setSelectedProgrammeSubjectIds] =
    useState([]);

  // Bulk editing
  const [showBulkSubjectEdit, setShowBulkSubjectEdit] = useState(false);
  const [bulkEditRows, setBulkEditRows] = useState([]);
  const [bulkSubjectSaving, setBulkSubjectSaving] = useState(false);

  const [editingModuleId, setEditingModuleId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [modules, setModules] = useState([]);

  // Lecture materials
  const [lectureMaterials, setLectureMaterials] = useState({});
  const [uploadingSubjectId, setUploadingSubjectId] = useState(null);

  // =====================================
  // UNIVERSITY GRADING SYSTEM STATES
  // =====================================

  const [gradingScale, setGradingScale] = useState([]);

  const [showGradingScaleForm, setShowGradingScaleForm] =
    useState(false);

  const [editingGradeId, setEditingGradeId] = useState(null);

  const [gradeScaleSaving, setGradeScaleSaving] = useState(false);

  const [gradeData, setGradeData] = useState({
    grade: "",
    gpaValue: "",
  });
  // Multiple grading entries for bulk saving.
  const [bulkGradeRows, setBulkGradeRows] = useState([
    { grade: "", gpaValue: "" },
    { grade: "", gpaValue: "" },
    { grade: "", gpaValue: "" },
  ]);

  const filteredProgrammeSubjects = useMemo(() => {
    const search = programmeSubjectSearch.trim().toLowerCase();

    return programmeSubjects.filter((subject) => {
      const matchesSearch = subject.subjectName
        ?.toLowerCase()
        .includes(search);

      const semesterId =
        subject.semesterId ||
        (subject.semesterNumber
          ? `semester-${subject.semesterNumber}`
          : "");

      const matchesSemester =
        programmeSemesterFilter === "all" ||
        semesterId === programmeSemesterFilter;

      return matchesSearch && matchesSemester;
    });
  }, [
    programmeSubjects,
    programmeSubjectSearch,
    programmeSemesterFilter,
  ]);

  // Filter programme subjects by subject name.
  // This search also works with the existing module search.
  const filteredSemesterSubjects = useMemo(() => {
    const search = subjectModuleSearch.trim().toLowerCase();

    return programmeSubjects.filter((subject) =>
      subject.subjectName?.toLowerCase().includes(search)
    );
  }, [programmeSubjects, subjectModuleSearch]);

  // Group subjects according to their semesters.
  // Group subjects according to their semesters.
  const semesterGroups = useMemo(() => {
    const groups = semesterOptions.map((semester) => ({
      id: semester.id,
      title: semester.semesterName,
      academicYear: "",
      subjects: filteredSemesterSubjects.filter(
        subject => getSubjectSemesterId(subject) === semester.id
      ),
    }));

    const unassignedSubjects = filteredSemesterSubjects.filter(
      subject => getSubjectSemesterId(subject) === "unassigned"
    );

    if (unassignedSubjects.length > 0) {
      groups.push({
        id: "unassigned",
        title: "Unassigned Subjects",
        academicYear: "",
        subjects: unassignedSubjects,
      });
    }

    return groups;
  }, [semesterOptions, filteredSemesterSubjects]);

  // Apply the selected semester filter.
  const visibleSemesterGroups = useMemo(() => {
    return semesterGroups.filter((semester) => {
      const matchesSemester =
        selectedSemesterFilter === "all" ||
        semester.id === selectedSemesterFilter;

      // Hide empty semester cards while searching.
      const matchesSearch =
        !subjectModuleSearch.trim() || semester.subjects.length > 0;

      return matchesSemester && matchesSearch;
    });
  }, [
    semesterGroups,
    selectedSemesterFilter,
    subjectModuleSearch,
  ]);



  // Search modules
  const filteredModules = modules.filter((module) =>
    `${module.moduleNumber || ""} ${module.moduleName || ""}`
      .toLowerCase()
      .includes(subjectModuleSearch.toLowerCase())
  );

  // =====================================
  // MODULE MANAGEMENT STATES
  // =====================================

  const [showModuleForm, setShowModuleForm] = useState(false);

  const [moduleSaving, setModuleSaving] = useState(false);

  const [modulePdfLoading, setModulePdfLoading] = useState(false);

  const [showImportPreview, setShowImportPreview] = useState(false);

  const [extractedModules, setExtractedModules] = useState([]);

  const [moduleData, setModuleData] = useState({
    moduleNumber: "",
    moduleName: "",
    gpaValue: "",
  });

  // Add another empty grade row.
  const handleAddGradeRow = () => {
    setBulkGradeRows((previous) => [
      ...previous,
      { grade: "", gpaValue: "" },
    ]);
  };

  // Update a particular grade row.
  const handleBulkGradeChange = (index, field, value) => {
    setBulkGradeRows((previous) =>
      previous.map((row, i) =>
        i === index
          ? { ...row, [field]: field === "grade" ? value.toUpperCase() : value }
          : row
      )
    );
  };

  // Save all grading entries together.
  const handleBulkGradeSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;

    if (!user || gradeScaleSaving) return;

    // Remove completely empty rows.
    const enteredGrades = bulkGradeRows
      .filter(
        (row) =>
          row.grade.trim() !== "" ||
          row.gpaValue !== ""
      )
      .map((row) => ({
        grade: row.grade.trim().toUpperCase(),
        gpaValue: Number(row.gpaValue),
        rawGpa: row.gpaValue,
      }));

    if (enteredGrades.length === 0) {
      alert("Please enter at least one grade.");
      return;
    }

    // Validate every row.
    for (let i = 0; i < enteredGrades.length; i++) {
      const row = enteredGrades[i];

      if (!row.grade || row.rawGpa === "") {
        alert(`Please complete Grade Row ${i + 1}.`);
        return;
      }

      if (
        !Number.isFinite(row.gpaValue) ||
        row.gpaValue < 0 ||
        row.gpaValue > 4
      ) {
        alert(`Invalid GPA value in Grade Row ${i + 1}.`);
        return;
      }
    }

    // Check duplicates within the new entries.
    const newGradeNames = enteredGrades.map((item) => item.grade);

    if (new Set(newGradeNames).size !== newGradeNames.length) {
      alert("Duplicate grades found. Please enter each grade only once.");
      return;
    }

    // Check duplicates against existing Firestore entries.
    const existingGrades = gradingScale.map(
      (item) => item.grade.toUpperCase()
    );

    const duplicate = enteredGrades.find(
      (item) => existingGrades.includes(item.grade)
    );

    if (duplicate) {
      alert(`${duplicate.grade} already exists in your grading scale.`);
      return;
    }

    setGradeScaleSaving(true);

    try {
      const batch = writeBatch(db);

      const newGrades = [];

      enteredGrades.forEach((item) => {
        const gradeRef = doc(
          collection(
            db,
            "users",
            user.uid,
            "gradingScale"
          )
        );

        const gradeDocument = {
          grade: item.grade,
          gpaValue: Number(item.gpaValue.toFixed(2)),
          createdAt: serverTimestamp(),
        };

        batch.set(gradeRef, gradeDocument);

        newGrades.push({
          id: gradeRef.id,
          grade: item.grade,
          gpaValue: Number(item.gpaValue.toFixed(2)),
        });
      });

      // Save all grades in one batch operation.
      await batch.commit();

      setGradingScale((previous) => [
        ...previous,
        ...newGrades,
      ]);

      setBulkGradeRows([
        { grade: "", gpaValue: "" },
        { grade: "", gpaValue: "" },
        { grade: "", gpaValue: "" },
      ]);

      setShowGradingScaleForm(false);

      alert("All grading entries saved successfully!");

    } catch (error) {
      console.error("Bulk grading scale saving error:", error);

      alert("Unable to save grading entries. Please try again.");

    } finally {
      setGradeScaleSaving(false);
    }
  };

  // Remove a grade row.
  const handleRemoveGradeRow = (index) => {
    setBulkGradeRows((previous) =>
      previous.filter((_, i) => i !== index)
    );
  };
  const [semesterData, setSemesterData] = useState({
    semesterName: "",
    academicYear: "",
    subjects: [{ subjectName: "", gpaValue: "", result: "" }],
  });


  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

  const [subjectData, setSubjectData] = useState({
    subjectName: "",
    creditHours: "",
    targetGrade: "",
    semesterId: "",
  });
  // Bulk programme subject entry
  const [bulkSemesterId, setBulkSemesterId] = useState("");

  const [bulkProgrammeRows, setBulkProgrammeRows] = useState([
    {
      subjectName: "",
      creditHours: "",
      targetGrade: "",
      subjectCode: "",
    },
  ]);
  const [programmePdfLoading, setProgrammePdfLoading] =
    useState(false);

  const [programmePdfName, setProgrammePdfName] =
    useState("");

  const [programmePdfHasSemesters, setProgrammePdfHasSemesters] =
    useState(false);
  // =====================================
  // CAMPUSMATE GLOBAL THEME
  // Shared with IndexPage.jsx
  // =====================================

  // Restore the previously selected theme.
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem("campusmate-theme") || "dark";
  });

  // Apply and save the selected theme.
  useEffect(() => {
    localStorage.setItem("campusmate-theme", theme);

    document.documentElement.dataset.theme = theme;
    document.body.dataset.theme = theme;
  }, [theme]);

  // Toggle between light and dark themes.
  const toggleTheme = () => {
    setTheme((previousTheme) =>
      previousTheme === "dark" ? "light" : "dark"
    );
  };

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {

      if (!user) {
        navigate("/login-register", { replace: true });
        return;
      }

      try {
        // Get student profile
        const studentRef = doc(db, "users", user.uid);
        const studentSnap = await getDoc(studentRef);

        if (!studentSnap.exists()) {
          await signOut(auth);
          navigate("/login-register", { replace: true });
          return;
        }

        const studentData = studentSnap.data();

        if (studentData.role !== "student") {
          await signOut(auth);
          navigate("/login-register", { replace: true });
          return;
        }

        if (!active) return;

        // Display the student profile first
        setStudent(studentData);

        // Load semester results independently
        try {
          const semesterSnap = await getDocs(
            collection(db, "users", user.uid, "semesters")
          );

          if (active) {
            setSemesters(
              semesterSnap.docs.map((item) => ({
                id: item.id,
                ...item.data(),
              }))
            );
          }
        } catch (error) {
          console.error("Semester loading error:", error);
          if (active) setSemesters([]);
        }

        // Load programme subjects
        try {
          const subjectSnap = await getDocs(
            collection(db, "users", user.uid, "programmeSubjects")
          );

          if (active) {
            const subjects = subjectSnap.docs.map((item) => ({
              id: item.id,
              ...item.data(),
            }));

            setProgrammeSubjects(subjects);

            await loadLectureMaterials(user.uid, subjects);
          }
        } catch (error) {
          console.error("Programme subjects loading error:", error);

          if (active) {
            setProgrammeSubjects([]);
            setLectureMaterials({});
          }
        }

        // Load student's module list
        try {
          const moduleSnap = await getDocs(
            collection(db, "users", user.uid, "modules")
          );

          if (active) {
            setModules(
              moduleSnap.docs.map((item) => ({
                id: item.id,
                ...item.data(),
              }))
            );
          }
        }
        catch (error) {
          console.error("Module loading error:", error);
          if (active) setModules([]);
        }


        // =====================================
        // LOAD STUDENT'S UNIVERSITY GRADING SCALE
        // =====================================

        try {
          const gradingSnap = await getDocs(
            collection(
              db,
              "users",
              user.uid,
              "gradingScale"
            )
          );

          if (active) {
            setGradingScale(
              gradingSnap.docs.map((item) => ({
                id: item.id,
                ...item.data(),
              }))
            );
          }

        } catch (error) {
          console.error("Grading scale loading error:", error);

          if (active) {
            setGradingScale([]);
          }
        }
      }
      catch (error) {
        console.error("Student profile loading error:", error);

        if (active) {
          alert(`Dashboard error: ${error.code || error.message}`);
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

  // ==========================================
  // REAL-TIME EXAM NOTIFICATIONS
  // ==========================================

  useEffect(() => {

    const user = auth.currentUser;

    if (!user || !student) return;

    const examsRef = collection(
      db,
      "users",
      user.uid,
      "exams"
    );

    const notificationsRef = collection(
      db,
      "users",
      user.uid,
      "notifications"
    );

    // ======================================
    // LISTEN TO EXAMINATION CHANGES
    // ======================================

    const unsubscribeExams = onSnapshot(
      examsRef,
      async (snapshot) => {

        const now = new Date();

        const todayKey = [
          now.getFullYear(),
          String(now.getMonth() + 1).padStart(2, "0"),
          String(now.getDate()).padStart(2, "0")
        ].join("-");

        for (const examDocument of snapshot.docs) {

          const exam = examDocument.data();

          const examDate = exam.examAt?.toDate
            ? exam.examAt.toDate()
            : new Date(exam.examAt);

          // Ignore completed or invalid examinations.
          if (
            Number.isNaN(examDate.getTime()) ||
            examDate <= now
          ) {
            continue;
          }

          // Unique notification for this exam and date.
          const notificationId =
            `exam-${examDocument.id}-${todayKey}`;

          const notificationRef = doc(
            db,
            "users",
            user.uid,
            "notifications",
            notificationId
          );

          try {

            const existingNotification = await getDoc(
              notificationRef
            );

            // Do not create a duplicate reminder.
            if (!existingNotification.exists()) {

              await setDoc(notificationRef, {

                type: "exam_reminder",

                examId: examDocument.id,

                title: "Examination Reminder",

                message: `${exam.examName} - ${exam.subjectName}`,

                examName: exam.examName,

                subjectName: exam.subjectName,

                examAt: examDate,

                location: exam.location || "",

                read: false,

                createdAt: serverTimestamp()

              });

            }

          } catch (error) {

            console.error(
              "Unable to create exam reminder:",
              error
            );

          }

        }

      },
      (error) => {
        console.error("Exam listener error:", error);
      }
    );

    // ======================================
    // LISTEN TO NOTIFICATIONS IN REAL TIME
    // ======================================

    const unsubscribeNotifications = onSnapshot(
      notificationsRef,
      (snapshot) => {

        const notificationList = snapshot.docs.map(item => ({
          id: item.id,
          ...item.data()
        }));

        notificationList.sort((a, b) => {

          const dateA = a.createdAt?.toDate
            ? a.createdAt.toDate()
            : new Date(a.createdAt || 0);

          const dateB = b.createdAt?.toDate
            ? b.createdAt.toDate()
            : new Date(b.createdAt || 0);

          return dateB - dateA;

        });

        setNotifications(notificationList);

      },
      (error) => {
        console.error(
          "Notification listener error:",
          error
        );
      }
    );

    return () => {
      unsubscribeExams();
      unsubscribeNotifications();
    };

  }, [student]);
  // Collect all semester results and calculate GPA
  // using the student's own university grading scale.

  // =====================================
  // FILTER RESULTS USING ACTIVE PROGRAMME SUBJECTS
  // =====================================

  const allResults = useMemo(() => {

    const activeSubjectsById = new Map(
      programmeSubjects.map((subject) => [
        subject.id,
        subject,
      ])
    );

    const activeSubjectsByName = new Map(
      programmeSubjects.map((subject) => [
        subject.subjectName?.trim().toLowerCase(),
        subject,
      ])
    );

    return semesters.flatMap((semester) =>
      (semester.subjects || []).flatMap((subject) => {

        // First match by Firestore programme subject ID.
        let programmeSubject = subject.programmeSubjectId
          ? activeSubjectsById.get(subject.programmeSubjectId)
          : null;

        // Fallback for older examination records without a matching ID.
        if (!programmeSubject) {
          programmeSubject = activeSubjectsByName.get(
            subject.subjectName?.trim().toLowerCase()
          );
        }

        // IMPORTANT:
        // Ignore results whose programme subjects no longer exist.
        if (!programmeSubject) {
          return [];
        }

        const matchingGrade = gradingScale.find(
          (item) =>
            item.grade?.toUpperCase() ===
            subject.result?.toUpperCase()
        );

        return [{
          ...subject,

          semesterId: semester.id,

          programmeSubjectId: programmeSubject.id,

          subjectName: programmeSubject.subjectName,

          creditHours: Number(
            programmeSubject.creditHours ?? 0
          ),

          gpaValue: matchingGrade
            ? Number(matchingGrade.gpaValue)
            : Number(subject.gpaValue ?? 0),

          semesterName: semester.semesterName,

          academicYear: semester.academicYear,

          semesterCreatedAt: semester.createdAt,
        }];
      })
    );

  }, [semesters, gradingScale, programmeSubjects]);


  // ==========================================
  // SEMESTER & SUBJECT ANALYTICS
  // PLACE AFTER allResults
  // ==========================================

  const semesterAnalytics = useMemo(() => {

    const totalCredits = programmeSubjects.reduce(
      (sum, subject) =>
        sum + Math.max(0, Number(subject.creditHours || 0)),
      0
    );

    // Calculate semester subject distribution
    const semesterData = semesterOptions.map((semester) => {

      const subjects = programmeSubjects.filter((subject) =>
        subject.semesterId === semester.id ||
        `semester-${subject.semesterNumber}` === semester.id
      );

      const credits = subjects.reduce(
        (sum, subject) =>
          sum + Math.max(0, Number(subject.creditHours || 0)),
        0
      );

      return {
        ...semester,
        subjectCount: subjects.length,
        totalCredits: credits,
        subjects,
      };
    });

    const maxSubjects = Math.max(
      1,
      ...semesterData.map(semester => semester.subjectCount)
    );

    // Calculate subject credit weighting
    const weightedSubjects = programmeSubjects
      .map((subject) => {

        const credits = Math.max(
          0,
          Number(subject.creditHours || 0)
        );

        const result = allResults
          .filter(item =>
            item.programmeSubjectId === subject.id
          )
          .sort((a, b) => {

            const dateA = a.semesterCreatedAt?.toDate
              ? a.semesterCreatedAt.toDate().getTime()
              : 0;

            const dateB = b.semesterCreatedAt?.toDate
              ? b.semesterCreatedAt.toDate().getTime()
              : 0;

            return dateB - dateA;
          })[0];

        return {
          ...subject,
          credits,

          weight: totalCredits > 0
            ? (credits / totalCredits) * 100
            : 0,

          achievedGpa: result
            ? Number(result.gpaValue)
            : null,
        };
      })
      .filter(subject => subject.credits > 0)
      .sort((a, b) => b.credits - a.credits);

    const mostSubjectsSemester = semesterData.length
      ? [...semesterData].sort(
        (a, b) => b.subjectCount - a.subjectCount
      )[0]
      : null;

    const highestCreditSubject = weightedSubjects[0] || null;

    return {
      totalSemesters: semesterOptions.length,
      totalSubjects: programmeSubjects.length,
      totalCredits,
      maxSubjects,
      semesterData,
      weightedSubjects,
      mostSubjectsSemester,
      highestCreditSubject,
    };

  }, [
    semesterOptions,
    programmeSubjects,
    allResults,
  ]);


  const subjectDistribution = useMemo(() => {
    // Read registered academic years.
    const startYear = Number(student?.startYear || 0);

    const graduationYear = Number(student?.finalYear || 0);
    const semesters = semesterAnalytics.semesterData.map((semester) => {
      const semesterNumber = Number(
        String(semester.id).match(/semester-(\d+)/)?.[1] || 0
      );

      // Get completed results for this semester.
      const results = semester.subjects
        .map(subject =>
          allResults.find(
            result =>
              result.programmeSubjectId === subject.id &&
              result.semesterId === semester.id
          )
        )
        .filter(Boolean);

      const credits = results.reduce(
        (sum, result) =>
          sum + Math.max(0, Number(result.creditHours || 0)),
        0
      );

      const gradePoints = results.reduce(
        (sum, result) =>
          sum +
          Number(result.gpaValue || 0) *
          Number(result.creditHours || 0),
        0
      );

      return {
        ...semester,
        semesterNumber,
        completedCredits: credits,
        gradePoints,
        semesterGpa: credits > 0 ? gradePoints / credits : null,
      };
    });

    const totalGradePoints = semesters.reduce(
      (sum, semester) => sum + semester.gradePoints,
      0
    );

    const completedSemesters = semesters.filter(
      semester => semester.completedCredits > 0
    );

    const populatedSemesters = semesters.filter(
      semester => semester.subjectCount > 0
    );

    const highestSubjects = populatedSemesters.length
      ? Math.max(...populatedSemesters.map(s => s.subjectCount))
      : 0;

    const lowestSubjects = populatedSemesters.length
      ? Math.min(...populatedSemesters.map(s => s.subjectCount))
      : 0;

    const mostSubjects = populatedSemesters.filter(
      s => s.subjectCount === highestSubjects
    );

    const leastSubjects = populatedSemesters.filter(
      s => s.subjectCount === lowestSubjects
    );

    const highestGpaSemester = [...completedSemesters].sort(
      (a, b) => b.semesterGpa - a.semesterGpa
    )[0] || null;

    const highestContributionSemester = [...semestersWithContribution]
      .filter(semester => semester.completedCredits > 0)
      .sort((a, b) => b.gpaContribution - a.gpaContribution)[0] || null;

    const semestersWithContribution = semesters.map(semester => ({
      ...semester,
      gpaContribution: totalGradePoints > 0
        ? (semester.gradePoints / totalGradePoints) * 100
        : 0,
    }));

    // Two semesters represent one academic year.
    const duration = startYear && graduationYear >= startYear
      ? (graduationYear - startYear + 1) * 2
      : 0;

    const totalSemesters = Math.max(
      semesters.length,
      Number(student?.numberOfSemesters || 0),
      duration
    );

    const academicYears = Array.from(
      { length: Math.ceil(totalSemesters / 2) },
      (_, index) => {
        const firstSemester = index * 2 + 1;

        const yearSemesters = semestersWithContribution.filter(
          semester =>
            semester.semesterNumber === firstSemester ||
            semester.semesterNumber === firstSemester + 1
        );

        return {
          year: index + 1,
          calendarYear: startYear ? startYear + index : null,
          semesters: yearSemesters,
          subjectCount: yearSemesters.reduce(
            (sum, semester) => sum + semester.subjectCount,
            0
          ),
        };
      }
    );

    return {
      semesters: semestersWithContribution,
      academicYears,
      startYear,
      graduationYear,
      mostSubjects,
      leastSubjects,
      highestGpaSemester,
      highestContributionSemester,
      totalSubjects: programmeSubjects.length,
    };

  }, [
    student,
    semesterAnalytics,
    allResults,
    programmeSubjects
  ]);



  // =====================================
  // CREDIT-WEIGHTED CUMULATIVE GPA
  // =====================================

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

  // =====================================
  // INDIVIDUAL SEMESTER GPA
  // =====================================

  // =====================================
  // UPDATED INDIVIDUAL SEMESTER GPA
  // =====================================

  // ==========================================
  // MARK NOTIFICATION AS READ
  // ==========================================

  const markNotificationAsRead = async (notificationId) => {

    const user = auth.currentUser;

    if (!user) return;

    try {

      await updateDoc(
        doc(
          db,
          "users",
          user.uid,
          "notifications",
          notificationId
        ),
        {
          read: true
        }
      );

    } catch (error) {

      console.error(
        "Unable to update notification:",
        error
      );

    }

  };
  const semesterGpaSummaries = useMemo(() => {

    return semesters.map((semester) => {

      const semesterResults = allResults.filter(
        (item) => item.semesterId === semester.id
      );

      let totalGradePoints = 0;
      let totalCredits = 0;

      semesterResults.forEach((item) => {

        const gradePoint = Number(item.gpaValue);
        const credits = Number(item.creditHours);

        if (
          Number.isFinite(gradePoint) &&
          Number.isFinite(credits) &&
          credits > 0
        ) {
          totalGradePoints += gradePoint * credits;
          totalCredits += credits;
        }

      });

      return {
        semesterId: semester.id,
        semesterName: semester.semesterName,
        totalCredits,

        semesterGPA:
          totalCredits > 0
            ? totalGradePoints / totalCredits
            : 0,
      };

    });

  }, [semesters, allResults]);
  // =====================================
  // UPDATED SUBJECT COMPLETION & PROGRESS
  // =====================================

  const completedCount = new Set(
    allResults.map((item) => item.programmeSubjectId)
  ).size;

  const totalSubjects = programmeSubjects.length;

  const pendingCount = Math.max(
    0,
    totalSubjects - completedCount
  );

  const progress =
    totalSubjects > 0
      ? Math.min(
        100,
        (completedCount / totalSubjects) * 100
      )
      : 0;


  const gradeCounts = useMemo(() => {
    const counts = {};

    allResults.forEach((item) => {
      const grade = item.result || "Other";
      counts[grade] = (counts[grade] || 0) + 1;
    });

    return counts;
  }, [allResults]);

  const gradeColors = {
    "A+": "#16a36a",
    A: "#31b783",
    "A-": "#69c9a2",
    "B+": "#4788d5",
    B: "#679ee0",
    "B-": "#91b7e7",
    "C+": "#e1a544",
    C: "#edbd69",
    "C-": "#e9cb92",
    D: "#dc7777",
    F: "#cc4444",
  };

  const gradeTotal = allResults.length;

  const pieBackground = useMemo(() => {
    if (!gradeTotal) return "#e9edf4";

    let current = 0;

    const segments = Object.entries(gradeCounts).map(([grade, count]) => {
      const start = current;
      current += (count / gradeTotal) * 100;

      return `${gradeColors[grade] || "#8c95a8"} ${start}% ${current}%`;
    });

    return `conic-gradient(${segments.join(", ")})`;
  }, [gradeCounts, gradeTotal]);

  // Find the latest saved result for each programme subject.
  const subjectPerformance = useMemo(() => {
    return programmeSubjects.map((subject) => {
      const matchingResults = allResults.filter(
        (item) =>
          item.subjectName?.trim().toLowerCase() ===
          subject.subjectName?.trim().toLowerCase()
      );

      const latestResult = matchingResults[matchingResults.length - 1];

      const achievedGpa = latestResult
        ? Number(latestResult.gpaValue)
        : null;

      const targetGradeEntry = gradingScale.find(
        (item) => item.grade === subject.targetGrade
      );

      const targetGradeGpa = targetGradeEntry
        ? Number(targetGradeEntry.gpaValue)
        : null;

      return {
        ...subject,
        achievedGpa,
        result: latestResult?.result || "",
        needsImprovement:
          achievedGpa !== null && targetGradeGpa !== null &&
          achievedGpa < targetGradeGpa,
        pending: achievedGpa === null,
      };
    });
  }, [programmeSubjects, allResults, gradingScale]);

  const weakSubjects = subjectPerformance
    .filter((subject) => subject.needsImprovement)
    .sort((a, b) => a.achievedGpa - b.achievedGpa);

  const pendingSubjects = subjectPerformance.filter(
    (subject) => subject.pending
  );



  const handleExamResultsPdfUpload = async (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (file.type !== "application/pdf") {
      alert("Please upload a PDF file.");
      e.target.value = "";
      return;
    }

    if (!programmeSubjects.length) {
      alert("Please add your programme subjects first.");
      e.target.value = "";
      return;
    }

    if (!gradingScale.length) {
      alert("Please configure your grading scale first.");
      e.target.value = "";
      return;
    }

    setResultPdfLoading(true);
    setResultPdfName(file.name);
    setResultPdfPreview([]);

    try {
      const buffer = await file.arrayBuffer();

      const pdf = await pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
      }).promise;

      const extractedResults = [];
      const extractedSubjectIds = new Set();

      // =========================================
      // TEXT NORMALIZATION
      // =========================================

      const normalizeText = (value) =>
        String(value || "")
          .toLowerCase()
          .replace(/[^\w\s]/g, " ")
          .replace(/\s+/g, " ")
          .trim();

      const normalizeGrade = (value) =>
        String(value || "")
          .trim()
          .toUpperCase()
          .replace(/[−–]/g, "-")
          .replace(/\s+/g, "");

      // Sort longest grades first (B+ before B).
      const sortedGrades = [...gradingScale]
        .filter((item) => item.grade?.trim())
        .sort(
          (a, b) =>
            b.grade.length - a.grade.length
        );

      // =========================================
      // GRADE MATCHING
      // =========================================



      const findGradeInText = (text) => {

        const normalized = String(text || "")
          .toUpperCase()
          .replace(/[−–]/g, "-");

        for (const grade of sortedGrades) {

          const gradeValue = normalizeGrade(grade.grade);

          // Escape each character independently.
          // This safely handles A+, B+, C+, A-, etc.
          const flexibleGrade = [...gradeValue]
            .map((character) =>
              character.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
            )
            .join("\\s*");

          const regex = new RegExp(
            `(?:^|[^A-Z0-9])${flexibleGrade}(?=$|[^A-Z0-9])`,
            "i"
          );

          if (regex.test(normalized)) {
            return grade;
          }
        }

        return null;
      };

      // =========================================
      // PROCESS PDF PAGES
      // =========================================

      for (
        let pageNumber = 1;
        pageNumber <= pdf.numPages;
        pageNumber++
      ) {

        const page = await pdf.getPage(pageNumber);

        const viewport = page.getViewport({ scale: 1 });

        const content = await page.getTextContent();

        const items = content.items
          .filter(
            (item) =>
              item.str &&
              item.str.trim()
          )
          .map((item) => ({
            text: item.str.trim(),
            x: item.transform[4],
            y: viewport.height - item.transform[5],
          }));

        const pageText = items
          .map((item) => item.text)
          .join(" ");

        // Detect academic year.
        const yearMatch = pageText.match(
          /\b20\d{2}\s*[-/]\s*(?:20)?\d{2}\b/
        );

        const detectedAcademicYear = yearMatch
          ? yearMatch[0].replace(/\s+/g, "")
          : "";

        // =========================================
        // MATCH EACH REGISTERED PROGRAMME SUBJECT
        // =========================================

        for (const programmeSubject of programmeSubjects) {

          if (extractedSubjectIds.has(programmeSubject.id)) {
            continue;
          }

          const subjectName = normalizeText(
            programmeSubject.subjectName
          );

          const subjectCode = normalizeText(
            programmeSubject.subjectCode
          );

          // =====================================
          // STEP 1: FIND SUBJECT CODE FIRST
          // =====================================

          let anchor = null;

          if (subjectCode) {

            anchor = items.find((item) => {

              const normalizedItem = normalizeText(
                item.text
              );

              return (
                normalizedItem === subjectCode ||
                new RegExp(
                  `(?:^|\\s)${subjectCode.replace(
                    /[.*+?^${}()|[\]\\]/g,
                    "\\$&"
                  )}(?:$|\\s)`,
                  "i"
                ).test(normalizedItem)
              );

            });

          }

          // =====================================
          // STEP 2: FALLBACK TO SUBJECT NAME
          // =====================================

          if (!anchor && subjectName) {

            const possibleAnchors = items.filter((item) => {

              const normalizedItem = normalizeText(
                item.text
              );

              // Prefer the subject column, not the
              // grade/semester summary columns.
              const isSubjectColumn =
                item.x >= viewport.width * 0.10 &&
                item.x <= viewport.width * 0.65;

              return (
                isSubjectColumn &&
                (
                  normalizedItem === subjectName ||
                  (
                    subjectName.length > 3 &&
                    normalizedItem.includes(subjectName)
                  )
                )
              );

            });

            if (possibleAnchors.length) {
              anchor = possibleAnchors[0];
            }
          }

          if (!anchor) {

            console.warn(
              "Subject not found in PDF:",
              programmeSubject.subjectName,
              programmeSubject.subjectCode
            );

            continue;
          }

          // =====================================
          // STEP 3: COLLECT NEARBY TABLE CELLS
          // =====================================

          // Do not depend on PDF.js grouping the
          // complete table row into one text line.
          const getNearbyText = (tolerance) => {

            return items
              .filter(
                (item) =>
                  Math.abs(item.y - anchor.y) <= tolerance
              )
              .sort((a, b) => a.x - b.x)
              .map((item) => item.text)
              .join(" ");

          };

          // First try the closest baseline.
          let nearbyText = getNearbyText(9);

          let matchingGrade = findGradeInText(
            nearbyText
          );

          // If PDF.js positioned the grade cell
          // slightly differently, expand the search.
          if (!matchingGrade) {

            nearbyText = getNearbyText(15);

            matchingGrade = findGradeInText(
              nearbyText
            );

          }

          // =====================================
          // STEP 4: CHECK RESULT
          // =====================================

          if (!matchingGrade) {

            console.warn(
              "Subject found, but grade not detected:",
              {
                subject: programmeSubject.subjectName,
                subjectCode: programmeSubject.subjectCode,
                anchor,
                nearbyText,
                pageNumber,
              }
            );

            continue;
          }

          // =====================================
          // STEP 5: GET REGISTERED SEMESTER
          // =====================================

          const semesterNumber =
            Number(programmeSubject.semesterNumber) ||
            Number(
              programmeSubject.semesterId?.match(
                /semester-(\d+)/
              )?.[1]
            ) ||
            null;

          const semesterName =
            semesterNumber
              ? `Semester ${semesterNumber}`
              : "";

          // =====================================
          // STEP 6: CREATE EXTRACTED RESULT
          // =====================================

          const result = {

            programmeSubjectId: programmeSubject.id,

            subjectCode:
              programmeSubject.subjectCode || "",

            subjectName:
              programmeSubject.subjectName,

            creditHours:
              Number(programmeSubject.creditHours),

            result:
              matchingGrade.grade,

            gpaValue:
              Number(matchingGrade.gpaValue),

            semesterName,

            academicYear:
              detectedAcademicYear,

            source: "pdf",

          };

          extractedResults.push(result);

          extractedSubjectIds.add(
            programmeSubject.id
          );

          console.log(
            "SUCCESSFULLY EXTRACTED SUBJECT:",
            result
          );

        }
      }

      // =========================================
      // FINAL RESULTS
      // =========================================

      if (!extractedResults.length) {

        alert(
          "No examination results could be matched. Check the browser console for details."
        );

        return;
      }

      setResultPdfPreview(extractedResults);

      const firstYear = extractedResults.find(
        (item) => item.academicYear
      )?.academicYear || "";

      setResultPdfAcademicYear(firstYear);

      const missingSubjects = programmeSubjects.filter(
        (subject) =>
          !extractedSubjectIds.has(subject.id)
      );

      console.log(
        "EXTRACTED RESULTS:",
        extractedResults
      );

      console.log(
        "MISSING SUBJECTS:",
        missingSubjects.map((subject) => ({
          name: subject.subjectName,
          code: subject.subjectCode,
        }))
      );

      // Special IOT debugging.
      const iotResult = extractedResults.find(
        (item) =>
          item.subjectCode?.toUpperCase() === "SE009" ||
          item.subjectName?.trim().toLowerCase() === "iot"
      );

      if (iotResult) {
        console.log(
          "IOT RESULT SUCCESSFULLY DETECTED:",
          iotResult
        );
      } else {
        console.warn(
          "IOT RESULT WAS NOT DETECTED. Check subject code and nearby PDF text."
        );
      }

      alert(
        `${extractedResults.length} examination results detected successfully. Review them before saving.`
      );

    } catch (error) {

      console.error(
        "PDF examination result extraction error:",
        error
      );

      alert(
        "Unable to analyse the PDF. Check the browser console."
      );

    } finally {

      setResultPdfLoading(false);

      e.target.value = "";

    }
  };
  const handleSaveImportedResults = async () => {
    const user = auth.currentUser;

    if (!user || saving) return;

    if (!resultPdfPreview.length) {
      alert("No examination results to save.");
      return;
    }

    if (!resultPdfAcademicYear.trim()) {
      alert("Please enter the academic year.");
      return;
    }

    // Assign semester from the PDF, registered subject,
    // or the user's fallback semester selection.
    const preparedResults = resultPdfPreview.map((item) => {
      const semesterName =
        item.semesterName ||
        resultPdfSemester;

      return {
        ...item,
        semesterName,
        academicYear: resultPdfAcademicYear.trim(),
      };
    });

    const missingSemester = preparedResults.find(
      (item) => !item.semesterName
    );

    if (missingSemester) {
      alert(
        `Please select a semester for ${missingSemester.subjectName}.`
      );
      return;
    }

    setSaving(true);

    try {
      const batch = writeBatch(db);
      const uploadRecord = {
        fileName: resultPdfName || "Examination Results PDF",
        uploadedAt: new Date(),
        source: "pdf",
      };

      const groups = {};

      preparedResults.forEach((item) => {
        const key = `${item.semesterName}_${item.academicYear}`;

        if (!groups[key]) {
          groups[key] = [];
        }

        groups[key].push({
          programmeSubjectId: item.programmeSubjectId,
          subjectName: item.subjectName,
          creditHours: item.creditHours,
          result: item.result,
          gpaValue: item.gpaValue,
        });
      });

      const updatedSemesters = [...semesters];

      for (const [key, subjects] of Object.entries(groups)) {
        const [semesterName, academicYear] = key.split("_");

        const existingSemester = updatedSemesters.find(
          (item) =>
            item.semesterName === semesterName &&
            item.academicYear === academicYear
        );

        let finalSubjects = [...subjects];

        if (existingSemester) {
          const existingSubjects = existingSemester.subjects || [];


          const subjectMap = new Map(
            existingSubjects.map((subject) => [
              subject.subjectName.trim().toLowerCase(),
              subject,
            ])
          );

          // Add or update imported results without duplicates.
          subjects.forEach((subject) => {
            const subjectKey = subject.subjectName
              .trim()
              .toLowerCase();

            subjectMap.set(subjectKey, {
              ...subjectMap.get(subjectKey),
              ...subject,
            });
          });

          finalSubjects = Array.from(subjectMap.values());


          batch.update(
            doc(
              db,
              "users",
              user.uid,
              "semesters",
              existingSemester.id
            ),
            {
              subjects: finalSubjects,

              // Latest upload information
              fileName: uploadRecord.fileName,
              uploadedAt: uploadRecord.uploadedAt,
              source: "pdf",

              // Preserve previous upload records
              uploadHistory: [
                ...(existingSemester.uploadHistory || []),
                uploadRecord,
              ],

              updatedAt: serverTimestamp(),
            }
          );

          const index = updatedSemesters.findIndex(
            (item) => item.id === existingSemester.id
          );
          updatedSemesters[index] = {
            ...existingSemester,
            subjects: finalSubjects,
            fileName: uploadRecord.fileName,
            uploadedAt: uploadRecord.uploadedAt,
            source: "pdf",
            uploadHistory: [
              ...(existingSemester.uploadHistory || []),
              uploadRecord,
            ],
          };

        } else {
          const semesterRef = doc(
            collection(db, "users", user.uid, "semesters")
          );

          const semesterDocument = {
            semesterName,
            academicYear,
            subjects: finalSubjects,

            fileName: uploadRecord.fileName,
            uploadedAt: uploadRecord.uploadedAt,
            source: "pdf",

            uploadHistory: [uploadRecord],

            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };

          batch.set(semesterRef, semesterDocument);

          updatedSemesters.push({
            id: semesterRef.id,
            ...semesterDocument,
            createdAt: new Date(),
          });
        }
      }

      await batch.commit();

      setSemesters(updatedSemesters);

      setResultPdfPreview([]);
      setResultPdfName("");
      setResultPdfSemester("");
      setResultPdfAcademicYear("");

      alert(
        `${preparedResults.length} examination results saved successfully!`
      );

    } catch (error) {
      console.error("Saving imported examination results:", error);

      alert("Unable to save the imported examination results.");

    } finally {
      setSaving(false);
    }
  };
  // Save semester examination results using
  // the student's configured university grading scale.

  const handleSemesterSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;

    if (!user || saving) return;

    if (!gradingScale.length) {
      alert(
        "Please configure your university grading scale first."
      );
      return;
    }

    if (
      !semesterData.semesterName.trim() ||
      !semesterData.academicYear.trim()
    ) {
      alert("Please enter semester name and academic year.");
      return;
    }

    const validSubjects = semesterData.subjects.every((subject) => {
      const programmeSubject = programmeSubjects.find(
        (item) =>
          item.subjectName.trim().toLowerCase() ===
          subject.subjectName.trim().toLowerCase()
      );

      const selectedGrade = gradingScale.find(
        (item) =>
          item.grade.toUpperCase() ===
          subject.result.toUpperCase()
      );

      return (
        subject.subjectName.trim() &&
        programmeSubject &&
        Number(programmeSubject.creditHours) > 0 &&
        selectedGrade
      );
    });

    if (!validSubjects) {
      alert(
        "Please ensure every subject is registered in My Programme Subjects, has valid credits, and has a valid grade."
      );
      return;
    }

    setSaving(true);

    try {
      const newSemester = {
        semesterName: semesterData.semesterName.trim(),
        academicYear: semesterData.academicYear.trim(),

        subjects: semesterData.subjects.map((subject) => {
          const programmeSubject = programmeSubjects.find(
            (item) =>
              item.subjectName.trim().toLowerCase() ===
              subject.subjectName.trim().toLowerCase()
          );

          const selectedGrade = gradingScale.find(
            (item) =>
              item.grade.toUpperCase() ===
              subject.result.toUpperCase()
          );

          return {
            programmeSubjectId: programmeSubject.id,

            subjectName: programmeSubject.subjectName,

            creditHours: Number(programmeSubject.creditHours),

            result: selectedGrade.grade,

            gpaValue: Number(selectedGrade.gpaValue),
          };
        }),
        source: "manual",
        fileName: "",
        uploadedAt: null,
        uploadHistory: [],

        createdAt: serverTimestamp(),
      };

      const ref = await addDoc(
        collection(db, "users", user.uid, "semesters"),
        newSemester
      );

      setSemesters((previous) => [
        ...previous,
        {
          id: ref.id,
          ...newSemester,
          createdAt: new Date(),
        },
      ]);

      setSemesterData({
        semesterName: "",
        academicYear: "",
        subjects: [
          { subjectName: "", gpaValue: "", result: "" },
        ],
      });

      setShowSemesterForm(false);

      alert("Semester examination results saved successfully!");

    } catch (error) {
      console.error("Semester saving error:", error);
      alert("Unable to save semester results.");
    } finally {
      setSaving(false);
    }
  };


  const getDateMillis = (value) => {
    if (!value) return 0;

    if (value?.toDate) {
      return value.toDate().getTime();
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
      ? 0
      : date.getTime();
  };


  // =====================================================
  // SEMESTER PERFORMANCE ANALYSIS
  // =====================================================

  const performanceData = useMemo(() => {

    const latestResults = new Map();

    semesters.forEach((semester) => {

      const semesterTime = getDateMillis(
        semester.updatedAt || semester.createdAt
      );

      (semester.subjects || []).forEach((result) => {

        const key =
          result.programmeSubjectId ||
          result.subjectName?.trim().toLowerCase();

        if (!key) return;

        const previous = latestResults.get(key);

        if (
          !previous ||
          semesterTime >= previous.semesterTime
        ) {
          latestResults.set(key, {
            ...result,
            semesterTime,
            semesterName: semester.semesterName,
          });
        }

      });

    });


    const subjects = programmeSubjects.map((subject) => {

      const result =
        latestResults.get(subject.id) ||
        latestResults.get(
          subject.subjectName?.trim().toLowerCase()
        );

      const achievedGpa = result
        ? Number(result.gpaValue)
        : null;

      const configuredTarget = gradingScale.find(
        (grade) =>
          grade.grade?.toUpperCase() ===
          subject.targetGrade?.toUpperCase()
      );

      const targetGpa = Number(
        subject.targetGpa ??
        configuredTarget?.gpaValue ??
        0
      );

      return {
        ...subject,

        achievedGpa,

        targetGpa,

        result: result?.result || "",

        hasResult: !!result,

        needsImprovement:
          !!result &&
          targetGpa > 0 &&
          achievedGpa < targetGpa,

      };

    });


    const completedSubjects = subjects.filter(
      (subject) => subject.hasResult
    );

    const needsImprovement = subjects.filter(
      (subject) => subject.needsImprovement
    );

    const highestSubject = [...completedSubjects].sort(
      (a, b) => b.achievedGpa - a.achievedGpa
    )[0] || null;


    const totalCredits = completedSubjects.reduce(
      (sum, subject) =>
        sum + Number(subject.creditHours || 0),
      0
    );

    const weightedGpa = totalCredits > 0
      ? completedSubjects.reduce(
        (sum, subject) =>
          sum +
          subject.achievedGpa *
          Number(subject.creditHours || 0),
        0
      ) / totalCredits
      : 0;


    const progressPercentage = subjects.length
      ? (completedSubjects.length / subjects.length) * 100
      : 0;


    return {

      subjects,

      completedSubjects,

      needsImprovement,

      highestSubject,

      overallGpa: weightedGpa,

      completedCount: completedSubjects.length,

      totalCount: subjects.length,

      progressPercentage,

    };

  }, [
    semesters,
    programmeSubjects,
    gradingScale,
  ]);


  // Add or update a programme subject.
  const handleSubjectSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;
    if (!user || saving) return;

    const subjectName = subjectData.subjectName.trim();
    const creditHours = Number(subjectData.creditHours);
    const targetGrade = subjectData.targetGrade;

    if (!subjectName) {
      alert("Please enter a subject name.");
      return;
    }

    // Validate subject credit hours.
    if (
      subjectData.creditHours === "" ||
      !Number.isFinite(creditHours) ||
      creditHours <= 0 ||
      creditHours > 30
    ) {
      alert("Enter valid subject credits (greater than 0 and up to 30).");
      return;
    }

    if (
      subjectData.targetGpa === "" ||
      !Number.isFinite(targetGpa) ||
      targetGpa < 0 ||
      targetGpa > 4
    ) {
      alert("Enter a target GPA between 0 and 4.");
      return;
    }

    const alreadyExists = programmeSubjects.some(
      (subject) =>
        subject.id !== editingSubjectId &&
        subject.subjectName.trim().toLowerCase() ===
        subjectName.toLowerCase()
    );

    if (alreadyExists) {
      alert("This subject is already in your programme list.");
      return;
    }

    setSaving(true);

    try {
      const selectedSemester = semesterOptions.find(
        (semester) => semester.id === subjectData.semesterId
      );

      if (!selectedSemester) {
        alert("Please select a semester for this subject.");
        setSaving(false);
        return;
      }
      const subjectDocument = {
        subjectName,
        creditHours,
        targetGrade,
        semesterId: selectedSemester.id,
        semesterName: selectedSemester.semesterName,
        academicYear: selectedSemester.academicYear || "",
      };

      if (editingSubjectId) {
        // Update existing subject belonging to this student.
        await updateDoc(
          doc(
            db,
            "users",
            user.uid,
            "programmeSubjects",
            editingSubjectId
          ),
          subjectDocument
        );

        setProgrammeSubjects((previous) =>
          previous.map((subject) =>
            subject.id === editingSubjectId
              ? { ...subject, ...subjectDocument }
              : subject
          )
        );

        alert("Subject updated successfully!");
      } else {
        // Add new subject.
        const ref = await addDoc(
          collection(db, "users", user.uid, "programmeSubjects"),
          {
            ...subjectDocument,
            createdAt: serverTimestamp(),
          }
        );

        setProgrammeSubjects((previous) => [
          ...previous,
          { id: ref.id, ...subjectDocument },
        ]);

        alert("Programme subject added successfully!");
      }

      setSubjectData({
        subjectName: "",
        creditHours: "",
        targetGrade: "",
        semesterId: "",
      });

      setEditingSubjectId(null);
      setShowSubjectForm(false);

    } catch (error) {
      console.error("Subject saving error:", error);
      alert("Unable to save programme subject.");
    } finally {
      setSaving(false);
    }
  };


  const handleProgrammePdfUpload = async (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (file.type !== "application/pdf") {
      alert("Please select a PDF file.");
      e.target.value = "";
      return;
    }

    setProgrammePdfLoading(true);
    setProgrammePdfName(file.name);
    setProgrammePdfHasSemesters(false);

    try {
      const buffer = await file.arrayBuffer();

      const pdf = await pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
      }).promise;

      const extractedRows = [];

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        const content = await page.getTextContent();

        const positionedItems = content.items
          .filter((item) => item.str?.trim())
          .map((item) => ({
            text: item.str.trim(),
            x: item.transform[4],
            y: viewport.height - item.transform[5],
          }));

        // Find subject ID positions.
        const subjectStarts = positionedItems
          .filter(
            (item) =>
              item.x < 140 &&
              /^[A-Z]{2,}\d{2,}[A-Z]?$/i.test(item.text)
          )
          .sort((a, b) => a.y - b.y);

        console.log("Detected subject IDs:", subjectStarts);

        for (let i = 0; i < subjectStarts.length; i++) {
          const current = subjectStarts[i];
          const next = subjectStarts[i + 1];

          // Collect all text belonging to the current subject row.
          const rowItems = positionedItems.filter(
            (item) =>
              item.y >= current.y - 1 &&
              (!next || item.y < next.y - 1)
          );

          // Extract subject name, including wrapped lines.
          const subjectName = rowItems
            .filter(
              (item) => item.x >= 140 && item.x < 250
            )
            .sort((a, b) => {
              if (Math.abs(a.y - b.y) > 2) {
                return a.y - b.y;
              }
              return a.x - b.x;
            })
            .map((item) => item.text)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();

          // Extract credit hours.
          const creditItem = rowItems.find(
            (item) =>
              item.x >= 250 &&
              item.x < 320 &&
              /^\d+(?:\.\d+)?$/.test(item.text)
          );

          // Extract semester number.
          const semesterItem = rowItems.find(
            (item) =>
              item.x >= 320 &&
              /^\d+$/.test(item.text)
          );

          const creditHours = Number(creditItem?.text);

          const semesterNumber = semesterItem
            ? Number(semesterItem.text)
            : null;

          if (
            !subjectName ||
            !Number.isFinite(creditHours) ||
            creditHours <= 0 ||
            creditHours > 30
          ) {
            console.warn("Skipping invalid subject:", current.text);
            continue;
          }

          const extractedSubject = {
            subjectCode: current.text.toUpperCase(),
            subjectName,
            creditHours: String(creditHours),
            targetGrade: "",

            semesterNumber:
              Number.isInteger(semesterNumber) && semesterNumber > 0
                ? semesterNumber
                : null,

            semesterId:
              Number.isInteger(semesterNumber) && semesterNumber > 0
                ? `semester-${semesterNumber}`
                : "",
          };

          extractedRows.push(extractedSubject);
        }
      }

      // Remove duplicate subjects from PDF.
      // Keep the FIRST occurrence as the original record.
      const uniqueRows = [];

      const seenSubjectNames = new Set();
      const seenSubjectCodes = new Set();

      extractedRows.forEach((row) => {
        const normalizedName = row.subjectName
          .trim()
          .toLowerCase()
          .replace(/\s+/g, " ");

        const normalizedCode = row.subjectCode
          ?.trim()
          .toLowerCase();

        // Ignore records without a subject name.
        if (!normalizedName) return;

        // Skip if the subject name or subject code already exists.
        if (
          seenSubjectNames.has(normalizedName) ||
          (normalizedCode && seenSubjectCodes.has(normalizedCode))
        ) {
          console.log(
            "Duplicate subject skipped:",
            row.subjectName,
            row.subjectCode
          );

          return;
        }

        // Keep the first original record.
        seenSubjectNames.add(normalizedName);

        if (normalizedCode) {
          seenSubjectCodes.add(normalizedCode);
        }

        uniqueRows.push(row);
      });

      console.log("Original extracted subjects:", extractedRows.length);
      console.log("Subjects after removing duplicates:", uniqueRows.length);
      console.log("FINAL UNIQUE SUBJECTS:", uniqueRows);
      console.log("FINAL EXTRACTED SUBJECTS:", uniqueRows);

      if (!uniqueRows.length) {
        alert(
          "No subjects were detected. Please check that the PDF contains selectable text and the expected table columns."
        );
        return;
      }

      // Check whether every subject has a semester number.
      const hasSemesterInformation = uniqueRows.every(
        (row) =>
          Number.isInteger(row.semesterNumber) &&
          row.semesterNumber > 0
      );

      setBulkProgrammeRows(uniqueRows);

      setProgrammePdfHasSemesters(hasSemesterInformation);

      // No general semester selection is needed when
      // every subject has its own semester.
      setBulkSemesterId("");

      const semesterNumbers = uniqueRows
        .map((row) => row.semesterNumber)
        .filter(Number.isInteger);
      setDetectedProgrammeSemesterCount(
        Math.max(0, ...semesterNumbers)
      );

      console.log("Semester information detected:", hasSemesterInformation);
      console.log("Detected semesters:", [...new Set(semesterNumbers)]);

      alert(
        hasSemesterInformation
          ? `Successfully detected ${uniqueRows.length} subjects and their semester assignments. Please review before saving.`
          : `Detected ${uniqueRows.length} subjects, but semester information is missing for some or all subjects. Please select a semester before saving.`
      );

    } catch (error) {
      console.error("Programme PDF extraction error:", error);

      alert("Unable to analyse this PDF. Please try another PDF.");

    } finally {
      setProgrammePdfLoading(false);
      e.target.value = "";
    }
  };
  // Add another subject row
  const addBulkProgrammeRow = () => {
    setBulkProgrammeRows((prev) => [
      ...prev,
      {
        subjectCode: "",
        subjectName: "",
        creditHours: "",
        targetGrade: "",
        semesterNumber: null,
        semesterId: "",
      },
    ]);
  };
  // Update a subject row
  const updateBulkProgrammeRow = (index, field, value) => {
    setBulkProgrammeRows((previous) =>
      previous.map((row, i) =>
        i === index ? { ...row, [field]: value } : row
      )
    );
  };

  // Remove a subject row
  const removeBulkProgrammeRow = (index) => {
    setBulkProgrammeRows((previous) =>
      previous.filter((_, i) => i !== index)
    );
  };

  // Save all programme subjects under the selected semester
  const handleBulkProgrammeSubjectsSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;

    if (!user || saving) return;

    // Prepare subject rows.
    const enteredSubjects = bulkProgrammeRows
      .filter(
        (row) =>
          row.subjectName?.trim() ||
          row.creditHours !== "" ||
          row.targetGrade !== ""
      )
      .map((row) => {
        const semesterNumber =
          Number(row.semesterNumber) ||
          null;

        const semesterId =
          row.semesterId ||
          (semesterNumber
            ? `semester-${semesterNumber}`
            : bulkSemesterId);

        const selectedSemester = semesterOptions.find(
          (semester) => semester.id === semesterId
        );

        return {
          subjectCode: row.subjectCode || "",

          subjectName: row.subjectName?.trim() || "",

          creditHours: Number(row.creditHours),

          rawCreditHours: row.creditHours,

          targetGrade: row.targetGrade || "",

          // Keep the PDF semester if available.
          semesterNumber:
            semesterNumber ||
            Number(semesterId.match(/semester-(\d+)/)?.[1]) ||
            null,

          semesterId,

          semesterName:
            selectedSemester?.semesterName ||
            (semesterNumber
              ? `Semester ${semesterNumber}`
              : ""),
        };
      });

    if (!enteredSubjects.length) {
      alert("Please enter at least one subject.");
      return;
    }

    // Validate semester assignments.
    for (let i = 0; i < enteredSubjects.length; i++) {
      const subject = enteredSubjects[i];

      if (!subject.semesterId || !subject.semesterNumber) {
        alert(
          `Please select a semester for Subject ${i + 1}.`
        );
        return;
      }

      if (
        !programmePdfHasSemesters &&
        !semesterOptions.some(
          (semester) => semester.id === subject.semesterId
        )
      ) {
        alert(
          `Please select a valid semester for Subject ${i + 1}.`
        );
        return;
      }
    }

    // Validate subject information.
    for (let i = 0; i < enteredSubjects.length; i++) {
      const subject = enteredSubjects[i];

      if (
        !subject.subjectName ||
        subject.rawCreditHours === "" ||
        !subject.targetGrade
      ) {
        alert(`Please complete Subject ${i + 1}.`);
        return;
      }

      if (
        !Number.isFinite(subject.creditHours) ||
        subject.creditHours <= 0 ||
        subject.creditHours > 30
      ) {
        alert(
          `Invalid credit hours in Subject ${i + 1}.`
        );
        return;
      }

      const validGrade = gradingScale.some(
        (item) =>
          item.grade.toUpperCase() ===
          subject.targetGrade.toUpperCase()
      );

      if (!validGrade) {
        alert(
          `Please select a valid target grade for Subject ${i + 1}.`
        );
        return;
      }
    }
    // Automatically remove duplicate subjects before saving.
    const seenNames = new Set();
    const seenCodes = new Set();

    const uniqueSubjects = enteredSubjects.filter((subject) => {
      const name = subject.subjectName
        .trim()
        .toLowerCase()
        .replace(/\s+/g, " ");

      const code = subject.subjectCode
        ?.trim()
        .toLowerCase();

      if (
        seenNames.has(name) ||
        (code && seenCodes.has(code))
      ) {
        console.log("Duplicate skipped during saving:", subject.subjectName);
        return false;
      }

      seenNames.add(name);

      if (code) {
        seenCodes.add(code);
      }

      return true;
    });

    // Continue saving only unique subjects.
    enteredSubjects.splice(
      0,
      enteredSubjects.length,
      ...uniqueSubjects
    );

    if (!enteredSubjects.length) {
      alert("No unique subjects available to save.");
      return;
    }

    // Check existing programme subjects.
    const existingNames = new Set(
      programmeSubjects.map((subject) =>
        subject.subjectName.trim().toLowerCase()
      )
    );

    const duplicate = enteredSubjects.find((subject) =>
      existingNames.has(subject.subjectName.toLowerCase())
    );

    if (duplicate) {
      alert(
        `${duplicate.subjectName} already exists in your programme list.`
      );
      return;
    }

    setSaving(true);

    try {
      const batch = writeBatch(db);

      const subjectCollection = collection(
        db,
        "users",
        user.uid,
        "programmeSubjects"
      );

      const newSubjects = enteredSubjects.map((subject) => {
        const subjectRef = doc(subjectCollection);

        const subjectDocument = {
          subjectCode: subject.subjectCode,

          subjectName: subject.subjectName,

          creditHours: subject.creditHours,

          targetGrade: subject.targetGrade,

          semesterId: subject.semesterId,

          semesterNumber: subject.semesterNumber,

          semesterName: subject.semesterName,

          academicYear: student?.academicYear || "",

          createdAt: serverTimestamp(),
        };

        batch.set(subjectRef, subjectDocument);

        return {
          id: subjectRef.id,
          ...subjectDocument,
          createdAt: new Date(),
        };
      });

      // Save every subject together.
      await batch.commit();

      setProgrammeSubjects((previous) => [
        ...previous,
        ...newSubjects,
      ]);

      // Reset the form.
      setBulkProgrammeRows([
        {
          subjectName: "",
          creditHours: "",
          targetGrade: "",
          subjectCode: "",
          semesterNumber: null,
          semesterId: "",
        },
      ]);

      setBulkSemesterId("");

      setProgrammePdfHasSemesters(false);

      setProgrammePdfName("");

      setShowSubjectForm(false);

      alert(
        `${newSubjects.length} programme subjects saved successfully!`
      );

    } catch (error) {
      console.error(
        "Bulk programme subject saving error:",
        error
      );

      alert("Unable to save programme subjects.");

    } finally {
      setSaving(false);
    }
  };
  const handleEditSubject = (subject) => {
    setEditingSubjectId(subject.id);

    setSubjectData({
      subjectName: subject.subjectName || "",
      creditHours: String(subject.creditHours ?? ""),
      targetGpa: String(subject.targetGpa ?? ""),
      semesterId: subject.semesterId || "",
    });

    setShowSubjectForm(true);
  };

  // =====================================
  // PROGRAMME SUBJECT MULTIPLE SELECTION
  // =====================================

  // Select or deselect one subject.
  const toggleProgrammeSubjectSelection = (subjectId) => {
    setSelectedProgrammeSubjectIds((previous) =>
      previous.includes(subjectId)
        ? previous.filter((id) => id !== subjectId)
        : [...previous, subjectId]
    );
  };

  // Select or deselect all currently filtered subjects.
  const toggleSelectAllProgrammeSubjects = () => {
    const visibleIds = filteredProgrammeSubjects.map(
      (subject) => subject.id
    );

    const allSelected =
      visibleIds.length > 0 &&
      visibleIds.every((id) =>
        selectedProgrammeSubjectIds.includes(id)
      );

    setSelectedProgrammeSubjectIds((previous) =>
      allSelected
        ? previous.filter((id) => !visibleIds.includes(id))
        : [...new Set([...previous, ...visibleIds])]
    );
  };

  // Clear selection.
  const clearProgrammeSubjectSelection = () => {
    setSelectedProgrammeSubjectIds([]);
  };


  // =====================================
  // DELETE PROGRAMME SUBJECTS + RESULTS
  // =====================================

  const deleteProgrammeSubjectsAndResults = async (
    subjectsToDelete,
    user
  ) => {
    const deletedIds = new Set(
      subjectsToDelete.map((subject) => subject.id)
    );

    const deletedNames = new Set(
      subjectsToDelete.map((subject) =>
        subject.subjectName?.trim().toLowerCase()
      )
    );

    // Prepare Firestore operations.
    const operations = [];

    // Delete programme subject documents.
    subjectsToDelete.forEach((subject) => {
      operations.push((batch) => {
        batch.delete(
          doc(
            db,
            "users",
            user.uid,
            "programmeSubjects",
            subject.id
          )
        );
      });
    });

    // Remove associated examination results from semesters.
    const updatedSemesters = semesters.map((semester) => {
      const existingResults = semester.subjects || [];

      const remainingResults = existingResults.filter((result) => {
        const matchesId =
          result.programmeSubjectId &&
          deletedIds.has(result.programmeSubjectId);

        const matchesName = deletedNames.has(
          result.subjectName?.trim().toLowerCase()
        );

        return !matchesId && !matchesName;
      });

      if (remainingResults.length !== existingResults.length) {
        operations.push((batch) => {
          batch.update(
            doc(
              db,
              "users",
              user.uid,
              "semesters",
              semester.id
            ),
            {
              subjects: remainingResults,
              updatedAt: serverTimestamp(),
            }
          );
        });

        return {
          ...semester,
          subjects: remainingResults,
        };
      }

      return semester;
    });

    // Commit in safe chunks.
    for (let i = 0; i < operations.length; i += 450) {
      const batch = writeBatch(db);

      operations
        .slice(i, i + 450)
        .forEach((operation) => operation(batch));

      await batch.commit();
    }

    // Update React states after Firestore succeeds.
    setProgrammeSubjects((previous) =>
      previous.filter((subject) => !deletedIds.has(subject.id))
    );

    setSemesters(updatedSemesters);

    setSelectedProgrammeSubjectIds((previous) =>
      previous.filter((id) => !deletedIds.has(id))
    );

    // Clear stale selection if all subjects were deleted.
    if (programmeSubjects.length === subjectsToDelete.length) {
      setSelectedProgrammeSubjectIds([]);
    }
  };


  const handleDeleteSubject = async (subjectId) => {
    const user = auth.currentUser;

    if (!user || saving) return;

    const subject = programmeSubjects.find(
      (item) => item.id === subjectId
    );

    if (!subject) return;

    const confirmed = window.confirm(
      `Delete ${subject.subjectName} and its associated examination results?`
    );

    if (!confirmed) return;

    setSaving(true);

    try {
      await deleteProgrammeSubjectsAndResults(
        [subject],
        user
      );

      alert(
        `${subject.subjectName} and its examination results deleted successfully!`
      );

    } catch (error) {
      console.error("Subject deletion error:", error);

      alert("Unable to delete subject data.");

    } finally {
      setSaving(false);
    }
  };

  const handleBulkDeleteSubjects = async () => {
    const user = auth.currentUser;

    if (!user || saving) return;

    const selectedSubjects = programmeSubjects.filter(
      (subject) =>
        selectedProgrammeSubjectIds.includes(subject.id)
    );

    if (!selectedSubjects.length) {
      alert("Please select at least one subject.");
      return;
    }

    const confirmed = window.confirm(
      `You are about to permanently delete ${selectedSubjects.length} subjects and their associated examination results. Continue?`
    );

    if (!confirmed) return;

    setSaving(true);

    try {
      await deleteProgrammeSubjectsAndResults(
        selectedSubjects,
        user
      );

      alert(
        `${selectedSubjects.length} subjects and their associated examination results deleted successfully!`
      );

    } catch (error) {
      console.error("Bulk deletion error:", error);

      alert(
        "Unable to delete all subject data. Please check Firestore and refresh."
      );

    } finally {
      setSaving(false);
    }
  };
  // =====================================
  // OPEN BULK EDIT MODAL
  // =====================================

  const handleOpenBulkSubjectEdit = () => {
    const selectedSubjects = programmeSubjects.filter(
      (subject) =>
        selectedProgrammeSubjectIds.includes(subject.id)
    );

    if (!selectedSubjects.length) {
      alert("Please select at least one subject.");
      return;
    }

    setBulkEditRows(
      selectedSubjects.map((subject) => ({
        id: subject.id,
        subjectName: subject.subjectName || "",
        creditHours: String(subject.creditHours ?? ""),
        targetGrade: subject.targetGrade || "",
        targetGpa: String(subject.targetGpa ?? ""),
        semesterId:
          subject.semesterId ||
          (subject.semesterNumber
            ? `semester-${subject.semesterNumber}`
            : ""),
      }))
    );

    setShowBulkSubjectEdit(true);
  };


  // =====================================
  // UPDATE BULK EDIT ROW
  // =====================================

  const updateBulkEditRow = (index, field, value) => {
    setBulkEditRows((previous) =>
      previous.map((row, i) =>
        i === index
          ? { ...row, [field]: value }
          : row
      )
    );
  };


  // =====================================
  // SAVE BULK EDITED SUBJECTS
  // =====================================

  const handleBulkSubjectEditSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;

    if (!user || bulkSubjectSaving) return;

    if (!bulkEditRows.length) {
      alert("No subjects selected.");
      return;
    }

    // Validate all rows before saving.
    for (const subject of bulkEditRows) {
      const creditHours = Number(subject.creditHours);
      const targetGpa = Number(subject.targetGpa);

      if (!subject.subjectName.trim()) {
        alert("Every subject must have a name.");
        return;
      }

      if (
        !Number.isFinite(creditHours) ||
        creditHours <= 0 ||
        creditHours > 30
      ) {
        alert(`Enter valid credits for ${subject.subjectName}.`);
        return;
      }

      if (
        subject.targetGpa === "" ||
        !Number.isFinite(targetGpa) ||
        targetGpa < 0 ||
        targetGpa > 4
      ) {
        alert(`Enter a valid target GPA for ${subject.subjectName}.`);
        return;
      }

      if (
        !semesterOptions.some(
          (semester) => semester.id === subject.semesterId
        )
      ) {
        alert(`Select a semester for ${subject.subjectName}.`);
        return;
      }
    }

    // Check duplicate subject names.
    const names = bulkEditRows.map((subject) =>
      subject.subjectName.trim().toLowerCase()
    );

    const existingNames = programmeSubjects
      .filter(
        (subject) =>
          !selectedProgrammeSubjectIds.includes(subject.id)
      )
      .map((subject) => subject.subjectName.trim().toLowerCase());

    if (new Set(names).size !== names.length) {
      alert("Selected subjects cannot have duplicate names.");
      return;
    }

    if (names.some((name) => existingNames.includes(name))) {
      alert("A subject with this name already exists.");
      return;
    }

    setBulkSubjectSaving(true);

    try {
      const batch = writeBatch(db);

      const updatedSubjects = bulkEditRows.map((subject) => {
        const selectedSemester = semesterOptions.find(
          (semester) => semester.id === subject.semesterId
        );

        const subjectDocument = {
          subjectName: subject.subjectName.trim(),
          creditHours: Number(subject.creditHours),
          targetGrade: subject.targetGrade || "",
          targetGpa: Number(Number(subject.targetGpa).toFixed(2)),
          semesterId: selectedSemester.id,
          semesterName: selectedSemester.semesterName,
          academicYear: selectedSemester.academicYear || "",
          updatedAt: serverTimestamp(),
        };

        batch.update(
          doc(
            db,
            "users",
            user.uid,
            "programmeSubjects",
            subject.id
          ),
          subjectDocument
        );

        return {
          id: subject.id,
          ...subjectDocument,
        };
      });

      await batch.commit();

      setProgrammeSubjects((previous) =>
        previous.map((subject) => {
          const updated = updatedSubjects.find(
            (item) => item.id === subject.id
          );

          return updated
            ? { ...subject, ...updated }
            : subject;
        })
      );

      setShowBulkSubjectEdit(false);
      setBulkEditRows([]);
      setSelectedProgrammeSubjectIds([]);

      alert(
        `${updatedSubjects.length} programme subjects updated successfully!`
      );

    } catch (error) {
      console.error("Bulk subject update error:", error);

      alert("Unable to update selected subjects.");

    } finally {
      setBulkSubjectSaving(false);
    }
  };


  // =====================================
  // UNIVERSITY GRADING SCALE MANAGEMENT
  // =====================================

  // Add or update a grading entry.
  const handleGradeScaleSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;

    if (!user || gradeScaleSaving) return;

    const grade = gradeData.grade.trim().toUpperCase();
    const gpaValue = Number(gradeData.gpaValue);

    if (!grade) {
      alert("Please enter a letter grade.");
      return;
    }

    if (
      gradeData.gpaValue === "" ||
      !Number.isFinite(gpaValue) ||
      gpaValue < 0 ||
      gpaValue > 4
    ) {
      alert("GPA points must be between 0 and 4.");
      return;
    }

    const duplicate = gradingScale.some(
      (item) =>
        item.id !== editingGradeId &&
        item.grade.toUpperCase() === grade
    );

    if (duplicate) {
      alert("This grade already exists in your grading scale.");
      return;
    }

    setGradeScaleSaving(true);

    try {
      const gradeDocument = {
        grade,
        gpaValue: Number(gpaValue.toFixed(2)),
      };

      if (editingGradeId) {
        // Update existing grade.
        await updateDoc(
          doc(
            db,
            "users",
            user.uid,
            "gradingScale",
            editingGradeId
          ),
          gradeDocument
        );

        setGradingScale((previous) =>
          previous.map((item) =>
            item.id === editingGradeId
              ? { ...item, ...gradeDocument }
              : item
          )
        );

        alert("Grading entry updated successfully!");

      } else {
        // Add new grade.
        const gradeRef = await addDoc(
          collection(
            db,
            "users",
            user.uid,
            "gradingScale"
          ),
          {
            ...gradeDocument,
            createdAt: serverTimestamp(),
          }
        );

        setGradingScale((previous) => [
          ...previous,
          {
            id: gradeRef.id,
            ...gradeDocument,
          },
        ]);

        alert("Grading entry added successfully!");
      }

      setGradeData({
        grade: "",
        gpaValue: "",
      });

      setEditingGradeId(null);
      setShowGradingScaleForm(false);

    } catch (error) {
      console.error("Grading scale saving error:", error);
      alert("Unable to save grading entry.");
    } finally {
      setGradeScaleSaving(false);
    }
  };


  // Edit a grading entry.
  const handleEditGrade = (item) => {
    setEditingGradeId(item.id);

    setGradeData({
      grade: item.grade || "",
      gpaValue: String(item.gpaValue ?? ""),
    });

    setShowGradingScaleForm(true);
  };


  // Delete a grading entry.
  const handleDeleteGrade = async (gradeId) => {
    const user = auth.currentUser;

    if (!user) return;

    const selectedGrade = gradingScale.find(
      (item) => item.id === gradeId
    );

    if (!selectedGrade) return;

    const usedInResults = allResults.some(
      (item) =>
        item.result?.toUpperCase() ===
        selectedGrade.grade.toUpperCase()
    );

    const message = usedInResults
      ? `${selectedGrade.grade} is used in saved examination results. Deleting it will not delete those results, but it will no longer be available for new entries. Continue?`
      : `Are you sure you want to delete grade ${selectedGrade.grade}?`;

    if (!window.confirm(message)) return;

    try {
      await deleteDoc(
        doc(
          db,
          "users",
          user.uid,
          "gradingScale",
          gradeId
        )
      );

      setGradingScale((previous) =>
        previous.filter((item) => item.id !== gradeId)
      );

      alert("Grading entry deleted successfully!");

    } catch (error) {
      console.error("Grading scale deletion error:", error);
      alert("Unable to delete grading entry.");
    }
  };



  const addSemesterSubject = () => {
    setSemesterData((prev) => ({
      ...prev,
      subjects: [
        ...prev.subjects,
        { subjectName: "", gpaValue: "", result: "" },
      ],
    }));
  };

  const updateSemesterSubject = (index, field, value) => {
    setSemesterData((prev) => ({
      ...prev,
      subjects: prev.subjects.map((subject, i) =>
        i === index ? { ...subject, [field]: value } : subject
      ),
    }));
  };


  // Add or update a module manually.
  const handleModuleSubmit = async (e) => {
    e.preventDefault();

    const user = auth.currentUser;
    if (!user || moduleSaving) return;

    const moduleNumber = moduleData.moduleNumber.trim().toUpperCase();
    const moduleName = moduleData.moduleName.trim();
    const gpaValue = Number(moduleData.gpaValue);

    if (!moduleNumber || !moduleName) {
      alert("Please enter the module number and module name.");
      return;
    }

    if (
      moduleData.gpaValue === "" ||
      !Number.isFinite(gpaValue) ||
      gpaValue < 0 ||
      gpaValue > 4
    ) {
      alert("Please enter a GPA between 0 and 4.");
      return;
    }

    const duplicate = modules.some(
      (item) =>
        item.id !== editingModuleId &&
        item.moduleNumber?.trim().toLowerCase() ===
        moduleNumber.toLowerCase()
    );

    if (duplicate) {
      alert("This module number already exists.");
      return;
    }

    setModuleSaving(true);

    try {
      const moduleDocument = {
        moduleNumber,
        moduleName,
        gpaValue,
      };

      if (editingModuleId) {
        await updateDoc(
          doc(
            db,
            "users",
            user.uid,
            "modules",
            editingModuleId
          ),
          moduleDocument
        );

        setModules((previous) =>
          previous.map((item) =>
            item.id === editingModuleId
              ? { ...item, ...moduleDocument }
              : item
          )
        );

        alert("Module updated successfully!");

      } else {
        const moduleRef = await addDoc(
          collection(db, "users", user.uid, "modules"),
          {
            ...moduleDocument,
            source: "manual",
            createdAt: serverTimestamp(),
          }
        );

        setModules((previous) => [
          ...previous,
          {
            id: moduleRef.id,
            ...moduleDocument,
            source: "manual",
            createdAt: new Date(),
          },
        ]);

        alert("Module saved successfully!");
      }

      setModuleData({
        moduleNumber: "",
        moduleName: "",
        gpaValue: "",
      });

      setEditingModuleId(null);
      setShowModuleForm(false);

    } catch (error) {
      console.error("Module saving error:", error);
      alert("Unable to save the module.");
    } finally {
      setModuleSaving(false);
    }
  };

  // Open the module form with existing details.
  const handleEditModule = (item) => {
    setEditingModuleId(item.id);

    setModuleData({
      moduleNumber: item.moduleNumber || "",
      moduleName: item.moduleName || "",
      gpaValue: String(item.gpaValue ?? ""),
    });

    setShowModuleForm(true);
  };


  // =====================================
  // EXTRACT MODULES FROM PDF
  // =====================================
  const handleModulePdfUpload = async (e) => {
    const file = e.target.files?.[0];

    if (!file) return;

    if (file.type !== "application/pdf") {
      alert("Please upload a PDF file.");
      e.target.value = "";
      return;
    }

    setModulePdfLoading(true);
    setExtractedModules([]);

    try {
      const buffer = await file.arrayBuffer();

      const pdf = await pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
      }).promise;

      const allLines = [];

      for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();

        const groupedLines = {};

        content.items.forEach((item) => {
          if (!item.str?.trim()) return;

          const y = Math.round(item.transform[5]);
          const x = item.transform[4];

          if (!groupedLines[y]) {
            groupedLines[y] = [];
          }

          groupedLines[y].push({
            text: item.str.trim(),
            x,
          });
        });

        const pageLines = Object.keys(groupedLines)
          .sort((a, b) => Number(b) - Number(a))
          .map((y) =>
            groupedLines[y]
              .sort((a, b) => a.x - b.x)
              .map((item) => item.text)
              .join(" ")
          );

        allLines.push(...pageLines);
      }

      // Expected row format:
      // SE101 Introduction to Programming 3.50
      // IT202 Database Management Systems 3.25

      const modulePattern =
        /\b([A-Z]{2,}[ -]?\d{2,}[A-Z]?)\b/i;

      const extracted = [];

      allLines.forEach((line) => {
        const moduleMatch = line.match(modulePattern);

        if (!moduleMatch) return;

        const moduleNumber = moduleMatch[1]
          .replace(/\s+/g, "")
          .toUpperCase();

        const remainingText = line.replace(moduleMatch[0], " ");

        const gpaMatches = [
          ...remainingText.matchAll(
            /(?:^|\s)([0-4](?:\.\d{1,2})?)(?=\s|$)/g
          ),
        ];

        if (!gpaMatches.length) return;

        const gpaMatch = gpaMatches[gpaMatches.length - 1];

        const gpaValue = Number(gpaMatch[1]);

        if (!Number.isFinite(gpaValue) || gpaValue < 0 || gpaValue > 4) {
          return;
        }

        const moduleName = remainingText
          .replace(gpaMatch[0], " ")
          .replace(/\s+/g, " ")
          .replace(/^[\s:|–-]+|[\s:|–-]+$/g, "")
          .trim();

        if (!moduleName || moduleName.length < 2) return;

        extracted.push({
          moduleNumber,
          moduleName,
          gpaValue: gpaValue.toFixed(2),
        });
      });

      // Remove duplicate module numbers.
      const uniqueModules = Array.from(
        new Map(
          extracted.map((item) => [
            item.moduleNumber,
            item,
          ])
        ).values()
      );

      if (!uniqueModules.length) {
        alert(
          "No module rows could be identified. Check that your PDF contains selectable text and that module number, name and GPA appear on the same row."
        );
        return;
      }

      setExtractedModules(uniqueModules);
      setShowImportPreview(true);

    } catch (error) {
      console.error("PDF extraction error:", error);
      alert("Unable to read this PDF. Please try another PDF.");
    } finally {
      setModulePdfLoading(false);
      e.target.value = "";
    }
  };
  // =====================================
  // EXAMINATION RESULTS UPLOAD HISTORY
  // =====================================
  const resultUploadHistory = useMemo(() => {
    const uploadMap = new Map();

    semesters.forEach((semester) => {
      const history = semester.uploadHistory || [];

      history.forEach((upload) => {
        if (!upload.fileName) return;

        const uploadedTime = getDateMillis(upload.uploadedAt);

        // Identify the same PDF uploaded at the same time
        const uniqueKey = `${upload.fileName}_${uploadedTime}`;

        if (!uploadMap.has(uniqueKey)) {
          uploadMap.set(uniqueKey, {
            id: uniqueKey,
            fileName: upload.fileName,
            uploadedAt: upload.uploadedAt,
            source: upload.source,
            uploadedTime,
          });
        }
      });
    });

    return Array.from(uploadMap.values()).sort(
      (a, b) => b.uploadedTime - a.uploadedTime
    );
  }, [semesters]);

  // Edit extracted module before importing.
  const updateExtractedModule = (index, field, value) => {
    setExtractedModules((previous) =>
      previous.map((item, i) =>
        i === index
          ? { ...item, [field]: value }
          : item
      )
    );
  };

  // Save all reviewed PDF modules to Firestore.
  const handleImportModules = async () => {
    const user = auth.currentUser;

    if (!user || moduleSaving) return;

    if (!extractedModules.length) {
      alert("There are no modules to import.");
      return;
    }

    const cleanedModules = extractedModules.map((item) => ({
      moduleNumber: item.moduleNumber.trim().toUpperCase(),
      moduleName: item.moduleName.trim(),
      gpaValue: Number(item.gpaValue),
    }));

    const invalid = cleanedModules.some(
      (item) =>
        !item.moduleNumber ||
        !item.moduleName ||
        !Number.isFinite(item.gpaValue) ||
        item.gpaValue < 0 ||
        item.gpaValue > 4
    );

    if (invalid) {
      alert("Please correct all module details and GPA values before importing.");
      return;
    }

    const duplicateNumbers = new Set();

    for (const item of cleanedModules) {
      const key = item.moduleNumber.toLowerCase();

      if (duplicateNumbers.has(key)) {
        alert(`Duplicate module number: ${item.moduleNumber}`);
        return;
      }

      duplicateNumbers.add(key);
    }

    setModuleSaving(true);

    try {
      const existingNumbers = new Set(
        modules.map((item) => item.moduleNumber?.toLowerCase())
      );

      const newModules = cleanedModules.filter(
        (item) => !existingNumbers.has(item.moduleNumber.toLowerCase())
      );

      if (!newModules.length) {
        alert("All extracted modules already exist in your module list.");
        return;
      }

      const batch = writeBatch(db);

      const moduleCollection = collection(
        db,
        "users",
        user.uid,
        "modules"
      );

      const newDocuments = newModules.map((item) => {
        const moduleRef = doc(moduleCollection);

        batch.set(moduleRef, {
          ...item,
          source: "pdf",
          createdAt: serverTimestamp(),
        });

        return {
          id: moduleRef.id,
          ...item,
          source: "pdf",
          createdAt: new Date(),
        };
      });

      await batch.commit();

      setModules((previous) => [
        ...previous,
        ...newDocuments,
      ]);

      setExtractedModules([]);
      setShowImportPreview(false);

      alert(
        `${newDocuments.length} modules imported successfully!`
      );

    } catch (error) {
      console.error("Module import error:", error);
      alert("Unable to import modules into Firestore.");
    } finally {
      setModuleSaving(false);
    }
  };

  // Delete a saved module.
  const handleDeleteModule = async (moduleId) => {
    const user = auth.currentUser;

    if (!user) return;

    if (!window.confirm("Are you sure you want to delete this module?")) {
      return;
    }

    try {
      await deleteDoc(
        doc(db, "users", user.uid, "modules", moduleId)
      );

      setModules((previous) =>
        previous.filter((item) => item.id !== moduleId)
      );

    } catch (error) {
      console.error("Module deletion error:", error);
      alert("Unable to delete this module.");
    }
  };
  const loadLectureMaterials = async (userId, subjects) => {
    try {
      const materialsBySubject = {};

      await Promise.all(
        subjects.map(async (subject) => {
          const materialsRef = collection(
            db,
            "users",
            userId,
            "programmeSubjects",
            subject.id,
            "lectureMaterials"
          );

          const snapshot = await getDocs(materialsRef);

          materialsBySubject[subject.id] = snapshot.docs.map((item) => ({
            id: item.id,
            ...item.data(),
          }));
        })
      );

      setLectureMaterials(materialsBySubject);
    } catch (error) {
      console.error("Lecture materials loading error:", error);
    }
  };
  const handleLectureUpload = async (event, subject) => {
    const file = event.target.files?.[0];
    const user = auth.currentUser;

    if (!file || !user) return;

    const allowedExtensions = [
      "pdf", "doc", "docx", "ppt", "pptx",
      "xls", "xlsx", "txt", "jpg", "jpeg", "png"
    ];

    const extension = file.name.split(".").pop().toLowerCase();

    if (!allowedExtensions.includes(extension)) {
      alert("Unsupported file type.");
      event.target.value = "";
      return;
    }

    if (file.size > 20 * 1024 * 1024) {
      alert("Maximum file size is 20 MB.");
      event.target.value = "";
      return;
    }

    setUploadingSubjectId(subject.id);

    try {
      const safeFileName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");

      const filePath =
        `lectureMaterials/${user.uid}/${subject.id}/${Date.now()}_${safeFileName}`;

      const fileRef = storageRef(storage, filePath);

      await uploadBytes(fileRef, file);

      const downloadURL = await getDownloadURL(fileRef);

      const materialData = {
        subjectId: subject.id,
        subjectName: subject.subjectName,
        fileName: file.name,
        fileType: extension,
        fileSize: file.size,
        storagePath: filePath,
        downloadURL,
        uploadedAt: serverTimestamp(),
      };

      const materialRef = await addDoc(
        collection(
          db,
          "users",
          user.uid,
          "programmeSubjects",
          subject.id,
          "lectureMaterials"
        ),
        materialData
      );

      setLectureMaterials((previous) => ({
        ...previous,
        [subject.id]: [
          ...(previous[subject.id] || []),
          {
            id: materialRef.id,
            ...materialData,
            uploadedAt: new Date(),
          },
        ],
      }));

      alert("Lecture material uploaded successfully!");
    } catch (error) {
      console.error("Lecture upload error:", error);
      alert("Unable to upload lecture material.");
    } finally {
      setUploadingSubjectId(null);
      event.target.value = "";
    }
  };

  const handleDeleteLectureMaterial = async (subjectId, material) => {
    const user = auth.currentUser;

    if (!user) return;

    if (!window.confirm(`Delete ${material.fileName}?`)) return;

    try {
      // Delete file from Firebase Storage
      await deleteObject(storageRef(storage, material.storagePath));

      // Delete metadata from Firestore
      await deleteDoc(
        doc(
          db,
          "users",
          user.uid,
          "programmeSubjects",
          subjectId,
          "lectureMaterials",
          material.id
        )
      );

      setLectureMaterials((previous) => ({
        ...previous,
        [subjectId]: (previous[subjectId] || []).filter(
          (item) => item.id !== material.id
        ),
      }));

      alert("Lecture material deleted successfully!");
    } catch (error) {
      console.error("Lecture deletion error:", error);
      alert("Unable to delete lecture material.");
    }
  };
  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate("/login-register", { replace: true });
    } catch (error) {
      console.error(error);
      alert("Unable to log out.");
    }
  };

  if (loading) {
    return <div className="dashboard-loading">Loading CampusMate...</div>;
  }

  if (!student) return null;

  return (
    <div className="cm-dashboard" data-theme={theme}>
      {/* SIDEBAR */}
      <aside className="cm-sidebar">

        <div className="cm-brand">
          <span className="cm-brand-icon">C</span>
          CampusMate
        </div>

        <div
          className="cm-sidebar-profile"
          onClick={() => navigate("/profile")}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.key === "Enter") navigate("/profile");
          }}
        >
          <img
            src={
              student.profileImage ||
              `https://ui-avatars.com/api/?name=${encodeURIComponent(student.fullName || "Student")}&background=5365a9&color=fff`
            }
            alt="Student profile"
            className="cm-avatar"
          />

          <h3>{student.fullName}</h3>
          <p>{student.studentId}</p>
          <span className="cm-view-profile">View Profile →</span>
        </div>

        {/* STUDENT CONTACT DETAILS */}
        <div className="cm-sidebar-contact">
          <h4>Student Information</h4>

          <div className="cm-contact-item">
            <span className="cm-contact-icon">✉</span>
            <span>{student.email || "Email not available"}</span>
          </div>

          <div className="cm-contact-item">
            <span className="cm-contact-icon">🎓</span>
            <span>{student.university || "University not available"}</span>
          </div>

          <div className="cm-contact-item">
            <span className="cm-contact-icon">📚</span>
            <span>{student.programmeName || "Programme not available"}</span>
          </div>

          <div className="cm-contact-item">
            <span className="cm-contact-icon">🪪</span>
            <span>{student.studentId || "Student ID not available"}</span>
          </div>
        </div>

        <nav className="cm-sidebar-nav">
          <a href="#overview" className="active">▦ Dashboard</a>
          <a href="#performance">◉ Academic Performance</a>
          <a href="#subjects">▤ My Subjects & Semesters</a>
          <a href="#grading-system">⚙ My Grading System</a>
          <a href="#modules">▣ My Modules</a>
          <a href="#semesters">▣ Semester Results</a>

          <button onClick={() => navigate("/improve-myself")}>
            Improve Myself
          </button>
          {/* MY ACHIEVEMENTS */}
          <button onClick={() => navigate("/achievements")}>
            🏆 My Achievements
          </button>
          <button onClick={() => navigate("/profile")}>
            ⚙ My Profile
          </button>
        </nav>

        <div className="cm-sidebar-bottom">
          <button onClick={handleLogout}>↪ Logout</button>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="cm-main">

        <header className="cm-topbar">

          <div>
            <h2>Student Dashboard</h2>
            <p>Your academic journey at a glance.</p>
          </div>

          <div className="cm-topbar-actions">

            {/* THEME TOGGLE */}
            <button
              type="button"
              className="cm-dashboard-theme-toggle"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
            >
              <span className="cm-theme-icon">
                {theme === "dark" ? "☀️" : "🌙"}
              </span>

              <span>
                {theme === "dark" ? "Light Mode" : "Dark Mode"}
              </span>
            </button>

            {/* =====================================
    EXAM NOTIFICATION BELL
===================================== */}

            <div className="cm-notification-wrapper">

              <button
                type="button"
                className="cm-notification-button"
                onClick={() =>
                  setShowNotifications(prev => !prev)
                }
                aria-label="View notifications"
                aria-expanded={showNotifications}
                title="Notifications"
              >

                <span className="cm-bell-icon">
                  🔔
                </span>

                {unreadNotificationCount > 0 && (

                  <span className="cm-notification-badge">
                    {unreadNotificationCount > 99
                      ? "99+"
                      : unreadNotificationCount
                    }
                  </span>

                )}

              </button>


              {showNotifications && (

                <div className="cm-notification-dropdown">

                  <div className="cm-notification-heading">

                    <div>
                      <h3>Notifications</h3>

                      <p>
                        Your examination reminders
                      </p>
                    </div>

                    <span>
                      {unreadNotificationCount} unread
                    </span>

                  </div>


                  <div className="cm-notification-list">

                    {notifications.length > 0 ? (

                      notifications.map(notification => {

                        const examDate =
                          notification.examAt?.toDate
                            ? notification.examAt.toDate()
                            : new Date(notification.examAt);

                        return (

                          <div
                            key={notification.id}
                            className={`cm-notification-item ${notification.read
                              ? "read"
                              : "unread"
                              }`}
                          >

                            <div className="cm-notification-icon">
                              📚
                            </div>

                            <div className="cm-notification-content">

                              <strong>
                                {notification.title}
                              </strong>

                              <p>
                                {notification.message}
                              </p>

                              <small>
                                {examDate.toLocaleString()}
                              </small>

                              {notification.location && (
                                <small>
                                  Location: {notification.location}
                                </small>
                              )}

                              {!notification.read && (

                                <button
                                  className="cm-mark-read"
                                  onClick={() =>
                                    markNotificationAsRead(
                                      notification.id
                                    )
                                  }
                                >
                                  Mark as read
                                </button>

                              )}

                            </div>

                          </div>

                        );

                      })

                    ) : (

                      <div className="cm-notification-empty">

                        <span>🔔</span>

                        <strong>No notifications yet</strong>

                        <p>
                          Your examination reminders will appear here.
                        </p>

                      </div>

                    )}

                  </div>

                </div>

              )}

            </div>
            {/* STUDENT PROFILE */}
            <button
              className="cm-top-profile"
              onClick={() => navigate("/profile")}
              title="Open profile"
            >
              <img
                src={
                  student.profileImage ||
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(
                    student.fullName || "Student"
                  )}&background=5365a9&color=fff`
                }
                alt="Profile"
              />
            </button>

          </div>

        </header>

        <section className="cm-welcome" id="overview">
          <div>
            <span>YOUR ACADEMIC OVERVIEW</span>
            <h1>Hello, {student.fullName?.split(" ")[0]}! 👋</h1>
            <p>Keep learning, keep growing and achieve your goals.</p>
          </div>
          <div className="cm-welcome-icon">🎓</div>
        </section>

        {/* SUMMARY CARDS */}
        <section className="cm-stat-grid">

          <div className="cm-stat-card">
            <div className="cm-stat-icon purple">◈</div>
            <p>Current GPA</p>
            <h2>{currentGPA.toFixed(2)} <small>/ 4.00</small></h2>
            <span>Based on entered subject GPA values</span>
          </div>

          <div className="cm-stat-card">
            <div className="cm-stat-icon green">✓</div>
            <p>Completed Subjects</p>
            <h2>{completedCount}</h2>
            <span>Unique subjects with results</span>
          </div>

          <div className="cm-stat-card">
            <div className="cm-stat-icon blue">▤</div>
            <p>Total Programme Subjects</p>
            <h2>{totalSubjects}</h2>
            <span>Subjects in your programme list</span>
          </div>

          <div className="cm-stat-card">
            <div className="cm-stat-icon orange">◷</div>
            <p>Academic Progress</p>
            <h2>{progress.toFixed(0)}%</h2>
            <span>Completed programme subjects</span>
          </div>

        </section>

        {/* PROGRESS AND PIE CHART */}
        <section className="cm-chart-grid" id="performance">

          <div className="cm-panel">
            <div className="cm-panel-heading">
              <div>
                <h3>Programme Progress</h3>
                <p>Completed versus remaining subjects</p>
              </div>
              <span className="cm-chart-symbol">↗</span>
            </div>

            <div className="cm-progress-number">
              {progress.toFixed(0)}%
              <span> completed</span>
            </div>

            <div className="cm-progress-track">
              <div
                className="cm-progress-fill"
                style={{ width: `${progress}%` }}
              />
            </div>

            <div className="cm-progress-labels">
              <span>Completed: {completedCount}</span>
              <span>Remaining: {Math.max(0, totalSubjects - completedCount)}</span>
            </div>

            <div className="cm-performance-bars">
              {programmeSubjects.slice(0, 5).map((subject) => {
                const result = allResults.find(
                  (item) =>
                    item.subjectName.trim().toLowerCase() ===
                    subject.subjectName.trim().toLowerCase()
                );

                return (
                  <div className="cm-performance-row" key={subject.id}>
                    <span>{subject.subjectName}</span>
                    <div className="cm-small-track">
                      <div
                        style={{
                          width: `${result ? Math.min(100, Number(result.gpaValue) / 4 * 100) : 0}%`,
                        }}
                      />
                    </div>
                    <b>{result ? Number(result.gpaValue).toFixed(2) : "—"}</b>
                  </div>
                );
              })}

              {!programmeSubjects.length && (
                <p className="cm-empty">Add programme subjects to track performance.</p>
              )}
            </div>
          </div>

          <div className="cm-panel">
            <div className="cm-panel-heading">
              <div>
                <h3>Grade Distribution</h3>
                <p>Based on your saved examination results</p>
              </div>
            </div>

            <div className="cm-pie-layout">
              <div
                className="cm-pie-chart"
                style={{ background: pieBackground }}
              >
                <div>
                  <strong>{gradeTotal}</strong>
                  <span>Results</span>
                </div>
              </div>

              <div className="cm-grade-legend">
                {Object.entries(gradeCounts).map(([grade, count]) => (
                  <div key={grade}>
                    <span
                      className="cm-legend-dot"
                      style={{ background: gradeColors[grade] || "#8c95a8" }}
                    />
                    {grade}
                    <b>{count}</b>
                  </div>
                ))}

                {!gradeTotal && (
                  <p className="cm-empty">No examination results yet.</p>
                )}
              </div>
            </div>
          </div>
        </section>


        {/* =====================================
            MY UNIVERSITY GRADING SYSTEM
        ===================================== */}

        <section
          className="cm-panel cm-section-panel"
          id="grading-system"
        >

          <div className="cm-panel-heading">
            <div>
              <h3>My Grading System</h3>

              <p>
                Manage the grading rules provided by your
                college or university.
              </p>
            </div>

            <button
              type="button"
              className="cm-primary-btn"
              onClick={() => {
                setEditingGradeId(null);

                setBulkGradeRows([
                  { grade: "", gpaValue: "" },
                  { grade: "", gpaValue: "" },
                  { grade: "", gpaValue: "" },
                ]);

                setShowGradingScaleForm(true);
              }}
            >
              + Add Grade
            </button>
          </div>

          {/* UNIVERSITY INFORMATION */}

          <div className="cm-grading-info">
            <div>
              <span>YOUR UNIVERSITY</span>

              <strong>
                {student.university || "University not specified"}
              </strong>
            </div>

            <div>
              <span>CONFIGURED GRADES</span>

              <strong>{gradingScale.length}</strong>
            </div>
          </div>

          {/* GRADING SCALE TABLE */}

          {gradingScale.length > 0 ? (

            <div className="cm-table-wrap cm-list-scroll cm-grading-scroll">

              <table className="cm-table">

                <thead>
                  <tr>
                    <th>Letter Grade</th>
                    <th>GPA Points</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>

                  {gradingScale.map((item) => (

                    <tr key={item.id}>

                      <td>
                        <strong className="cm-grade-letter">
                          {item.grade}
                        </strong>
                      </td>

                      <td>
                        {Number(item.gpaValue).toFixed(2)}
                      </td>

                      <td>
                        <div className="cm-action-buttons">

                          <button
                            type="button"
                            className="cm-edit-btn"
                            onClick={() => handleEditGrade(item)}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            className="cm-module-delete"
                            onClick={() => handleDeleteGrade(item.id)}
                          >
                            Delete
                          </button>

                        </div>
                      </td>

                    </tr>

                  ))}

                </tbody>

              </table>

            </div>

          ) : (

            <div className="cm-grading-empty">

              <div className="cm-grading-empty-icon">
                ⚙
              </div>

              <h4>No Grading Scale Configured</h4>

              <p>
                Your university may have its own grading system.
                Add your letter grades and corresponding GPA
                points to calculate your academic performance.
              </p>

              <button
                type="button"
                className="cm-primary-btn"
                onClick={() => {
                  setEditingGradeId(null);

                  setGradeData({
                    grade: "",
                    gpaValue: "",
                  });

                  setShowGradingScaleForm(true);
                }}
              >
                Configure My Grading Scale
              </button>

            </div>

          )}

          <div className="cm-grading-footer">
            Total grading entries:
            <strong>{gradingScale.length}</strong>
          </div>

        </section>


        {/* PROGRAMME SUBJECTS */}
        <section className="cm-panel cm-section-panel" id="subjects">

          <div className="cm-panel-heading">
            <div>
              <h3>My Programme Subjects</h3>
              <p>Manage your degree subjects and target GPA.</p>
            </div>

            <button
              type="button"
              className="cm-primary-btn"
              onClick={() => {
                setEditingSubjectId(null);
                setBulkSemesterId("");
                setBulkProgrammeRows([
                  { subjectName: "", creditHours: "", targetGpa: "" },
                ]);
                setShowSubjectForm(true);
              }}
            >
              + Add Subjects
            </button>
          </div>

          {/* MULTIPLE SUBJECT ACTIONS */}

          {selectedProgrammeSubjectIds.length > 0 && (
            <div className="cm-bulk-subject-toolbar">

              <div className="cm-bulk-selection-info">
                <strong>
                  {selectedProgrammeSubjectIds.length} subjects selected
                </strong>

                <button
                  type="button"
                  onClick={clearProgrammeSubjectSelection}
                >
                  Clear selection
                </button>
              </div>

              <div className="cm-bulk-subject-actions">

                <button
                  type="button"
                  className="cm-edit-btn"
                  onClick={handleOpenBulkSubjectEdit}
                  disabled={saving || bulkSubjectSaving}
                >
                  Edit Selected
                </button>

                <button
                  type="button"
                  className="cm-module-delete"
                  onClick={handleBulkDeleteSubjects}
                  disabled={saving || bulkSubjectSaving}
                >
                  Delete Selected ({selectedProgrammeSubjectIds.length})
                </button>

              </div>

            </div>
          )}
          {/* SUBJECT SEARCH AND SEMESTER FILTER */}

          <div className="cm-programme-filter-bar">

            <div className="cm-search-box">
              <input
                type="text"
                placeholder="Search programme subjects..."
                value={programmeSubjectSearch}
                onChange={(e) =>
                  setProgrammeSubjectSearch(e.target.value)
                }
              />
            </div>

            <div className="cm-programme-semester-filter">

              <select
                value={programmeSemesterFilter}
                onChange={(e) =>
                  setProgrammeSemesterFilter(e.target.value)
                }
              >

                <option value="all">All Semesters</option>

                {semesterOptions.map((semester) => (
                  <option
                    key={semester.id}
                    value={semester.id}
                  >
                    {semester.semesterName}
                  </option>
                ))}

                <option value="unassigned">
                  Unassigned
                </option>

              </select>

            </div>

          </div>


          {/* PROGRAMME SUBJECT TABLE */}

          <div className="cm-table-wrap cm-list-scroll">

            <table className="cm-table">

              <thead>
                <tr>
                  <th className="cm-select-column">
                    <input
                      type="checkbox"
                      checked={
                        filteredProgrammeSubjects.length > 0 &&
                        filteredProgrammeSubjects.every((subject) =>
                          selectedProgrammeSubjectIds.includes(subject.id)
                        )
                      }
                      onChange={toggleSelectAllProgrammeSubjects}
                      aria-label="Select all visible subjects"
                    />
                  </th>
                  <th>Subject Name</th>
                  <th>Semester</th>
                  <th>Target Grade</th>
                  <th>Achieved GPA</th>
                  <th>Credits</th>
                  <th>Result</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>

                {filteredProgrammeSubjects.map((subject) => {

                  const result = allResults
                    .filter(
                      (item) =>
                        item.subjectName?.trim().toLowerCase() ===
                        subject.subjectName?.trim().toLowerCase()
                    )
                    .sort((a, b) => {
                      const dateA = a.createdAt?.toDate
                        ? a.createdAt.toDate().getTime()
                        : 0;

                      const dateB = b.createdAt?.toDate
                        ? b.createdAt.toDate().getTime()
                        : 0;

                      return dateB - dateA;
                    })[0];

                  const semesterNumber =
                    subject.semesterNumber ||
                    Number(
                      subject.semesterId?.match(/semester-(\d+)/)?.[1]
                    );

                  const semesterName =
                    subject.semesterName ||
                    (semesterNumber
                      ? `Semester ${semesterNumber}`
                      : "Unassigned");

                  return (

                    <tr
                      key={subject.id}
                      className={
                        selectedProgrammeSubjectIds.includes(subject.id)
                          ? "cm-selected-subject-row"
                          : ""
                      }
                    >
                      <td className="cm-select-column">
                        <input
                          type="checkbox"
                          checked={selectedProgrammeSubjectIds.includes(subject.id)}
                          onChange={() =>
                            toggleProgrammeSubjectSelection(subject.id)
                          }
                          aria-label={`Select ${subject.subjectName}`}
                        />
                      </td>

                      {/* SUBJECT NAME */}
                      <td>
                        <strong>{subject.subjectName}</strong>
                      </td>

                      {/* SEMESTER */}
                      <td>
                        <span className="cm-subject-semester">
                          {semesterName}
                        </span>
                      </td>

                      {/* TARGET GRADE */}
                      <td>
                        {subject.targetGrade || "Not set"}
                      </td>

                      {/* ACHIEVED GPA */}
                      <td>
                        {result
                          ? Number(result.gpaValue).toFixed(2)
                          : "Not entered"}
                      </td>

                      {/* CREDIT HOURS */}
                      <td>
                        {Number(subject.creditHours || 0).toFixed(1)}
                      </td>

                      {/* ACTUAL RESULT GRADE */}
                      <td>
                        {result?.result || "Not entered"}
                      </td>

                      {/* STATUS */}
                      <td>
                        <span
                          className={
                            result
                              ? "cm-status-done"
                              : "cm-status-pending"
                          }
                        >
                          {result ? "Completed" : "Pending"}
                        </span>
                      </td>

                      {/* ACTIONS */}
                      <td>
                        <div className="cm-action-buttons">

                          <button
                            type="button"
                            className="cm-edit-btn"
                            onClick={() => handleEditSubject(subject)}
                          >
                            Edit
                          </button>

                          <button
                            type="button"
                            className="cm-module-delete"
                            onClick={() => handleDeleteSubject(subject.id)}
                          >
                            Delete
                          </button>

                        </div>
                      </td>

                    </tr>

                  );
                })}

              </tbody>

            </table>

            {!filteredProgrammeSubjects.length && (
              <p className="cm-empty">
                No programme subjects found.
              </p>
            )}

          </div>
        </section>

        {/* ==========================================
    SUBJECT DISTRIBUTION
========================================== */}

        <section
          className="cm-panel cm-section-panel cm-subject-distribution"
          id="subject-distribution"
        >

          <div className="cm-panel-heading">
            <div>
              <h3>Subject Distribution</h3>
              <p>
                Analyse your subjects, semester workload
                and GPA contribution across academic years.
              </p>
            </div>
          </div>

          {/* SUMMARY CARDS */}

          <div className="cm-distribution-summary">

            <div className="cm-distribution-card">
              <span>📚</span>
              <h3>{subjectDistribution.totalSubjects}</h3>
              <p>Total Subjects</p>
            </div>

            <div className="cm-distribution-card">
              <span>🏆</span>
              <h3>
                {subjectDistribution.mostSubjects.length
                  ? subjectDistribution.mostSubjects
                    .map(s => s.semesterName).join(", ")
                  : "—"}
              </h3>
              <p>Most Subjects</p>
            </div>

            <div className="cm-distribution-card">
              <span>📉</span>
              <h3>
                {subjectDistribution.leastSubjects.length
                  ? subjectDistribution.leastSubjects
                    .map(s => s.semesterName).join(", ")
                  : "—"}
              </h3>
              <p>Least Subjects</p>
            </div>

            <div className="cm-distribution-card">
              <span>🎓</span>
              <h3>
                {subjectDistribution.highestGpaSemester
                  ? subjectDistribution.highestGpaSemester.semesterGpa.toFixed(2)
                  : "—"}
              </h3>
              <p>Highest Semester GPA</p>
            </div>

          </div>


          {/* PIE CHART */}

          <div className="cm-distribution-grid">

            <div className="cm-distribution-panel">

              <h3>Subject Distribution by Semester</h3>

              <p>Percentage of subjects in each semester.</p>

              {subjectDistribution.totalSubjects > 0 ? (

                <div className="cm-distribution-pie-layout">

                  <div
                    className="cm-distribution-pie"
                    style={{
                      background: `conic-gradient(${subjectDistribution.semesters
                        .filter(s => s.subjectCount > 0)
                        .reduce((acc, semester, index, list) => {

                          const colors = [
                            "#6366f1",
                            "#06b6d4",
                            "#10b981",
                            "#f59e0b",
                            "#ec4899",
                            "#8b5cf6",
                            "#ef4444",
                            "#14b8a6"
                          ];

                          const previous = list
                            .slice(0, index)
                            .reduce((sum, s) => sum + s.subjectCount, 0);

                          const start =
                            previous / subjectDistribution.totalSubjects * 100;

                          const end =
                            (previous + semester.subjectCount) /
                            subjectDistribution.totalSubjects * 100;

                          acc.push(
                            `${colors[index % colors.length]} ${start}% ${end}%`
                          );

                          return acc;

                        }, [])
                        .join(", ")
                        })`
                    }}
                  >
                    <div>
                      <strong>
                        {subjectDistribution.totalSubjects}
                      </strong>
                      <span>Subjects</span>
                    </div>
                  </div>

                  <div className="cm-distribution-legend">

                    {subjectDistribution.semesters
                      .filter(s => s.subjectCount > 0)
                      .map((semester, index) => {

                        const colors = [
                          "#6366f1",
                          "#06b6d4",
                          "#10b981",
                          "#f59e0b",
                          "#ec4899",
                          "#8b5cf6",
                          "#ef4444",
                          "#14b8a6"
                        ];

                        return (
                          <div key={semester.id}>

                            <span
                              className="cm-distribution-dot"
                              style={{
                                background:
                                  colors[index % colors.length]
                              }}
                            />

                            <span>{semester.semesterName}</span>

                            <strong>
                              {semester.subjectCount} subjects
                            </strong>

                          </div>
                        );
                      })}

                  </div>

                </div>

              ) : (
                <p className="cm-empty">
                  No programme subjects registered yet.
                </p>
              )}

            </div>


            {/* BAR CHART */}

            <div className="cm-distribution-panel">

              <h3>Semester Subject Comparison</h3>

              <p>Compare the number of subjects per semester.</p>

              <div className="cm-distribution-bars">

                {subjectDistribution.semesters.map(semester => {

                  const maximum = Math.max(
                    1,
                    ...subjectDistribution.semesters.map(
                      s => s.subjectCount
                    )
                  );

                  return (

                    <div
                      className="cm-distribution-bar-row"
                      key={semester.id}
                    >

                      <span>{semester.semesterName}</span>

                      <div className="cm-distribution-bar-track">

                        <div
                          className="cm-distribution-bar-fill"
                          style={{
                            width: `${semester.subjectCount / maximum * 100
                              }%`
                          }}
                        />

                      </div>

                      <strong>{semester.subjectCount}</strong>

                    </div>

                  );
                })}

              </div>

            </div>

          </div>


          {/* GPA CONTRIBUTION */}

          <div className="cm-distribution-panel">

            <h3>Semester GPA Contribution</h3>

            <p>
              Compare achieved semester GPA and each semester's
              share of the total credit-weighted grade points.
            </p>

            {subjectDistribution.semesters.some(
              s => s.completedCredits > 0
            ) ? (

              <div className="cm-distribution-bars">

                {subjectDistribution.semesters.map(semester => (

                  <div
                    className="cm-distribution-bar-row"
                    key={`gpa-${semester.id}`}
                  >

                    <span>{semester.semesterName}</span>

                    <div className="cm-distribution-bar-track">

                      <div
                        className="cm-distribution-bar-fill cm-gpa-bar"
                        style={{
                          width: `${semester.gpaContribution}%`
                        }}
                      />

                    </div>

                    <strong>
                      {semester.semesterGpa === null
                        ? "—"
                        : semester.semesterGpa.toFixed(2)}
                    </strong>

                  </div>

                ))}

              </div>

            ) : (

              <p className="cm-empty">
                Enter examination results to view GPA contribution.
              </p>

            )}

            <div className="cm-distribution-insight">

              💡

              <p>

                {subjectDistribution.highestGpaSemester && (
                  <>
                    Highest GPA:
                    <strong>
                      {" "}{subjectDistribution.highestGpaSemester.semesterName}
                    </strong>
                    {" "}(
                    {subjectDistribution.highestGpaSemester.semesterGpa.toFixed(2)}).
                  </>
                )}

                {subjectDistribution.highestContributionSemester && (
                  <>
                    {" "}Highest weighted grade-point contribution:
                    <strong>
                      {" "}
                      {subjectDistribution.highestContributionSemester.semesterName}
                    </strong>
                    {" "}(
                    {subjectDistribution.highestContributionSemester.gpaContribution.toFixed(1)}%).
                  </>
                )}

              </p>

            </div>

            <small className="cm-distribution-note">
              GPA contribution is calculated using achieved GPA points
              multiplied by credit hours. It is not an additional GPA bonus.
            </small>

          </div>


          {/* YEAR-WISE DISTRIBUTION */}

          <div className="cm-distribution-panel">

            <h3>Year-wise Subject Distribution</h3>

            <p>
              Two semesters are grouped together to represent one academic year.
            </p>

            <div className="cm-distribution-summary">

              <div className="cm-distribution-card">
                <span>📅</span>
                <h3>
                  {subjectDistribution.startYear || "—"}
                </h3>
                <p>Starting Year</p>
              </div>

              <div className="cm-distribution-card">
                <span>🎓</span>
                <h3>
                  {subjectDistribution.graduationYear || "—"}
                </h3>
                <p>Graduation Year</p>
              </div>

            </div>

            <div className="cm-distribution-years">

              {subjectDistribution.academicYears.map(year => (

                <div
                  className="cm-distribution-year"
                  key={year.year}
                >

                  <div className="cm-distribution-year-heading">

                    <h4>
                      Year {year.year}
                      {year.calendarYear
                        ? ` (${year.calendarYear})`
                        : ""}
                    </h4>

                    <span>
                      {year.subjectCount} Subjects
                    </span>

                  </div>

                  <div className="cm-distribution-year-semesters">

                    {year.semesters.map(semester => (

                      <div key={semester.id}>

                        <strong>{semester.semesterName}</strong>

                        <span>
                          {semester.subjectCount} Subjects
                        </span>

                      </div>

                    ))}

                  </div>

                </div>

              ))}

            </div>

          </div>

        </section>
        {/* =====================================
    MODULE MANAGEMENT
===================================== */}
        <section className="cm-panel cm-section-panel" id="modules">

          <div className="cm-panel-heading">
            <div>
              <h3>My Subjects & Semesters</h3>

              <p>
                Explore your semester structure, subject distribution,
                credit weighting and academic workload.
              </p>
            </div>
          </div>

          {/* ==========================================
    SEMESTER ANALYTICS OVERVIEW
========================================== */}

          <div className="cm-semester-analytics">

            {/* SUMMARY CARDS */}

            <div className="cm-analytics-summary">

              <div className="cm-analytics-card">
                <span className="cm-analytics-icon">🎓</span>
                <div>
                  <h3>{semesterAnalytics.totalSemesters}</h3>
                  <p>Total Semesters</p>
                </div>
              </div>

              <div className="cm-analytics-card">
                <span className="cm-analytics-icon">📚</span>
                <div>
                  <h3>{semesterAnalytics.totalSubjects}</h3>
                  <p>Total Subjects</p>
                </div>
              </div>

              <div className="cm-analytics-card">
                <span className="cm-analytics-icon">⚖️</span>
                <div>
                  <h3>{Number(semesterAnalytics?.totalCredits ?? 0).toFixed(1)}</h3>
                  <p>Total Credit Hours</p>
                </div>
              </div>

              <div className="cm-analytics-card">
                <span className="cm-analytics-icon">📊</span>
                <div>
                  <h3>
                    {semesterAnalytics.mostSubjectsSemester?.subjectCount || 0}
                  </h3>
                  <p>Most Subjects in a Semester</p>
                </div>
              </div>

            </div>


            {/* SEMESTER BAR CHART */}

            <div className="cm-analytics-panel">

              <div className="cm-analytics-panel-heading">
                <div>
                  <h3>Semester Subject Distribution</h3>
                  <p>
                    Compare the number of subjects in each semester.
                  </p>
                </div>
                <span>📈</span>
              </div>

              {semesterAnalytics.semesterData.length > 0 ? (

                <div className="cm-semester-chart">

                  {semesterAnalytics.semesterData.map((semester) => (

                    <div
                      className="cm-chart-row"
                      key={semester.id}
                    >

                      <div className="cm-chart-label">
                        {semester.semesterName}
                      </div>

                      <div className="cm-chart-track">

                        <div
                          className="cm-chart-bar"
                          style={{
                            width: `${(semester.subjectCount /
                              semesterAnalytics.maxSubjects) * 100
                              }%`
                          }}
                        />

                      </div>

                      <strong className="cm-chart-value">
                        {semester.subjectCount}
                      </strong>

                    </div>

                  ))}

                </div>

              ) : (

                <p className="cm-empty">
                  Register your semesters to view the chart.
                </p>

              )}

              {semesterAnalytics.mostSubjectsSemester &&
                semesterAnalytics.totalSubjects > 0 && (

                  <div className="cm-chart-insight">
                    <span>💡</span>
                    <p>
                      <strong>
                        {semesterAnalytics.mostSubjectsSemester.semesterName}
                      </strong>
                      {" "}has the highest subject count with{" "}
                      <strong>
                        {semesterAnalytics.mostSubjectsSemester.subjectCount}
                      </strong>
                      {" "}subjects.
                    </p>
                  </div>

                )}

            </div>


            {/* CREDIT WEIGHTING */}

            <div className="cm-analytics-panel">

              <div className="cm-analytics-panel-heading">
                <div>
                  <h3>Subject Credit Weighting</h3>
                  <p>
                    Understand how much each subject contributes
                    to your cumulative GPA calculation.
                  </p>
                </div>
                <span>⚖️</span>
              </div>

              {semesterAnalytics.weightedSubjects.length > 0 ? (

                <div className="cm-credit-weight-list">

                  {semesterAnalytics.weightedSubjects.map((subject) => (

                    <div
                      className="cm-credit-weight-item"
                      key={subject.id}
                    >

                      <div className="cm-credit-weight-info">

                        <div>
                          <strong>{subject.subjectName}</strong>

                          <small>
                            {subject.credits} Credit Hours
                          </small>
                        </div>

                        <div className="cm-credit-weight-values">
                          <strong>
                            {subject.weight.toFixed(1)}%
                          </strong>

                          <small>
                            {subject.achievedGpa !== null
                              ? `Achieved GPA: ${subject.achievedGpa.toFixed(2)}`
                              : "Result not entered"}
                          </small>
                        </div>

                      </div>

                      <div className="cm-credit-weight-track">

                        <div
                          className="cm-credit-weight-bar"
                          style={{
                            width: `${subject.weight}%`
                          }}
                        />

                      </div>

                    </div>

                  ))}

                </div>

              ) : (

                <p className="cm-empty">
                  Add subjects and credit hours to view their GPA weighting.
                </p>

              )}

              <div className="cm-credit-weight-note">
                <strong>How is the weighting calculated?</strong>

                <p>
                  Subject credit hours divided by total programme
                  credit hours, multiplied by 100.
                </p>

                <p>
                  Subjects with more credits have a greater influence
                  on your cumulative GPA.
                </p>
              </div>

            </div>

          </div>
        </section>

        {/* SEMESTER RESULTS - PDF UPLOAD ONLY */}
        <section className="cm-panel cm-section-panel" id="semesters">

          <div className="cm-panel-heading">
            <div>
              <h3>Examination Results</h3>
              <p>Upload and manage your university examination results.</p>
            </div>
          </div>

          {/* EXAMINATION RESULTS PDF UPLOAD */}

          <div className="cm-results-pdf-upload">

            <div className="cm-results-pdf-info">

              <span className="cm-results-pdf-icon">📄</span>

              <div>
                <h4>Upload Examination Results PDF</h4>

                <p>
                  Upload your university examination results PDF.
                  CampusMate will automatically identify subjects,
                  detect grades and calculate GPA using your
                  university grading scale.
                </p>
              </div>

            </div>

            <label className="cm-results-upload-button">

              {resultPdfLoading
                ? "Analysing Results PDF..."
                : "+ Upload Results PDF"}

              <input
                type="file"
                accept=".pdf,application/pdf"
                hidden
                disabled={resultPdfLoading}
                onChange={handleExamResultsPdfUpload}
              />

            </label>

            {resultPdfName && (
              <small>Selected: {resultPdfName}</small>
            )}

          </div>


          {/* EXTRACTED RESULTS PREVIEW */}

          {resultPdfPreview.length > 0 && (

            <div className="cm-results-preview">

              <div className="cm-results-preview-heading">

                <div>
                  <h4>Review Extracted Results</h4>

                  <p>
                    Check the extracted information before saving.
                  </p>
                </div>

                <span>
                  {resultPdfPreview.length} Subjects
                </span>

              </div>


              {/* ACADEMIC YEAR */}

              <label>Academic Year</label>

              <input
                type="text"
                value={resultPdfAcademicYear}
                placeholder="e.g. 2025/2026"
                onChange={(e) =>
                  setResultPdfAcademicYear(e.target.value)
                }
              />


              {/* FALLBACK SEMESTER */}

              {resultPdfPreview.some(
                (item) => !item.semesterName
              ) && (

                  <div>

                    <label>Select Semester for Unassigned Results</label>

                    <select
                      value={resultPdfSemester}
                      onChange={(e) =>
                        setResultPdfSemester(e.target.value)
                      }
                    >

                      <option value="">
                        Choose semester
                      </option>

                      {semesterOptions.map((semester) => (

                        <option
                          key={semester.id}
                          value={semester.semesterName}
                        >
                          {semester.semesterName}
                        </option>

                      ))}

                    </select>

                  </div>

                )}


              {/* PREVIEW TABLE */}

              <div className="cm-table-wrap">

                <table className="cm-table">

                  <thead>
                    <tr>
                      <th>Subject</th>
                      <th>Semester</th>
                      <th>Grade</th>
                      <th>Achieved GPA</th>
                    </tr>
                  </thead>

                  <tbody>

                    {resultPdfPreview.map((item, index) => (

                      <tr key={item.programmeSubjectId || index}>

                        <td>{item.subjectName}</td>

                        <td>
                          {item.semesterName || "Select below"}
                        </td>

                        <td>
                          <strong>{item.result}</strong>
                        </td>

                        <td>
                          {Number(item.gpaValue).toFixed(2)}
                        </td>

                      </tr>

                    ))}

                  </tbody>

                </table>

              </div>


              {/* SAVE / CANCEL */}

              <div className="cm-modal-actions">

                <button
                  type="button"
                  className="cm-secondary-btn"
                  onClick={() => {
                    setResultPdfPreview([]);
                    setResultPdfName("");
                    setResultPdfSemester("");
                    setResultPdfAcademicYear("");
                  }}
                >
                  Cancel
                </button>

                <button
                  type="button"
                  className="cm-primary-btn"
                  disabled={saving}
                  onClick={handleSaveImportedResults}
                >
                  {saving
                    ? "Saving Results..."
                    : "Save Imported Results"}
                </button>

              </div>

            </div>

          )}
          {/* EXAMINATION RESULTS UPLOAD HISTORY */}
          <div className="cm-upload-history-heading">
            <h3>Examination Results Upload History</h3>
            <p>View your previously uploaded examination results PDFs.</p>
          </div>

          {resultUploadHistory.length > 0 ? (
            <div className="cm-upload-history">
              {resultUploadHistory.map((upload) => (
                <div className="cm-upload-history-item" key={upload.id}>
                  <span className="cm-history-file-icon">📄</span>

                  <div className="cm-history-file-details">
                    <strong>{upload.fileName}</strong>

                    <small>
                      Uploaded:{" "}
                      {upload.uploadedAt
                        ? new Date(
                          upload.uploadedAt?.toDate
                            ? upload.uploadedAt.toDate()
                            : upload.uploadedAt
                        ).toLocaleString()
                        : "Date unavailable"}
                    </small>
                  </div>

                  <span className="cm-history-status">
                    PDF Imported
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="cm-empty">
              No examination results have been uploaded yet.
            </p>
          )}

        </section>
        {/* SEMESTER PERFORMANCE DASHBOARD */}

        <section className="cm-panel cm-section-panel" id="semesters">

          <div className="cm-panel-heading">

            <div>
              <h3>Semester Examination Performance</h3>

              <p>
                Track your academic progress and identify
                opportunities to improve.
              </p>
            </div>
          </div>


          {/* OVERALL PROGRESS */}

          <div className="cm-performance-grid">

            <div className="cm-performance-card">

              <span>Overall GPA</span>

              <h2>
                {performanceData.overallGpa.toFixed(2)}
                <small> / 4.00</small>
              </h2>

              <div className="cm-progress-track">
                <div
                  className="cm-progress-fill"
                  style={{
                    width: `${Math.min(
                      100,
                      (performanceData.overallGpa / 4) * 100
                    )
                      }%`
                  }}
                />
              </div>

              <small>Credit-weighted GPA</small>

            </div>


            <div className="cm-performance-card">

              <span>Subject Progress</span>

              <h2>
                {performanceData.completedCount}
                <small> / {performanceData.totalCount}</small>
              </h2>

              <div className="cm-progress-track">
                <div
                  className="cm-progress-fill"
                  style={{
                    width: `${performanceData.progressPercentage}%`
                  }}
                />
              </div>

              <small>Subjects with saved results</small>

            </div>


            <div className="cm-performance-card">

              <span>Highest Performing Subject</span>

              <h2>
                {performanceData.highestSubject
                  ? performanceData.highestSubject.achievedGpa.toFixed(2)
                  : "--"
                }
              </h2>

              <small>
                {performanceData.highestSubject?.subjectName ||
                  "No results available"}
              </small>

            </div>


            <div className="cm-performance-card">

              <span>Need Improvement</span>

              <h2>
                {performanceData.needsImprovement.length}
              </h2>

              <small>Subjects below target GPA</small>

            </div>

          </div>


          {/* HIGHEST PERFORMING SUBJECT */}

          {performanceData.highestSubject && (

            <div className="cm-highest-subject">

              <div>
                <span>🏆</span>

                <div>
                  <h4>Best Performing Subject</h4>

                  <p>
                    {performanceData.highestSubject.subjectName}
                  </p>
                </div>
              </div>

              <strong>
                GPA {performanceData.highestSubject.achievedGpa.toFixed(2)}
              </strong>

            </div>

          )}


          {/* SUBJECTS TO IMPROVE */}

          <div className="cm-improvement-heading">

            <div>
              <h3>Subjects That Need Improvement</h3>

              <p>
                Focus on these subjects to reach your target GPA.
              </p>
            </div>

            <span>
              {performanceData.needsImprovement.length} Subjects
            </span>

          </div>


          {performanceData.needsImprovement.length ? (

            <div className="cm-improvement-list">

              {performanceData.needsImprovement.map((subject) => (

                <div
                  className="cm-improvement-item"
                  key={subject.id}
                >

                  <div className="cm-improvement-subject">

                    <div className="cm-improvement-icon">
                      📘
                    </div>

                    <div>
                      <h4>{subject.subjectName}</h4>

                      <small>
                        {subject.semesterName || subject.semesterId || ""}
                      </small>
                    </div>

                  </div>


                  <div className="cm-improvement-gpa">

                    <span>Achieved</span>

                    <strong>
                      {subject.achievedGpa.toFixed(2)}
                    </strong>

                  </div>


                  <div className="cm-improvement-gpa">

                    <span>Target</span>

                    <strong>
                      {subject.targetGpa.toFixed(2)}
                    </strong>

                  </div>


                  <button
                    className="cm-primary-btn"
                    onClick={() => {
                      navigate("/improve-myself", {
                        state: {
                          subject: subject
                        }
                      });
                    }}
                  >
                    Improve →
                  </button>
                </div>

              ))}

            </div>

          ) : (

            <div className="cm-performance-empty">

              <span>🎉</span>

              <h4>Great academic progress!</h4>

              <p>
                No completed subjects are currently below
                their target GPA.
              </p>

            </div>

          )}

        </section>


        <footer className="cm-dashboard-footer">
          © 2026 CampusMate. Empowering students, one step at a time.
        </footer>
      </main>

      {/* ADD SEMESTER MODAL */}
      {showSemesterForm && (
        <div className="cm-modal-overlay">
          <form className="cm-modal" onSubmit={handleSemesterSubmit}>
            <div className="cm-modal-heading">
              <div>
                <h2>Add Examination Results</h2>
                <p>Enter your semester and subject results.</p>
              </div>
              <button type="button" onClick={() => setShowSemesterForm(false)}>×</button>
            </div>

            <label>Semester Name</label>
            <input
              value={semesterData.semesterName}
              onChange={(e) => setSemesterData({
                ...semesterData,
                semesterName: e.target.value,
              })}
              placeholder="e.g. Semester 1"
              required
            />

            <label>Academic Year</label>
            <input
              value={semesterData.academicYear}
              onChange={(e) => setSemesterData({
                ...semesterData,
                academicYear: e.target.value,
              })}
              placeholder="e.g. 2026"
              required
            />

            <div className="cm-modal-subject-heading">
              <h3>Subject Results</h3>
              <button type="button" onClick={addSemesterSubject}>+ Add Subject</button>
            </div>

            {semesterData.subjects.map((subject, index) => (
              <div className="cm-subject-input-row" key={index}>
                <input
                  list="cm-programme-subject-options"
                  placeholder="Subject name"
                  value={subject.subjectName}
                  onChange={(e) =>
                    updateSemesterSubject(index, "subjectName", e.target.value)
                  }
                  required
                />

                <div className="cm-grade-select-wrapper">

                  <select
                    value={subject.result}
                    onChange={(e) =>
                      updateSemesterSubject(index, "result", e.target.value)
                    }
                    required
                  >
                    <option value="">Select Grade</option>

                    {gradingScale.map((item) => (
                      <option key={item.id} value={item.grade}>
                        {item.grade}
                      </option>
                    ))}

                  </select>

                  <small>
                    GPA Points:{" "}
                    <strong>
                      {Number(
                        gradingScale.find(
                          (item) => item.grade === subject.result
                        )?.gpaValue ?? 0
                      ).toFixed(2)}
                    </strong>
                  </small>

                </div>
                <datalist id="cm-programme-subject-options">
                  {programmeSubjects.map((item) => (
                    <option key={item.id} value={item.subjectName} />
                  ))}
                </datalist>

                {semesterData.subjects.length > 1 && (
                  <button
                    type="button"
                    className="cm-remove-row"
                    onClick={() =>
                      setSemesterData((prev) => ({
                        ...prev,
                        subjects: prev.subjects.filter((_, i) => i !== index),
                      }))
                    }
                  >
                    ×
                  </button>
                )}
              </div>
            ))}

            <div className="cm-modal-actions">
              <button
                type="button"
                className="cm-secondary-btn"
                onClick={() => setShowSemesterForm(false)}
              >
                Cancel
              </button>
              <button className="cm-primary-btn" disabled={saving}>
                {saving ? "Saving..." : "Save Results"}
              </button>
            </div>
          </form>
        </div>
      )}


      {/* =====================================
    BULK EDIT PROGRAMME SUBJECTS MODAL
===================================== */}

      {showBulkSubjectEdit && (
        <div className="cm-modal-overlay">

          <form
            className="cm-modal cm-bulk-edit-modal"
            onSubmit={handleBulkSubjectEditSubmit}
          >

            <div className="cm-modal-heading">
              <div>
                <h2>Edit Multiple Subjects</h2>

                <p>
                  Update each selected subject individually.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowBulkSubjectEdit(false)}
              >
                ×
              </button>
            </div>

            <div className="cm-bulk-edit-count">
              {bulkEditRows.length} subjects selected for editing
            </div>

            <div className="cm-bulk-edit-list">

              {bulkEditRows.map((subject, index) => (
                <div
                  className="cm-bulk-edit-card"
                  key={subject.id}
                >

                  <div className="cm-bulk-edit-card-heading">
                    <span>{index + 1}</span>

                    <strong>
                      {subject.subjectName || `Subject ${index + 1}`}
                    </strong>
                  </div>

                  <label>Subject Name</label>

                  <input
                    type="text"
                    value={subject.subjectName}
                    onChange={(e) =>
                      updateBulkEditRow(
                        index,
                        "subjectName",
                        e.target.value
                      )
                    }
                    required
                  />

                  <div className="cm-bulk-edit-grid">

                    <div>
                      <label>Credit Hours</label>

                      <input
                        type="number"
                        min="0.5"
                        max="30"
                        step="0.5"
                        value={subject.creditHours}
                        onChange={(e) =>
                          updateBulkEditRow(
                            index,
                            "creditHours",
                            e.target.value
                          )
                        }
                        required
                      />
                    </div>

                    <div>
                      <label>Target GPA</label>

                      <input
                        type="number"
                        min="0"
                        max="4"
                        step="0.01"
                        value={subject.targetGpa}
                        onChange={(e) =>
                          updateBulkEditRow(
                            index,
                            "targetGpa",
                            e.target.value
                          )
                        }
                        required
                      />
                    </div>

                  </div>

                  <label>Target Grade</label>

                  <input
                    type="text"
                    value={subject.targetGrade}
                    onChange={(e) =>
                      updateBulkEditRow(
                        index,
                        "targetGrade",
                        e.target.value
                      )
                    }
                    placeholder="e.g. A"
                  />

                  <label>Select Semester</label>

                  <select
                    value={subject.semesterId}
                    onChange={(e) =>
                      updateBulkEditRow(
                        index,
                        "semesterId",
                        e.target.value
                      )
                    }
                    required
                  >
                    <option value="">Select Semester</option>

                    {semesterOptions.map((semester) => (
                      <option
                        key={semester.id}
                        value={semester.id}
                      >
                        {semester.semesterName}
                      </option>
                    ))}

                  </select>

                </div>
              ))}

            </div>

            <div className="cm-modal-actions">

              <button
                type="button"
                className="cm-secondary-btn"
                disabled={bulkSubjectSaving}
                onClick={() => setShowBulkSubjectEdit(false)}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="cm-primary-btn"
                disabled={bulkSubjectSaving}
              >
                {bulkSubjectSaving
                  ? "Updating Subjects..."
                  : `Save All (${bulkEditRows.length})`}
              </button>

            </div>

          </form>

        </div>
      )}
      {/* ADD / EDIT PROGRAMME SUBJECT MODAL */}

      {showSubjectForm && (
        <div className="cm-modal-overlay">

          <form
            className="cm-modal"
            onSubmit={
              editingSubjectId
                ? handleSubjectSubmit
                : handleBulkProgrammeSubjectsSubmit
            }
          >

            <div className="cm-modal-heading">
              <div>
                <h2>
                  {editingSubjectId
                    ? "Update Programme Subject"
                    : "Add Programme Subjects"}
                </h2>

                <p>
                  {editingSubjectId
                    ? "Update your subject details."
                    : "Select a semester and add all your subjects together."}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowSubjectForm(false);
                  setEditingSubjectId(null);
                }}
              >
                ×
              </button>
            </div>

            {/* EDIT EXISTING SUBJECT */}
            {editingSubjectId ? (

              <>

                <label>Subject Name</label>

                <input
                  value={subjectData.subjectName}
                  onChange={(e) =>
                    setSubjectData({
                      ...subjectData,
                      subjectName: e.target.value,
                    })
                  }
                  required
                />

                <label>Subject Credit Hours</label>

                <input
                  type="number"
                  min="0.5"
                  max="30"
                  step="0.5"
                  value={subjectData.creditHours}
                  onChange={(e) =>
                    setSubjectData({
                      ...subjectData,
                      creditHours: e.target.value,
                    })
                  }
                  required
                />

                <label>Target GPA (0–4)</label>

                <input
                  type="number"
                  min="0"
                  max="4"
                  step="0.01"
                  value={subjectData.targetGpa}
                  onChange={(e) =>
                    setSubjectData({
                      ...subjectData,
                      targetGpa: e.target.value,
                    })
                  }
                  required
                />

                <label>Select Semester</label>

                <select
                  value={subjectData.semesterId}
                  onChange={(e) =>
                    setSubjectData({
                      ...subjectData,
                      semesterId: e.target.value,
                    })
                  }
                  required
                >
                  <option value="">Select Semester</option>

                  {semesterOptions.map((semester) => (
                    <option key={semester.id} value={semester.id}>
                      {semester.semesterName}
                    </option>
                  ))}
                </select>

              </>

            ) : (

              <>

                {/* PROGRAMME PDF UPLOAD - FIRST */}

                <div className="cm-programme-pdf-upload">

                  <div className="cm-programme-pdf-icon">
                    📄
                  </div>

                  <div className="cm-programme-pdf-content">

                    <h3>Import Subjects from PDF</h3>

                    <p>
                      Upload your programme structure PDF.
                      CampusMate will automatically extract subject names,
                      credits and semester information.
                    </p>

                    <label className="cm-programme-pdf-button">

                      {programmePdfLoading
                        ? "Analysing PDF..."
                        : "Choose Programme PDF"}

                      <input
                        type="file"
                        accept=".pdf,application/pdf"
                        hidden
                        disabled={programmePdfLoading}
                        onChange={handleProgrammePdfUpload}
                      />

                    </label>

                    {programmePdfName && (
                      <small>
                        Selected: {programmePdfName}
                      </small>
                    )}

                    {programmePdfHasSemesters && (
                      <p className="cm-pdf-semester-success">
                        ✓ Semester information detected.
                        Subjects will be automatically assigned to their semesters.
                      </p>
                    )}

                  </div>

                </div>
                {/* SELECT SEMESTER ONLY WHEN PDF HAS NO COMPLETE SEMESTER DATA */}

                {!programmePdfHasSemesters && (

                  <div className="cm-bulk-semester">

                    <label>Select Semester</label>

                    <select
                      value={bulkSemesterId}
                      onChange={(e) => setBulkSemesterId(e.target.value)}
                      required
                    >

                      <option value="">
                        Choose your semester
                      </option>

                      {semesterOptions.map((semester) => (

                        <option
                          key={semester.id}
                          value={semester.id}
                        >
                          {semester.semesterName}
                        </option>

                      ))}

                    </select>

                  </div>

                )}
                {/* MULTIPLE SUBJECT ROWS */}

                {bulkProgrammeRows.map((subject, index) => (

                  <div
                    className="cm-bulk-subject-row"
                    key={index}
                  >

                    <div className="cm-bulk-row-title">
                      <strong>Subject {index + 1}</strong>

                      {bulkProgrammeRows.length > 1 && (
                        <button
                          type="button"
                          className="cm-remove-row"
                          onClick={() => removeBulkProgrammeRow(index)}
                        >
                          ×
                        </button>
                      )}
                    </div>

                    <label>Subject Name</label>

                    <input
                      type="text"
                      placeholder="e.g. Database Management Systems"
                      value={subject.subjectName}
                      onChange={(e) =>
                        updateBulkProgrammeRow(
                          index,
                          "subjectName",
                          e.target.value
                        )
                      }
                      required
                    />

                    <div className="cm-bulk-subject-fields">

                      <div>
                        <label>Credit Hours</label>

                        <input
                          type="number"
                          min="0.5"
                          max="30"
                          step="0.5"
                          placeholder="e.g. 3"
                          value={subject.creditHours}
                          onChange={(e) =>
                            updateBulkProgrammeRow(
                              index,
                              "creditHours",
                              e.target.value
                            )
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Target Grade</label>

                        <select
                          value={subject.targetGrade || ""}
                          onChange={(e) =>
                            updateBulkProgrammeRow(
                              index,
                              "targetGrade",
                              e.target.value
                            )
                          }
                          required
                        >
                          <option value="">Choose target grade</option>

                          {gradingScale.map((grade) => (
                            <option key={grade.id} value={grade.grade}>
                              {grade.grade} ({Number(grade.gpaValue).toFixed(2)} GPA)
                            </option>
                          ))}
                        </select>
                      </div>

                    </div>

                  </div>

                ))}

                {/* ADD ANOTHER SUBJECT */}
                <button
                  type="button"
                  className="cm-add-subject-btn"
                  onClick={addBulkProgrammeRow}
                >
                  + Add Another Subject
                </button>

              </>
            )}

            {/* MODAL ACTIONS */}

            <div className="cm-modal-actions">

              <button
                type="button"
                className="cm-secondary-btn"
                onClick={() => {
                  setShowSubjectForm(false);
                  setEditingSubjectId(null);
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="cm-primary-btn"
                disabled={saving}
              >
                {saving
                  ? "Saving..."
                  : editingSubjectId
                    ? "Update Subject"
                    : "Save All Subjects"}
              </button>

            </div>

          </form>

        </div>
      )}
      {/* =====================================
          ADD / EDIT GRADING SCALE MODAL
      ===================================== */}

      {showGradingScaleForm && (

        <div className="cm-modal-overlay">

          <form
            className="cm-modal cm-small-modal"
            onSubmit={
              editingGradeId
                ? handleGradeScaleSubmit
                : handleBulkGradeSubmit
            }
          >

            {/* MODAL HEADER */}

            <div className="cm-modal-heading">

              <div>
                <h2>
                  {editingGradeId
                    ? "Update Grading Entry"
                    : "Configure Grading Scale"}
                </h2>

                <p>
                  {editingGradeId
                    ? "Update your university grading entry."
                    : "Add all your university grades and GPA points together."}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowGradingScaleForm(false);
                  setEditingGradeId(null);
                }}
              >
                ×
              </button>

            </div>


            {/* EDIT EXISTING GRADE */}

            {editingGradeId ? (

              <>
                <label>University Letter Grade</label>

                <input
                  type="text"
                  value={gradeData.grade}
                  onChange={(e) =>
                    setGradeData((previous) => ({
                      ...previous,
                      grade: e.target.value.toUpperCase(),
                    }))
                  }
                  required
                />

                <label>Corresponding GPA Points</label>

                <input
                  type="number"
                  min="0"
                  max="4"
                  step="0.01"
                  value={gradeData.gpaValue}
                  onChange={(e) =>
                    setGradeData((previous) => ({
                      ...previous,
                      gpaValue: e.target.value,
                    }))
                  }
                  required
                />
              </>

            ) : (

              <>

                {/* BULK GRADING ENTRY */}

                <div className="cm-bulk-grade-header">
                  <span>Letter Grade</span>
                  <span>GPA Points</span>
                  <span>Action</span>
                </div>


                {bulkGradeRows.map((row, index) => (

                  <div
                    className="cm-bulk-grade-row"
                    key={index}
                  >

                    <input
                      type="text"
                      placeholder="e.g. A+"
                      value={row.grade}
                      maxLength={10}
                      onChange={(e) =>
                        handleBulkGradeChange(
                          index,
                          "grade",
                          e.target.value
                        )
                      }
                    />

                    <input
                      type="number"
                      placeholder="4.00"
                      min="0"
                      max="4"
                      step="0.01"
                      value={row.gpaValue}
                      onChange={(e) =>
                        handleBulkGradeChange(
                          index,
                          "gpaValue",
                          e.target.value
                        )
                      }
                    />

                    <button
                      type="button"
                      className="cm-grade-remove"
                      disabled={bulkGradeRows.length === 1}
                      onClick={() => handleRemoveGradeRow(index)}
                    >
                      ×
                    </button>

                  </div>

                ))}


                {/* ADD ANOTHER ROW */}

                <button
                  type="button"
                  className="cm-add-grade-row"
                  onClick={handleAddGradeRow}
                >
                  + Add Another Grade
                </button>


                <div className="cm-grading-help">
                  Enter all grades specified by your university.
                  GPA values must be between 0.00 and 4.00.
                </div>

              </>

            )}


            {/* MODAL BUTTONS */}

            <div className="cm-modal-actions">

              <button
                type="button"
                className="cm-secondary-btn"
                onClick={() => {
                  setShowGradingScaleForm(false);
                  setEditingGradeId(null);
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="cm-primary-btn"
                disabled={gradeScaleSaving}
              >
                {gradeScaleSaving
                  ? "Saving..."
                  : editingGradeId
                    ? "Update Grade"
                    : "Save All Grades"}
              </button>

            </div>

          </form>

        </div>

      )}
    </div>
  );
}

export default HomePage;
