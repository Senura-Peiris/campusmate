import React, { useEffect, useRef, useState } from "react";
import "../styles/indexPage.css";

const features = [
  {
    icon: "▦",
    tone: "blue",
    title: "Smart GPA Calculator",
    description:
      "Calculate your GPA using subject marks, grades and credit values. Track your academic progress.",
  },
  {
    icon: "◎",
    tone: "purple",
    title: "Academic Goal Planner",
    description:
      "Set your academic targets, track your progress and create a roadmap to achieve your goals.",
  },
  {
    icon: "♧",
    tone: "green",
    title: "Future Course Planner",
    description:
      "Add courses you want to study and organize your learning journey with useful materials.",
  },
  {
    icon: "▤",
    tone: "orange",
    title: "Learning Resources",
    description:
      "Discover educational videos, online tutorials, notes and useful learning materials.",
  },
  {
    icon: "✧",
    tone: "pink",
    title: "AI Study Advisor",
    description:
      "Get intelligent study recommendations, identify weak subjects and discover ways to improve.",
  },
  {
    icon: "▣",
    tone: "cyan",
    title: "Study Schedule",
    description:
      "Organize your study activities, assignments, examinations and important deadlines.",
  },
];

const steps = [
  ["01", "Create Your Account", "Register and create your personal student profile."],
  ["02", "Plan Your Future", "Set academic goals, add courses and enter your results."],
  ["03", "Learn and Improve", "Explore learning resources and improve your knowledge."],
  ["04", "Achieve Success", "Track your progress and work towards your academic goals."],
];

