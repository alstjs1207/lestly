import { useEffect } from "react";

// Display hint only: never use this value for authentication or organization selection.
export const LAST_ORGANIZATION_KEY = "lestly:last-organization-name";

export function useRememberOrganization(name: string | null) {
  useEffect(() => {
    try {
      if (name) localStorage.setItem(LAST_ORGANIZATION_KEY, name.slice(0, 200));
      else localStorage.removeItem(LAST_ORGANIZATION_KEY);
    } catch {
      /* Disabled or full storage must not block the dashboard. */
    }
  }, [name]);
}
