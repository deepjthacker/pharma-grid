import { useMemo, useRef, useState } from "react";
import {
  Activity, ArrowRight, Building2, CheckCircle2, ChevronRight, ClipboardList,
  FileSpreadsheet, LayoutDashboard, MapPin, PackageSearch, Search, ShieldCheck,
  Users, UploadCloud, CircleHelp, Menu, X
} from "lucide-react";

type Workspace = "retailer" | "distributor" | "admin";
type AdminPage = "home" | "applications" | "changes" | "directory" | "imports" | "territories" | "analytics";
type ReviewRecord = { id:string; name:string; city:string; submitted:string; type:string; contact:string; mobile:string; email:string; address:string; checks:string[]; distributorships?:string[] };
type DistributorApplication = ReviewRecord;
type DistributorshipClaim = { id:string; level:"Company"|"Division"|"Brand"|"Product"; company:string; division:string; brand:string; product:string; linkedCompanyId?:string; linkedDivisionId?:string; linkedBrandId?:string; linkedProductId?:string };
type CsvImportRow = { id:string; parentCompany:string; subsidiaryCompany:string; division:string; brand:string; product:string; duplicate:boolean; duplicateOf?:number; directoryMatch?:string; matchStatus?:string; matchedProduct?:boolean };

// Temporary preview seed data supplied for distributor-panel testing. Not a verified live directory.
const PREVIEW_DIRECTORY = [
  {
    "company": "Vicco Laboratories",
    "division": "Bathing Bars",
    "product": "Camphor bathing bar"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Bathing Bars",
    "product": "Coconut milk aloevera bathing bar"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Bathing Bars",
    "product": "Turmeric glycerin bathing bar"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Bathing Bars",
    "product": "Turmeric milk protein bathing bar"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Bathing Bars",
    "product": "Turmeric sandal bathing bar"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco aloe vera & kokam butter multipurpose lotion"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco aloe vera face wash"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco aloe vera facewash (pack of 2) 200gm"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco aloevera gel (150ml)"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Bathing Bars",
    "product": "Vicco luxury ayurvedic assorted bathing bars (pack of 5)"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Pain Relief",
    "product": "Vicco Narayani Cream"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Grooming",
    "product": "Vicco Turmeric - S in Shaving Cream Base"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric aloe vera skin cream"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric and aloe vera facewash (pack of 2) 200gm"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric face wash"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric facewash (pack of 2) 200gm"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Grooming",
    "product": "Vicco Turmeric in Shaving Cream Base"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric lotion in oil base"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric shaadi pack"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric skin cream"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "Vicco turmeric WSO shaadi pack"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Oral Care",
    "product": "Vicco vajradanti paste"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Oral Care",
    "product": "Vicco vajradanti paste in dalchini flavour"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Oral Care",
    "product": "Vicco vajradanti paste in saunf flavour"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Oral Care",
    "product": "Vicco vajradanti powder"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Oral Care",
    "product": "Vicco vajradanti sugar free paste"
  },
  {
    "company": "Vicco Laboratories",
    "division": "Skin Care",
    "product": "WSO skin cream"
  }
] as const;
const normaliseDirectoryText = (value:string) => value.toLowerCase().replace(/[^a-z0-9]/g,"");
const PREVIEW_COMPANIES = [{id:"company-vicco-laboratories",name:"Vicco Laboratories"}];
const PREVIEW_DIVISIONS = Array.from(new Set(PREVIEW_DIRECTORY.map(item=>item.division))).map(name=>({id:"division-vicco-"+normaliseDirectoryText(name),name,companyId:"company-vicco-laboratories"}));
const PREVIEW_PRODUCTS = PREVIEW_DIRECTORY.map((item,index)=>({...item,id:"product-vicco-"+(index+1),companyId:"company-vicco-laboratories",divisionId:"division-vicco-"+normaliseDirectoryText(item.division)}));
const findExactCompany = (value:string) => PREVIEW_COMPANIES.find(item=>normaliseDirectoryText(item.name)===normaliseDirectoryText(value));
const findExactDivision = (value:string,company:string) => PREVIEW_DIVISIONS.find(item=>normaliseDirectoryText(item.name)===normaliseDirectoryText(value)&&(!company||normaliseDirectoryText(company)==="viccolaboratories"));
const findExactProduct = (value:string) => PREVIEW_PRODUCTS.find(item=>normaliseDirectoryText(item.product)===normaliseDirectoryText(value));

const directorySimilarity = (left:string,right:string) => {
  const a=normaliseDirectoryText(left), b=normaliseDirectoryText(right);
  if(!a||!b)return 0;
  if(a===b)return 1;
  if(a.includes(b)||b.includes(a))return Math.min(a.length,b.length)/Math.max(a.length,b.length)*0.96;
  const at=new Set(left.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const bt=new Set(right.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean));
  const intersection=[...at].filter(token=>bt.has(token)).length;
  return intersection/Math.max(1,new Set([...at,...bt]).size);
};
const findDirectoryMatches = (query:string) => PREVIEW_PRODUCTS
  .map(item=>({...item,score:directorySimilarity(query,item.product)}))
  .filter(item=>item.score>=0.34)
  .sort((a,b)=>b.score-a.score)
  .slice(0,5);

const adminNav: { id: AdminPage; label: string; icon: typeof LayoutDashboard; count?: string }[] = [
  { id: "home", label: "Home", icon: LayoutDashboard },
  { id: "applications", label: "Distributor registrations", icon: Users, count: "Needs review" },
  { id: "changes", label: "Changes to approve", icon: ClipboardList, count: "Review first" },
  { id: "directory", label: "Directory data", icon: Building2 },
  { id: "imports", label: "Import spreadsheet", icon: FileSpreadsheet },
  { id: "territories", label: "Cities & coverage", icon: MapPin },
  { id: "analytics", label: "Usage insights", icon: Activity }
];

const sampleTasks = [
  { name: "New distributor registration", detail: "Shree Medical Agencies · Mundra", type: "Account approval", status: "Pending" },
  { name: "Add company coverage", detail: "Aarav Pharma Distributors · Ahmedabad", type: "Listing change", status: "Needs review" },
  { name: "Update service city", detail: "K P Healthcare · Gandhidham", type: "Territory change", status: "Needs review" }
];

function parseDistributorCsv(source:string):CsvImportRow[] {
  const rows:string[][]=[]; let row:string[]=[]; let cell=""; let quoted=false;
  for(let i=0;i<source.length;i++){
    const ch=source[i];
    if(ch==='"' && quoted && source[i+1]==='"'){cell+='"';i++;}
    else if(ch==='"'){quoted=!quoted;}
    else if(ch===","&&!quoted){row.push(cell.trim());cell="";}
    else if((ch==="\n"||ch==="\r")&&!quoted){if(ch==="\r"&&source[i+1]==="\n")i++;row.push(cell.trim());if(row.some(v=>v))rows.push(row);row=[];cell="";}
    else cell+=ch;
  }
  row.push(cell.trim());if(row.some(v=>v))rows.push(row);
  const first=(rows[0]||[]).map(v=>v.toLowerCase().replace(/[^a-z]/g,""));
  const header=first.some(v=>["parentcompany","subsidiarycompany","division","brand","productname"].includes(v));
  return (header?rows.slice(1):rows).map((v,i)=>({id:"csv-"+i+"-"+Date.now(),parentCompany:v[0]||"",subsidiaryCompany:v[1]||"",division:v[2]||"",brand:v[3]||"",product:v[4]||"",duplicate:false}));
}

