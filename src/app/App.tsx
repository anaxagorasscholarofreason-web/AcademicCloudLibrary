import { BrowserRouter, NavLink, Route, Routes } from 'react-router-dom'

function HomePage() {
  return (
    <section className="page-content">
      <p className="eyebrow">ACADEMIC CLOUD LIBRARY</p>
      <h1>Your study materials, organized.</h1>
      <p className="intro">
        This is the starting point for your personal academic library. Your
        modules and documents will live here once we build the library screens.
      </p>
      <NavLink className="primary-link" to="/library">
        Open library <span aria-hidden="true">→</span>
      </NavLink>
    </section>
  )
}

function LibraryPage() {
  return (
    <section className="page-content">
      <p className="eyebrow">YOUR SPACE</p>
      <h1>Academic library</h1>
      <p className="intro">
        Your modules will appear here after you set up your academic structure.
      </p>
      <div className="empty-state">
        <span className="empty-icon" aria-hidden="true">＋</span>
        <h2>No modules yet</h2>
        <p>Timetable setup will help create your library in a later phase.</p>
      </div>
    </section>
  )
}

function App() {
  return (
    <BrowserRouter>
      <div className="app-shell">
        <header className="topbar">
          <NavLink className="brand" to="/" aria-label="Academic Library home">
            <span className="brand-mark" aria-hidden="true">A</span>
            <span>Study Library</span>
          </NavLink>
          <nav aria-label="Main navigation">
            <NavLink to="/library">Library</NavLink>
          </nav>
        </header>
        <main>
          <Routes>
            <Route path="/" element={<HomePage />} />
            <Route path="/library" element={<LibraryPage />} />
            <Route path="*" element={<HomePage />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  )
}

export default App
