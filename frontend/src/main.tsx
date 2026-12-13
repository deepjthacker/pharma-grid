import React from "react";
import ReactDOM from "react-dom/client";

import "./styles.css";

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {
      // The app remains fully usable if service-worker registration is unavailable.
    });
  });
}

const root=ReactDOM.createRoot(document.getElementById("root")!);
const path=window.location.pathname.replace(/\/+$/,"");
const workspace=new URLSearchParams(window.location.search).get("workspace");
const recovery=new URLSearchParams(window.location.hash.slice(1)).get("type")==="recovery";
const portal=path.endsWith("/admin")||path.endsWith("/distributor")||workspace==="admin"||workspace==="distributor"||recovery;
if(portal){
  void import("./App").then(({default:App})=>root.render(<React.StrictMode><App/></React.StrictMode>));
}else{
  void import("./PublicApp").then(({default:PublicApp})=>root.render(<React.StrictMode><PublicApp/></React.StrictMode>));
}