function App() {
  const [workspace, setWorkspace] = useState<Workspace>("admin");
  const [page, setPage] = useState<AdminPage>("home");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [searchType, setSearchType] = useState("Everything");
  const [distributorStep, setDistributorStep] = useState(1);
  const [applications, setApplications] = useState<DistributorApplication[]>([]);

  const title = useMemo(() => adminNav.find(x => x.id === page)?.label ?? "Home", [page]);
  const showNotice = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(""), 4500); };

  const changeWorkspace = (next: Workspace) => {
    setWorkspace(next);
    setMobileOpen(false);
    setNotice("");
  };

  return (
    <div className={workspace === "admin" ? "app-shell admin-theme" : "app-shell light-theme"}>
      {workspace === "admin" ? (
        <>
          <aside className={mobileOpen ? "sidebar open" : "sidebar"}>
            <a className="brand" href="../"><img src="../Pharma%20Grid.png" alt="Pharma Grid" /><span>Pharma Grid<small>ADMIN WORKSPACE</small></span></a>
            <div className="side-caption">YOUR WORKSPACE</div>
            <div className="workspace-switch">
              <button onClick={() => changeWorkspace("retailer")}>Retailer</button>
              <button onClick={() => changeWorkspace("distributor")}>Distributor</button>
              <button className="selected">Admin</button>
            </div>
            <div className="side-caption nav-caption">MANAGE PHARMA GRID</div>
            <nav className="side-nav">
              {adminNav.map(item => {
                const Icon = item.icon;
                return <button key={item.id} className={page === item.id ? "active" : ""} onClick={() => { setPage(item.id); setMobileOpen(false); }}>
                  <Icon size={17} /><span>{item.label}</span>{item.count && <i>{item.count}</i>}
                </button>;
              })}
            </nav>
            <div className="sidebar-help"><CircleHelp size={17}/><span><b>Need help?</b><small>Each section includes simple steps. You do not need to know coding.</small></span></div>
            <div className="sidebar-foot"><span className="live-dot"/> Preview workspace · Sample records</div>
          </aside>
          {mobileOpen && <button className="scrim" aria-label="Close menu" onClick={() => setMobileOpen(false)} />}
          <main className="main-area">
            <header className="topbar">
              <button className="menu-button" onClick={() => setMobileOpen(!mobileOpen)} aria-label="Toggle menu">{mobileOpen ? <X/> : <Menu/>}</button>
              <div><div className="crumb">PHARMA GRID / ADMIN</div><h1>{title}</h1></div>
              <div className="top-right"><span className="preview-pill">DESIGN PREVIEW</span><div className="avatar">A</div></div>
            </header>
            <section className="content">
              <div className="demo-note"><ShieldCheck size={18}/><span><b>Preview mode:</b> This is a working design preview with sample information. Changes are not saved and nothing is published yet.</span></div>
              {page === "home" && <AdminHome onNavigate={setPage}/>}
              {page === "applications" && <ReviewPage kind="applications" onNotice={showNotice} newApplications={applications}/>}
              {page === "changes" && <ReviewPage kind="changes" onNotice={showNotice}/>}
              {page === "directory" && <DirectoryPage onNotice={showNotice}/>}
              {page === "imports" && <ImportPage onNotice={showNotice}/>}
              {page === "territories" && <TerritoryPage/>}
              {page === "analytics" && <AnalyticsPage/>}
              {notice && <div className="inline-notice"><CheckCircle2 size={17}/>{notice}</div>}
            </section>
          </main>
        </>
      ) : workspace === "retailer" ? (
        <PublicWorkspace search={search} setSearch={setSearch} searchType={searchType} setSearchType={setSearchType} onSwitch={changeWorkspace}/>
      ) : (
        <DistributorWorkspace step={distributorStep} setStep={setDistributorStep} onSwitch={changeWorkspace} onNotice={showNotice} notice={notice} onSubmitApplication={(application)=>setApplications(current=>[application,...current])}/>
      )}
    </div>
  );
}

function AdminHome({ onNavigate }: { onNavigate: (p: AdminPage) => void }) {
  return <>
    <div className="welcome-row"><div><p className="eyebrow">YOUR DAILY CONTROL CENTRE</p><h2>Good afternoon, Administrator</h2><p className="muted">Here are the important things to manage. Start with the items that need your approval.</p></div><button className="primary-button" onClick={() => onNavigate("applications")}>Review pending work <ArrowRight size={16}/></button></div>
    <div className="metric-grid">
      <Metric title="Registrations to review" value="04" note="New distributor accounts" icon={<Users/>}/>
      <Metric title="Changes to approve" value="12" note="Company, division and city updates" icon={<ClipboardList/>}/>
      <Metric title="Active distributors" value="—" note="Appears after verified data is loaded" icon={<Building2/>}/>
      <Metric title="Data issues" value="07" note="Possible duplicates or missing details" icon={<Search/>}/>
    </div>
    <div className="section-heading"><div><h3>Start with these tasks</h3><p className="muted">You can complete each task without using spreadsheets or code.</p></div></div>
    <div className="task-grid">
      <TaskCard number="01" title="Approve distributor registrations" text="Check a new distributor's business details before allowing account access." action="Open registrations" onClick={() => onNavigate("applications")} icon={<Users/>}/>
      <TaskCard number="02" title="Review listing changes" text="Approve or reject company, division, brand and city changes submitted by distributors." action="Review changes" onClick={() => onNavigate("changes")} icon={<ClipboardList/>}/>
      <TaskCard number="03" title="Add or correct directory data" text="Maintain companies, divisions, brands, products and distributor relationships." action="Manage directory" onClick={() => onNavigate("directory")} icon={<Building2/>}/>
      <TaskCard number="04" title="Upload an Excel file" text="Bring existing records in, check duplicates and preview before publishing." action="Open imports" onClick={() => onNavigate("imports")} icon={<UploadCloud/>}/>
    </div>
    <div className="section-heading"><div><h3>Latest items needing attention</h3><p className="muted">Illustrative examples to show how the review queue will work.</p></div><button className="text-button" onClick={() => onNavigate("changes")}>See all <ArrowRight size={15}/></button></div>
    <div className="queue-card">{sampleTasks.map((t,i)=><div className="queue-item" key={t.name}><div className="queue-number">0{i+1}</div><div className="queue-main"><b>{t.name}</b><small>{t.detail}</small></div><span className="queue-type">{t.type}</span><span className="status-tag">{t.status}</span><button className="icon-button" onClick={() => onNavigate(i===0 ? "applications" : "changes")} aria-label="Open item"><ChevronRight size={17}/></button></div>)}</div>
    <div className="principle-strip"><ShieldCheck size={20}/><div><b>Nothing goes public without your approval.</b><p>Distributor account approval and approval of the companies they handle are two separate checks.</p></div></div>
  </>;
}

function Metric({title,value,note,icon}:{title:string;value:string;note:string;icon:React.ReactNode}) {
  return <article className="metric-card"><div className="metric-top"><span>{title}</span><span className="metric-icon">{icon}</span></div><strong>{value}</strong><small>{note}</small></article>;
}
function TaskCard({number,title,text,action,onClick,icon}:{number:string;title:string;text:string;action:string;onClick:()=>void;icon:React.ReactNode}) {
  return <article className="task-card"><div className="task-top"><span>{number}</span><i>{icon}</i></div><h3>{title}</h3><p>{text}</p><button onClick={onClick}>{action}<ArrowRight size={15}/></button></article>;
}

