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
  addDoc
} from "firebase/firestore";

import {
  ref as storageRef,
  uploadBytes,
  getDownloadURL,
  deleteObject
} from "firebase/storage";

import { onAuthStateChanged, signOut } from "firebase/auth";
import { useNavigate } from "react-router-dom";

function HomePage() {
  const navigate = useNavigate();

  const [student, setStudent] = useState(null);
  const [semesters, setSemesters] = useState([]);


  // IMPORTANT: Programme subjects state
  const [programmeSubjects, setProgrammeSubjects] = useState([]);

  // Subject and module search
  const [programmeSubjectSearch, setProgrammeSubjectSearch] = useState("");
  const [subjectModuleSearch, setSubjectModuleSearch] = useState("");

  // Semester filter
  const [selectedSemesterFilter, setSelectedSemesterFilter] = useState("all");
  // Generate semester options using the registered semester count.
  const semesterOptions = useMemo(() => {
    const count = Number(student?.numberOfSemesters || 0);

    if (!Number.isInteger(count) || count < 1) {
      return [];
    }

    return Array.from({ length: count }, (_, index) => ({
      id: `semester-${index + 1}`,
      semesterName: `Semester ${index + 1}`,
    }));
  }, [student?.numberOfSemesters]);

  const [loading, setLoading] = useState(true);
  const [showSemesterForm, setShowSemesterForm] = useState(false);
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  // Editing states
  const [editingSubjectId, setEditingSubjectId] = useState(null);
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

  // Search programme subjects
  const filteredProgrammeSubjects = programmeSubjects.filter((subject) =>
    subject.subjectName
      ?.toLowerCase()
      .includes(programmeSubjectSearch.toLowerCase())
  );

  // Filter programme subjects by subject name.
  // This search also works with the existing module search.
  const filteredSemesterSubjects = useMemo(() => {
    const search = subjectModuleSearch.trim().toLowerCase();

    return programmeSubjects.filter((subject) =>
      subject.subjectName?.toLowerCase().includes(search)
    );
  }, [programmeSubjects, subjectModuleSearch]);

  // Group subjects according to their semesters.
  const semesterGroups = useMemo(() => {
    const groups = semesterOptions.map((semester) => ({
      id: semester.id,
      title: semester.semesterName,
      academicYear: "",
      subjects: filteredSemesterSubjects.filter(
        (subject) => subject.semesterId === semester.id
      ),
    }));

    // Include subjects that have no semester assigned.
    const unassignedSubjects = filteredSemesterSubjects.filter(
      (subject) => !subject.semesterId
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
  // Collect all semester results and calculate GPA
  // using the student's own university grading scale.

  const allResults = useMemo(
    () =>
      semesters.flatMap((semester) =>
        (semester.subjects || []).map((subject) => {

          const programmeSubject = programmeSubjects.find(
            (item) =>
              item.id === subject.programmeSubjectId ||
              item.subjectName?.trim().toLowerCase() ===
              subject.subjectName?.trim().toLowerCase()
          );

          const matchingGrade = gradingScale.find(
            (item) =>
              item.grade?.toUpperCase() ===
              subject.result?.toUpperCase()
          );

          return {
            ...subject,

            creditHours: Number(
              subject.creditHours ??
              programmeSubject?.creditHours ??
              0
            ),

            gpaValue: matchingGrade
              ? Number(matchingGrade.gpaValue)
              : Number(subject.gpaValue ?? 0),

            semesterName: semester.semesterName,
            academicYear: semester.academicYear,
          };
        })
      ),
    [semesters, gradingScale, programmeSubjects]
  );
  // =====================================
  // CREDIT-WEIGHTED CUMULATIVE GPA
  // =====================================

  const currentGPA = useMemo(() => {
    if (!allResults.length) return 0;

    let totalGradePoints = 0;
    let totalCredits = 0;

    allResults.forEach((item) => {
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

    if (totalCredits === 0) return 0;

    return totalGradePoints / totalCredits;
  }, [allResults]);

  // =====================================
  // INDIVIDUAL SEMESTER GPA
  // =====================================

  const semesterGpaSummaries = useMemo(() => {
    return semesters.map((semester) => {
      let totalGradePoints = 0;
      let totalCredits = 0;

      (semester.subjects || []).forEach((subject) => {
        const grade = gradingScale.find(
          (item) =>
            item.grade.toUpperCase() ===
            subject.result?.toUpperCase()
        );

        const gradePoint = Number(
          grade?.gpaValue ?? subject.gpaValue
        );

        const credits = Number(subject.creditHours);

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
  }, [semesters, gradingScale]);

  const completedCount = new Set(
    allResults.map((item) => item.subjectName.trim().toLowerCase())
  ).size;

  const totalSubjects = programmeSubjects.length;
  const progress = totalSubjects
    ? Math.min(100, (completedCount / totalSubjects) * 100)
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

    try {
      const buffer = await file.arrayBuffer();

      const pdf = await pdfjsLib.getDocument({
        data: new Uint8Array(buffer),
      }).promise;

      const extractedRows = [];

      for (
        let pageNumber = 1;
        pageNumber <= pdf.numPages;
        pageNumber++
      ) {
        const page = await pdf.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });

        const content = await page.getTextContent();

        // Collect every text item with its actual PDF position.
        const positionedItems = content.items
          .filter((item) => item.str?.trim())
          .map((item) => ({
            text: item.str.trim(),
            x: item.transform[4],
            y: viewport.height - item.transform[5],
          }));

        // Subject IDs identify the beginning of each table row.
        const subjectStarts = positionedItems
          .filter(
            (item) =>
              item.x < 140 &&
              /^[A-Z]{2,}\d{2,}$/i.test(item.text)
          )
          .sort((a, b) => a.y - b.y);

        console.log(
          "Detected subject IDs:",
          subjectStarts
        );

        for (let i = 0; i < subjectStarts.length; i++) {
          const current = subjectStarts[i];

          const next = subjectStarts[i + 1];

          // Collect text belonging to this subject's row.
          const rowItems = positionedItems.filter(
            (item) =>
              item.y >= current.y - 1 &&
              (!next || item.y < next.y - 1)
          );

          // Subject name column.
          const subjectName = rowItems
            .filter(
              (item) =>
                item.x >= 140 && item.x < 250
            )
            .sort((a, b) => a.y - b.y)
            .map((item) => item.text)
            .join(" ")
            .replace(/\s+/g, " ")
            .trim();

          // Credit column.
          const creditItem = rowItems.find(
            (item) =>
              item.x >= 250 &&
              item.x < 320 &&
              /^\d+(?:\.\d+)?$/.test(item.text)
          );

          // Semester column.
          const semesterItem = rowItems.find(
            (item) =>
              item.x >= 320 &&
              /^\d+$/.test(item.text)
          );

          const creditHours = Number(
            creditItem?.text
          );

          const semesterNumber = Number(
            semesterItem?.text
          );

          const semester = semesterOptions.find(
            (item) =>
              item.id === `semester-${semesterNumber}`
          );

          const extractedSubject = {
            subjectCode: current.text,
            subjectName,
            creditHours: String(creditHours),
            targetGrade: "",
            semesterNumber: Number.isInteger(semesterNumber)
              ? semesterNumber
              : null,
            semesterId: semester?.id || "",
          };

          console.log(
            "Parsed subject:",
            extractedSubject
          );

          if (
            !subjectName ||
            !Number.isFinite(creditHours) ||
            creditHours <= 0
          ) {
            console.warn(
              "Invalid or unsupported subject row:",
              extractedSubject
            );

            continue;
          }

          extractedRows.push(extractedSubject);
        }
      }

      // Remove duplicate subject codes.
      const uniqueRows = extractedRows.filter(
        (row, index, array) =>
          array.findIndex(
            (item) =>
              item.subjectCode === row.subjectCode
          ) === index
      );

      console.log(
        "FINAL EXTRACTED SUBJECTS:",
        uniqueRows
      );

      if (!uniqueRows.length) {
        alert(
          "No subjects were detected. Check the console for PDF column positions and semester configuration."
        );
        return;
      }

      setBulkProgrammeRows(uniqueRows);

      const hasSemesterInformation = uniqueRows.every(
        (row) => row.semesterNumber !== null
      );

      setBulkSemesterId("");

      console.log(
        "PDF contains semester information:",
        hasSemesterInformation
      );

      alert(
        `Successfully detected ${uniqueRows.length} subjects. Please review before saving.`
      );

    } catch (error) {
      console.error(
        "Programme PDF extraction error:",
        error
      );

      alert("Unable to analyse this PDF.");

    } finally {
      setProgrammePdfLoading(false);
      e.target.value = "";
    }
  };
  // Add another subject row
  const addBulkProgrammeRow = () => {
    setBulkProgrammeRows((prev) => [
      ...prev,
      { subjectName: "", creditHours: "", targetGpa: "" },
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

    const selectedSemester = semesterOptions.find(
      (semester) => semester.id === bulkSemesterId
    );

    if (!selectedSemester) {
      alert("Please select a semester.");
      return;
    }

    // Ignore completely empty rows
    const enteredSubjects = bulkProgrammeRows
      .filter(
        (row) =>
          row.subjectName.trim() ||
          row.creditHours !== "" ||
          row.targetGpa !== ""
      )
      .map((row) => ({
        subjectName: row.subjectName.trim(),
        creditHours: Number(row.creditHours),
        targetGrade: row.targetGrade,
        rawCreditHours: row.creditHours,
        rawTargetGpa: row.targetGrade,
      }));

    if (!enteredSubjects.length) {
      alert("Please enter at least one subject.");
      return;
    }

    // Validate every subject
    for (let i = 0; i < enteredSubjects.length; i++) {
      const subject = enteredSubjects[i];

      if (
        !subject.subjectName ||
        subject.rawCreditHours === "" ||
        subject.rawTargetGpa === ""
      ) {
        alert(`Please complete Subject ${i + 1}.`);
        return;
      }

      if (
        !Number.isFinite(subject.creditHours) ||
        subject.creditHours <= 0 ||
        subject.creditHours > 30
      ) {
        alert(`Invalid credit hours in Subject ${i + 1}.`);
        return;
      }

      if (
        !targetGrade ||
        !gradingScale.some(
          (item) => item.grade === targetGrade
        )
      ) {
        alert("Please select a valid target grade from your grading scale.");
        return;
      }
    }
    const rowSemesterId =
      row.semesterId || bulkSemesterId;

    const rowSemester = semesterOptions.find(
      (semester) => semester.id === rowSemesterId
    );

    if (!rowSemester) {
      alert("Please select a valid semester for every subject.");
      return;
    }

    // Check duplicate names in the new entries
    const newNames = enteredSubjects.map((subject) =>
      subject.subjectName.toLowerCase()
    );

    if (new Set(newNames).size !== newNames.length) {
      alert("Duplicate subjects found. Please remove duplicate names.");
      return;
    }

    // Check existing programme subjects
    const existingNames = new Set(
      programmeSubjects.map((subject) =>
        subject.subjectName.trim().toLowerCase()
      )
    );

    const duplicate = enteredSubjects.find((subject) =>
      existingNames.has(subject.subjectName.toLowerCase())
    );

    if (duplicate) {
      alert(`${duplicate.subjectName} already exists in your programme list.`);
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
          subjectCode: row.subjectCode || "",
          subjectName: row.subjectName.trim(),
          creditHours: Number(row.creditHours),
          targetGpa: Number(row.targetGpa) || 0,

          semesterId: rowSemester.id,
          semesterName: rowSemester.semesterName,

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

      // Save all subjects together
      await batch.commit();

      setProgrammeSubjects((previous) => [
        ...previous,
        ...newSubjects,
      ]);

      // Reset the form
      setBulkProgrammeRows([
        { subjectName: "", creditHours: "", targetGpa: "" },
        { subjectName: "", creditHours: "", targetGpa: "" },
        { subjectName: "", creditHours: "", targetGpa: "" },
      ]);

      setBulkSemesterId("");
      setShowSubjectForm(false);

      alert(`${newSubjects.length} subjects saved successfully!`);

    } catch (error) {
      console.error("Bulk subject saving error:", error);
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
  // Delete a programme subject.
  const handleDeleteSubject = async (subjectId) => {
    const user = auth.currentUser;

    if (!user) return;

    const confirmed = window.confirm(
      "Are you sure you want to delete this programme subject?"
    );

    if (!confirmed) return;

    try {
      await deleteDoc(
        doc(
          db,
          "users",
          user.uid,
          "programmeSubjects",
          subjectId
        )
      );

      setProgrammeSubjects((previous) =>
        previous.filter((subject) => subject.id !== subjectId)
      );

      alert("Programme subject deleted successfully!");

    } catch (error) {
      console.error("Subject deletion error:", error);
      alert("Unable to delete programme subject.");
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
          <a href="#subjects">▤ My Subjects</a>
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

          {/* SUBJECT SEARCH */}
          <div className="cm-search-box">
            <input
              type="text"
              placeholder="Search programme subjects..."
              value={programmeSubjectSearch}
              onChange={(e) => setProgrammeSubjectSearch(e.target.value)}
            />
          </div>

          <div className="cm-table-wrap cm-list-scroll">
            <table className="cm-table">
              <thead>
                <tr>
                  <th>Subject Name</th>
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
                  const result = allResults.find(
                    (item) =>
                      item.subjectName?.trim().toLowerCase() ===
                      subject.subjectName?.trim().toLowerCase()
                  );

                  return (
                    <tr key={subject.id}>
                      <td>{subject.subjectName}</td>

                      <td>
                        {subject.targetGrade || "Not set"}
                      </td>

                      <td>
                        {Number(subject.creditHours || 0).toFixed(1)}
                      </td>

                      <td>
                        {result
                          ? Number(result.gpaValue).toFixed(2)
                          : "Not entered"}
                      </td>

                      <td>
                        {result?.result || "Not entered"}
                      </td>
                      <td>
                        <span
                          className={
                            result ? "cm-status-done" : "cm-status-pending"
                          }
                        >
                          {result ? "Completed" : "Pending"}
                        </span>
                      </td>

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

        {/* =====================================
    MODULE MANAGEMENT
===================================== */}
        <section className="cm-panel cm-section-panel" id="modules">

          <div className="cm-panel-heading">
            <div>
              <h3>My Subjects & Semesters</h3>

              <p>
                View your subjects semester by semester and upload
                lecture notes for each subject.
              </p>
            </div>
          </div>

          {/* SUBJECT SEARCH AND SEMESTER FILTER */}
          <div className="cm-semester-filter-bar">

            {/* Search subjects */}
            <div className="cm-semester-search">
              <span className="cm-search-icon">⌕</span>

              <input
                type="text"
                placeholder="Search subjects by name..."
                value={subjectModuleSearch}
                onChange={(e) => setSubjectModuleSearch(e.target.value)}
              />

              {subjectModuleSearch && (
                <button
                  type="button"
                  className="cm-clear-search"
                  onClick={() => setSubjectModuleSearch("")}
                  aria-label="Clear search"
                >
                  ×
                </button>
              )}
            </div>

            {/* Filter by semester */}
            <div className="cm-semester-filter">

              <span>Filter:</span>

              <select
                value={selectedSemesterFilter}
                onChange={(e) =>
                  setSelectedSemesterFilter(e.target.value)
                }
              >
                <option value="all">All Semesters</option>

                {semesterOptions.map((semester) => (
                  <option key={semester.id} value={semester.id}>
                    {semester.semesterName}
                  </option>
                ))}

                {programmeSubjects.some((subject) => !subject.semesterId) && (
                  <option value="unassigned">
                    Unassigned Subjects
                  </option>
                )}
              </select>

            </div>

          </div>
          {/* PROGRAMME SUBJECTS AND LECTURE MATERIALS */}

          {/* SUBJECTS GROUPED BY SEMESTER */}

          <div className="cm-semester-subject-groups">

            {visibleSemesterGroups.map((semester) => (

              <div className="cm-semester-subject-section" key={semester.id}>

                <div className="cm-semester-subject-heading">
                  <div>
                    <h3>{semester.title}</h3>

                    {semester.academicYear && (
                      <p>Academic Year: {semester.academicYear}</p>
                    )}
                  </div>

                  <span>
                    {semester.subjects.length} Subjects
                  </span>
                </div>

                {semester.subjects.length > 0 ? (

                  <div className="cm-subject-material-grid">

                    {semester.subjects.map((subject) => {

                      const materials = lectureMaterials[subject.id] || [];

                      return (
                        <div
                          className="cm-subject-material-card"
                          key={subject.id}
                        >

                          <div className="cm-subject-material-header">

                            <div>
                              <h4>{subject.subjectName}</h4>

                              <p>
                                Target GPA:{" "}
                                {Number(subject.targetGpa || 0).toFixed(2)}
                              </p>
                            </div>

                            <span className="cm-material-count">
                              {materials.length} Files
                            </span>

                          </div>

                          {/* UPLOAD LECTURE NOTES */}

                          <label className="cm-material-upload-btn">

                            {uploadingSubjectId === subject.id
                              ? "Uploading..."
                              : "+ Upload Lecture Notes"}

                            <input
                              type="file"
                              hidden
                              disabled={uploadingSubjectId === subject.id}
                              accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt,.jpg,.jpeg,.png"
                              onChange={(e) => handleLectureUpload(e, subject)}
                            />

                          </label>

                          {/* UPLOADED MATERIALS */}

                          <div className="cm-material-list">

                            {materials.map((material) => (

                              <div
                                className="cm-material-item"
                                key={material.id}
                              >

                                <div className="cm-material-file-info">

                                  <span>📄</span>

                                  <div>
                                    <strong>{material.fileName}</strong>

                                    <small>
                                      {(material.fileSize / 1024).toFixed(1)} KB
                                    </small>
                                  </div>

                                </div>

                                <div className="cm-material-actions">

                                  <a
                                    href={material.downloadURL}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    Open
                                  </a>

                                  <a
                                    href={material.downloadURL}
                                    download={material.fileName}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                  >
                                    Download
                                  </a>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleDeleteLectureMaterial(
                                        subject.id,
                                        material
                                      )
                                    }
                                  >
                                    Delete
                                  </button>

                                </div>

                              </div>

                            ))}

                            {!materials.length && (
                              <p className="cm-empty">
                                No lecture materials uploaded yet.
                              </p>
                            )}

                          </div>

                        </div>
                      );

                    })}

                  </div>

                ) : (

                  <p className="cm-empty">
                    No subjects added to this semester yet.
                  </p>

                )}

              </div>

            ))}

            {!visibleSemesterGroups.length && (
              <div className="cm-semester-no-results">
                <span>🔍</span>

                <h4>No matching subjects found</h4>

                <p>
                  Try another subject name or select a different semester.
                </p>

                <button
                  type="button"
                  onClick={() => {
                    setSubjectModuleSearch("");
                    setSelectedSemesterFilter("all");
                  }}
                >
                  Clear Search & Filter
                </button>
              </div>
            )}
          </div>
        </section>

        {/* SEMESTER RESULTS */}
        <section className="cm-panel cm-section-panel" id="semesters">

          <div className="cm-panel-heading">
            <div>
              <h3>Semester Examination Results</h3>
              <p>Your saved examination results.</p>
            </div>

            <button
              className="cm-primary-btn"
              disabled={!gradingScale.length}
              onClick={() => setShowSemesterForm(true)}
            >
              + Add Semester Results
            </button>
          </div>

          {semesters.length === 0 ? (
            <div className="cm-empty-state">
              <span>📚</span>
              <h3>No semester results yet</h3>
              <p>Add your examination results to calculate your GPA and track your performance.</p>
              <button
                className="cm-primary-btn"
                disabled={!gradingScale.length}
                onClick={() => setShowSemesterForm(true)}
              >
                + Add Your First Results
              </button>
            </div>
          ) : (
            semesters.map((semester) => (
              <div className="cm-semester-block" key={semester.id}>
                <h4>{semester.semesterName} – {semester.academicYear}</h4>

                <div className="cm-table-wrap cm-list-scroll">
                  <table className="cm-table">
                    <thead>
                      <tr>
                        <th>Subject</th>
                        <th>GPA Value</th>
                        <th>Result</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(semester.subjects || []).map((subject, index) => (
                        <tr key={index}>
                          <td>{subject.subjectName}</td>
                          <td>{Number(subject.gpaValue).toFixed(2)}</td>
                          <td>{subject.result}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ))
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

                {/* SELECT SEMESTER FIRST */}

                <div className="cm-bulk-semester">

                  <label>Select Semester</label>

                  <select
                    value={bulkSemesterId}
                    onChange={(e) => setBulkSemesterId(e.target.value)}
                    required
                  >

                    <option value="">Choose your semester</option>

                    {semesterOptions.map((semester) => (
                      <option key={semester.id} value={semester.id}>
                        {semester.semesterName}
                      </option>
                    ))}

                  </select>

                </div>

                {/* PROGRAMME PDF UPLOAD */}
                <div className="cm-programme-pdf-upload">

                  <div className="cm-programme-pdf-icon">📄</div>

                  <div className="cm-programme-pdf-content">
                    <h3>Import Subjects from PDF</h3>

                    <p>
                      Upload your programme structure PDF.
                      CampusMate will extract subject names, credits
                      and semester information.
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
                      <small>Selected: {programmePdfName}</small>
                    )}
                  </div>

                </div>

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
