# CampusMate — system overview
CampusMate is a student-focused academic tracking and study-support web app. Students can manage their profile, programme subjects, grades, semester results, lecture materials, study notes, and exam dates in one place.

## Technologies and packages
Frontend: JavaScript with JSX, React 19, and hand-written CSS. The project uses Vite for development and building.
Navigation: react-router-dom for page routing.
Backend services: Firebase Authentication for accounts and sign-in, and Cloud Firestore for profile and academic data. Firebase Storage is initialized, but the current upload flows use Cloudinary.
File handling: pdfjs-dist reads PDFs; mammoth extracts text from DOCX files; tesseract.js provides OCR for some lecture PDFs; jspdf creates downloadable PDFs.
File hosting: Cloudinary stores profile images and lecture materials. Lecture-file details and URLs are saved in Firestore.
Development tools: ESLint and the Vite React plugin.
These dependencies are listed in package.json. The application is written in JavaScript, not TypeScript, and I found no Bootstrap, Tailwind, charting package, or external AI-model integration in the app code.

## What students can do
Create an account and set up a student profile. Registration collects contact and academic details, such as university, student ID, course category, programme, study dates, and academic aim. Students can then sign in, sign out, and request a password-reset email.
Track academic performance. The dashboard shows GPA, completed and total programme subjects, progress, grade distribution, and semester-level performance. GPA calculations use entered results and credit values.
Manage subjects and grading. Add or edit programme subjects, credits, semester assignments, and target grades/GPA. Set up a university grading scale manually or import information from supported documents.
Record examination results. Enter semester results manually or import a PDF for review before saving. The dashboard also shows result history and comparisons with subject targets.
Organize lecture materials. Upload PDF or DOCX lecture files for programme subjects, search/filter the library, and remove materials. The upload flow supports files up to 20 MB.
Use study-support tools. The “Improve Myself” page highlights subjects below their target, displays the GPA gap, and offers study suggestions and YouTube search links. Students can save personal notes, add future exam dates, and download notes or generated summaries as PDFs.
Track achievements. Badges unlock based on recorded academic activity, such as saved results, completed subjects, GPA, and A/A+ grades.
Manage preferences and account details. Update profile information and profile picture, switch light/dark mode, choose seasonal animations, and request account deletion.
## How to use it
Open the site’s landing page and choose Get Started or Start Your Journey.
Register with your student and programme information.
In the dashboard, add your programme subjects and configure your grading scale. Import options are available for supported PDFs.
Enter semester results manually or import an examination-results PDF and review the extracted data.
Add lecture materials to subjects, then open Improve Myself to view improvement details, create personal notes, and generate downloadable summaries.
Use the dashboard and Achievements page to follow progress; use Profile for account and display settings.
The main routes are /, /login-register, /home, /profile, /achievements, /improve-myself, and /forgot-password, configured in App.jsx.

### Here I provide the Hosted Link of my System.
To host this system front end I used Vercel. and Backend stores in the firebase.
Click to Use The system: 
<img src="https://github.com/Senura-Peiris/campusmate/blob/main/Screenshot%202026-12-26%20203236.png" style="width:100%; height: 500px;">
<img src="https://github.com/Senura-Peiris/campusmate/blob/main/Screenshot%202026-12-26%20203258.png" style="width:100%; height:500px;">
<img src="https://github.com/Senura-Peiris/campusmate/blob/main/Screenshot%202026-12-26%20203321.png" style="width:100%; height:500px;">