function ReviewPage({kind,onNotice,newApplications=[]}:{kind:"applications"|"changes";onNotice:(s:string)=>void;newApplications?:DistributorApplication[]}) {
  const isApps=kind==="applications";
  const sampleRecords: ReviewRecord[] = isApps ? [
    {id:"a1",name:"Shree Medical Agencies",city:"Mundra, Kutch",submitted:"Today · 10:42 AM",type:"New distributor account",contact:"Mahesh Patel",mobile:"+91 98765 41021",email:"shreemedical@example.com",address:"Main Bazaar Road, Mundra, Kutch, Gujarat",checks:["Business identity","Contact mobile","Business address and city","Duplicate account check"]},
    {id:"a2",name:"Aarav Pharma Distributors",city:"Ahmedabad",submitted:"Yesterday · 4:15 PM",type:"New distributor account",contact:"Nirav Shah",mobile:"+91 98250 12345",email:"aaravpharma@example.com",address:"C.G. Road, Ahmedabad, Gujarat",checks:["Business identity","Contact mobile","Business address and city","Duplicate account check"]},
    {id:"a3",name:"K P Healthcare",city:"Gandhidham, Kutch",submitted:"Yesterday · 11:20 AM",type:"New distributor account",contact:"Ketan Parmar",mobile:"+91 99090 45678",email:"kphealthcare@example.com",address:"Sector 8, Gandhidham, Gujarat",checks:["Business identity","Contact mobile","Business address and city","Duplicate account check"]}
  ] : [
    {id:"c1",name:"Aarav Pharma Distributors",city:"Ahmedabad",submitted:"Today · 9:30 AM",type:"Company coverage addition",contact:"Nirav Shah",mobile:"+91 98250 12345",email:"aaravpharma@example.com",address:"Ahmedabad, Gujarat",checks:["Company exists in directory","Division selection checked","City coverage checked","No conflicting mapping"]},
    {id:"c2",name:"K P Healthcare",city:"Gandhidham, Kutch",submitted:"Yesterday · 2:10 PM",type:"Service city update",contact:"Ketan Parmar",mobile:"+91 99090 45678",email:"kphealthcare@example.com",address:"Gandhidham, Gujarat",checks:["City exists in directory","Existing coverage checked","No duplicate mapping"]},
    {id:"c3",name:"Rajkot Pharma Network",city:"Rajkot",submitted:"2 days ago",type:"Brand listing addition",contact:"Amit Joshi",mobile:"+91 98790 22222",email:"rajkotnetwork@example.com",address:"Rajkot, Gujarat",checks:["Brand identity checked","Company ownership checked","Division relationship checked"]}
  ];
  const records: ReviewRecord[] = isApps ? [...newApplications, ...sampleRecords] : sampleRecords;
  const [query,setQuery]=useState("");
  const [selectedId,setSelectedId]=useState(records[0].id);
  const [note,setNote]=useState("");
  const selected=records.find(r=>r.id===selectedId) ?? records[0];
  const filtered=records.filter(r=>(r.name+" "+r.city+" "+r.type).toLowerCase().includes(query.toLowerCase()));
  const decide=(action:string)=>{
    if((action==="Request correction" || action==="Reject") && !note.trim()){
      onNotice("Enter a review note before requesting a correction or rejecting this sample item.");
      return;
    }
    onNotice(action+" is preview only. No account, listing or review note has been saved.");
  };
  return <>
    <div className="page-intro"><p className="eyebrow">{isApps?"ACCOUNT ACCESS":"DIRECTORY PUBLISHING"}</p><h2>{isApps?"Distributor registrations":"Changes waiting for approval"}</h2><p className="muted">{isApps?"Verify business details before granting portal access.":"Check every requested update before it reaches the public directory."}</p></div>
    <div className="how-card"><b>{isApps?"Account approval is separate from listing approval":"Existing public information stays unchanged until a change is approved"}</b><p>{isApps?"Approving an account only gives the distributor portal access. Their company, division, brand and city listings require separate approval.":"An active distributor account does not automatically approve a distributorship or territory change."}</p></div>
    <div className="review-toolbar"><div className="search-field"><Search size={17}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search distributor or city"/></div><span className="result-count">{filtered.length} of {records.length} sample items</span></div>
    <div className="review-workspace">
      <div className="review-list-panel"><div className="list-panel-heading"><b>Waiting for review</b><span>{records.length} sample</span></div>
        {filtered.map(r=><button className={"review-select-card "+(selected.id===r.id?"chosen":"")} key={r.id} onClick={()=>{setSelectedId(r.id);setNote("");}}>
          <span className="review-avatar">{r.name.slice(0,1)}</span><span className="review-select-main"><b>{r.name}</b><small>{r.city}</small><small>{r.type}</small></span><span className="status-tag">Pending</span>
        </button>)}
        {filtered.length===0&&<div className="empty-list">No sample items match this search.</div>}
      </div>
      <div className="review-detail-panel">
        <div className="detail-header"><div><p className="eyebrow">SELECTED SUBMISSION</p><h3>{selected.name}</h3><span className="detail-subtitle">{selected.type} · {selected.submitted}</span></div><span className="status-tag">Pending review</span></div>
        <div className="detail-section"><h4>Business and contact information</h4><div className="detail-grid">
          <div><small>Contact person</small><b>{selected.contact}</b></div><div><small>Mobile number</small><b>{selected.mobile}</b></div>
          <div><small>Email address</small><b>{selected.email}</b></div><div><small>City</small><b>{selected.city}</b></div>
          <div className="wide"><small>Business address</small><b>{selected.address}</b></div>
        </div></div>
        {selected.distributorships?.length ? <div className="detail-section"><h4>Submitted distributorship claims</h4>{selected.distributorships.map((item,i)=><div className="submitted-line" key={"claim-"+i}><b>Claim {i+1}</b><span>{item}</span></div>)}</div> : null}
        <div className="detail-section"><h4>Administrator verification checklist</h4><div className="checklist">{selected.checks.map(item=><div key={item}><span className="check-empty"/> {item}</div>)}</div><p className="checklist-hint">Illustrative checklist only. The real verification process will be connected later.</p></div>
        <div className="decision-area"><label htmlFor="decision-note">Review note <span>(required for correction or rejection)</span></label><textarea id="decision-note" value={note} onChange={e=>setNote(e.target.value)} placeholder="Record what you checked or what needs correction…"/><div className="decision-actions"><button className="outline-button" onClick={()=>decide("Reject")}>Reject</button><button className="outline-button" onClick={()=>decide("Request correction")}>Request correction</button><button className="primary-button small" onClick={()=>decide(isApps?"Approve account":"Approve change")}>{isApps?"Approve account":"Approve change"}</button></div><p className="decision-footnote">Preview only. These actions do not approve, reject, notify or publish anything.</p></div>
      </div>
    </div>
  </>;
}

function DirectoryPage({onNotice}:{onNotice:(s:string)=>void}) {
  return <><div className="page-intro"><p className="eyebrow">MASTER DIRECTORY</p><h2>Keep your directory organised</h2><p className="muted">Manage each type of information separately. The system connects them behind the scenes.</p><div className="how-card"><b>Preview directory data loaded</b><p>Vicco Laboratories · 5 divisions · 27 products. This is temporary test data for checking distributor manual-entry suggestions; it is not yet a verified or permanent database import.</p></div></div>
    <div className="directory-grid">
      {[["Companies","Parent company names and official details",Building2],["Divisions","Separate divisions under a company",Building2],["Brands","Brand names linked to their company or division",ShieldCheck],["Products","Product names, strengths and pack details",PackageSearch],["Distributors","Business profiles and public contact details",Users],["Distributor coverage","Which distributor handles what in each city",MapPin]].map(([name,desc,Icon])=>{const I=Icon as typeof Building2;return <button className="directory-tile" key={name as string} onClick={()=>onNotice((name as string)+" management will be connected to the approved database in the next build.")}><I/><span><b>{name as string}</b><small>{desc as string}</small></span><ChevronRight/></button>})}
    </div>
    <div className="how-card"><b>Recommended order for adding new information</b><p>Company → Division (if applicable) → Brand / Product → Distributor → City coverage. This prevents duplicate records and incorrect distributor matches.</p></div>
  </>;
}

