import { useState } from "react";
import {
  Activity, ArrowUpRight, Building2, ClipboardCheck, FileSpreadsheet,
  LayoutDashboard, MapPinned, PackageSearch, Search, ShieldCheck,
  Users, Waypoints
} from "lucide-react";

type Workspace = "public" | "distributor" | "admin";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "Distributor Applications", icon: ClipboardCheck },
  { label: "Distributors", icon: Users },
  { label: "Companies & Divisions", icon: Building2 },
  { label: "Brands & Products", icon: PackageSearch },
  { label: "Distributorship Review", icon: ShieldCheck },
  { label: "Cities & Territories", icon: MapPinned },
  { label: "Data Imports", icon: FileSpreadsheet },
  { label: "Analytics", icon: Activity }
];

function App() {
  const [workspace, setWorkspace] = useState<Workspace>("admin");
  const [activePage, setActivePage] = useState("Overview");

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#">
          <img src="https://raw.githubusercontent.com/deepjthacker/pharma-grid/main/Pharma%20Grid.png" alt="Pharma Grid logo" />
          <span>Pharma Grid<small>CONTROL CENTRE</small></span>
        </a>
        <div className="workspace-label">WORKSPACE</div>
        <div className="workspace-switch">
          {(["public", "distributor", "admin"] as Workspace[]).map((item) => (
            <button key={item} className={workspace === item ? "selected" : ""} onClick={() => setWorkspace(item)}>
              {item === "public" ? "Public" : item === "distributor" ? "Distributor" : "Admin"}
            </button>
          ))}
        </div>
        <div className="workspace-label nav-label">ADMINISTRATION</div>
        <nav className="side-nav">
          {navigation.map(({ label, icon: Icon }) => (
            <button key={label} className={activePage === label ? "active" : ""} onClick={() => setActivePage(label)}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
              {label === "Distributor Applications" && <i>4</i>}
            </button>
          ))}
        </nav>
        <div className="sidebar-foot">
          <span className="status-dot" /> Design preview · Sample data
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div>
            <div className="crumb">PHARMA GRID / {workspace.toUpperCase()}</div>
            <h1>{activePage}</h1>
          </div>
          <div className="top-actions">
            <span className="preview-pill">DESIGN PREVIEW</span>
            <button className="avatar" aria-label="Sample administrator">A</button>
          </div>
        </header>

        <section className="content">
          <div className="welcome-row">
            <div>
              <p className="eyebrow">ADMIN CONTROL CENTRE</p>
              <h2>Good afternoon, Administrator</h2>
              <p className="muted">A clear view of applications, distributor claims and directory data.</p>
            </div>
            <button className="primary-button" onClick={() => setActivePage("Distributor Applications")}>
              Review applications <ArrowUpRight size={16} />
            </button>
          </div>

          <div className="notice">
            <Waypoints size={18} />
            <span><strong>Prototype environment.</strong> Figures and records shown here are illustrative. No submissions are saved or published.</span>
          </div>

          <div className="metric-grid">
            <Metric title="Pending applications" value="04" note="Awaiting admin decision" icon={<Users />} />
            <Metric title="Changes to review" value="12" note="Distributor submissions" icon={<ClipboardCheck />} />
            <Metric title="Active distributors" value="128" note="Illustrative sample" icon={<Building2 />} />
            <Metric title="Data quality alerts" value="07" note="Potential duplicates or gaps" icon={<Search />} />
          </div>

          <div className="section-heading">
            <div><h3>Priority review queue</h3><p className="muted">Items that need an administrator's attention first.</p></div>
            <button className="text-button" onClick={() => setActivePage("Distributor Applications")}>View all <ArrowUpRight size={15} /></button>
          </div>

          <div className="queue-card">
            <div className="queue-row queue-head"><span>SUBMISSION</span><span>TYPE</span><span>RECEIVED</span><span>STATUS</span><span /></div>
            {[
              ["Shree Medical Agencies", "New distributor account", "Today, 10:42 AM", "Pending"],
              ["Aarav Pharma Distributors", "Add company coverage", "Today, 09:18 AM", "Review"],
              ["K P Healthcare", "Service city change", "Yesterday", "Review"]
            ].map((row) => (
              <div className="queue-row" key={row[0]}>
                <strong>{row[0]}</strong><span>{row[1]}</span><span>{row[2]}</span>
                <span className="status-tag">{row[3]}</span><button aria-label={"Open " + row[0]} onClick={() => setActivePage("Distributor Applications")}><ArrowUpRight size={16} /></button>
              </div>
            ))}
          </div>

          <div className="bottom-grid">
            <div className="info-card"><div className="card-icon"><ShieldCheck size={19} /></div><h3>Approval-first publishing</h3><p>Distributor account approval and distributorship approval remain separate. Only reviewed, approved claims can appear in the public directory.</p></div>
            <div className="info-card"><div className="card-icon"><MapPinned size={19} /></div><h3>City-based territories</h3><p>Start with city-level service areas. The data model will support expansion to districts, states and wider regions later.</p></div>
          </div>
        </section>
      </main>
    </div>
  );
}

function Metric({ title, value, note, icon }: { title: string; value: string; note: string; icon: React.ReactNode }) {
  return <article className="metric-card"><div className="metric-top"><span>{title}</span><span className="metric-icon">{icon}</span></div><strong>{value}</strong><small>{note}</small></article>;
}

export default App;
