import React, {
    useEffect,
    useMemo,
    useRef,
    useState
} from "react";
import {
    addDoc,
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    orderBy,
    query,
    serverTimestamp,
    setDoc
} from "firebase/firestore";

import { auth, db } from "../firebase";

import { onAuthStateChanged } from "firebase/auth";
import { useNavigate, useLocation } from "react-router-dom";
import { jsPDF } from "jspdf";

import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

import mammoth from "mammoth";

import "../styles/ImproveMyself.css";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;


// =====================================================
// DATE HELPERS
// =====================================================

const dateInput = (date) => {
    const d = new Date(date);

    return new Date(
        d.getTime() - d.getTimezoneOffset() * 60000
    ).toISOString().slice(0, 16);
};

const formatDate = (value) => {
    if (!value) return "";

    const date = value?.toDate
        ? value.toDate()
        : new Date(value);

    return date.toLocaleString();
};


// =====================================================
// EXTRACT TEXT FROM PDF / DOCX
// =====================================================

async function extractText(file) {

    if (
        file.type === "application/pdf" ||
        file.name.toLowerCase().endsWith(".pdf")
    ) {

        const data = await file.arrayBuffer();

        const pdf = await pdfjsLib.getDocument({
            data
        }).promise;

        let text = "";

        for (let page = 1; page <= pdf.numPages; page++) {

            const currentPage = await pdf.getPage(page);

            const content = await currentPage.getTextContent();

            text += content.items
                .map(item => item.str)
                .join(" ") + "\n";
        }

        return text;
    }


    if (file.name.toLowerCase().endsWith(".docx")) {

        const result = await mammoth.extractRawText({
            arrayBuffer: await file.arrayBuffer()
        });

        return result.value;
    }

    throw new Error(
        "Only PDF and DOCX files are supported."
    );
}


// =====================================================
// LOCAL MODULE SUMMARISER
// No Firebase Functions or external AI API required.
// =====================================================

function generateModuleSummary(text) {

    const cleanedText = text
        .replace(/\s+/g, " ")
        .trim();

    if (!cleanedText) {
        throw new Error("The document contains no readable text.");
    }


    // Split document into sentences.

    const sentences = cleanedText
        .split(/(?<=[.!?])\s+/)
        .map(sentence => sentence.trim())
        .filter(sentence => sentence.length > 45);


    if (!sentences.length) {
        throw new Error(
            "Not enough readable content to generate a summary."
        );
    }


    // Important educational keywords.

    const keywords = [
        "definition",
        "concept",
        "important",
        "objective",
        "purpose",
        "function",
        "process",
        "method",
        "system",
        "principle",
        "advantage",
        "disadvantage",
        "example",
        "characteristic",
        "application",
        "architecture",
        "management",
        "development",
        "analysis",
        "design",
        "security",
        "database",
        "technology"
    ];


    // Score sentences.

    const scoredSentences = sentences.map(
        (sentence, index) => {

            const lower = sentence.toLowerCase();

            let score = 0;

            keywords.forEach(keyword => {

                if (lower.includes(keyword)) {
                    score += 2;
                }

            });

            // Prefer meaningful sentence lengths.

            if (sentence.length > 90) {
                score += 1;
            }

            if (sentence.length > 250) {
                score -= 1;
            }

            // Prefer earlier introductory sentences.

            if (index < 5) {
                score += 1;
            }

            return {
                sentence,
                score,
                index
            };
        }
    );


    // Select important sentences while retaining
    // their original document order.

    const summaryPoints = scoredSentences
        .sort((a, b) => b.score - a.score)
        .slice(0, Math.min(12, scoredSentences.length))
        .sort((a, b) => a.index - b.index)
        .map(item => item.sentence);

    const detailRef = useRef(null);

    useEffect(() => {
        if (selectedSubjectDetails) {
            detailRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "start"
            });
        }
    }, [selectedSubjectDetails?.id]);
    // Overview.

    const overview = summaryPoints
        .slice(0, 3)
        .join(" ");


    // Important topics.

    const importantTopics = summaryPoints
        .filter(sentence =>
            keywords.some(keyword =>
                sentence.toLowerCase().includes(keyword)
            )
        )
        .slice(0, 6);


    return {
        overview,
        summaryPoints,
        importantTopics
    };
}


// =====================================================
// MAIN COMPONENT
// =====================================================

