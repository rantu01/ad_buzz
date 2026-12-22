"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

const SettingsContext = createContext(null);

export function useSettings() {
  return useContext(SettingsContext);
}

function applySettingsToDocument(next) {
  if (!next) return;
  const root = document.documentElement;
  root.style.setProperty("--primary", next.primaryColor || "#135B9A");
  root.style.setProperty("--secondary", next.secondaryColor || "#F48E2B");
}

export default function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(null);

  const fetchSettings = useCallback(() => {
    fetch("/api/settings")
      .then((r) => r.json())
      .then((data) => {
        if (data.success && data.settings) {
          setSettings(data.settings);
          applySettingsToDocument(data.settings);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    fetchSettings();
    const handleUpdated = (event) => {
      const next = event?.detail;
      if (next && typeof next === "object") {
        setSettings(next);
        applySettingsToDocument(next);
      } else {
        fetchSettings();
      }
    };
    window.addEventListener("settings:updated", handleUpdated);
    return () => window.removeEventListener("settings:updated", handleUpdated);
  }, [fetchSettings]);

  return (
    <SettingsContext.Provider value={settings}>
      {children}
    </SettingsContext.Provider>
  );
}
