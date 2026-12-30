import React from "react";
import {
  LayoutGrid,
  Mail,
  Globe,
  ArrowUpRight,
  ExternalLink,
  LogOut,
  Images,
} from "lucide-react";
import { type User } from "../src/model";
import { api } from "./api";
import { Brand } from "./common";
import { publicOrigin } from "./urls";
export function StudioShell({
  user,
  children,
  active = "properties",
}: {
  user: User;
  children: React.ReactNode;
  active?: string;
}) {
  return (
    <div className="studio">
      <aside className="sidebar">
        <Brand studio />
        <div className="sidebar-section">PRIME AMERICA</div>
        <a className={active === "properties" ? "active" : ""} href="/studio">
          <LayoutGrid size={18} /> Projects
        </a>
        <a
          className={active === "inquiries" ? "active" : ""}
          href="/studio/inquiries"
        >
          <Mail size={18} /> Inquiries
        </a>
        <a className={active === "media" ? "active" : ""} href="/studio/media">
          <Images size={18} /> Media
        </a>
        <div className="sidebar-section">CONNECTED</div>
        <a href={publicOrigin} target="_blank" rel="noreferrer">
          <Globe size={18} /> Public collection <ArrowUpRight size={14} />
        </a>
        <a
          href="https://workspace.primeamericany.com"
          target="_blank"
          rel="noreferrer"
        >
          <ExternalLink size={18} /> Prime America Workspace
        </a>
        <div className="sidebar-bottom">
          <div className="exclusive-note">
            <img src="/prime-america-seal.png" alt="" />
            <span>
              One brokerage.
              <br />
              An exceptional perspective.
            </span>
          </div>
          <div className="studio-user">
            <span className="avatar">{user.name.slice(0, 1)}</span>
            <span>
              {user.name}
              <small>{user.role}</small>
            </span>
            <button
              aria-label="Sign out"
              onClick={async () => {
                await api("/api/logout", { method: "POST" });
                location.reload();
              }}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>
      <div className="studio-body">
        <header className="studio-top">
          <span>
            <span className="status-dot" /> PRIME AMERICA REAL ESTATE
          </span>
          <a href={publicOrigin} target="_blank" rel="noreferrer">
            forsale.tours <ArrowUpRight size={14} />
          </a>
        </header>
        {children}
      </div>
    </div>
  );
}
