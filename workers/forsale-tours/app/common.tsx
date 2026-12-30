import React, { useEffect, useRef } from "react";
import { Home as HomeIcon, Loader2, X } from "lucide-react";
import { mediaSrc, mediaSrcSet, type Media } from "../src/model";
export function ResponsiveImage({
  media,
  size = 1280,
  sizes = "100vw",
  ...props
}: {
  media: Media;
  size?: number;
  sizes?: string;
} & React.ImgHTMLAttributes<HTMLImageElement>) {
  return (
    <img
      src={mediaSrc(media, size)}
      srcSet={mediaSrcSet(media)}
      sizes={sizes}
      width={media.width}
      height={media.height}
      decoding="async"
      {...props}
    />
  );
}
export function Brand({ studio = false }: { studio?: boolean }) {
  return (
    <a
      className="brand"
      href={studio ? "/studio" : "/"}
      aria-label={`${location.hostname.includes("forrent") ? "ForRent" : "ForSale"} Tours home`}
    >
      <span className="brand-icon">
        <HomeIcon size={21} />
      </span>
      <span>
        {location.hostname.includes("forrent") ? "forrent" : "forsale"}
        <span className="brand-dot">.</span>tours
        <small>
          {studio ? "PRIME AMERICA STUDIO" : "BY PRIME AMERICA REAL ESTATE"}
        </small>
      </span>
    </a>
  );
}
export function Footer({ unbranded = false }: { unbranded?: boolean }) {
  return (
    <footer>
      {unbranded ? (
        <span>Property tour</span>
      ) : (
        <>
          <Brand />
          <span>
            Prime America Real Estate, Inc.
            <br />
            <small>Equal Housing Opportunity</small>
          </span>
        </>
      )}
      <a href="/privacy">Privacy</a>
    </footer>
  );
}
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <div className="notice" role="alert">
      {children}
    </div>
  );
}
export function Busy() {
  return (
    <div className="loading" role="status">
      <Loader2 className="spin" /> Loading…
    </div>
  );
}
export function Dialog({
  children,
  onClose,
  label,
}: {
  children: React.ReactNode;
  onClose: () => void;
  label: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={label}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <button aria-label="Close" className="dialog-close" onClick={onClose}>
        <X />
      </button>
      {children}
    </dialog>
  );
}
export function Field({
  label,
  value,
  onChange,
  placeholder = "",
  type = "text",
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  multiline?: boolean;
}) {
  return (
    <label>
      {label}
      {multiline ? (
        <textarea
          rows={5}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      ) : (
        <input
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
        />
      )}
    </label>
  );
}