function ImportPage({onNotice}:{onNotice:(s:string)=>void}) {
  return <><div className="page-intro"><p className="eyebrow">BULK DATA ENTRY</p><h2>Import your existing information</h2><p className="muted">Upload a spreadsheet and let Pharma Grid guide you through checking it before anything is published.</p></div>
    <div className="upload-panel"><div className="upload-icon"><UploadCloud size={28}/></div><h3>Choose an Excel or CSV file</h3><p>Supported in the planned workflow: .xlsx, .xls and .csv. PDF catalogues can be added in a later step.</p><button className="primary-button" onClick={()=>onNotice("File uploads are not connected yet. We will enable them after the secure import and review process is ready.")}>Choose file <ArrowRight size={16}/></button><small>Your file will be checked first. It will not publish automatically.</small></div>
    <div className="steps-grid">{["Upload file","Match columns","Check duplicates","Preview changes","Approve & publish"].map((s,i)=><div className="mini-step" key={s}><span>{i+1}</span><b>{s}</b></div>)}</div>
    <div className="how-card"><b>Important</b><p>Imported or unverified data will stay private until you review and approve it. Similar company or product names will be suggested for matching, not merged automatically.</p></div>
  </>;
}
function TerritoryPage(){return <><div className="page-intro"><p className="eyebrow">SERVICE AREA MANAGEMENT</p><h2>Manage city-wise coverage</h2><p className="muted">Choose the cities where each distributor serves retailers. We can expand this to districts and states later.</p></div><div className="territory-layout"><div className="territory-card"><MapPin/><h3>Start with cities</h3><p>Each approved distributor can be linked to one or more cities. Different distributors can handle the same company in different cities.</p></div><div className="territory-card"><Building2/><h3>Keep location separate</h3><p>A company's registered address is not the same as a distributor's service territory. Pharma Grid will keep these separate.</p></div></div></>}
function AnalyticsPage(){return <><div className="page-intro"><p className="eyebrow">NETWORK PERFORMANCE</p><h2>Understand what retailers need</h2><p className="muted">These insights will use real search and directory activity after launch.</p></div><div className="metric-grid"><Metric title="Total searches" value="—" note="Will use real search events" icon={<Search/>}/><Metric title="No-result searches" value="—" note="Find missing directory data" icon={<Activity/>}/><Metric title="City coverage" value="—" note="Measure service availability" icon={<MapPin/>}/><Metric title="Data freshness" value="—" note="Track last confirmation" icon={<ShieldCheck/>}/></div><div className="how-card"><b>No invented analytics</b><p>We will display actual searches, common missing results, city-wise demand and distributor data freshness—not sample numbers presented as real performance.</p></div></>}

function PublicWorkspace({search,setSearch,searchType,setSearchType,onSwitch}:{search:string;setSearch:(v:string)=>void;searchType:string;setSearchType:(v:string)=>void;onSwitch:(w:Workspace)=>void}) {
  const [submitted,setSubmitted] = useState(false);
  return <div className="public-shell"><header className="public-header"><a className="public-brand" href="../"><img src="../Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links"><button onClick={()=>onSwitch("distributor")}>Distributor portal</button><button className="outline-button" onClick={()=>onSwitch("admin")}>Admin</button></div></header><main className="public-content"><p className="eyebrow">PHARMACEUTICAL DISTRIBUTION DIRECTORY</p><h1>Find the right distributor.<br/><em>Without the guesswork.</em></h1><p className="public-lead">Search a company, division, brand or product and find distributors serving your city.</p><div className="public-search"><div className="search-tabs">{["Everything","Company","Division","Brand","Product","Distributor"].map(t=><button className={searchType===t?"chosen":""} onClick={()=>setSearchType(t)} key={t}>{t}</button>)}</div><div className="search-entry"><Search/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Type a company, brand or product name"/><button onClick={()=>setSubmitted(true)}>Search</button></div><div className="sample-note">Search preview only · Live verified directory will be connected after data setup.</div>{submitted&&<div className="search-feedback">{search.trim()?`“${search.trim()}” is ready to search. Live verified results will appear after the directory is connected.`:"Enter a company, division, brand or product name to search."}</div>}</div><div className="public-benefits"><div><CheckCircle2/><b>Clear distributor details</b><small>Call or WhatsApp the right business.</small></div><div><MapPin/><b>City-wise results</b><small>See who serves your location.</small></div><div><ShieldCheck/><b>Reviewed listings</b><small>Only approved information is published.</small></div></div></main><footer className="public-footer">Pharma Grid · Gujarat first, designed to expand across India</footer></div>;
}