function IndexPage() {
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
  const [progress, setProgress] = useState(0);
  const [gpa, setGpa] = useState(0);
  const [gpaProgress, setGpaProgress] = useState(0);
  const gpaSectionRef = useRef(null);
  const [gpaStarted, setGpaStarted] = useState(false);

  useEffect(() => {
    let value = 0;
    const timer = window.setInterval(() => {
      value += 1;
      setProgress(Math.min(value, 85));
      if (value >= 85) window.clearInterval(timer);
    }, 24);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const node = gpaSectionRef.current;
    if (!node || gpaStarted) return undefined;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setGpaStarted(true);
          observer.disconnect();
        }
      },
      { threshold: 0.25 }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [gpaStarted]);

  useEffect(() => {
    if (!gpaStarted) return undefined;
    const duration = 2200;
    const start = performance.now();
    let frame;

    const animate = (now) => {
      const ratio = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - ratio, 3);
      setGpa(Number((3.75 * eased).toFixed(2)));
      setGpaProgress(Math.round(85 * eased));
      if (ratio < 1) frame = requestAnimationFrame(animate);
    };

    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [gpaStarted]);

  const closeMenu = () => setMenuOpen(false);

  return (
    <main className="campusmate" data-theme={theme}>
      <header className="cm-navbar">

        <a href="#home" className="cm-logo" aria-label="CampusMate home">
          <span className="cm-logo-icon" aria-hidden="true">◆</span>
          <span>Campus<span>Mate</span></span>
        </a>

        <div className="cm-nav-actions">

          {/* Theme Toggle Button */}
          <button
            type="button"
            className="cm-theme-toggle"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
            title={`Switch to ${theme === "light" ? "dark" : "light"} mode`}
          >
            {theme === "light" ? "🌙" : "☀️"}
          </button>

          <a href="/login-register" className="cm-register">
            Get Started
          </a>

        </div>

      </header>
      <section className="cm-hero" id="home">
        <div className="cm-hero-content">
          <div className="cm-badge"><span>✦</span> YOUR JOURNEY. YOUR FUTURE. YOUR SUCCESS.</div>
          <h1>Turn Your Academic <span>Goals Into Reality.</span></h1>
          <p>
            Your all-in-one student success companion. Calculate your GPA,
            discover learning resources, plan future courses and take control
            of your academic journey with CampusMate.
          </p>
          <div className="cm-hero-actions">
            <a href="/login-register" className="cm-primary-btn">
              <span className="cm-button-user">♙</span> Start Your Journey <span>→</span>
            </a>
          </div>
          <div className="cm-hero-note">Let’s set up your academic profile.</div>
        </div>

        <div className="cm-hero-visual">
          <div className="cm-hero-photo">
            <img
              src="/campusmate-hero.png"
              alt="Students celebrating their academic journey at a university campus"
            />
          </div>
          <div className="cm-floating-card cm-float-target">
            <span className="cm-float-icon blue">↗</span>
            <div><small>Target Class</small><strong>First Class</strong><small>GPA 3.70+</small></div>
          </div>
          <div className="cm-handwritten">Better Grades<br />Brighter Future</div>
          <a href="/login-register" className="cm-floating-card cm-float-ai">
            <span className="cm-float-icon purple">✺</span>
            <div><strong>AI Study Plan</strong><small>Personalized for you</small></div>
            <span className="cm-card-arrow">→</span>
          </a>
          <a href="/login-register" className="cm-floating-card cm-float-gpa">
            <span className="cm-float-icon blue">◆</span>
            <div><small>Your GPA</small><strong>3.24 / 4.00</strong></div>
            <span className="cm-card-arrow">→</span>
          </a>
        </div>
      </section>

      <section className="cm-features" id="features">
        <div className="cm-section-heading">
          <span className="cm-section-label">EVERYTHING YOU NEED</span>
          <h2>Smarter Tools for Higher Grades</h2>
        </div>
        <div className="cm-features-grid">
          {features.map((feature) => (
            <article className="cm-feature-card" key={feature.title}>
              <div className={`cm-feature-icon ${feature.tone}`}>{feature.icon}</div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
              <a href="/login-register">Explore more <span>→</span></a>
            </article>
          ))}
        </div>
      </section>

      <section className="cm-banner" aria-label="Build a brighter academic future">
        <div className="cm-banner-content">
          <span className="cm-section-label">YOUR GOALS. OUR SUPPORT.</span>
          <h2>Build a Brighter Academic Future</h2>
          <p>
            Join students who are using CampusMate to achieve their academic
            goals and move closer to their dream degree.
          </p>
          <a href="/login-register" className="cm-primary-btn">Get Started Free <span>→</span></a>
        </div>
        <div className="cm-banner-image" role="img" aria-label="Historic university campus building" />
      </section>

      <section className="cm-about" id="about">
        <span className="cm-section-label">WELCOME TO CAMPUSMATE</span>
        <h2>More Than Learning. <span>It’s About Achieving.</span></h2>
        <p>
          Every student has dreams, goals and the potential to achieve something
          amazing. CampusMate brings your academic tools together in one place
          to make your learning journey easier, smarter and more successful.
        </p>
      </section>

      <section className="cm-gpa" id="gpa">
        <div className="cm-gpa-content">
          <span className="cm-section-label">TRACK YOUR PERFORMANCE</span>
          <h2>Your Grades. <span>Your Progress. Your Success.</span></h2>
          <p>
            Understanding your academic performance is the first step towards
            improvement. Calculate your GPA, monitor your results and discover
            how close you are to your academic targets.
          </p>
          <ul>
            <li>✓ Calculate GPA using subject grades and credits</li>
            <li>✓ Monitor semester and overall performance</li>
            <li>✓ Set your desired GPA and academic targets</li>
            <li>✓ Identify subjects that need improvement</li>
          </ul>
          <a href="/login-register" className="cm-primary-btn">Calculate Your GPA <span>→</span></a>
        </div>

        <div className="cm-gpa-card" ref={gpaSectionRef}>
          <div className="cm-gpa-card-header">
            <div><small>ACADEMIC OVERVIEW</small><h3>Your Performance</h3></div>
            <span>▦</span>
          </div>
          <div className="cm-gpa-score">
            <div><small>Example GPA</small><h2>{gpa.toFixed(2)}</h2><b>Keep it up! ✦</b></div>
            <div className="cm-gpa-circle" style={{ background: `conic-gradient(#6554e8 ${gpaProgress}%, #e9e7ff ${gpaProgress}%)` }}>
              <span>{gpaProgress}%</span>
            </div>
          </div>
          <div className="cm-subject-list">
            <div><span>Software Engineering</span><strong>A</strong></div>
            <div><span>Database Management</span><strong>A-</strong></div>
            <div><span>Web Development</span><strong>B+</strong></div>
            <div><span>Mathematics</span><strong>A</strong></div>
          </div>
          <small className="cm-demo-note">* Illustrative results only.</small>
        </div>
      </section>

      <section className="cm-resources" id="resources">
        <div className="cm-section-heading">
          <span className="cm-section-label">LEARN WITHOUT LIMITS</span>
          <h2>Discover a World of <span>Knowledge</span></h2>
          <p>Find useful learning materials and opportunities to develop your skills.</p>
        </div>
        <div className="cm-resource-grid">
          <article className="cm-resource-card">
            <img src="https://images.unsplash.com/photo-1516321318423-f06f85e504b3?auto=format&fit=crop&w=900&q=85" alt="Student learning online" loading="lazy" />
            <div><span>VIDEO LEARNING</span><h3>Educational Videos</h3><p>Learn difficult concepts through tutorials, videos and practical demonstrations.</p><a href="/login-register">Explore Videos →</a></div>
          </article>
          <article className="cm-resource-card">
            <img src="https://images.unsplash.com/photo-1513258496099-48168024aec0?auto=format&fit=crop&w=900&q=85" alt="Student studying with books and a laptop" loading="lazy" />
            <div><span>ONLINE COURSES</span><h3>Future Course Explorer</h3><p>Discover useful learning materials for the courses you want to study.</p><a href="/login-register">Explore Courses →</a></div>
          </article>
          <article className="cm-resource-card">
            <img src="https://images.unsplash.com/photo-1523580494863-6f3031224c94?auto=format&fit=crop&w=900&q=85" alt="Students attending a university learning session" loading="lazy" />
            <div><span>LIVE LEARNING</span><h3>Live Learning Sessions</h3><p>Discover classes, webinars, workshops and interactive sessions.</p><a href="/login-register">Find Sessions →</a></div>
          </article>
        </div>
      </section>

      <section className="cm-steps" id="how-it-works">
        <div className="cm-section-heading">
          <span className="cm-section-label">YOUR SUCCESS ROADMAP</span>
          <h2>Four Steps to a <span>Better Future</span></h2>
          <p>Getting started with CampusMate is simple.</p>
        </div>
        <div className="cm-steps-grid">
          {steps.map(([number, title, description]) => (
            <article className="cm-step-card" key={number}>
              <div className="cm-step-number">{number}</div>
              <h3>{title}</h3>
              <p>{description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="cm-cta">
        <span className="cm-section-label">YOUR FUTURE STARTS TODAY</span>
        <h2>Don’t Just Dream About Success. <span>Work Towards It.</span></h2>
        <p>Take control of your education, improve your academic performance and build the future you want.</p>
        <a href="/login-register" className="cm-primary-btn">Join CampusMate Today <span>→</span></a>
        <small>One platform. Endless possibilities.</small>
      </section>

      <footer className="cm-footer">
        <div className="cm-footer-grid">
          <div className="cm-footer-brand">
            <a href="#home" className="cm-logo"><span className="cm-logo-icon">◆</span><span>Campus<span>Mate</span></span></a>
            <p>Empowering students to learn, grow and achieve their academic goals through smarter learning and planning.</p>
          </div>
          <div className="cm-footer-links"><h4>Platform</h4><a href="#features">Features</a><a href="#resources">Learning Resources</a><a href="#how-it-works">How It Works</a></div>
          <div className="cm-footer-links"><h4>Account</h4><a href="/login">Login</a><a href="/login-register">Create Account</a></div>
          <div className="cm-footer-links"><h4>Explore</h4><a href="#about">About Us</a><a href="mailto:support@campusmate.com">Contact Us</a></div>
        </div>
        <div className="cm-footer-bottom"><p>© {new Date().getFullYear()} CampusMate. All Rights Reserved.</p><p>Developed By Senura Peiris (M & S TechVerse). Built for success.</p></div>
      </footer>
    </main>
  );
}

export default IndexPage;