export default function ImproveMyself() {
    const detailRef = useRef(null);
    const navigate = useNavigate();
    const location = useLocation();

    // Subject received from CampusMate dashboard
    const incomingSubject =
        location.state?.subject ||
        location.state?.incomingSubject ||
        null;

    // USER DATA

    const [uid, setUid] = useState(null);

    const [student, setStudent] = useState(null);

    const [subjects, setSubjects] = useState([]);

    const [results, setResults] = useState([]);

    const [exams, setExams] = useState([]);

    const [notes, setNotes] = useState([]);

    const [materials, setMaterials] = useState([]);


    // STUDY DATA

    const [selectedSubject, setSelectedSubject] = useState("");

    const [noteText, setNoteText] = useState("");

    const [noteTitle, setNoteTitle] = useState("");

    const [moduleTitle, setModuleTitle] = useState("");


    // EXAM FORM

    const [examForm, setExamForm] = useState({

        subjectName: "",
        examName: "",
        examAt: "",
        location: ""

    });


    // UI STATES

    const [uploading, setUploading] = useState(false);

    const [busy, setBusy] = useState("");

    const [error, setError] = useState("");

    const [success, setSuccess] = useState("");


    // THEME

    const [darkMode, setDarkMode] = useState(() => {

        return localStorage.getItem("campusmate-theme") === "dark";

    });

    useEffect(() => {

        document.documentElement.setAttribute(
            "data-theme",
            darkMode ? "dark" : "light"
        );

        localStorage.setItem(
            "campusmate-theme",
            darkMode ? "dark" : "light"
        );

    }, [darkMode]);

    // Automatically select the subject received from dashboard
    useEffect(() => {
        if (incomingSubject?.subjectName) {
            setSelectedSubject(incomingSubject.subjectName);
        }
    }, [incomingSubject?.id, incomingSubject?.subjectName]);


    // =================================================
    // LOAD FIRESTORE DATA
    // =================================================

    useEffect(() => {

        const unsubscribe = onAuthStateChanged(
            auth,
            async (user) => {

                if (!user) {

                    navigate("/login-register", {
                        replace: true
                    });

                    return;
                }

                setUid(user.uid);

                try {

                    const [
                        profile,
                        subjectSnap,
                        semesterSnap,
                        examSnap,
                        noteSnap,
                        materialSnap
                    ] = await Promise.all([

                        getDoc(
                            doc(db, "users", user.uid)
                        ),

                        getDocs(
                            collection(
                                db,
                                "users",
                                user.uid,
                                "programmeSubjects"
                            )
                        ),

                        getDocs(
                            collection(
                                db,
                                "users",
                                user.uid,
                                "semesters"
                            )
                        ),

                        getDocs(
                            query(
                                collection(
                                    db,
                                    "users",
                                    user.uid,
                                    "exams"
                                ),
                                orderBy("examAt", "asc")
                            )
                        ),

                        getDocs(
                            query(
                                collection(
                                    db,
                                    "users",
                                    user.uid,
                                    "studyNotes"
                                ),
                                orderBy("updatedAt", "desc")
                            )
                        ),

                        getDocs(
                            query(
                                collection(
                                    db,
                                    "users",
                                    user.uid,
                                    "studyMaterials"
                                ),
                                orderBy("createdAt", "desc")
                            )
                        )

                    ]);


                    setStudent(profile.data() || {});


                    setSubjects(
                        subjectSnap.docs.map(d => ({
                            id: d.id,
                            ...d.data()
                        }))
                    );


                    const semesters = semesterSnap.docs.map(
                        d => d.data()
                    );
                    setResults(
                        semesters.flatMap(s =>
                            (s.subjects || []).map(x => ({
                                ...x,
                                semesterName: s.semesterName,
                                semesterCreatedAt: s.updatedAt || s.createdAt
                            }))
                        )
                    );


                    setExams(
                        examSnap.docs.map(d => ({
                            id: d.id,
                            ...d.data()
                        }))
                    );


                    setNotes(
                        noteSnap.docs.map(d => ({
                            id: d.id,
                            ...d.data()
                        }))
                    );


                    setMaterials(
                        materialSnap.docs.map(d => ({
                            id: d.id,
                            ...d.data()
                        }))
                    );

                } catch (e) {

                    console.error(e);

                    setError(e.message);

                }

            }
        );


        return () => unsubscribe();

    }, [navigate]);
    const allSubjectPerformance = useMemo(() => {

        return subjects.map(subject => {

            // Match saved examination results
            const matches = results.filter(r =>
                (
                    r.programmeSubjectId &&
                    r.programmeSubjectId === subject.id
                ) ||
                (
                    !r.programmeSubjectId &&
                    r.subjectName?.trim().toLowerCase() ===
                    subject.subjectName?.trim().toLowerCase()
                )
            );

            // Get the latest result
            const latest = [...matches].sort((a, b) => {

                const dateA = a.semesterCreatedAt?.toDate
                    ? a.semesterCreatedAt.toDate().getTime()
                    : new Date(a.semesterCreatedAt || 0).getTime();

                const dateB = b.semesterCreatedAt?.toDate
                    ? b.semesterCreatedAt.toDate().getTime()
                    : new Date(b.semesterCreatedAt || 0).getTime();

                return dateB - dateA;

            })[0];

            const achieved = latest
                ? Number(latest.gpaValue)
                : null;

            // Get the target GPA from the saved subject
            const target = Number(
                subject.targetGpa ??
                (
                    incomingSubject?.id === subject.id
                        ? incomingSubject.targetGpa
                        : 0
                )
            );

            return {
                ...subject,
                achieved,
                target,
                result: latest?.result || "",
                pending: !latest,
                weak: !!latest &&
                    target > 0 &&
                    achieved < target
            };

        });

    }, [subjects, results, incomingSubject]);

    const weakSubjects = useMemo(() => {

        return allSubjectPerformance
            .filter(subject => subject.weak || subject.pending)
            .sort(
                (a, b) =>
                    (a.achieved ?? -1) -
                    (b.achieved ?? -1)
            );

    }, [allSubjectPerformance]);


    const selectedSubjectDetails = useMemo(() => {

        if (!selectedSubject) return null;

        return allSubjectPerformance.find(
            subject =>
                subject.subjectName.trim().toLowerCase() ===
                selectedSubject.trim().toLowerCase()
        ) || null;

    }, [selectedSubject, allSubjectPerformance]);

    // =================================================
    // UPLOAD AND SUMMARISE LECTURE NOTES
    // =================================================

    const uploadMaterial = async (file) => {

        if (!file || !uid) return;

        setUploading(true);

        setError("");

        setSuccess("");


        try {

            // Maximum 15 MB.

            if (file.size > 15 * 1024 * 1024) {

                throw new Error(
                    "File must be 15 MB or smaller."
                );

            }


            // Extract PDF / DOCX content.

            const extractedText = await extractText(file);


            if (!extractedText.trim()) {

                throw new Error(
                    "No readable text found in this document. Scanned PDFs require OCR."
                );

            }


            // Generate module summary locally.

            const generated = generateModuleSummary(
                extractedText
            );


            // Determine module name.

            const moduleName =

                moduleTitle.trim() ||

                selectedSubject ||

                file.name.replace(/\.(pdf|docx)$/i, "");


            // Save to Firestore.

            const materialData = {

                fileName: file.name,

                moduleName,

                subjectName: selectedSubject,

                summary: generated.overview,

                summaryPoints: generated.summaryPoints,

                importantTopics: generated.importantTopics,

                createdAt: serverTimestamp()

            };


            const record = await addDoc(

                collection(
                    db,
                    "users",
                    uid,
                    "studyMaterials"
                ),

                materialData

            );


            // Update interface immediately.

            setMaterials(prev => [

                {

                    id: record.id,

                    ...materialData,

                    createdAt: new Date()

                },

                ...prev

            ]);


            setModuleTitle("");


            setSuccess(
                "Lecture notes successfully processed and saved!"
            );


        } catch (e) {

            console.error("UPLOAD ERROR:", e);

            setError(e.message || "Unable to process document.");

        } finally {

            setUploading(false);

        }

    };


    // =================================================
    // DOWNLOAD MODULE SUMMARY AS PDF
    // =================================================

    const downloadSummary = (material) => {

        const pdf = new jsPDF();

        const pageWidth = 178;

        let y = 20;


        const addText = (
            text,
            fontSize = 10,
            spacing = 6
        ) => {

            pdf.setFontSize(fontSize);

            const lines = pdf.splitTextToSize(
                String(text || ""),
                pageWidth
            );


            lines.forEach(line => {

                if (y > 280) {

                    pdf.addPage();

                    y = 20;

                }

                pdf.text(line, 16, y);

                y += spacing;

            });

        };


        pdf.setFont("helvetica", "bold");

        addText("CampusMate", 22, 12);


        addText(
            material.moduleName || "Module Summary",
            17,
            10
        );


        pdf.setFont("helvetica", "normal");

        addText(
            `Lecture File: ${material.fileName}`,
            10,
            8
        );


        y += 5;

        pdf.setFont("helvetica", "bold");

        addText("1. Module Overview", 14, 9);


        pdf.setFont("helvetica", "normal");

        addText(material.summary, 10, 6);


        y += 5;

        pdf.setFont("helvetica", "bold");

        addText("2. Key Learning Points", 14, 9);


        pdf.setFont("helvetica", "normal");

        (material.summaryPoints || []).forEach(
            (point, index) => {

                addText(
                    `${index + 1}. ${point}`,
                    10,
                    7
                );

            }
        );


        y += 5;

        pdf.setFont("helvetica", "bold");

        addText("3. Important Topics", 14, 9);


        pdf.setFont("helvetica", "normal");

        (material.importantTopics || []).forEach(
            (topic, index) => {

                addText(
                    `${index + 1}. ${topic}`,
                    10,
                    7
                );

            }
        );


        const filename = (
            material.moduleName || "Module"
        ).replace(/[^a-z0-9]/gi, "-");


        pdf.save(
            `CampusMate-${filename}-Summary.pdf`
        );

    };


    // =================================================
    // DELETE STUDY MATERIAL
    // =================================================

    const removeMaterial = async (materialId) => {

        if (!window.confirm("Delete this study material?")) {
            return;
        }

        try {

            await deleteDoc(
                doc(
                    db,
                    "users",
                    uid,
                    "studyMaterials",
                    materialId
                )
            );

            setMaterials(prev =>
                prev.filter(m => m.id !== materialId)
            );

            setSuccess("Study material deleted.");

        } catch (e) {

            setError(e.message);

        }

    };


    // =================================================
    // SAVE STUDY NOTE
    // =================================================

    const saveNote = async (e) => {

        e.preventDefault();

        if (!uid || !noteText.trim()) return;

        setBusy("note");

        setError("");


        try {

            const data = {

                title: noteTitle.trim() ||
                    selectedSubject ||
                    "Study note",

                subjectName: selectedSubject,

                content: noteText.trim(),

                createdAt: serverTimestamp(),

                updatedAt: serverTimestamp()

            };


            const record = await addDoc(

                collection(
                    db,
                    "users",
                    uid,
                    "studyNotes"
                ),

                data

            );


            setNotes(prev => [

                {
                    id: record.id,
                    ...data,
                    updatedAt: new Date()
                },

                ...prev

            ]);


            setNoteText("");

            setNoteTitle("");

            setSuccess("Study note saved.");

        } catch (e) {

            setError(e.message);

        } finally {

            setBusy("");

        }

    };


    // =================================================
    // DELETE STUDY NOTE
    // =================================================

    const removeNote = async (id) => {

        try {

            await deleteDoc(
                doc(db, "users", uid, "studyNotes", id)
            );

            setNotes(prev =>
                prev.filter(n => n.id !== id)
            );

            setSuccess("Note deleted.");

        } catch (e) {

            setError(e.message);

        }

    };


    // =================================================
    // ADD EXAM
    // =================================================

    const addExam = async (e) => {

        e.preventDefault();

        if (!uid) return;

        setBusy("exam");

        setError("");


        try {

            const examAt = new Date(examForm.examAt);


            if (
                !examForm.subjectName ||
                !examForm.examName ||
                Number.isNaN(examAt.getTime()) ||
                examAt <= new Date()
            ) {

                throw new Error(
                    "Enter a valid future examination date and time."
                );

            }


            const data = {

                ...examForm,

                examAt,

                createdAt: serverTimestamp()

            };


            const record = await addDoc(

                collection(db, "users", uid, "exams"),

                data

            );
            // ==========================================
            // CREATE IMMEDIATE EXAM NOTIFICATION
            // ==========================================

            try {
                const today = new Date();

                const dateKey = [
                    today.getFullYear(),
                    String(today.getMonth() + 1).padStart(2, "0"),
                    String(today.getDate()).padStart(2, "0")
                ].join("-");

                // One notification per exam per day.
                const notificationId = `exam-${record.id}-${dateKey}`;

                await setDoc(
                    doc(
                        db,
                        "users",
                        uid,
                        "notifications",
                        notificationId
                    ),
                    {
                        type: "exam_reminder",
                        examId: record.id,
                        title: "Upcoming Examination",
                        message: `${examForm.examName} - ${examForm.subjectName}`,
                        examName: examForm.examName,
                        subjectName: examForm.subjectName,
                        examAt: examAt,
                        location: examForm.location || "",
                        read: false,
                        createdAt: serverTimestamp()
                    }
                );

            } catch (notificationError) {
                console.error(
                    "Exam notification error:",
                    notificationError
                );
            }


            setExams(prev => [

                ...prev,

                {
                    id: record.id,
                    ...data
                }

            ].sort((a, b) =>
                new Date(
                    a.examAt?.toDate
                        ? a.examAt.toDate()
                        : a.examAt
                ) -
                new Date(
                    b.examAt?.toDate
                        ? b.examAt.toDate()
                        : b.examAt
                )
            ));


            setExamForm({

                subjectName: "",
                examName: "",
                examAt: "",
                location: ""

            });


            setSuccess("Examination added successfully.");

        } catch (e) {

            setError(e.message);

        } finally {

            setBusy("");

        }

    };


    // =================================================
    // DELETE EXAM
    // =================================================

    const removeExam = async (id) => {

        if (!window.confirm("Delete this examination?")) {
            return;
        }

        try {

            await deleteDoc(
                doc(db, "users", uid, "exams", id)
            );

            setExams(prev =>
                prev.filter(e => e.id !== id)
            );

            setSuccess("Examination deleted.");

        } catch (e) {

            setError(e.message);

        }

    };


    // =================================================
    // PRACTICE PDF
    // =================================================

    const makePractice = (subjectName) => {

        const pdf = new jsPDF();

        pdf.setFontSize(20);

        pdf.text("CampusMate", 16, 20);

        pdf.setFontSize(14);

        pdf.text(
            `Practice Revision: ${subjectName}`,
            16,
            32
        );

        pdf.setFontSize(11);

        pdf.text(
            "Use your lecturer's notes and official learning materials to prepare for this subject.",
            16,
            45,
            { maxWidth: 175 }
        );

        pdf.save(
            `CampusMate-${subjectName.replace(/[^a-z0-9]/gi, "-")}-Revision.pdf`
        );

    };


    // =================================================
    // UPCOMING EXAMS
    // =================================================

    const upcoming = exams

        .filter(e => {

            const date = e.examAt?.toDate
                ? e.examAt.toDate()
                : new Date(e.examAt);

            return date > new Date();

        })

        .slice(0, 5);


    // =================================================
    // YOUTUBE SEARCH
    // =================================================

    const searchLessons = () => {

        if (!selectedSubject) return;

        const search = encodeURIComponent(
            selectedSubject + " university lecture"
        );

        window.open(
            `https://www.youtube.com/results?search_query=${search}`,
            "_blank",
            "noopener,noreferrer"
        );

    };


    // =================================================
    // USER INTERFACE
    // =================================================

    return (

        <div className="im-page">


            {/* HEADER */}

            <header className="im-header">

                <button
                    className="im-back"
                    onClick={() => navigate(-1)}
                >
                    ← Back
                </button>


                <div>

                    <div className="im-brand">
                        <span>C</span> CampusMate
                    </div>

                    <h1>Improve Myself</h1>

                    <p>
                        Your personal learning and exam preparation space.
                    </p>

                </div>


                <div className="im-header-right">

                    <button
                        className="im-theme-toggle"
                        onClick={() => setDarkMode(prev => !prev)}
                        aria-label="Toggle colour theme"
                        title="Toggle theme"
                    >
                        {darkMode ? "☀️" : "🌙"}

                        <span>
                            {darkMode ? "Light Mode" : "Dark Mode"}
                        </span>

                    </button>


                    <div className="im-student">

                        {student?.fullName ||
                            auth.currentUser?.displayName ||
                            "Student"}

                    </div>

                </div>

            </header>


            {/* ALERTS */}

            {error && (

                <div className="im-alert error">
                    {error}
                    <button onClick={() => setError("")}>×</button>
                </div>

            )}


            {success && (

                <div className="im-alert success">
                    {success}
                    <button onClick={() => setSuccess("")}>×</button>
                </div>

            )}


            {/* HERO */}

            <section className="im-hero">

                <div>

                    <span className="im-eyebrow">
                        YOUR NEXT STEP STARTS HERE
                    </span>

                    <h2>
                        Learn smarter. Prepare confidently.
                    </h2>

                    <p>
                        Use your performance, study materials and exam
                        dates to build a practical revision routine.
                    </p>

                </div>

                <div className="im-hero-icon">
                    ✦
                </div>

            </section>


            {/* SUBJECTS */}

            <section className="im-section">

                <div className="im-section-title">

                    <div>

                        <h2>Subjects to focus on</h2>

                        <p>
                            Based on your programme targets and examination results.
                        </p>

                    </div>

                    <span className="im-count">
                        {weakSubjects.length} to review
                    </span>

                </div>


                {weakSubjects.length ? (

                    <div className="im-subject-grid">

                        {weakSubjects.map(subject => (

                            <article
                                className="im-card im-subject"
                                key={subject.id}
                            >

                                <div className="im-card-icon">
                                    ▤
                                </div>

                                <h3>{subject.subjectName}</h3>

                                <p>
                                    {subject.pending
                                        ? "No result entered yet"
                                        : `GPA ${subject.achieved.toFixed(2)} / target ${subject.target.toFixed(2)}`
                                    }
                                </p>

                                <span className={
                                    subject.pending
                                        ? "im-tag pending"
                                        : "im-tag weak"
                                }>
                                    {subject.pending
                                        ? "Pending result"
                                        : "Needs improvement"
                                    }
                                </span>

                                <button
                                    onClick={() => {
                                        setSelectedSubject(subject.subjectName);
                                    }}
                                >
                                    Select Subject
                                </button>

                                <button
                                    className="im-outline"
                                    onClick={() => makePractice(subject.subjectName)}
                                >
                                    Create Revision PDF
                                </button>

                            </article>

                        ))}

                    </div>

                ) : (

                    <div className="im-empty">
                        No subjects currently below target.
                        Add programme subjects and examination results
                        on your dashboard to see recommendations here.
                    </div>

                )}

            </section>


            {/* =================================================
    SELECTED SUBJECT IMPROVEMENT PLAN
================================================= */}

            {selectedSubjectDetails && (

                <section
                    ref={detailRef}
                    className="im-section im-improvement-detail"
                    id="subject-improvement-details"
                >

                    <div className="im-section-title">

                        <div>

                            <span className="im-eyebrow">
                                PERSONAL ACADEMIC IMPROVEMENT PLAN
                            </span>

                            <h2>
                                Improve {selectedSubjectDetails.subjectName}
                            </h2>

                            <p>
                                Understand your performance and prepare
                                for a better result in your next examination.
                            </p>

                        </div>

                    </div>


                    {/* GPA DETAILS */}

                    <div className="im-gpa-grid">

                        <div className="im-gpa-card">

                            <span>Subject Name</span>

                            <h3>
                                {selectedSubjectDetails.subjectName}
                            </h3>

                        </div>


                        <div className="im-gpa-card">

                            <span>Target GPA</span>

                            <h2>
                                {selectedSubjectDetails.target.toFixed(2)}
                            </h2>

                        </div>


                        <div className="im-gpa-card">

                            <span>Achieved GPA</span>

                            <h2>
                                {selectedSubjectDetails.achieved !== null
                                    ? selectedSubjectDetails.achieved.toFixed(2)
                                    : "Not entered"
                                }
                            </h2>

                        </div>


                        <div className="im-gpa-card">

                            <span>GPA Gap</span>

                            <h2>
                                {selectedSubjectDetails.achieved !== null
                                    ? Math.max(
                                        0,
                                        selectedSubjectDetails.target -
                                        selectedSubjectDetails.achieved
                                    ).toFixed(2)
                                    : "--"
                                }
                            </h2>

                        </div>

                    </div>


                    {/* PERFORMANCE STATUS */}

                    <div className="im-improvement-status">

                        <h3>
                            {selectedSubjectDetails.pending
                                ? "Examination result pending"
                                : selectedSubjectDetails.weak
                                    ? "This subject needs more attention"
                                    : "You are achieving your target!"
                            }
                        </h3>

                        <p>

                            {selectedSubjectDetails.pending

                                ? "Enter an examination result to calculate your GPA gap."

                                : selectedSubjectDetails.weak

                                    ? `You need to improve your GPA by ${(
                                        selectedSubjectDetails.target -
                                        selectedSubjectDetails.achieved
                                    ).toFixed(2)} points to reach your target.`

                                    : "Continue your current study routine and maintain your performance."

                            }

                        </p>

                    </div>


                    {/* HOW TO IMPROVE */}

                    <div className="im-improvement-plan">

                        <h3>How to achieve your target next time</h3>

                        <div className="im-study-steps">

                            <article>
                                <span>01</span>

                                <div>
                                    <h4>Identify difficult topics</h4>

                                    <p>
                                        Review your lecture notes and identify
                                        the topics you find difficult.
                                    </p>
                                </div>
                            </article>


                            <article>
                                <span>02</span>

                                <div>
                                    <h4>Study consistently</h4>

                                    <p>
                                        Study this subject for at least
                                        45–60 minutes each day.
                                    </p>
                                </div>
                            </article>


                            <article>
                                <span>03</span>

                                <div>
                                    <h4>Practise examination questions</h4>

                                    <p>
                                        Complete past papers and practical
                                        exercises to strengthen your understanding.
                                    </p>
                                </div>
                            </article>


                            <article>
                                <span>04</span>

                                <div>
                                    <h4>Review your mistakes</h4>

                                    <p>
                                        Keep track of incorrect answers
                                        and revise the concepts behind them.
                                    </p>
                                </div>
                            </article>

                        </div>

                    </div>


                    {/* YOUTUBE RESOURCES */}

                    <div className="im-resource-section">

                        <h3>YouTube learning resources</h3>

                        <p>
                            Find video lectures, tutorials and examination
                            preparation materials for this subject.
                        </p>

                        <div className="im-resource-grid">

                            {[
                                {
                                    title: "University Lectures",
                                    query: "university lecture full course"
                                },
                                {
                                    title: "Topic Tutorials",
                                    query: "tutorial explained for beginners"
                                },
                                {
                                    title: "Past Paper Preparation",
                                    query: "past papers exam questions answers"
                                }
                            ].map((resource, index) => {

                                const url =
                                    "https://www.youtube.com/results?search_query=" +
                                    encodeURIComponent(
                                        selectedSubjectDetails.subjectName +
                                        " " +
                                        resource.query
                                    );

                                return (

                                    <a
                                        key={index}
                                        href={url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="im-resource-card"
                                    >

                                        <span>▶</span>

                                        <div>
                                            <h4>{resource.title}</h4>

                                            <small>
                                                Find {selectedSubjectDetails.subjectName} videos
                                            </small>
                                        </div>

                                        <strong>→</strong>

                                    </a>

                                );

                            })}

                        </div>

                    </div>


                    {/* SHORT NOTES FROM UPLOADED LECTURE MATERIALS */}

                    <div className="im-short-notes">

                        <h3>Short notes to study</h3>

                        <p>
                            Important revision points extracted from your
                            uploaded lecture materials.
                        </p>


                        {materials
                            .filter(material =>
                                material.subjectName?.trim().toLowerCase() ===
                                selectedSubjectDetails.subjectName.trim().toLowerCase()
                            )
                            .length ? (

                            materials
                                .filter(material =>
                                    material.subjectName?.trim().toLowerCase() ===
                                    selectedSubjectDetails.subjectName.trim().toLowerCase()
                                )
                                .map(material => (

                                    <article
                                        className="im-short-note-card"
                                        key={material.id}
                                    >

                                        <h4>
                                            📚 {material.moduleName || material.fileName}
                                        </h4>

                                        {material.summary && (
                                            <p>{material.summary}</p>
                                        )}

                                        <ul>

                                            {(material.summaryPoints || []).map(
                                                (point, index) => (

                                                    <li key={index}>
                                                        {point}
                                                    </li>

                                                )
                                            )}

                                        </ul>

                                        {material.importantTopics?.length > 0 && (

                                            <div>
                                                <strong>Important topics</strong>

                                                <ul>
                                                    {material.importantTopics.map(
                                                        (topic, index) => (
                                                            <li key={index}>
                                                                {topic}
                                                            </li>
                                                        )
                                                    )}
                                                </ul>
                                            </div>

                                        )}

                                    </article>

                                ))

                        ) : (

                            <div className="im-empty">

                                <h4>No lecture notes uploaded for this subject yet.</h4>

                                <p>
                                    Upload your subject's PDF or DOCX lecture notes
                                    in the Lecture Notes section below to generate
                                    short revision notes here.
                                </p>

                            </div>

                        )}

                    </div>


                    <button
                        className="im-outline"
                        onClick={() => {

                            setSelectedSubject("");

                            navigate("/improve-myself", {
                                replace: true,
                                state: null
                            });

                        }}
                    >
                        Close Improvement Details
                    </button>

                </section>

            )}

            {/* VIDEO LESSONS */}

            <section className="im-section">

                <div className="im-section-title">

                    <div>

                        <h2>Video lessons</h2>

                        <p>
                            Find educational videos for your selected subject.
                        </p>

                    </div>

                </div>


                <div className="im-toolbar">

                    <select
                        value={selectedSubject}
                        onChange={e =>
                            setSelectedSubject(e.target.value)
                        }
                    >

                        <option value="">
                            Choose a subject
                        </option>

                        {subjects.map(subject => (

                            <option
                                key={subject.id}
                                value={subject.subjectName}
                            >
                                {subject.subjectName}
                            </option>

                        ))}

                    </select>


                    <button
                        disabled={!selectedSubject}
                        onClick={searchLessons}
                    >
                        Search YouTube Lessons →
                    </button>

                </div>

            </section>


            {/* STUDY NOTEBOOK AND LECTURE NOTES */}

            <section className="im-two-col">


                {/* NOTEBOOK */}

                <div className="im-section">

                    <div className="im-section-title">

                        <div>

                            <h2>My study notebook</h2>

                            <p>
                                Save notes linked to your subjects.
                            </p>

                        </div>

                    </div>


                    <form
                        className="im-form"
                        onSubmit={saveNote}
                    >

                        <select
                            value={selectedSubject}
                            onChange={e =>
                                setSelectedSubject(e.target.value)
                            }
                        >

                            <option value="">
                                General note
                            </option>

                            {subjects.map(subject => (

                                <option
                                    key={subject.id}
                                    value={subject.subjectName}
                                >
                                    {subject.subjectName}
                                </option>

                            ))}

                        </select>


                        <input
                            value={noteTitle}
                            onChange={e =>
                                setNoteTitle(e.target.value)
                            }
                            placeholder="Note title"
                        />


                        <textarea
                            value={noteText}
                            onChange={e =>
                                setNoteText(e.target.value)
                            }
                            placeholder="Write your study notes..."
                            rows="4"
                            required
                        />


                        <button disabled={busy === "note"}>
                            {busy === "note"
                                ? "Saving..."
                                : "Save Note"
                            }
                        </button>

                    </form>


                    <div className="im-note-list">

                        {notes.map(note => (

                            <article key={note.id}>

                                <div>

                                    <b>{note.title}</b>

                                    <small>
                                        {note.subjectName || "General"} ·
                                        {" "}
                                        {formatDate(note.updatedAt)}
                                    </small>

                                </div>

                                <p>{note.content}</p>

                                <button
                                    className="im-delete"
                                    onClick={() => removeNote(note.id)}
                                >
                                    Delete
                                </button>

                            </article>

                        ))}

                    </div>

                </div>


                {/* LECTURE NOTES */}

                <div className="im-section">

                    <div className="im-section-title">

                        <div>

                            <h2>Lecture notes + Module summary</h2>

                            <p>
                                Upload PDF or DOCX lecture notes
                                and generate point-form revision notes.
                            </p>

                        </div>

                    </div>


                    <div className="im-form">

                        <select
                            value={selectedSubject}
                            onChange={e =>
                                setSelectedSubject(e.target.value)
                            }
                        >

                            <option value="">
                                Select subject
                            </option>

                            {subjects.map(subject => (

                                <option
                                    key={subject.id}
                                    value={subject.subjectName}
                                >
                                    {subject.subjectName}
                                </option>

                            ))}

                        </select>


                        <input
                            type="text"
                            value={moduleTitle}
                            onChange={e =>
                                setModuleTitle(e.target.value)
                            }
                            placeholder="Enter module name (optional)"
                        />


                        <label className="im-upload">

                            <span>＋</span>

                            <b>
                                {uploading
                                    ? "Processing lecture notes..."
                                    : "Choose PDF or DOCX"
                                }
                            </b>

                            <small>
                                Maximum file size: 15 MB.
                                Processing takes place in your browser.
                            </small>

                            <input
                                type="file"
                                accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                                disabled={uploading}
                                onChange={e => {

                                    const file = e.target.files?.[0];

                                    uploadMaterial(file);

                                    e.target.value = "";

                                }}
                            />

                        </label>

                    </div>


                    {/* MODULE SUMMARY CARDS */}

                    <div className="im-material-list">

                        {materials.map(material => (

                            <article
                                className="im-material-card"
                                key={material.id}
                            >

                                <div className="im-module-heading">

                                    <span>📚</span>

                                    <div>

                                        <h3>
                                            {material.moduleName ||
                                                material.subjectName ||
                                                "Study Module"}
                                        </h3>

                                        <small>
                                            {material.fileName}
                                        </small>

                                    </div>

                                </div>


                                {/* OVERVIEW */}

                                <div className="im-summary-content">

                                    <h4>Module Overview</h4>

                                    <p>
                                        {material.summary ||
                                            "No overview available."}
                                    </p>

                                </div>


                                {/* POINT FORM SUMMARY */}

                                <div className="im-summary-content">

                                    <h4>Key Learning Points</h4>

                                    <ul>

                                        {(material.summaryPoints || []).map(
                                            (point, index) => (

                                                <li key={index}>
                                                    {point}
                                                </li>

                                            )
                                        )}

                                    </ul>

                                </div>


                                {/* IMPORTANT TOPICS */}

                                <div className="im-summary-content">

                                    <h4>Important Topics</h4>

                                    <ul>

                                        {(material.importantTopics || []).map(
                                            (topic, index) => (

                                                <li key={index}>
                                                    {topic}
                                                </li>

                                            )
                                        )}

                                    </ul>

                                </div>


                                <div className="im-inline-actions">

                                    <button
                                        onClick={() => downloadSummary(material)}
                                    >
                                        Download Summary PDF
                                    </button>

                                    <button
                                        className="im-delete"
                                        onClick={() => removeMaterial(material.id)}
                                    >
                                        Delete
                                    </button>

                                </div>

                            </article>

                        ))}


                        {!materials.length && (

                            <div className="im-empty">
                                No lecture notes uploaded yet.
                                Upload a PDF or DOCX to generate
                                your module summary.
                            </div>

                        )}

                    </div>

                </div>

            </section>


            {/* EXAM PLANNER */}

            <section className="im-two-col">

                <div className="im-section">

                    <div className="im-section-title">

                        <div>

                            <h2>Exam planner</h2>

                            <p>
                                Add upcoming examinations and assessment dates.
                            </p>

                        </div>

                    </div>


                    <form
                        className="im-form"
                        onSubmit={addExam}
                    >

                        <select
                            required
                            value={examForm.subjectName}
                            onChange={e =>
                                setExamForm(prev => ({
                                    ...prev,
                                    subjectName: e.target.value
                                }))
                            }
                        >

                            <option value="">
                                Select subject
                            </option>

                            {subjects.map(subject => (

                                <option
                                    key={subject.id}
                                    value={subject.subjectName}
                                >
                                    {subject.subjectName}
                                </option>

                            ))}

                        </select>


                        <input
                            value={examForm.examName}
                            onChange={e =>
                                setExamForm(prev => ({
                                    ...prev,
                                    examName: e.target.value
                                }))
                            }
                            placeholder="Examination name"
                            required
                        />


                        <label>
                            Examination date and time

                            <input
                                type="datetime-local"
                                min={dateInput(new Date())}
                                value={examForm.examAt}
                                onChange={e =>
                                    setExamForm(prev => ({
                                        ...prev,
                                        examAt: e.target.value
                                    }))
                                }
                                required
                            />

                        </label>


                        <input
                            value={examForm.location}
                            onChange={e =>
                                setExamForm(prev => ({
                                    ...prev,
                                    location: e.target.value
                                }))
                            }
                            placeholder="Location / examination hall"
                        />


                        <button disabled={busy === "exam"}>
                            {busy === "exam"
                                ? "Saving..."
                                : "Add Examination"
                            }
                        </button>

                    </form>


                    <div className="im-exam-list">

                        {upcoming.map(exam => {

                            const date = exam.examAt?.toDate
                                ? exam.examAt.toDate()
                                : new Date(exam.examAt);

                            return (

                                <article key={exam.id}>

                                    <div className="im-date-badge">

                                        <b>{date.getDate()}</b>

                                        <small>
                                            {date.toLocaleString(
                                                undefined,
                                                { month: "short" }
                                            )}
                                        </small>

                                    </div>


                                    <div>

                                        <b>{exam.examName}</b>

                                        <p>
                                            {exam.subjectName} ·
                                            {" "}
                                            {formatDate(exam.examAt)}
                                            {exam.location
                                                ? ` · ${exam.location}`
                                                : ""
                                            }
                                        </p>

                                    </div>


                                    <button
                                        className="im-delete"
                                        onClick={() => removeExam(exam.id)}
                                    >
                                        Remove
                                    </button>

                                </article>

                            );

                        })}

                    </div>


                    {!upcoming.length && (

                        <div className="im-empty">
                            No upcoming examinations added.
                        </div>

                    )}

                </div>


                {/* QUICK REVISION */}

                <div className="im-section im-revision">

                    <div className="im-section-title">

                        <div>

                            <h2>Quick revision</h2>

                            <p>
                                Prepare revision documents for your subjects.
                            </p>

                        </div>

                    </div>


                    {upcoming.slice(0, 4).map(exam => (

                        <article key={exam.id}>

                            <div>

                                <b>{exam.subjectName}</b>

                                <small>{exam.examName}</small>

                            </div>

                            <button
                                onClick={() =>
                                    makePractice(exam.subjectName)
                                }
                            >
                                Create Revision PDF
                            </button>

                        </article>

                    ))}


                    <p className="im-disclaimer">

                        Revision PDFs are preparation documents.
                        Always refer to your lecturer's syllabus
                        and official learning materials.

                    </p>

                </div>

            </section>


            {/* FOOTER */}

            <footer className="im-footer">

                © {new Date().getFullYear()} CampusMate ·
                Learn, improve, achieve.

            </footer>

        </div>

    );

}