const normalizeStateName = (value:string) => value.toLowerCase().replace(/&/g,"and").replace(/[^a-z]/g,"");
const INDIA_CITIES_BY_STATE: Record<string,string[]> = {
  "Andaman and Nicobar Islands":["Port Blair","Diglipur","Mayabunder","Rangat","Car Nicobar"],
  "Andhra Pradesh":["Visakhapatnam","Vijayawada","Guntur","Nellore","Kurnool","Tirupati","Rajahmundry","Kakinada","Anantapur","Kadapa","Eluru","Ongole","Srikakulam","Vizianagaram","Machilipatnam"],
  "Arunachal Pradesh":["Itanagar","Naharlagun","Pasighat","Tawang","Ziro","Bomdila","Tezu","Roing"],
  "Assam":["Guwahati","Silchar","Dibrugarh","Jorhat","Nagaon","Tinsukia","Tezpur","Bongaigaon","Dhubri","Sivasagar","Diphu","North Lakhimpur"],
  "Bihar":["Patna","Gaya","Bhagalpur","Muzaffarpur","Darbhanga","Purnia","Bihar Sharif","Arrah","Begusarai","Katihar","Munger","Chhapra","Samastipur","Hajipur"],
  "Chandigarh":["Chandigarh"],
  "Chhattisgarh":["Raipur","Bhilai","Bilaspur","Korba","Durg","Rajnandgaon","Raigarh","Jagdalpur","Ambikapur","Dhamtari"],
  "Dadra and Nagar Haveli and Daman and Diu":["Daman","Diu","Silvassa"],
  "Delhi":["New Delhi","Delhi","Dwarka","Rohini","Narela","Najafgarh"],
  "Goa":["Panaji","Margao","Vasco da Gama","Mapusa","Ponda","Bicholim","Curchorem","Canacona"],
  "Gujarat":["Ahmedabad","Surat","Vadodara","Rajkot","Bhavnagar","Jamnagar","Junagadh","Gandhinagar","Anand","Nadiad","Mehsana","Morbi","Surendranagar","Bharuch","Navsari","Valsad","Vapi","Godhra","Palanpur","Patan","Himmatnagar","Amreli","Porbandar","Veraval","Dwarka","Bhuj","Gandhidham","Anjar","Mundra","Mandvi","Nakhatrana","Bhachau","Rapar","Kutch","Keshod","Jetpur","Gondal","Dhoraji","Kalol","Sanand","Dholka","Bavla","Deesa","Dahod","Modasa","Botad","Wadhwan","Una","Sidhpur","Visnagar","Unjha","Chhota Udepur","Vyara","Songadh","Ahwa"],
  "Haryana":["Gurugram","Faridabad","Panipat","Ambala","Hisar","Rohtak","Karnal","Sonipat","Yamunanagar","Panchkula","Rewari","Bhiwani","Sirsa","Kurukshetra"],
  "Himachal Pradesh":["Shimla","Dharamshala","Mandi","Solan","Kullu","Manali","Hamirpur","Una","Bilaspur","Chamba","Nahan"],
  "Jammu and Kashmir":["Srinagar","Jammu","Anantnag","Baramulla","Udhampur","Kathua","Sopore","Rajouri","Pulwama","Kupwara"],
  "Jharkhand":["Ranchi","Jamshedpur","Dhanbad","Bokaro","Deoghar","Hazaribagh","Giridih","Ramgarh","Medininagar","Phusro","Chaibasa"],
  "Karnataka":["Bengaluru","Mysuru","Mangaluru","Hubballi","Dharwad","Belagavi","Kalaburagi","Davangere","Ballari","Vijayapura","Shivamogga","Tumakuru","Udupi","Hassan","Bidar","Raichur","Kolar","Chitradurga"],
  "Kerala":["Thiruvananthapuram","Kochi","Kozhikode","Thrissur","Kollam","Kannur","Alappuzha","Kottayam","Palakkad","Malappuram","Kasaragod","Pathanamthitta","Thalassery"],
  "Ladakh":["Leh","Kargil"],
  "Lakshadweep":["Kavaratti","Agatti","Amini","Andrott","Minicoy"],
  "Madhya Pradesh":["Bhopal","Indore","Jabalpur","Gwalior","Ujjain","Sagar","Dewas","Satna","Ratlam","Rewa","Burhanpur","Khandwa","Chhindwara","Shivpuri","Vidisha","Mandsaur"],
  "Maharashtra":["Mumbai","Pune","Nagpur","Nashik","Thane","Navi Mumbai","Chhatrapati Sambhajinagar","Solapur","Kolhapur","Amravati","Nanded","Sangli","Jalgaon","Akola","Latur","Dhule","Ahmednagar","Satara","Ratnagiri","Panvel","Malegaon","Ichalkaranji"],
  "Manipur":["Imphal","Thoubal","Bishnupur","Churachandpur","Kakching","Ukhrul"],
  "Meghalaya":["Shillong","Tura","Jowai","Nongstoin","Williamnagar","Baghmara"],
  "Mizoram":["Aizawl","Lunglei","Saiha","Champhai","Kolasib","Serchhip"],
  "Nagaland":["Kohima","Dimapur","Mokokchung","Tuensang","Wokha","Mon","Zunheboto"],
  "Odisha":["Bhubaneswar","Cuttack","Rourkela","Berhampur","Sambalpur","Puri","Balasore","Baripada","Bhadrak","Jharsuguda","Angul","Jeypore","Rayagada"],
  "Puducherry":["Puducherry","Karaikal","Mahe","Yanam"],
  "Punjab":["Ludhiana","Amritsar","Jalandhar","Patiala","Bathinda","Mohali","Pathankot","Hoshiarpur","Moga","Batala","Kapurthala","Firozpur","Sangrur"],
  "Rajasthan":["Jaipur","Jodhpur","Udaipur","Kota","Ajmer","Bikaner","Alwar","Bhilwara","Sikar","Bharatpur","Sri Ganganagar","Pali","Barmer","Chittorgarh","Kishangarh","Tonk"],
  "Sikkim":["Gangtok","Namchi","Gyalshing","Mangan","Rangpo","Jorethang"],
  "Tamil Nadu":["Chennai","Coimbatore","Madurai","Tiruchirappalli","Salem","Tiruppur","Erode","Vellore","Thoothukudi","Tirunelveli","Dindigul","Thanjavur","Hosur","Nagercoil","Kanchipuram","Karur"],
  "Telangana":["Hyderabad","Warangal","Karimnagar","Nizamabad","Khammam","Ramagundam","Mahbubnagar","Siddipet","Suryapet","Adilabad","Nalgonda"],
  "Tripura":["Agartala","Udaipur","Dharmanagar","Kailasahar","Belonia","Ambassa"],
  "Uttar Pradesh":["Lucknow","Kanpur","Ghaziabad","Agra","Varanasi","Meerut","Prayagraj","Bareilly","Aligarh","Moradabad","Gorakhpur","Noida","Firozabad","Jhansi","Mathura","Saharanpur","Ayodhya","Gonda","Etawah","Sitapur"],
  "Uttarakhand":["Dehradun","Haridwar","Roorkee","Haldwani","Rudrapur","Kashipur","Rishikesh","Nainital","Pithoragarh","Almora"],
  "West Bengal":["Kolkata","Howrah","Durgapur","Asansol","Siliguri","Bardhaman","Kharagpur","Haldia","Malda","Jalpaiguri","Darjeeling","Krishnanagar","Berhampore"]
};

function DistributorWorkspace({step,setStep,onSwitch,onNotice,notice,onSubmitApplication}:{step:number;setStep:(n:number)=>void;onSwitch:(w:Workspace)=>void;onNotice:(s:string)=>void;notice:string;onSubmitApplication:(application:DistributorApplication)=>void}) {
  const [whatsappSameAsMobile,setWhatsappSameAsMobile] = useState(true);
  const [portalMode,setPortalMode] = useState<"register"|"login">("register");
  const [form,setForm] = useState({businessName:"",gstin:"",drugLicence:"",contact:"",mobile:"",whatsapp:"",email:"",address:""});
  const updateForm = (key:keyof typeof form,value:string) => setForm(current=>({...current,[key]:value}));
  const [applicationSubmitted,setApplicationSubmitted] = useState(false);
  const [csvRows,setCsvRows] = useState<CsvImportRow[]>([]);
  const [csvFileName,setCsvFileName] = useState("");
  const [csvStatus,setCsvStatus] = useState("");
  const csvAddedKeys = useRef<Set<string>>(new Set());
  const [cityQuery,setCityQuery] = useState("");
  const [businessCityOther,setBusinessCityOther] = useState("");
  const [claims,setClaims] = useState<DistributorshipClaim[]>([{id:"claim-1",level:"Product",company:"",division:"",brand:"",product:""}]);
  const [businessPin,setBusinessPin] = useState("");
  const [businessDistrict,setBusinessDistrict] = useState("");
  const [businessState,setBusinessState] = useState("");
  const [pinStatus,setPinStatus] = useState("");
  const updateClaim = (id:string,key:keyof Omit<DistributorshipClaim,"id">,value:string) => setClaims(items=>items.map(item=>item.id===id?{...item,[key]:value}:item));
  const addClaim = () => setClaims(items=>[...items,{id:"claim-"+Date.now(),level:"Product",company:"",division:"",brand:"",product:""}]);
  const downloadSampleCsv = () => { const content = "Parent Company,Subsidiary Company,Division,Brand,Product Name\r\nExample Pharma Group,Example Pharma Ltd,General Medicines,Example Brand,Example 500 mg Tablet\r\nExample Pharma Group,Example Pharma Ltd,General Medicines,Example Brand,Example 250 mg Syrup\r\nExample Pharma Group,Example Pharma Ltd,Speciality Division,Another Brand,Example Injection"; const blob = new Blob([content],{type:"text/csv;charset=utf-8;"}); const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href=url; link.download="pharma-grid-distributorship-template.csv"; document.body.appendChild(link); link.click(); link.remove(); URL.revokeObjectURL(url); };
  const handleCsvFile = async (file?:File) => {
    if(!file)return;
    if(!file.name.toLowerCase().endsWith(".csv")){setCsvStatus("Please select a CSV file. Excel upload will be added separately.");return;}
    try {const parsed=parseDistributorCsv(await file.text());if(!parsed.length){setCsvStatus("No data rows found. Check the five-column CSV format.");return;}setCsvRows(parsed);setCsvFileName(file.name);setClaims(current=>current.filter(claim=>[claim.company,claim.division,claim.brand,claim.product].some(value=>value.trim())));setCsvStatus(parsed.length+" rows loaded. Empty manual-entry cards were cleared automatically. Select Check only — no upload to compare this file.");}
    catch {setCsvStatus("Could not read this file. Save it as UTF-8 CSV and retry.");}
  };
  const fetchCsvRows = () => {
    const seen=new Map<string,number>();
    const next=csvRows.map((row,index)=>{
      const key=normaliseDirectoryText(row.product);
      const duplicate=!!key&&seen.has(key);
      const duplicateOf=duplicate?seen.get(key):undefined;
      if(key&&!seen.has(key))seen.set(key,index+1);
      const matched=findExactProduct(row.product);
      const companyText=row.subsidiaryCompany||row.parentCompany;
      const companyMatch=findExactCompany(row.parentCompany)||findExactCompany(row.subsidiaryCompany);
      const hierarchyConflict=!!matched&&!!companyText&&!companyMatch;
      const matchStatus=matched?(hierarchyConflict?"Product exists; company name needs review":"Already in Pharma Grid · link existing product"):companyMatch?"Company exists · link existing company":row.division&&findExactDivision(row.division,companyText)?"Division exists · link existing division":"New / not matched · admin review required";
      return {...row,duplicate,duplicateOf,matchedProduct:!!matched,directoryMatch:matched?.product,matchStatus};
    });
    const duplicateCount=next.filter(row=>row.duplicate).length;
    const matchedCount=next.filter(row=>!row.duplicate&&row.matchedProduct).length;
    setCsvRows(next);
    setCsvStatus("Checked "+next.length+" rows against the Vicco preview directory: "+matchedCount+" existing product match(es), "+duplicateCount+" repeated row(s) inside this upload. Other rows are new or need hierarchy review.");
  };
  const stageCsvRows = () => {
    const checked=csvRows.some(row=>row.matchStatus);
    const rowsToCheck=checked?csvRows:csvRows.map(row=>({...row,matchedProduct:!!findExactProduct(row.product),directoryMatch:findExactProduct(row.product)?.product,matchStatus:findExactProduct(row.product)?"Already in Pharma Grid · link existing product":"New / not matched · admin review required"}));
    const usable=rowsToCheck.filter(r=>!r.duplicate&&(r.parentCompany||r.subsidiaryCompany||r.division||r.brand||r.product));
    const skipped=rowsToCheck.filter(r=>r.duplicate).length;
    const keyFor=(r:CsvImportRow)=>[r.parentCompany,r.subsidiaryCompany,r.division,r.brand,r.product].map(normaliseDirectoryText).join("|");
    const existingClaimKeys=new Set(claims.map(c=>[c.company,c.division,c.brand,c.product].map(normaliseDirectoryText).join("|")));
    const valid=usable.filter(r=>!csvAddedKeys.current.has(keyFor(r))&&!existingClaimKeys.has([r.subsidiaryCompany||r.parentCompany,r.division,r.brand,r.product].map(normaliseDirectoryText).join("|")));
    const alreadyAdded=usable.length-valid.length;
    if(!valid.length){setCsvStatus(alreadyAdded+" row(s) were already added; nothing new was added. "+skipped+" repeated row(s) inside this CSV were skipped.");return;}
    valid.forEach(r=>csvAddedKeys.current.add(keyFor(r)));
    const matched=valid.filter(r=>r.matchedProduct).length;
    setClaims(current=>[...current,...valid.map((r,i)=>{
      const product=findExactProduct(r.product);
      const company=findExactCompany(r.subsidiaryCompany||r.parentCompany)|| (product?PREVIEW_COMPANIES[0]:undefined);
      const division=findExactDivision(r.division||product?.division||"",company?.name||"");
      return {id:"csv-claim-"+Date.now()+"-"+i,level:(r.product?"Product":r.brand?"Brand":r.division?"Division":"Company") as DistributorshipClaim["level"],company:company?.name||r.subsidiaryCompany||r.parentCompany,division:division?.name||product?.division||r.division,brand:r.brand,product:product?.product||r.product,linkedCompanyId:company?.id,linkedDivisionId:division?.id||product?.divisionId,linkedProductId:product?.id};
    })]);
    setCsvRows(rowsToCheck);
    setCsvStatus(valid.length+" new distributorship claim(s) added: "+matched+" linked to existing preview products; "+(valid.length-matched)+" new or unmatched claim(s) remain for admin review. "+alreadyAdded+" previously added row(s) skipped; "+skipped+" repeated row(s) inside this CSV skipped. Existing directory records are not recreated.");
  };
  const businessCityOptions = Object.entries(INDIA_CITIES_BY_STATE).filter(([state])=>!businessState || normalizeStateName(state)===normalizeStateName(businessState)).flatMap(([,cities])=>cities).sort((a,b)=>a.localeCompare(b));
  const lookupPin = async (pin:string, apply:(district:string,state:string)=>void, status:(message:string)=>void) => {
    if (!/^\d{6}$/.test(pin)) { status("Enter a valid 6-digit PIN code."); return; }
    status("Checking PIN code…");
    try {
      const response = await fetch("https://api.postalpincode.in/pincode/"+pin);
      if (!response.ok) throw new Error("Lookup unavailable");
      const payload = await response.json();
      const result = Array.isArray(payload) ? payload[0] : null;
      const records = result?.Status === "Success" && Array.isArray(result.PostOffice) ? result.PostOffice : [];
      if (!records.length) { apply("",""); status("No location found for this PIN code. Check the number and try again."); return; }
      const districts: string[] = Array.from(new Set<string>(records.map((x:any):string=>String(x.District||"").trim()).filter((value:string)=>value.length>0)));
      const states: string[] = Array.from(new Set<string>(records.map((x:any):string=>String(x.State||"").trim()).filter((value:string)=>value.length>0)));
      if (districts.length !== 1 || states.length !== 1) { apply("",""); status("This PIN returned more than one district or state. Please contact Pharma Grid admin for verification."); return; }
      const district = districts[0] ?? "";
      const state = states[0] ?? "";
      apply(district,state);
      status("PIN verified. "+district+", "+state+".");
    } catch { status("PIN lookup is temporarily unavailable. You can retry later."); }
  };
  return <div className="portal-shell"><header className="public-header"><a className="public-brand" href="../"><img src="../Pharma%20Grid.png" alt="Pharma Grid"/><b>Pharma Grid</b></a><div className="public-links"><button onClick={()=>onSwitch("retailer")}>Retailer search</button><button className="outline-button" onClick={()=>onSwitch("admin")}>Admin preview</button></div></header><main className="portal-content"><p className="eyebrow">DISTRIBUTOR PORTAL</p><h1>Manage your business listing</h1><p className="public-lead">Register your business and submit the companies, divisions, brands and products you are authorised to distribute.</p><div className="portal-card">
    <div className="portal-mode-switch"><button className={portalMode==="register"?"active":""} onClick={()=>setPortalMode("register")}>New distributor registration</button><button className={portalMode==="login"?"active":""} onClick={()=>setPortalMode("login")}>Already registered? Log in</button></div>
    {portalMode==="login"?<div className="distributor-login-panel"><h2>Distributor login</h2><p>Sign in to manage your existing Pharma Grid business profile and submitted listings.</p><label>Registered mobile number<input type="tel" placeholder="Enter registered mobile number"/></label><label>Password<input type="password" placeholder="Enter your password"/></label><button className="login-forgot" onClick={()=>onNotice("Password recovery will use a secure OTP sent to the registered mobile number after account services are connected.")}>Forgot password?</button><button className="primary-button login-submit" onClick={()=>onNotice("Login is a design preview only. Secure account authentication will be connected before launch.")}>Log in <ArrowRight size={16}/></button><p className="login-footnote">New to Pharma Grid? <button onClick={()=>{setPortalMode("register");setStep(1);}}>Register your business</button></p></div>:<>
    <div className="portal-progress"><span>Step {step} of 3</span><div><i style={{width:(step/3*100)+"%"}}/></div></div>{step===1?<><h2>Business information</h2><p>Tell us how retailers can identify and contact your business.</p><div className="form-grid">
      <label>Business / firm name *<input required value={form.businessName} onChange={e=>updateForm("businessName",e.target.value)} placeholder="Enter registered business or firm name"/></label>
      <label>GSTIN<input value={form.gstin} onChange={e=>updateForm("gstin",e.target.value.toUpperCase().replace(/[^0-9A-Z]/g,"").slice(0,15))} placeholder="15-character GST identification number" maxLength={15}/></label>
      <label>Drug Licence Number(s)<input value={form.drugLicence} onChange={e=>updateForm("drugLicence",e.target.value)} placeholder="Enter licence number(s)"/></label>
      <label>Contact person name *<input required value={form.contact} onChange={e=>updateForm("contact",e.target.value)} placeholder="Full name of the authorised contact"/></label>
      <label>Mobile number *<input required type="tel" value={form.mobile} onChange={e=>updateForm("mobile",e.target.value.replace(/[^0-9+]/g,"").slice(0,13))} placeholder="+91 10-digit mobile number"/></label>
      <label>WhatsApp number<input type="tel" value={whatsappSameAsMobile?form.mobile:form.whatsapp} onChange={e=>updateForm("whatsapp",e.target.value.replace(/[^0-9+]/g,"").slice(0,13))} placeholder={whatsappSameAsMobile?"Same as mobile number":"+91 10-digit WhatsApp number"} disabled={whatsappSameAsMobile}/></label>
      <label className="form-check-label"><input type="checkbox" checked={whatsappSameAsMobile} onChange={e=>setWhatsappSameAsMobile(e.target.checked)}/> WhatsApp number is the same as mobile number</label>
      <label>Email address<input type="email" value={form.email} onChange={e=>updateForm("email",e.target.value)} placeholder="Business email address"/></label>
      <label>Business address *<input required value={form.address} onChange={e=>updateForm("address",e.target.value)} placeholder="Shop / office address"/></label>
      <label>6-digit PIN code *<input inputMode="numeric" maxLength={6} value={businessPin} onChange={e=>{setBusinessPin(e.target.value.replace(/\D/g,"").slice(0,6));setBusinessDistrict("");setBusinessState("");setPinStatus("");}} placeholder="Enter business PIN code"/></label>
      <label className="pin-lookup-label"><span>&nbsp;</span><button type="button" className="outline-button" onClick={()=>lookupPin(businessPin,(d,s)=>{setBusinessDistrict(d);setBusinessState(s);},setPinStatus)}>Check PIN code</button></label>
      <label>City / town<select value={cityQuery} onChange={e=>setCityQuery(e.target.value)}><option value="">Select city / town</option>{businessCityOptions.map(city=><option key={city} value={city}>{city}</option>)}<option value="Other / not listed">Other / not listed</option></select></label>
      {cityQuery==="Other / not listed"&&<label>Enter city / town name<input value={businessCityOther} onChange={e=>setBusinessCityOther(e.target.value)} placeholder="Enter your city or town"/></label>}
      <label>District<input value={businessDistrict} readOnly placeholder="Filled after PIN lookup"/></label>
      <label>State<input value={businessState} readOnly placeholder="Filled after PIN lookup"/></label>
      {pinStatus&&<div className="pin-status">{pinStatus}</div>}
    </div>
    <p className="form-help">Enter your business details once. PIN lookup verifies the district and state; city/town is selected separately because a PIN can cover multiple postal offices.</p></>:step===2?<><h2>What do you distribute?</h2><p>Add each distributorship separately. Manual product entry is available first; CSV upload is optional for larger lists.</p>
    <div className="claim-list compact-claim-list">
      {claims.map((claim)=><section className="claim-card compact-claim-card" key={claim.id}>
        <div className="claim-inline-row">
          <label>Scope<select value={claim.level} onChange={e=>updateClaim(claim.id,"level",e.target.value)}><option value="Company">Entire company</option><option value="Division">Division</option><option value="Brand">Brand</option><option value="Product">Product</option></select></label>
          {claim.level==="Product"?<div className="product-first-entry">
            <label>Product name *<input list="pharma-grid-products" value={claim.product} onChange={e=>{const value=e.target.value;const exact=findExactProduct(value);setClaims(items=>items.map(item=>item.id===claim.id?{...item,product:exact?exact.product:value,company:exact?exact.company:"",division:exact?exact.division:"",brand:"",linkedCompanyId:exact?.companyId,linkedDivisionId:exact?.divisionId,linkedProductId:exact?.id}:item));}} placeholder="Start typing or select a product"/><datalist id="pharma-grid-products">{PREVIEW_DIRECTORY.map(item=><option key={item.product} value={item.product}/>)}</datalist></label>
            {claim.product.trim()&&(()=>{const exact=findExactProduct(claim.product);const matches=findDirectoryMatches(claim.product).filter(item=>normaliseDirectoryText(item.product)!==normaliseDirectoryText(claim.product));return exact?<div className="directory-match-success"><CheckCircle2 size={15}/><span><b>Already in Pharma Grid — existing record linked</b><small>{exact.company} · {exact.division} · {exact.product} · Record ID: {exact.id}</small></span></div>:<><div className="directory-match-help">No exact match found. Check the suggestions below, or add this as a new product for admin review.</div>{matches.length>0&&<div className="manual-match-list"><b>Possible matches — select manually if correct</b>{matches.map(match=><button type="button" key={match.product} onClick={()=>setClaims(items=>items.map(item=>item.id===claim.id?{...item,company:match.company,division:match.division,product:match.product,brand:"",linkedCompanyId:match.companyId,linkedDivisionId:match.divisionId,linkedProductId:match.id}:item))}><span>{match.product}</span><small>{match.company} · {match.division} · {Math.round(match.score*100)}% text similarity</small></button>)}</div>}<details className="new-product-details" open={matches.length===0}><summary>Product not listed? Enter new product details</summary><div className="new-product-fields">
              <label>Company *<input list="pharma-grid-companies" value={claim.company} onChange={e=>{const value=e.target.value;const match=findExactCompany(value);setClaims(items=>items.map(item=>item.id===claim.id?{...item,company:value,linkedCompanyId:match?.id}:item));}} placeholder="Enter or select company"/><datalist id="pharma-grid-companies">{PREVIEW_COMPANIES.map(item=><option key={item.id} value={item.name}/>)}</datalist>{claim.company.trim()&&findExactCompany(claim.company)&&<small className="directory-match-success"><CheckCircle2 size={14}/> Already in Pharma Grid — existing company linked</small>}</label>
              <label>Division *<input list="pharma-grid-divisions" value={claim.division} onChange={e=>{const value=e.target.value;const match=findExactDivision(value,claim.company);setClaims(items=>items.map(item=>item.id===claim.id?{...item,division:value,linkedDivisionId:match?.id}:item));}} placeholder="Enter or select division"/><datalist id="pharma-grid-divisions">{PREVIEW_DIVISIONS.map(item=><option key={item.id} value={item.name}/>)}</datalist>{claim.division.trim()&&findExactDivision(claim.division,claim.company)&&<small className="directory-match-success"><CheckCircle2 size={14}/> Already in Pharma Grid — existing division linked</small>}</label>
              <label>Brand (if applicable)<input value={claim.brand} onChange={e=>updateClaim(claim.id,"brand",e.target.value)} placeholder="Enter brand, if applicable"/></label>
            </div><small>New product details will be submitted as unverified and require administrator review.</small></details></>;})()}
          </div>:<>
            <label>Company<input list="pharma-grid-companies" value={claim.company} onChange={e=>{const value=e.target.value;const match=findExactCompany(value);setClaims(items=>items.map(item=>item.id===claim.id?{...item,company:value,linkedCompanyId:match?.id,linkedDivisionId:undefined,linkedBrandId:undefined,linkedProductId:undefined}:item));}} placeholder="Search company"/><datalist id="pharma-grid-companies">{PREVIEW_COMPANIES.map(item=><option key={item.id} value={item.name}/>)}</datalist>{claim.company.trim()&&findExactCompany(claim.company)&&<small className="directory-match-success"><CheckCircle2 size={14}/> Already in Pharma Grid — existing company linked</small>}</label>
            {(claim.level==="Division"||claim.level==="Brand")&&<label>Division<input list="pharma-grid-divisions" value={claim.division} onChange={e=>{const value=e.target.value;const match=findExactDivision(value,claim.company);setClaims(items=>items.map(item=>item.id===claim.id?{...item,division:value,linkedDivisionId:match?.id,linkedBrandId:undefined}:item));}} placeholder="Search division"/><datalist id="pharma-grid-divisions">{PREVIEW_DIVISIONS.map(item=><option key={item.id} value={item.name}/>)}</datalist>{claim.division.trim()&&findExactDivision(claim.division,claim.company)&&<small className="directory-match-success"><CheckCircle2 size={14}/> Already in Pharma Grid — existing division linked</small>}</label>}
            {claim.level==="Brand"&&<label>Brand<input value={claim.brand} onChange={e=>updateClaim(claim.id,"brand",e.target.value)} placeholder="Search existing brand or enter a new one"/><small>No Vicco brand records are loaded in this preview dataset. New brand names will be flagged for admin review.</small></label>}
          </>}
          {claims.length>1&&<button type="button" className="remove-entry" onClick={()=>setClaims(items=>items.filter(item=>item.id!==claim.id))}>Remove</button>}
        </div>
      </section>)}
      <button type="button" className="add-entry-button" onClick={addClaim}>+ Add another distributorship claim</button>
    </div>
    <p className="claim-hint">You can enter products manually or optionally upload a CSV for a large list. Exact directory matches fill company and division automatically. Similar names are only suggestions and must be selected manually. New products remain unverified until admin review.</p>
    <details className="csv-import-card"><summary className="csv-optional-summary"><b>Optional: upload a CSV for many products</b><small>Manual entry above is always available. CSV is not required.</small></summary>
      <div className="csv-import-title"><FileSpreadsheet size={19}/><div><b>Upload distributorship CSV</b><small>Upload hundreds of product rows together. Keep the five columns in this order.</small></div></div>
      <button type="button" className="outline-button csv-template-button" onClick={downloadSampleCsv}>Download sample CSV <ArrowRight size={14}/></button>
      <div className="csv-columns"><span>1. Parent Company</span><span>2. Subsidiary Company</span><span>3. Division</span><span>4. Brand</span><span>5. Product Name</span></div>
      <label className="csv-file-picker">Choose CSV file<input type="file" accept=".csv,text/csv" onChange={e=>handleCsvFile(e.target.files?.[0])}/></label>
      {csvFileName&&<p className="csv-file-name">Selected: <b>{csvFileName}</b></p>}
      <div className="csv-actions"><button type="button" className="outline-button" disabled={!csvRows.length} onClick={fetchCsvRows}>Check only — no upload</button><button type="button" className="primary-button small" disabled={!csvRows.length} onClick={stageCsvRows}>Add new rows as drafts</button></div>
      {csvStatus&&<p className="csv-status">{csvStatus}</p>}
      {csvRows.length>0&&<div className="csv-preview"><b>All rows · {csvRows.length} total</b><div className="csv-review-summary"><span>{csvRows.filter(row=>row.duplicate).length} repeated product rows</span><span>{csvRows.length-csvRows.filter(row=>row.duplicate).length} first occurrences / unique rows</span></div><div className="csv-table-wrap csv-table-scroll"><table><thead><tr><th>Row</th><th>Parent company</th><th>Subsidiary</th><th>Division</th><th>Brand</th><th>Product</th><th>Directory match / duplicate check</th></tr></thead><tbody>{csvRows.map((row,index)=><tr key={row.id} className={row.duplicate?"csv-duplicate-row":""}><td>{index+1}</td><td>{row.parentCompany||"—"}</td><td>{row.subsidiaryCompany||"—"}</td><td>{row.division||"—"}</td><td>{row.brand||"—"}</td><td>{row.product||"—"}</td><td>{row.duplicate?"Repeated upload row — same as row "+row.duplicateOf:(row.matchStatus||"Not checked")}</td></tr>)}</tbody></table></div><small>Scroll inside the table to inspect every row. The check compares upload duplicates and exact matches against the existing Vicco preview records. Existing matches are linked; they are not recreated.</small></div>}
    </details>
    <p className="form-help">Preview confirmation: matching currently checks the 27 Vicco preview products, one Vicco Laboratories company and its five divisions. Existing matches are linked by preview record ID; unmatched records remain new requests for admin review. This is preview data, not the permanent Supabase directory.</p>
    </>:<><h2>Review and submit</h2><p>Check your details before sending them to Pharma Grid for verification.</p><div className="how-card"><b>Distributorship claims ({claims.length})</b><p>{claims.map(c=>[c.level,c.company,c.division,c.brand,c.product].filter(Boolean).join(" · ")).join(" | ")}</p><b>What happens next?</b><p>Our administrator reviews your account registration separately from each company, division, brand and product claim. Nothing becomes public until approved.</p></div></>}
    <div className="portal-actions">{step>1&&<button className="outline-button" onClick={()=>setStep(step-1)}>Back</button>}{step<3?<button className="primary-button" onClick={()=>{
      if(step===1){
        if(!form.businessName.trim()||(!form.gstin.trim()&&!form.drugLicence.trim())||!form.contact.trim()||form.mobile.replace(/\D/g,"").length<10||!form.address.trim()||!/^[0-9]{6}$/.test(businessPin)||!businessDistrict||!businessState||!(cityQuery==="Other / not listed"?businessCityOther.trim():cityQuery)){
          onNotice("Complete the required business, contact and verified location fields before continuing."); return;
        }
      }
      if(step===2){
        const claimsValid=claims.length>0&&claims.every(c=>c.level==="Product"?(c.product.trim()&&c.company.trim()&&c.division.trim()):c.company.trim()&&(c.level!=="Brand"||(c.division.trim()&&c.brand.trim())));
        if(!claimsValid){onNotice("Add at least one company and complete the required fields for the selected distributorship level.");return;}
      }
      setStep(step+1);
    }}>Continue <ArrowRight size={16}/></button>:<button className="primary-button" onClick={()=>{
      if(applicationSubmitted){onNotice("This registration has already been submitted in this preview session.");return;}
      const city=cityQuery==="Other / not listed"?businessCityOther:cityQuery;
      const claimSummary=claims.map(c=>[c.level,c.company,c.division,c.brand,c.product].filter(Boolean).join(" · "));
      onSubmitApplication({id:"app-"+Date.now(),name:form.businessName.trim(),city:city+", "+businessDistrict+", "+businessState,submitted:"Just now",type:"New distributor account",contact:form.contact.trim(),mobile:form.mobile,email:form.email||"Not provided",address:form.address+", "+city+", "+businessDistrict+", "+businessState+" · PIN "+businessPin,distributorships:claimSummary,checks:["Business identity","Drug licence / GSTIN details","Contact mobile","Business address and PIN","Company / division / brand / product claims"]});
      setApplicationSubmitted(true);
      onNotice("Registration added to the Admin review queue in this preview. No login has been activated and nothing is public.");
    }}>Submit for review</button>}</div>{notice&&<div className="inline-notice">{notice}</div>}</>}</div></main></div>;
}
export default App;
